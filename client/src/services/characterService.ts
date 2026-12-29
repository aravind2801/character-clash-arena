import type {
  AnimeCombatDetails,
  AnimeRole,
  BattleBreakdown,
  BattleEngine,
  BattleMode,
  BattleMvp,
  Character,
  CharacterCombat,
  PokemonCombatDetails,
} from "../types";
import {
  evaluatePokemonBattle,
  explainPokemonBattle,
  type PokemonBattleCharacter,
} from "./pokemonPeakBattle";
import {
  ROLES as ANIME_ROLES,
  evaluateAnimeBattle,
  explainAnimeBattle,
  type Character as AnimeCapCharacter,
} from "./animePeakBattle";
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
  combat?: {
    strength?: unknown;
    powers?: unknown;
    pokemon?: unknown;
    anime?: unknown;
  } | null;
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
  extract?: string;
  combat?: CharacterCombat | null;
}

export interface BattleOutcome {
  winner: "team1" | "team2" | "tie";
  explanation: string;
  mode: BattleMode;
  engine: BattleEngine;
  closeMatch: boolean;
  winChance: number;
  scoreShare: { team1: number; team2: number };
  mvp?: BattleMvp;
  breakdown?: {
    team1: BattleBreakdown;
    team2: BattleBreakdown;
  };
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

const FALLBACK_STRENGTH = 30;
const MAX_POWERS = 8;

function cleanStringList(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const values: string[] = [];

  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const value = entry.trim();
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    values.push(value);
    if (values.length >= max) break;
  }

  return values;
}

function normalizePokemonDetails(raw: unknown): PokemonCombatDetails | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  const bst = source.peakBaseStatTotal;
  if (typeof bst !== "number" || !Number.isFinite(bst) || bst <= 0) {
    return undefined;
  }

  const typeNames = cleanStringList(source.types, 8).map(
    (type) => type.charAt(0).toUpperCase() + type.slice(1).toLowerCase()
  );
  const abilities = cleanStringList(source.abilities, 8).map((ability) =>
    ability.toLowerCase()
  );

  return {
    ...(typeof source.peakFormName === "string" && source.peakFormName.trim()
      ? { peakFormName: source.peakFormName.trim() }
      : {}),
    peakBaseStatTotal: bst,
    types: typeNames,
    abilities,
    ...(typeof source.peakSpeed === "number" && Number.isFinite(source.peakSpeed)
      ? { peakSpeed: source.peakSpeed }
      : {}),
    ...(typeof source.peakOffense === "number" &&
    Number.isFinite(source.peakOffense)
      ? { peakOffense: source.peakOffense }
      : {}),
    ...(typeof source.isLegendary === "boolean"
      ? { isLegendary: source.isLegendary }
      : {}),
    ...(typeof source.isMythical === "boolean"
      ? { isMythical: source.isMythical }
      : {}),
  };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeAnimeDetails(
  raw: unknown
): AnimeCombatDetails | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  const peakTier = source.peakTier;
  const peakForm =
    typeof source.peakForm === "string" ? source.peakForm.trim() : "";
  const role =
    typeof source.role === "string" ? (source.role as AnimeRole) : null;

  if (
    typeof peakTier !== "number" ||
    !Number.isFinite(peakTier) ||
    peakTier < 1 ||
    peakTier > 10 ||
    !peakForm ||
    !role ||
    !ANIME_ROLES.includes(role)
  ) {
    return undefined;
  }

  const speedSource =
    typeof source.speedStat === "number" && Number.isFinite(source.speedStat)
      ? source.speedStat
      : 60;
  const iqSource =
    typeof source.iqStat === "number" && Number.isFinite(source.iqStat)
      ? source.iqStat
      : 60;
  const speedStat = clampNumber(Math.round(speedSource), 1, 100);
  const iqStat = clampNumber(Math.round(iqSource), 1, 100);
  const baseTier =
    typeof source.baseTier === "number" &&
    Number.isFinite(source.baseTier) &&
    source.baseTier >= 1 &&
    source.baseTier <= 10
      ? source.baseTier
      : Math.max(1, peakTier - 2);
  const baseSpeedStat =
    typeof source.baseSpeedStat === "number" &&
    Number.isFinite(source.baseSpeedStat)
      ? clampNumber(Math.round(source.baseSpeedStat), 1, 100)
      : speedStat;
  const baseIqStat =
    typeof source.baseIqStat === "number" &&
    Number.isFinite(source.baseIqStat)
      ? clampNumber(Math.round(source.baseIqStat), 1, 100)
      : iqStat;
  const shortForm =
    typeof source.shortForm === "string" && source.shortForm.trim()
      ? source.shortForm.trim()
      : peakForm.split(/[:(—–-]/)[0].trim() || peakForm;
  const baseForm =
    typeof source.baseForm === "string" && source.baseForm.trim()
      ? source.baseForm.trim()
      : `Base Form`;

  return {
    peakTier,
    peakForm,
    shortForm,
    baseForm,
    baseTier,
    role,
    elements: cleanStringList(source.elements, 8),
    styles: cleanStringList(source.styles, 8),
    signatureMove:
      typeof source.signatureMove === "string" && source.signatureMove.trim()
        ? source.signatureMove.trim()
        : "Signature Technique",
    speedStat,
    iqStat,
    baseSpeedStat,
    baseIqStat,
    ...(typeof source.universe === "string" && source.universe.trim()
      ? { universe: source.universe.trim() }
      : {}),
  };
}

