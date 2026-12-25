import type { Character } from "../types";
import {
  buildClientHistoryPayload,
  markClientGameCompleted,
  rememberClientGame,
} from "./rotationHistory";

/**
 * In development Vite proxies /api to the local Express server, so relative
 * URLs avoid CORS entirely. Production builds use VITE_API_BASE_URL, which
 * points at the deployed backend (with or without a trailing /api).
 */
function resolveApiBase(): string {
  const configured =
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
    (import.meta.env.VITE_API_URL as string | undefined);
  const base = configured?.trim().replace(/\/+$/, "");

  if (!base) {
    return "/api";
  }

  return /\/api$/i.test(base) ? base : `${base}/api`;
}

const API_BASE = resolveApiBase();

const PLACEHOLDER_IMAGE = "/placeholder-character.svg";

// Wiki image hosts that reject browser hotlink requests; these are streamed
// through the API's image proxy instead.
const PROXYABLE_IMAGE_HOSTS = new Set(["static.wikia.nocookie.net"]);

export function resolveDisplayImageUrl(imageUrl: string | undefined): string {
  const url = imageUrl?.trim() ?? "";

  if (!url) {
    return PLACEHOLDER_IMAGE;
  }

  try {
    const parsed = new URL(url);

    if (
      parsed.protocol === "https:" &&
      PROXYABLE_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return `${API_BASE}/image?url=${encodeURIComponent(url)}`;
    }
  } catch {
    // Relative URLs and data URIs are used as-is.
  }

  return url;
}

interface ApiCharacter {
  id?: string | number;
  pageid?: string | number;
  name?: string;
  title?: string;
  imageUrl?: string;
  universe?: string;
  extract?: string;
  thumbnail?: { source?: string };
}

interface ApiMeta {
  requested?: number;
  returned?: number;
  universe?: string;
  universeKey?: string;
  historyId?: string;
  generatedAt?: string;
}

export interface CharacterDiscoveryResult {
  characters: Character[];
  requested: number;
  returned: number;
  universe?: string;
  universeKey?: string;
  historyId?: string;
}

export interface CharacterDiscoverOptions {
  appearancePreference?: string;
  searchTitle?: string;
}

export interface BattleCharacter {
  name: string;
  universe: string;
  extract: string;
}

export interface BattleOutcome {
  winner: "team1" | "team2" | "tie";
  explanation: string;
}

async function requestJson<T>(
  path: string,
  init: RequestInit,
  timeoutMs = 25000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });

    const text = await response.text();
    let payload: unknown = null;

    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const message =
        (payload as { error?: string } | null)?.error ||
        `Request failed with status ${response.status}`;
      throw new Error(message);
    }

    if (payload === null) {
      throw new Error("The server returned an empty response.");
    }

    return payload as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error(
        "The request timed out. The arena API did not respond in time."
      );
    }

    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function normalizeCharacter(
  raw: ApiCharacter,
  index: number,
  topic: string
): Character {
  const name = raw.name || raw.title || `Character ${index + 1}`;
  const id = String(raw.id ?? raw.pageid ?? `${index}-${name}`);

  return {
    id,
    name,
    imageUrl: resolveDisplayImageUrl(raw.imageUrl || raw.thumbnail?.source),
    universe: raw.universe || topic,
    extract: raw.extract,
  };
}

/**
 * Fisher-Yates shuffle. Returns a new array and never mutates the input.
 * The server randomises which characters are selected; this second,
 * independent shuffle randomises the reveal order. Keeping the two separate
 * stops rarity or discovery order from leaking into the reveal sequence.
 */
function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [
      result[swapIndex],
      result[index],
    ];
  }

  return result;
}

/**
 * Removes duplicates by id and by case-insensitive name.
 */
function dedupeCharacters(characters: Character[]): Character[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const unique: Character[] = [];

  for (const character of characters) {
    const nameKey = character.name.trim().toLowerCase();

    if (!nameKey || seenIds.has(character.id) || seenNames.has(nameKey)) {
      continue;
    }

    seenIds.add(character.id);
    seenNames.add(nameKey);
    unique.push(character);
  }

  return unique;
}

/**
 * Fetches a fresh, randomized character roster for a given topic from the
 * backend. A cache-busting query parameter and no-store request guarantee
 * that every new game performs new discovery.
 */
