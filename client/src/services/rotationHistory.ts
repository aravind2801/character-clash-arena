/**
 * Browser-side mirror of the per-universe rotation history.
 *
 * The API server keeps its own file-backed history, but serverless deployments
 * can have a read-only or ephemeral filesystem. Persisting the same compact
 * game list in localStorage keeps rotation working across refreshes, browser
 * restarts, and API cold starts. The payload is sent with each discovery
 * request and merged by the server without double-counting games.
 */

export interface ClientRotationGame {
  historyId: string;
  universe: string;
  characterIds: string[];
  generatedAt: string;
  completed?: boolean;
  completedAt?: string;
  gameId?: string;
}

interface StoredRotationHistory {
  version: 1;
  universes: Record<string, ClientRotationGame[]>;
}

const STORAGE_KEY = "character-clash-arena-rotation-history-v1";
const MAX_GAMES_PER_UNIVERSE = 8;
const MAX_UNIVERSES = 30;
const MAX_CHARACTER_IDS = 40;

function emptyHistory(): StoredRotationHistory {
  return { version: 1, universes: {} };
}

function normalizeHistoryKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueIds(ids: ReadonlyArray<unknown>): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of ids) {
    if (typeof raw !== "string") continue;
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    cleaned.push(id);
    if (cleaned.length >= MAX_CHARACTER_IDS) break;
  }

  return cleaned;
}

function sortedIdKey(ids: ReadonlyArray<string>): string {
  return [...ids].sort().join("|");
}

function readHistory(): StoredRotationHistory {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return emptyHistory();
    }

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyHistory();

    const parsed = JSON.parse(raw) as Partial<StoredRotationHistory>;
    const universes: Record<string, ClientRotationGame[]> = {};

    if (parsed && parsed.universes && typeof parsed.universes === "object") {
      for (const [key, games] of Object.entries(parsed.universes)) {
        if (!Array.isArray(games)) continue;
        const normalizedKey = normalizeHistoryKey(key) || key;
        const cleaned: ClientRotationGame[] = [];

        for (const rawGame of games) {
          if (!rawGame || typeof rawGame !== "object") continue;
          const game = rawGame as Partial<ClientRotationGame>;
          const characterIds = uniqueIds(game.characterIds ?? []);
          if (characterIds.length === 0) continue;
          const generatedAt =
            typeof game.generatedAt === "string" && game.generatedAt
              ? game.generatedAt
              : new Date(0).toISOString();

          cleaned.push({
            historyId:
              typeof game.historyId === "string" && game.historyId
                ? game.historyId
                : `client-${normalizedKey}-${generatedAt}-${cleaned.length}`,
            universe:
              typeof game.universe === "string" && game.universe.trim()
                ? game.universe.trim()
                : normalizedKey,
            characterIds,
            generatedAt,
            ...(game.completed === true
              ? {
                  completed: true,
                  completedAt:
                    typeof game.completedAt === "string" && game.completedAt
                      ? game.completedAt
                      : generatedAt,
                }
              : {}),
            ...(typeof game.gameId === "string" && game.gameId.trim()
              ? { gameId: game.gameId.trim() }
              : {}),
          });
        }

        if (cleaned.length > 0) {
          universes[normalizedKey] = cleaned.slice(-MAX_GAMES_PER_UNIVERSE);
        }
      }
    }

    return { version: 1, universes };
  } catch {
    return emptyHistory();
  }
}

function writeHistory(history: StoredRotationHistory): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;

    const keys = Object.keys(history.universes);
    if (keys.length > MAX_UNIVERSES) {
      const keep = new Set(keys.slice(-MAX_UNIVERSES));
      for (const key of keys) {
        if (!keep.has(key)) delete history.universes[key];
      }
    }

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
  } catch {
    // Storage can be unavailable in private mode or when the quota is full.
    // Rotation still works server-side; the game itself must never fail here.
  }
}

/** Records a newly discovered roster immediately, even if it is never played. */
export function rememberClientGame(params: {
  universeKey: string;
  universe?: string;
  historyId: string;
  characterIds: ReadonlyArray<string>;
  generatedAt?: string;
}): void {
  const key = normalizeHistoryKey(params.universeKey);
  const historyId = params.historyId.trim();
  const characterIds = uniqueIds(params.characterIds);

  if (!key || !historyId || characterIds.length === 0) {
    return;
  }

  const history = readHistory();
  const existing = history.universes[key] ?? [];
  const generatedAt =
    typeof params.generatedAt === "string" && params.generatedAt
      ? params.generatedAt
      : new Date().toISOString();
  const nextGame: ClientRotationGame = {
    historyId,
    universe: params.universe?.trim() || key,
    characterIds,
    generatedAt,
  };
  const next = existing
    .filter((game) => game.historyId !== historyId)
    .concat(nextGame)
    .slice(-MAX_GAMES_PER_UNIVERSE);

  history.universes[key] = next;
  writeHistory(history);
}