function normalizeCombat(
  raw: ApiCharacter["combat"]
): CharacterCombat | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }

  const strength =
    typeof raw.strength === "number" &&
    Number.isFinite(raw.strength) &&
    raw.strength > 0
      ? raw.strength
      : FALLBACK_STRENGTH;

  const powers: string[] = [];
  if (Array.isArray(raw.powers)) {
    for (const power of raw.powers) {
      if (typeof power !== "string") continue;
      const clean = power.trim();
      if (!clean || powers.includes(clean)) continue;
      powers.push(clean);
      if (powers.length >= MAX_POWERS) break;
    }
  }

  const pokemon = normalizePokemonDetails(raw.pokemon);
  const anime = normalizeAnimeDetails(raw.anime);

  return {
    strength,
    powers,
    ...(pokemon ? { pokemon } : {}),
    ...(anime ? { anime } : {}),
  };
}

function normalizeCharacter(
  raw: ApiCharacter,
  index: number,
  topic: string
): Character {
  const name = raw.name || raw.title || `Character ${index + 1}`;
  const id = String(raw.id ?? raw.pageid ?? `${index}-${name}`);
  const combat = normalizeCombat(raw.combat);

  return {
    id,
    name,
    imageUrl: resolveDisplayImageUrl(raw.imageUrl || raw.thumbnail?.source),
    universe: raw.universe || topic,
    extract: raw.extract,
    ...(combat ? { combat } : {}),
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
function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : fallback;
}

function parseBreakdown(
  raw: unknown
): BattleOutcome["breakdown"] | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as { team1?: unknown; team2?: unknown };
  const parseTeam = (value: unknown): BattleBreakdown | null => {
    if (!value || typeof value !== "object") return null;
    const team = value as Record<string, unknown>;
    const rawPower = team.rawPower;
    const speed = team.speed;
    const iqStrategy = team.iqStrategy;
    const synergyBonus = team.synergyBonus;
    if (
      typeof rawPower !== "number" ||
      !Number.isFinite(rawPower) ||
      typeof speed !== "number" ||
      !Number.isFinite(speed) ||
      typeof iqStrategy !== "number" ||
      !Number.isFinite(iqStrategy) ||
      typeof synergyBonus !== "number" ||
      !Number.isFinite(synergyBonus)
    ) {
      return null;
    }
    return { rawPower, speed, iqStrategy, synergyBonus };
  };

  const team1 = parseTeam(source.team1);
  const team2 = parseTeam(source.team2);
  return team1 && team2 ? { team1, team2 } : undefined;
}

function parseMvp(raw: unknown): BattleMvp | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  if (
    typeof source.name !== "string" ||
    !source.name.trim() ||
    (source.team !== "team1" && source.team !== "team2") ||
    typeof source.peakForm !== "string"
  ) {
    return undefined;
  }
  return {
    name: source.name,
    team: source.team,
    peakForm: source.peakForm,
    ...(typeof source.signatureMove === "string" && source.signatureMove.trim()
      ? { signatureMove: source.signatureMove }
      : {}),
  };
}

function localShare(
  team1Score: number,
  team2Score: number
): { team1: number; team2: number } {
  const total = team1Score + team2Score;
  if (!(total > 0)) return { team1: 50, team2: 50 };
  const team1 = Math.round(((team1Score / total) * 100 + Number.EPSILON) * 100) / 100;
  return { team1, team2: Math.round((100 - team1 + Number.EPSILON) * 100) / 100 };
}

