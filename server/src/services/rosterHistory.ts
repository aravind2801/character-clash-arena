import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

/**
 * Persistent per-universe roster history used for game-to-game rotation.
 *
 * The store is intentionally small and file-backed so it works in local dev
 * and single-server deployments without adding a database dependency. Writes
 * are serialised through an in-memory queue and each universe keeps its own
 * ordered list of games, so universes never affect each other's rotation.
 *
 * The browser also mirrors the same compact history in localStorage and sends
 * it along with discovery requests. That mirror lets rotation survive on
 * serverless deployments where the project filesystem is read-only or resets
 * between cold starts.
 */

export type GameHistoryStatus = "generated" | "completed";

export interface GameHistoryEntry {
  id: string;
  universeKey: string;
  topic: string;
  characterIds: string[];
  status: GameHistoryStatus;
  generatedAt: string;
  completedAt?: string;
  gameId?: string;
}

export interface RotationContext {
  universeKey: string;
  previousGameId?: string;
  previousCharacterIds: string[];
  recentCharacterIds: string[];
}

interface StoredHistory {
  version: number;
  universes: Record<string, GameHistoryEntry[]>;
}

const HISTORY_VERSION = 1;
const MAX_ENTRIES_PER_UNIVERSE = 500;
const RECENT_ROTATION_WINDOW = 4;
const MAX_CLIENT_HISTORY_UNIVERSES = 40;
const MAX_CLIENT_HISTORY_GAMES = 10;
const MAX_CHARACTER_IDS_PER_GAME = 40;

let loadedPath = "";
let loadedStore: StoredHistory | null = null;
let operationQueue: Promise<unknown> = Promise.resolve();

/** Normalises a topic/universe into a stable storage key. */
export function normalizeHistoryKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function historyFilePath(): string {
  const configured = process.env.ROSTER_HISTORY_FILE?.trim();

  if (configured) {
    return path.resolve(configured);
  }

  return path.resolve(__dirname, "../../.data/roster-history.json");
}

async function readHistoryFile(filePath: string): Promise<StoredHistory> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoredHistory>;
    const universes: Record<string, GameHistoryEntry[]> = {};

    if (parsed && parsed.universes && typeof parsed.universes === "object") {
      for (const [key, entries] of Object.entries(parsed.universes)) {
        if (!Array.isArray(entries)) continue;
        const normalizedKey = normalizeHistoryKey(key) || key;
        universes[normalizedKey] = entries
          .filter(
            (entry): entry is GameHistoryEntry =>
              Boolean(entry) &&
              typeof entry === "object" &&
              typeof entry.id === "string" &&
              Array.isArray(entry.characterIds)
          )
          .map((entry) => ({
            id: entry.id,
            universeKey: normalizedKey,
            topic:
              typeof entry.topic === "string" && entry.topic.trim()
                ? entry.topic.trim()
                : key,
            characterIds: entry.characterIds
              .filter((id): id is string => typeof id === "string")
              .map((id) => id.trim())
              .filter(Boolean),
            status:
              entry.status === "completed" || entry.completedAt
                ? "completed"
                : "generated",
            generatedAt:
              typeof entry.generatedAt === "string"
                ? entry.generatedAt
                : new Date().toISOString(),
            completedAt:
              typeof entry.completedAt === "string"
                ? entry.completedAt
                : undefined,
            gameId:
              typeof entry.gameId === "string" && entry.gameId.trim()
                ? entry.gameId.trim()
                : undefined,
          }));
      }
    }

    return { version: HISTORY_VERSION, universes };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;

    if (code !== "ENOENT") {
      console.warn(
        "Roster history file could not be read; starting with an empty rotation history:",
        error instanceof Error ? error.message : error
      );
    }

    return { version: HISTORY_VERSION, universes: {} };
  }
}

async function ensureStore(): Promise<StoredHistory> {
  const filePath = historyFilePath();

  if (loadedStore && loadedPath === filePath) {
    return loadedStore;
  }

  loadedStore = await readHistoryFile(filePath);
  loadedPath = filePath;
  return loadedStore;
}