/**
 * Marks a completed game in localStorage synchronously and returns the data
 * needed to sync completion with the API server. Safe to call repeatedly.
 */
export function markClientGameCompleted(params: {
  characterIds: ReadonlyArray<string>;
  gameId?: string;
  topic?: string;
  universe?: string;
  historyId?: string;
}): {
  universeKey: string;
  universe: string;
  lineupId: string;
  characterIds: string[];
  gameId?: string;
} | null {
  const characterIds = uniqueIds(params.characterIds);
  if (characterIds.length === 0) return null;

  const history = readHistory();
  const idsKey = sortedIdKey(characterIds);
  let foundKey = "";
  let found: ClientRotationGame | undefined;

  if (params.historyId) {
    for (const [key, games] of Object.entries(history.universes)) {
      const match = games.find(
        (game) => game.historyId === params.historyId
      );
      if (match) {
        foundKey = key;
        found = match;
        break;
      }
    }
  }

  if (!found) {
    for (const [key, games] of Object.entries(history.universes)) {
      for (const game of games) {
        if (sortedIdKey(game.characterIds) !== idsKey) continue;

        if (!found) {
          foundKey = key;
          found = game;
          continue;
        }

        const gamePending = game.completed !== true;
        const foundPending = found.completed !== true;

        // Prefer the latest game that still needs completion; otherwise keep
        // the latest already-completed match so repeated calls stay idempotent.
        if (
          (gamePending && !foundPending) ||
          (gamePending === foundPending &&
            game.generatedAt >= found.generatedAt)
        ) {
          foundKey = key;
          found = game;
        }
      }
    }
  }

  const now = new Date().toISOString();

  if (found) {
    found.completed = true;
    found.completedAt = found.completedAt ?? now;
    if (params.gameId?.trim()) {
      found.gameId = params.gameId.trim();
    }
    writeHistory(history);

    return {
      universeKey: foundKey,
      universe: found.universe || foundKey,
      lineupId: found.historyId,
      characterIds: [...found.characterIds],
      ...(found.gameId ? { gameId: found.gameId } : {}),
    };
  }

  // Fallback when localStorage was cleared mid-game: keep the completed game
  // in the local mirror anyway and let the server create a matching entry.
  const universe = params.universe?.trim() || params.topic?.trim() || "";
  const key = normalizeHistoryKey(universe);
  if (!key) return null;

  const historyId = `client-${key}-${now}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const game: ClientRotationGame = {
    historyId,
    universe,
    characterIds,
    generatedAt: now,
    completed: true,
    completedAt: now,
    ...(params.gameId?.trim() ? { gameId: params.gameId.trim() } : {}),
  };
  history.universes[key] = (history.universes[key] ?? [])
    .concat(game)
    .slice(-MAX_GAMES_PER_UNIVERSE);
  writeHistory(history);

  return {
    universeKey: key,
    universe,
    lineupId: historyId,
    characterIds,
    ...(game.gameId ? { gameId: game.gameId } : {}),
  };
}

/** Builds the compact, validated payload sent to the discovery endpoint. */
export function buildClientHistoryPayload(): {
  version: 1;
  universes: Record<
    string,
    Array<{
      historyId: string;
      characterIds: string[];
      generatedAt: string;
      completed?: boolean;
      completedAt?: string;
      gameId?: string;
    }>
  >;
} {
  const history = readHistory();
  const universes: Record<
    string,
    Array<{
      historyId: string;
      characterIds: string[];
      generatedAt: string;
      completed?: boolean;
      completedAt?: string;
      gameId?: string;
    }>
  > = {};

  for (const [key, games] of Object.entries(history.universes)) {
    universes[key] = games.slice(-MAX_GAMES_PER_UNIVERSE).map((game) => ({
      historyId: game.historyId,
      characterIds: [...game.characterIds],
      generatedAt: game.generatedAt,
      ...(game.completed === true
        ? { completed: true, completedAt: game.completedAt }
        : {}),
      ...(game.gameId ? { gameId: game.gameId } : {}),
    }));
  }

  return { version: 1, universes };
}