function localCloseMatch(left: number, right: number): boolean {
  const highest = Math.max(left, right);
  if (!(highest > 0)) return false;
  return Math.abs(left - right) / highest <= 0.05;
}

/**
 * Runs the server-side battle simulation. Throws when the backend is
 * unreachable so the caller can fall back to the local simulation.
 */
export async function simulateBattleRemote(
  team1: BattleCharacter[],
  team2: BattleCharacter[],
  mode: BattleMode = "peak"
): Promise<BattleOutcome> {
  const data = await requestJson<{
    result?: {
      winner?: string;
      explanation?: string;
      mode?: string;
      engine?: string;
      closeMatch?: boolean;
      winChance?: number;
      scoreShare?: { team1?: number; team2?: number };
      mvp?: unknown;
      breakdown?: unknown;
    };
  }>(
    "/simulate-battle",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ team1, team2, mode }),
    },
    15000
  );

  const result = data.result;
  const winner = result?.winner;

  if (winner !== "team1" && winner !== "team2" && winner !== "tie") {
    throw new Error("The server returned an invalid battle result.");
  }

  const parsedMode: BattleMode =
    result?.mode === "base"
      ? "base"
      : result?.mode === "peak"
        ? "peak"
        : mode;
  const engine: BattleEngine =
    result?.engine === "anime-peak" ||
    result?.engine === "pokemon-peak" ||
    result?.engine === "generic"
      ? result.engine
      : "generic";

  const shareTeam1 = finiteNumber(result?.scoreShare?.team1, 50);
  const shareTeam2 = finiteNumber(result?.scoreShare?.team2, 100 - shareTeam1);

  return {
    winner,
    explanation:
      typeof result?.explanation === "string" ? result.explanation : "",
    mode: parsedMode,
    engine,
    closeMatch: Boolean(result?.closeMatch),
    winChance: finiteNumber(result?.winChance, 50),
    scoreShare: { team1: shareTeam1, team2: shareTeam2 },
    ...(parseMvp(result?.mvp) ? { mvp: parseMvp(result?.mvp) } : {}),
    ...(parseBreakdown(result?.breakdown)
      ? { breakdown: parseBreakdown(result?.breakdown) }
      : {}),
  };
}

interface LocalTeamSummary {
  count: number;
  totalStrength: number;
  strongestStrength: number;
  powers: string[];
}

const SYNERGY_PER_UNIQUE_POWER = 3;
const MAX_SYNERGY_BONUS = 15;

function summarizeLocalTeam(team: BattleCharacter[]): LocalTeamSummary {
  const powerCounts = new Map<string, number>();
  let totalStrength = 0;
  let strongestStrength = 0;

  for (const member of team) {
    const combat = member.combat;
    const rawStrength = combat?.strength;
    const strength =
      typeof rawStrength === "number" &&
      Number.isFinite(rawStrength) &&
      rawStrength > 0
        ? Math.min(rawStrength, 500)
        : FALLBACK_STRENGTH;

    totalStrength += strength;
    strongestStrength = Math.max(strongestStrength, strength);

    const seen = new Set<string>();
    for (const power of combat?.powers ?? []) {
      if (typeof power !== "string") continue;
      const clean = power.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      powerCounts.set(clean, (powerCounts.get(clean) ?? 0) + 1);
      if (seen.size >= MAX_POWERS) break;
    }
  }

  const powers = [...powerCounts.entries()]
    .sort((left, right) => {
      if (right[1] !== left[1]) return right[1] - left[1];
      return left[0].localeCompare(right[0]);
    })
    .map(([power]) => power);

  return {
    count: team.length,
    totalStrength,
    strongestStrength,
    powers,
  };
}

function localTeamScore(summary: LocalTeamSummary): number {
  return (
    summary.totalStrength +
    Math.min(MAX_SYNERGY_BONUS, summary.powers.length * SYNERGY_PER_UNIQUE_POWER)
  );
}

function compareLocalTeams(
  left: LocalTeamSummary,
  right: LocalTeamSummary
): number {
  if (left.count === 0 && right.count === 0) return 0;
  if (left.count === 0) return -1;
  if (right.count === 0) return 1;

  const scoreDifference = localTeamScore(left) - localTeamScore(right);
  if (Math.abs(scoreDifference) > 1e-9) {
    return scoreDifference > 0 ? 1 : -1;
  }

  if (Math.abs(left.totalStrength - right.totalStrength) > 1e-9) {
    return left.totalStrength > right.totalStrength ? 1 : -1;
  }

  if (left.powers.length !== right.powers.length) {
    return left.powers.length > right.powers.length ? 1 : -1;
  }

  if (Math.abs(left.strongestStrength - right.strongestStrength) > 1e-9) {
    return left.strongestStrength > right.strongestStrength ? 1 : -1;
  }

  return 0;
}