export async function fetchCharacters(
  topic: string,
  characterCount: number,
  options: CharacterDiscoverOptions = {}
): Promise<CharacterDiscoveryResult> {
  const data = await requestJson<{
    characters?: ApiCharacter[];
    meta?: ApiMeta;
  }>(
    `/discover-characters?fresh=${Date.now()}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic,
        characterCount,
        appearancePreference: options.appearancePreference,
        searchTitle: options.searchTitle,
        clientHistory: buildClientHistoryPayload(),
      }),
    },
    60000
  );

  if (!Array.isArray(data.characters)) {
    throw new Error("The server returned an invalid character list.");
  }

  const normalized = data.characters.map((raw, index) =>
    normalizeCharacter(raw, index, topic)
  );
  const characters = shuffle(dedupeCharacters(normalized));
  const requested =
    typeof data.meta?.requested === "number" &&
    Number.isFinite(data.meta.requested)
      ? data.meta.requested
      : characterCount;
  const meta = data.meta;

  if (
    meta &&
    typeof meta.universeKey === "string" &&
    typeof meta.historyId === "string"
  ) {
    rememberClientGame({
      universeKey: meta.universeKey,
      universe: typeof meta.universe === "string" ? meta.universe : topic,
      historyId: meta.historyId,
      characterIds: characters.map((character) => character.id),
      generatedAt:
        typeof meta.generatedAt === "string"
          ? meta.generatedAt
          : new Date().toISOString(),
    });
  }

  return {
    characters,
    requested,
    returned: characters.length,
    universe: typeof meta?.universe === "string" ? meta.universe : undefined,
    universeKey:
      typeof meta?.universeKey === "string" ? meta.universeKey : undefined,
    historyId: typeof meta?.historyId === "string" ? meta.historyId : undefined,
  };
}

/**
 * Records a completed battle in both the browser history mirror and the API
 * server so the next game in the same universe rotates away from this roster.
 * Completion history is non-visual and must never break the battle result UI,
 * so server sync errors are logged and ignored.
 */
export async function recordCompletedBattle(params: {
  characters: Array<{ id: string; universe?: string }>;
  gameId?: string;
  topic?: string;
}): Promise<void> {
  const completed = markClientGameCompleted({
    characterIds: params.characters.map((character) => character.id),
    gameId: params.gameId,
    topic: params.topic,
    universe: params.characters[0]?.universe,
  });

  if (!completed) return;

  try {
    await requestJson<{ recorded?: boolean }>(
      "/record-completed-game",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          universe: completed.universe,
          topic: completed.universe,
          lineupId: completed.lineupId,
          gameId: completed.gameId,
          characterIds: completed.characterIds,
        }),
      },
      15000
    );
  } catch (error) {
    console.warn(
      "Completed game history could not be synced with the server:",
      error
    );
  }
}

/**
 * Fetches a character image from the backend.
 */
export async function fetchCharacterImage(
  characterName: string,
  universe: string
): Promise<string> {
  const data = await requestJson<{ imageUrl?: string }>("/get-character-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ characterName, universe }),
  });

  return data.imageUrl || PLACEHOLDER_IMAGE;
}

/**
 * Runs the server-side battle simulation. Throws when the backend is
 * unreachable so the caller can fall back to the local simulation.
 */
export async function simulateBattleRemote(
  team1: BattleCharacter[],
  team2: BattleCharacter[]
): Promise<BattleOutcome> {
  const data = await requestJson<{
    result?: { winner?: string; explanation?: string };
  }>(
    "/simulate-battle",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ team1, team2 }),
    },
    15000
  );

  const winner = data.result?.winner;

  if (winner !== "team1" && winner !== "team2" && winner !== "tie") {
    throw new Error("The server returned an invalid battle result.");
  }

  return {
    winner,
    explanation:
      typeof data.result?.explanation === "string"
        ? data.result.explanation
        : "",
  };
}

function hashString(value: string): number {
  let hash = 2166136261;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return hash >>> 0;
}

function lineupStrength(names: string[]): number {
  return (
    names.reduce((total, name) => total + (hashString(name) % 101), 0) +
    names.length * 37
  );
}

/**
 * Deterministic offline battle simulation. The same lineups always
 * produce the same winner, and no numeric power values are displayed.
 */
export function simulateBattleLocal(
  team1Names: string[],
  team2Names: string[]
): BattleOutcome {
  if (team1Names.length === 0 && team2Names.length === 0) {
    return {
      winner: "tie",
      explanation: "Both teams are empty. No battle can take place.",
    };
  }

  if (team1Names.length === 0) {
    return {
      winner: "team2",
      explanation: "Team 2 wins by default because Team 1 has no characters.",
    };
  }

  if (team2Names.length === 0) {
    return {
      winner: "team1",
      explanation: "Team 1 wins by default because Team 2 has no characters.",
    };
  }

  const strength1 = lineupStrength(team1Names);
  const strength2 = lineupStrength(team2Names);

  let winner: BattleOutcome["winner"];

  if (strength1 > strength2) {
    winner = "team1";
  } else if (strength2 > strength1) {
    winner = "team2";
  } else if (team1Names.length !== team2Names.length) {
    winner = team1Names.length > team2Names.length ? "team1" : "team2";
  } else {
    winner = "tie";
  }

  const explanation =
    winner === "tie"
      ? "The two lineups cancel each other out in a dead-even clash."
      : `${
          winner === "team1" ? "Team 1" : "Team 2"
        } seizes the decisive opening and takes the clash.`;

  return { winner, explanation };
}