async function persistStore(store: StoredHistory): Promise<void> {
  const filePath = historyFilePath();

  try {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tempPath = `${filePath}.${process.pid}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(store, null, 2), "utf8");
    await fs.rename(tempPath, filePath);
  } catch (error) {
    // Keep the in-memory rotation working even when the deployment filesystem
    // is read-only (for example some serverless hosting environments).
    console.warn(
      "Failed to persist roster history:",
      error instanceof Error ? error.message : error
    );
  }
}

/**
 * Serialises every read-modify-write operation so concurrent discoveries for
 * the same universe cannot overwrite each other's history.
 */
async function queueOperation<T>(operation: () => Promise<T>): Promise<T> {
  const next = operationQueue.then(operation, operation);
  operationQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function cleanCharacterIds(ids: ReadonlyArray<unknown>): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of ids) {
    if (typeof raw !== "string") continue;
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    cleaned.push(id);
  }

  return cleaned;
}

function cleanIsoTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function cloneEntry(entry: GameHistoryEntry): GameHistoryEntry {
  return {
    ...entry,
    characterIds: [...entry.characterIds],
  };
}

function entriesFor(store: StoredHistory, key: string): GameHistoryEntry[] {
  if (!store.universes[key]) {
    store.universes[key] = [];
  }

  return store.universes[key];
}

function sameCharacterSet(
  left: ReadonlyArray<string>,
  right: ReadonlyArray<string>
): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((value, index) => value === sortedRight[index]);
}

/**
 * Converts the compact browser-side history payload into trusted entries for
 * one universe. The browser payload is untrusted input, so every field and
 * collection size is validated and clamped.
 */
function parseClientHistory(
  universeKey: string,
  topic: string,
  raw: unknown
): GameHistoryEntry[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return [];
  }

  const candidate = raw as {
    universes?: unknown;
    [key: string]: unknown;
  };
  const universes =
    candidate.universes && typeof candidate.universes === "object"
      ? (candidate.universes as Record<string, unknown>)
      : candidate;
  const entries: GameHistoryEntry[] = [];
  let universesSeen = 0;

  for (const [rawKey, rawGames] of Object.entries(universes)) {
    if (universesSeen >= MAX_CLIENT_HISTORY_UNIVERSES) break;
    universesSeen += 1;

    if (typeof rawKey !== "string" || !Array.isArray(rawGames)) continue;
    if (normalizeHistoryKey(rawKey) !== universeKey) continue;

    for (const rawGame of rawGames.slice(-MAX_CLIENT_HISTORY_GAMES)) {
      if (!rawGame || typeof rawGame !== "object") continue;
      const game = rawGame as {
        historyId?: unknown;
        id?: unknown;
        characterIds?: unknown;
        generatedAt?: unknown;
        completedAt?: unknown;
        status?: unknown;
        completed?: unknown;
        gameId?: unknown;
      };
      const characterIds = Array.isArray(game.characterIds)
        ? cleanCharacterIds(game.characterIds).slice(0, MAX_CHARACTER_IDS_PER_GAME)
        : [];

      if (characterIds.length === 0) continue;

      const historyId =
        typeof game.historyId === "string" && game.historyId.trim()
          ? game.historyId.trim().slice(0, 120)
          : typeof game.id === "string" && game.id.trim()
            ? game.id.trim().slice(0, 120)
            : "";
      const generatedAt =
        cleanIsoTimestamp(game.generatedAt) ?? new Date(0).toISOString();
      const completed =
        game.completed === true ||
        game.status === "completed" ||
        cleanIsoTimestamp(game.completedAt) !== undefined;

      entries.push({
        id: historyId || `client-${universeKey}-${generatedAt}-${entries.length}`,
        universeKey,
        topic,
        characterIds,
        status: completed ? "completed" : "generated",
        generatedAt,
        ...(completed
          ? {
              completedAt:
                cleanIsoTimestamp(game.completedAt) ??
                cleanIsoTimestamp(game.generatedAt) ??
                generatedAt,
            }
          : {}),
        ...(typeof game.gameId === "string" && game.gameId.trim()
          ? { gameId: game.gameId.trim().slice(0, 120) }
          : {}),
      });
    }
  }

  return entries;
}

/**
 * Merges server history with browser-mirrored history. Entries already known
 * to the server are skipped by their stable history id, so the same game is
 * never counted twice while browser-only games remain available after a
 * serverless cold start or a read-only deployment filesystem.
 */
function mergeHistoryEntries(
  serverEntries: GameHistoryEntry[],
  clientEntries: GameHistoryEntry[]
): GameHistoryEntry[] {
  const merged = serverEntries.map(cloneEntry);
  const knownIds = new Set(merged.map((entry) => entry.id));

  for (const entry of clientEntries) {
    if (knownIds.has(entry.id)) continue;

    const duplicate = merged.some(
      (candidate) =>
        candidate.generatedAt === entry.generatedAt &&
        sameCharacterSet(candidate.characterIds, entry.characterIds)
    );

    if (duplicate) continue;

    knownIds.add(entry.id);
    merged.push(entry);
  }

  return merged.sort(
    (left, right) =>
      left.generatedAt.localeCompare(right.generatedAt) ||
      left.id.localeCompare(right.id)
  );
}

function rotationContextFromEntries(
  key: string,
  entries: GameHistoryEntry[],
  window: number
): RotationContext {
  const previous = entries[entries.length - 1];
  const recent = new Set<string>();
  const lookback = Math.max(1, Math.trunc(window) || RECENT_ROTATION_WINDOW);

  for (const entry of entries.slice(-lookback)) {
    for (const id of entry.characterIds) {
      recent.add(id);
    }
  }

  return {
    universeKey: key,
    previousGameId: previous?.id,
    previousCharacterIds: previous ? [...previous.characterIds] : [],
    recentCharacterIds: [...recent],
  };
}

/**
 * Loads the immediately previous game and the recent rotation window for a
 * universe. Never mutates history. Optionally merges the browser's mirrored
 * history payload for deployments without writable persistent storage.
 */
export async function getRotationContext(
  universe: string,
  window = RECENT_ROTATION_WINDOW,
  clientHistory?: unknown
): Promise<RotationContext> {
  return queueOperation(async () => {
    const store = await ensureStore();
    const key = normalizeHistoryKey(universe);
    const serverEntries = store.universes[key] ?? [];
    const clientEntries = clientHistory
      ? parseClientHistory(key, universe.trim() || key, clientHistory)
      : [];
    const entries = mergeHistoryEntries(serverEntries, clientEntries);

    return rotationContextFromEntries(key, entries, window);
  });
}

/**
 * Persists a freshly generated roster. Recording generated rosters as well as
 * completed battles keeps rapid New Game cycles rotating even when a game is
 * restarted before its battle finishes. Battle completion later marks the
 * same entry as completed.
 */
export async function recordGeneratedRoster(params: {
  universe: string;
  topic?: string;
  characterIds: ReadonlyArray<string>;
  gameId?: string;
}): Promise<{ historyId: string; entry: GameHistoryEntry; context: RotationContext }> {
  return queueOperation(async () => {
    const store = await ensureStore();
    const key = normalizeHistoryKey(params.universe);
    const ids = cleanCharacterIds(params.characterIds);

    if (!key || ids.length === 0) {
      throw new Error("Universe and character IDs are required to record history.");
    }

    const entries = entriesFor(store, key);
    const entry: GameHistoryEntry = {
      id: randomUUID(),
      universeKey: key,
      topic: params.topic?.trim() || params.universe.trim(),
      characterIds: ids,
      status: "generated",
      generatedAt: new Date().toISOString(),
      ...(params.gameId?.trim() ? { gameId: params.gameId.trim() } : {}),
    };

    entries.push(entry);
    store.universes[key] = entries.slice(-MAX_ENTRIES_PER_UNIVERSE);
    await persistStore(store);

    return {
      historyId: entry.id,
      entry: cloneEntry(entry),
      context: rotationContextFromEntries(
        key,
        store.universes[key],
        RECENT_ROTATION_WINDOW
      ),
    };
  });
}

/**
 * Marks the matching generated roster as completed, or appends a completed
 * record when the roster was created before this history system existed or
 * when the server has no persisted record of it. Repeated calls for the same
 * game/lineup are idempotent.
 */
export async function recordCompletedGame(params: {
  universe?: string;
  topic?: string;
  characterIds?: ReadonlyArray<unknown>;
  gameId?: string;
  lineupId?: string;
}): Promise<{ entry: GameHistoryEntry; universeKey: string }> {
  return queueOperation(async () => {
    const store = await ensureStore();
    let key = params.universe?.trim()
      ? normalizeHistoryKey(params.universe)
      : params.topic?.trim()
        ? normalizeHistoryKey(params.topic)
        : "";
    const ids = cleanCharacterIds(params.characterIds ?? []).slice(
      0,
      MAX_CHARACTER_IDS_PER_GAME
    );
    const lineupId = params.lineupId?.trim() || "";
    const gameId = params.gameId?.trim() || "";
    let entry: GameHistoryEntry | undefined;

    if (lineupId) {
      if (key) {
        entry = (store.universes[key] ?? []).find(
          (candidate) => candidate.id === lineupId
        );
      }

      if (!entry) {
        for (const entries of Object.values(store.universes)) {
          entry = entries.find((candidate) => candidate.id === lineupId);
          if (entry) break;
        }
      }
    }

    if (!entry && gameId) {
      const keysToCheck = key ? [key] : Object.keys(store.universes);

      for (const candidateKey of keysToCheck) {
        const found = [...(store.universes[candidateKey] ?? [])]
          .reverse()
          .find((candidate) => candidate.gameId === gameId);
        if (found) {
          entry = found;
          break;
        }
      }
    }

    if (!entry && key && ids.length > 0) {
      entry = [...(store.universes[key] ?? [])]
        .reverse()
        .find(
          (candidate) =>
            (candidate.status === "generated" ||
              candidate.completedAt !== undefined) &&
            sameCharacterSet(candidate.characterIds, ids)
        );
    }

    if (entry) {
      if (entry.status !== "completed" || !entry.completedAt) {
        entry.status = "completed";
        entry.completedAt = new Date().toISOString();
      }
      if (ids.length > 0) entry.characterIds = ids;
      if (gameId) entry.gameId = gameId;
      key = entry.universeKey;
      await persistStore(store);
      return { entry: cloneEntry(entry), universeKey: key };
    }

    const universeName =
      params.universe?.trim() || params.topic?.trim() || key || "Unknown";

    if (!key && universeName) {
      key = normalizeHistoryKey(universeName);
    }

    if (!key || ids.length === 0) {
      throw new Error(
        "Universe/topic and custom character IDs are required to record a completed game."
      );
    }

    const completedAt = new Date().toISOString();
    const newEntry: GameHistoryEntry = {
      id: lineupId || randomUUID(),
      universeKey: key,
      topic: params.topic?.trim() || params.universe?.trim() || key,
      characterIds: ids,
      status: "completed",
      generatedAt: completedAt,
      completedAt,
      ...(gameId ? { gameId } : {}),
    };
    const entries = entriesFor(store, key);
    entries.push(newEntry);
    store.universes[key] = entries.slice(-MAX_ENTRIES_PER_UNIVERSE);
    await persistStore(store);

    return { entry: cloneEntry(newEntry), universeKey: key };
  });
}

/** Returns stored history; optionally filtered to one universe/topic. */
export async function getGameHistory(
  universe?: string,
  limit?: number
): Promise<{ universeKey?: string; entries: GameHistoryEntry[] }> {
  return queueOperation(async () => {
    const store = await ensureStore();

    if (universe?.trim()) {
      const key = normalizeHistoryKey(universe);
      let entries = [...(store.universes[key] ?? [])];

      if (typeof limit === "number" && Number.isFinite(limit) && limit > 0) {
        entries = entries.slice(-Math.trunc(limit));
      }

      return { universeKey: key, entries: entries.map(cloneEntry) };
    }

    const entries = Object.values(store.universes)
      .flat()
      .sort((left, right) => left.generatedAt.localeCompare(right.generatedAt));

    return {
      entries: (
        typeof limit === "number" && Number.isFinite(limit) && limit > 0
          ? entries.slice(-Math.trunc(limit))
          : entries
      ).map(cloneEntry),
    };
  });
}

/** Visible for tests only: forces the next read to reload from disk. */
export function resetRosterHistoryCacheForTests(): void {
  loadedStore = null;
  loadedPath = "";
  operationQueue = Promise.resolve();
}