function describeLocalStrength(summary: LocalTeamSummary): string {
  if (summary.strongestStrength >= 130) return "elite";
  if (summary.strongestStrength >= 95) return "rare-elite";
  if (summary.strongestStrength >= 70) return "very strong";
  if (summary.strongestStrength >= 50) return "strong";
  return "steady";
}

function describeLocalTeam(summary: LocalTeamSummary): string {
  if (summary.count === 0) return "no fighters";
  const fighterLabel = `${summary.count} fighter${summary.count === 1 ? "" : "s"}`;
  const peakLabel = `${describeLocalStrength(summary)} peak strength`;
  const powerLabel =
    summary.powers.length > 0
      ? `powers led by ${summary.powers.slice(0, 3).join(", ")}`
      : "relying on raw combat skill";
  return `${fighterLabel}, ${peakLabel}, ${powerLabel}`;
}

function toPokemonLocalTeam(
  team: BattleCharacter[]
): PokemonBattleCharacter[] | null {
  if (!Array.isArray(team) || team.length === 0) return null;

  const fighters: PokemonBattleCharacter[] = [];
  for (const character of team) {
    const pokemon = character.combat?.pokemon;
    if (
      !pokemon ||
      typeof pokemon.peakBaseStatTotal !== "number" ||
      !Number.isFinite(pokemon.peakBaseStatTotal) ||
      pokemon.peakBaseStatTotal <= 0 ||
      !Array.isArray(pokemon.types)
    ) {
      return null;
    }

    const name = character.name.trim() || "Unknown Fighter";
    fighters.push({
      name,
      peakForm: pokemon.peakFormName?.trim() || name,
      pokemon: {
        peakBaseStatTotal: pokemon.peakBaseStatTotal,
        types: pokemon.types,
        abilities: pokemon.abilities,
        peakSpeed: pokemon.peakSpeed,
        peakOffense: pokemon.peakOffense,
      },
    });
  }

  return fighters;
}

function toAnimeLocalTeam(
  team: BattleCharacter[]
): AnimeCapCharacter[] | null {
  if (!Array.isArray(team) || team.length === 0) return null;

  const fighters: AnimeCapCharacter[] = [];
  for (const character of team) {
    const anime = character.combat?.anime;
    if (
      !anime ||
      typeof anime.peakTier !== "number" ||
      !Number.isFinite(anime.peakTier) ||
      anime.peakTier < 1 ||
      anime.peakTier > 10 ||
      typeof anime.peakForm !== "string" ||
      !anime.peakForm.trim() ||
      !ANIME_ROLES.includes(anime.role)
    ) {
      return null;
    }

    fighters.push({
      name: character.name.trim() || "Unknown Fighter",
      peakForm: anime.peakForm.trim(),
      shortForm: anime.shortForm?.trim() || undefined,
      peakTier: anime.peakTier,
      role: anime.role,
      elements: Array.isArray(anime.elements) ? anime.elements : [],
      styles: Array.isArray(anime.styles) ? anime.styles : [],
      signatureMove: anime.signatureMove,
      speedStat: clampNumber(Math.round(anime.speedStat), 1, 100),
      iqStat: clampNumber(Math.round(anime.iqStat), 1, 100),
      baseForm: anime.baseForm,
      baseTier: anime.baseTier,
      baseSpeedStat: anime.baseSpeedStat,
      baseIqStat: anime.baseIqStat,
    });
  }

  return fighters;
}

/**
 * Deterministic offline battle simulation. Routes Pokémon and anime teams to
 * their canonical peak-form engines and keeps the generic strength/powers
 * formula for every other universe.
 */
export function simulateBattleLocal(
  team1: BattleCharacter[],
  team2: BattleCharacter[],
  mode: BattleMode = "peak"
): BattleOutcome {
  const safeTeam1 = Array.isArray(team1) ? team1 : [];
  const safeTeam2 = Array.isArray(team2) ? team2 : [];
  const summary1 = summarizeLocalTeam(safeTeam1);
  const summary2 = summarizeLocalTeam(safeTeam2);
  const baseFields = {
    mode,
    engine: "generic" as BattleEngine,
    closeMatch: false,
    winChance: 50,
    scoreShare: { team1: 50, team2: 50 },
  };

  if (summary1.count === 0 && summary2.count === 0) {
    return {
      winner: "tie",
      explanation: "Both teams are empty. No battle can take place.",
      ...baseFields,
    };
  }

  if (summary1.count === 0) {
    return {
      winner: "team2",
      explanation: "Team 2 wins by default because Team 1 has no characters.",
      ...baseFields,
      winChance: 90,
      scoreShare: { team1: 10, team2: 90 },
    };
  }

  if (summary2.count === 0) {
    return {
      winner: "team1",
      explanation: "Team 1 wins by default because Team 2 has no characters.",
      ...baseFields,
      winChance: 90,
      scoreShare: { team1: 90, team2: 10 },
    };
  }

  // 1. Pokémon peak-form engine.
  const pokemonTeam1 = toPokemonLocalTeam(safeTeam1);
  const pokemonTeam2 = toPokemonLocalTeam(safeTeam2);
  if (pokemonTeam1 && pokemonTeam2) {
    try {
      const evaluation = evaluatePokemonBattle(pokemonTeam1, pokemonTeam2);
      return {
        winner: evaluation.winner === "Team 1" ? "team1" : "team2",
        explanation: explainPokemonBattle(evaluation, {
          team1: pokemonTeam1.length,
          team2: pokemonTeam2.length,
        }),
        mode,
        engine: "pokemon-peak",
        closeMatch: localCloseMatch(
          evaluation.team1Score,
          evaluation.team2Score
        ),
        winChance: evaluation.winProbability,
        scoreShare: localShare(evaluation.team1Score, evaluation.team2Score),
        mvp: {
          name: evaluation.mvp.name,
          team: evaluation.mvp.team === "Team 1" ? "team1" : "team2",
          peakForm: evaluation.mvp.peakForm,
        },
      };
    } catch (error) {
      console.warn(
        "Peak Pokémon evaluation failed; using standard local simulation:",
        error
      );
    }
  }

  // 2. Anime peak-form engine.
  const animeTeam1 = toAnimeLocalTeam(safeTeam1);
  const animeTeam2 = toAnimeLocalTeam(safeTeam2);
  if (animeTeam1 && animeTeam2) {
    try {
      const evaluation = evaluateAnimeBattle(animeTeam1, animeTeam2, { mode });
      return {
        winner: evaluation.winner === "Team 1" ? "team1" : "team2",
        explanation: explainAnimeBattle(evaluation),
        mode: evaluation.mode,
        engine: "anime-peak",
        closeMatch: evaluation.closeMatch,
        winChance: evaluation.winProbability,
        scoreShare: {
          team1: evaluation.team1Share,
          team2: evaluation.team2Share,
        },
        mvp: {
          name: evaluation.mvp.name,
          team: evaluation.mvp.team === "Team 1" ? "team1" : "team2",
          peakForm: evaluation.mvp.peakForm,
          signatureMove: evaluation.mvp.signatureMove,
        },
        breakdown: evaluation.breakdown,
      };
    } catch (error) {
      console.warn(
        "Peak anime evaluation failed; using standard local simulation:",
        error
      );
    }
  }

  // 3. Generic strength/powers formula.
  const comparison = compareLocalTeams(summary1, summary2);
  const winner: BattleOutcome["winner"] =
    comparison > 0 ? "team1" : comparison < 0 ? "team2" : "tie";

  const score1 = localTeamScore(summary1);
  const score2 = localTeamScore(summary2);
  const share = localShare(score1, score2);
  const winnerShare = winner === "team1" ? share.team1 : share.team2;

  const explanation =
    winner === "tie"
      ? `The battle ends in a tie. Both lineups are dead even on strength and powers. Team 1 fields ${describeLocalTeam(
          summary1
        )}; Team 2 fields ${describeLocalTeam(summary2)}.`
      : winner === "team1"
        ? `Team 1 wins on strength and powers. Team 1 fields ${describeLocalTeam(
            summary1
          )}, while Team 2 counters with ${describeLocalTeam(summary2)}.`
        : `Team 2 wins on strength and powers. Team 2 fields ${describeLocalTeam(
            summary2
          )}, while Team 1 counters with ${describeLocalTeam(summary1)}.`;

  return {
    winner,
    explanation,
    mode,
    engine: "generic",
    closeMatch: localCloseMatch(score1, score2),
    winChance: winner === "tie" ? 50 : Math.min(99.9, Math.max(51, winnerShare)),
    scoreShare: share,
  };
}
