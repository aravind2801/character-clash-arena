import dotenv from "dotenv";
import { randomInt } from "node:crypto";

dotenv.config();

const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const ANILIST_ENDPOINT = "https://graphql.anilist.co";
const POKEAPI_BASE = "https://pokeapi.co/api/v2";
const POKEAPI_POOL_LIMIT = 1000;
const POKEAPI_ARTWORK_BASE =
  "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork";

const ANILIST_CHARACTER_PAGE_SIZE = 25;
const ANILIST_MAX_POOL = 75;
const ANILIST_MAX_PAGES = 3;

const REQUEST_HEADERS = {
  "User-Agent": "CharacterClashArena/1.0 (local game; contact: local)",
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 400;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const jsonCache = new Map<string, CacheEntry<unknown>>();
const thumbnailCache = new Map<string, CacheEntry<string>>();
const anilistCache = new Map<string, CacheEntry<unknown>>();

function readCache<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string
): T | undefined {
  const hit = cache.get(key);

  if (!hit) {
    return undefined;
  }

  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }

  return hit.value;
}

function writeCache<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  value: T
): void {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;

    if (oldest) {
      cache.delete(oldest);
    }
  }

  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

interface CharacterInfo {
  id: string;
  name: string;
  universe: string;
  extract: string;
  imageUrl: string;
  /**
   * Internal ranking hint used to keep a roster focused on notable characters.
   * It is removed before the roster is returned to the client.
   */
  sourcePopularity?: number;
}

interface SearchResult {
  pageid: number;
  title: string;
}

interface CategorySearchResult {
  title: string;
  ns: number;
}

interface CategoryMember {
  pageid: number;
  title: string;
  ns: number;
}

interface SearchResponse {
  query?: { search?: SearchResult[] };
}

interface CategorySearchResponse {
  query?: { search?: CategorySearchResult[] };
}

interface CategoryMembersResponse {
  query?: { categorymembers?: CategoryMember[] };
  continue?: { cmcontinue?: string };
}

interface PokemonListItem {
  name: string;
  url: string;
}

interface PokemonListResponse {
  count?: number;
  results?: PokemonListItem[];
}

interface PokemonSpecies {
  id?: number;
  name?: string;
  names?: Array<{ name?: string; language?: { name?: string } }>;
  flavor_text_entries?: Array<{
    flavor_text?: string;
    language?: { name?: string };
  }>;
}

interface PokemonCandidate {
  id: number;
  slug: string;
}

interface AniListCharacter {
  id?: number;
  favourites?: number;
  name?: { full?: string; userPreferred?: string };
  image?: { large?: string };
}

interface AniListCharacterEdge {
  role?: string | null;
  node?: AniListCharacter;
}

interface AniListMediaSummary {
  id?: number;
  title?: { romaji?: string; english?: string };
  synonyms?: string[];
  format?: string;
  popularity?: number;
}

interface AniListMedia {
  id?: number;
  title?: { romaji?: string; english?: string };
  characters?: {
    pageInfo?: { hasNextPage?: boolean };
    edges?: AniListCharacterEdge[];
    nodes?: AniListCharacter[];
  };
}

interface AniListEnvelope {
  errors?: Array<{ message?: string; status?: number }>;
}

interface AniListPageResponse extends AniListEnvelope {
  data?: { Page?: { media?: AniListMediaSummary[] } };
}

interface AniListMediaResponse extends AniListEnvelope {
  data?: { Media?: AniListMedia | null };
}

interface WikipediaPage {
  pageid?: number;
  title?: string;
  missing?: string;
  pageprops?: { wikibase_item?: string };
  thumbnail?: { source?: string };
  categories?: Array<{ title?: string; hidden?: string }>;
}

interface WikipediaPagesResponse {
  query?: {
    pages?: Record<string, WikipediaPage>;
    normalized?: Array<{ from?: string; to?: string; tofragment?: string }>;
    redirects?: Array<{ from?: string; to?: string; tofragment?: string }>;
  };
}

interface WikidataClaims {
  p31: string[];
  characters: string[];
  label?: string;
}

interface WikidataEntitiesResponse {
  entities?: Record<
    string,
    {
      labels?: { en?: { value?: string } };
      claims?: Record<
        string,
        Array<{ mainsnak?: { datavalue?: { value?: { id?: string } } } }>
      >;
    }
  >;
}

interface WikidataCharacterEntity {
  labels?: { en?: { value?: string } };
  sitelinks?: { enwiki?: { title?: string } };
}

interface WikidataCharactersResponse {
  entities?: Record<string, WikidataCharacterEntity>;
}

interface TopicCharacter {
  qid: string;
  label: string;
  enwikiTitle?: string;
}

interface Candidate {
  title: string;
  trusted: boolean;
}

const NON_CHARACTER_TITLE =
  /\b(list of|lists of|episodes?|season|series|video game|franchise|soundtrack|album|film|movie|redirects?|images?|templates?|userboxes?|featured topics?|chapters?|volumes?)\b|^fictional (universe|world|setting|location|country|organization|species|race|franchise|concept)\b/i;

// Duos and groups are not individual characters.
const NON_INDIVIDUAL_TITLE = /\b(and|&)\b/i;

const CHARACTER_CLASS_LABEL =
  /\bcharacter\b|\bfictional (human|person|deity|humanoid|individual|being|creature|animal|cat|dog|robot|alien|monster|dragon|superhero|supervillain|demon|vampire|witch|wizard|ghost|spirit|god|goddess|princess|prince|king|queen|warrior|ninja|pirate|samurai|mutant|android|cyborg|elf|dwarf|orc|mermaid|fairy|angel)\b/i;

const GENERIC_CHARACTER_NAMES =
  /^(narrator|announcer|narrator\/announcer|unknown|tba|n\/a|\?+|crowd|villager|soldier|extra)$/i;

const TOPIC_STOP_WORDS = new Set([
  "the",
  "and",
  "of",
  "a",
  "an",
  "characters",
  "character",
  "series",
  "franchise",
  "universe",
  "movie",
  "film",
  "films",
  "game",
  "games",
  "comic",
  "comics",
  "tv",
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

const WIKIMEDIA_URL =
  /^https?:\/\/(?:[a-z0-9-]+\.)?(?:wikipedia|wikidata)\.org\//i;

// Wikimedia APIs throttle bursty traffic aggressively. Serialise those calls
// and keep a small gap between them; a 429 also triggers a short global
// cooldown so parallel lookups do not keep hammering the same endpoint.
let wikimediaQueue: Promise<void> = Promise.resolve();
let wikimediaCooldownUntil = 0;

async function respectWikimediaRateLimit(url: string): Promise<void> {
  if (!WIKIMEDIA_URL.test(url)) {
    return;
  }

  const previous = wikimediaQueue;
  let release: () => void = () => {};

  wikimediaQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;

  try {
    const cooldown = wikimediaCooldownUntil - Date.now();

    if (cooldown > 0) {
      await sleep(cooldown);
    }

    await sleep(100);
  } finally {
    release();
  }
}

function noteWikimediaStatus(url: string, response: Response): void {
  if (WIKIMEDIA_URL.test(url) && response.status === 429) {
    wikimediaCooldownUntil = Math.max(
      wikimediaCooldownUntil,
      Date.now() + 2000
    );
  }
}

async function fetchJson<T>(url: string, attempt = 1): Promise<T> {
  if (attempt === 1) {
    const cached = readCache(jsonCache, url);

    if (cached !== undefined) {
      return cached as T;
    }
  }

  const isWikimedia = WIKIMEDIA_URL.test(url);
  let response: Response;

  await respectWikimediaRateLimit(url);

  try {
    response = await fetchWithTimeout(
      url,
      {
        headers: REQUEST_HEADERS,
      },
      isWikimedia ? 10000 : 15000
    );
  } catch (error) {
    if (attempt < 4) {
      await sleep(500 * 2 ** (attempt - 1) + randomInt(250));
      return fetchJson<T>(url, attempt + 1);
    }

    throw error;
  }

  noteWikimediaStatus(url, response);

  const maxAttempts = isWikimedia ? 3 : 4;

  if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts) {
    // Respect Retry-After when Wikipedia provides it; otherwise back off
    // exponentially with a small jitter. The total retry budget is capped so
    // a persistent rate limit becomes a fast, visible shortfall instead of a
    // request that approaches the client timeout.
    let delay = Math.min(500 * 2 ** (attempt - 1), 2000);
    const retryAfter = response.headers.get("retry-after");

    if (retryAfter) {
      const seconds = Number(retryAfter);
      const retryDate = Date.parse(retryAfter);

      if (Number.isFinite(seconds)) {
        delay = Math.max(delay, Math.min(seconds * 1000, 2000));
      } else if (!Number.isNaN(retryDate)) {
        delay = Math.max(delay, Math.min(retryDate - Date.now(), 2000));
      }
    }

    await sleep(delay + randomInt(250));
    return fetchJson<T>(url, attempt + 1);
  }

  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}: ${url}`);
  }

  const data = (await response.json()) as T;
  writeCache(jsonCache, url, data);

  return data;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await worker(items[index]);
      }
    }
  );

  await Promise.all(runners);
  return results;
}

/**
 * Bound each discovery source so a throttled upstream can never push the
 * overall request past the client timeout. The abandoned work is left to
 * settle on its own; the roster uses whatever has been verified so far.
 */
function withDeadline<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms
    );
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) {
      clearTimeout(timer);
    }
  });
}

/* --------------------------------------------------------------------- RNG */

/**
 * Fisher-Yates shuffle. Returns a new array and never mutates the input.
 */
function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [result[index], result[swapIndex]] = [
      result[swapIndex],
      result[index],
    ];
  }

  return result;
}

/**
 * Uniformly samples `count` unique items without replacement. The result is
 * shuffled again so the returned order is also random.
 */
function pickRandomUnique<T>(items: readonly T[], count: number): T[] {
  const target = Math.max(0, Math.min(count, items.length));

  if (target === 0) {
    return [];
  }

  if (target === items.length) {
    return shuffle(items);
  }

  const pool = [...items];
  const picked: T[] = [];

  for (let index = 0; index < target; index += 1) {
    const randomIndex = randomInt(pool.length);
    picked.push(pool[randomIndex]);
    pool[randomIndex] = pool[pool.length - 1];
    pool.pop();
  }

  return shuffle(picked);
}

/* ------------------------------------------------------------------ Names */

function normalizeTopic(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function normalizeTitle(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function significantTopicTokens(topic: string): string[] {
  return normalizeTitle(topic)
    .split(" ")
    .filter((token) => token.length >= 2 && !TOPIC_STOP_WORDS.has(token));
}

/**
 * Builds a stable comparison key for a character name. Names are stripped of
 * accents/punctuation, long-vowel romanisation endings are normalised, and the
 * remaining tokens are sorted so "Monkey D. Luffy" and "Luffy D. Monkey" match.
 */
function characterNameKey(value: string): string {
  return normalizeTitle(value)
    .split(" ")
    .filter(Boolean)
    .map((token) => token.replace(/(ou|uu|aa|ii|ee)$/, (match) => match[0]))
    .sort()
    .join(" ");
}

function cleanName(title: string): string {
  return title
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isPlausibleCharacterTitle(title: string, topic: string): boolean {
  if (!title) return false;
  if (NON_CHARACTER_TITLE.test(title)) return false;
  if (NON_INDIVIDUAL_TITLE.test(title)) return false;
  if (title.toLowerCase() === topic.trim().toLowerCase()) return false;

  return cleanName(title).length >= 2;
}

function isPlausibleCharacterName(name: string): boolean {
  const cleaned = cleanName(name);

  if (cleaned.length < 2) return false;
  if (GENERIC_CHARACTER_NAMES.test(cleaned)) return false;
  if (NON_CHARACTER_TITLE.test(cleaned)) return false;
  if (NON_INDIVIDUAL_TITLE.test(cleaned)) return false;

  return true;
}

/**
 * True when a Wikipedia page is categorised as a character page rather than
 * an organization, work, object, or list. Used to veto redirects such as
 * "Lucius Malfoy" -> "Death Eater" and "Scorpius Malfoy" -> the Cursed Child
 * play poster, while still allowing "Rubeus Hagrid" -> "Hagrid".
 */
function hasCharacterCategory(
  categories: Array<{ title?: string }> | undefined
): boolean {
  return (categories ?? []).some((category) => {
    const title = category.title?.trim() ?? "";

    return (
      /^category:.*\bcharacters$/i.test(title) &&
      !/\blists? of\b/i.test(title)
    );
  });
}

/**
 * Reject files that are obviously artwork or metadata rather than a character
 * portrait. Wikipedia occasionally returns constellation diagrams, logos, and
 * maps for pages that share a character's name.
 */
function isUsableThumbnailUrl(source: string | undefined): boolean {
  const value = source?.trim() ?? "";

  if (!/^https:\/\/(?:upload|thumb)\.wikimedia\.org\//i.test(value)) {
    return false;
  }

  return !/\.svg(?:\?|$)/i.test(value) &&
    !/(?:constellation|IAU|logo|coat[_ ]of[_ ]arms|disambiguation)/i.test(
      value
    );
}

/* ----------------------------------------------------------------- Pokémon */

/**
 * Matches Pokémon, Pokémon characters, Pokédex, PokéAPI and similar topics.
 * The accents are stripped so "Pokémon" and "Pokemon" behave identically.
 */
function isPokemonTopic(topic: string): boolean {
  const normalized = normalizeTopic(topic);

  return (
    normalized.includes("pokemon") ||
    normalized.includes("pokedex") ||
    normalized.includes("pokeapi")
  );
}

function parsePokemonId(url: string): number | null {
  const match = url.match(/\/(\d+)\/?$/);
  return match ? Number(match[1]) : null;
}

const SPECIAL_SLUG_NAMES: Record<string, string> = {
  "nidoran-f": "Nidoran♀",
  "nidoran-m": "Nidoran♂",
  "mr-mime": "Mr. Mime",
  "mime-jr": "Mime Jr.",
  farfetchd: "Farfetch'd",
  sirfetchd: "Sirfetch'd",
  "ho-oh": "Ho-Oh",
  "porygon-z": "Porygon-Z",
  "type-null": "Type: Null",
  "jangmo-o": "Jangmo-o",
  "hakamo-o": "Hakamo-o",
  "kommo-o": "Kommo-o",
  flabebe: "Flabébé",
  "wo-chien": "Wo-Chien",
  "chien-pao": "Chien-Pao",
  "ting-lu": "Ting-Lu",
  "chi-yu": "Chi-Yu",
};

function formatPokemonSlug(slug: string): string {
  const special = SPECIAL_SLUG_NAMES[slug];

  if (special) {
    return special;
  }

  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getEnglishPokemonName(
  species: PokemonSpecies | null,
  fallbackSlug: string
): string {
  const english = species?.names?.find(
    (entry) => entry.language?.name === "en"
  )?.name?.trim();

  return english || formatPokemonSlug(fallbackSlug);
}

function getPokemonFlavorText(species: PokemonSpecies | null): string {
  const entry = species?.flavor_text_entries?.find(
    (flavor) => flavor.language?.name === "en"
  );

  return (entry?.flavor_text ?? "")
    .replace(/[\n\f\r]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function getPokemonSpecies(
  id: number
): Promise<PokemonSpecies | null> {
  try {
    return await fetchJson<PokemonSpecies>(
      `${POKEAPI_BASE}/pokemon-species/${id}`
    );
  } catch (error) {
    console.warn(`PokéAPI species lookup failed for #${id}:`, error);
    return null;
  }
}

/**
 * Pokémon topics are resolved exclusively through PokéAPI. Trainers, anime
 * characters and organizations can never leak into the roster because only
 * species IDs from the official Pokémon list are used.
 */
async function discoverPokemon(
  requested: number
): Promise<CharacterInfo[]> {
  let list: PokemonListResponse;

  try {
    list = await fetchJson<PokemonListResponse>(
      `${POKEAPI_BASE}/pokemon?limit=${POKEAPI_POOL_LIMIT}`
    );
  } catch (error) {
    console.error("PokéAPI pool request failed:", error);
    throw new Error(
      "PokéAPI is unavailable right now. Please try the Pokémon topic again in a moment."
    );
  }

  const seenIds = new Set<number>();
  const pool: PokemonCandidate[] = [];

  for (const entry of list.results ?? []) {
    const id = parsePokemonId(entry.url);

    if (!id || seenIds.has(id)) {
      continue;
    }

    seenIds.add(id);
    pool.push({ id, slug: entry.name });
  }

  if (pool.length === 0) {
    throw new Error("PokéAPI returned an empty Pokémon pool.");
  }

  const selected = pickRandomUnique(pool, requested);

  const characters = await mapWithConcurrency(selected, 5, async (entry) => {
    const species = await getPokemonSpecies(entry.id);
    const imageId = species?.id ?? entry.id;

    return {
      id: `pokemon-${imageId}`,
      name: getEnglishPokemonName(species, entry.slug),
      universe: "Pokémon",
      extract: getPokemonFlavorText(species),
      imageUrl: `${POKEAPI_ARTWORK_BASE}/${imageId}.png`,
    } satisfies CharacterInfo;
  });

  // Guard against duplicates introduced by redirects or aliases.
  const unique = new Map<string, CharacterInfo>();

  for (const character of characters) {
    const key = characterNameKey(character.name);

    if (!unique.has(key)) {
      unique.set(key, character);
    }
  }

  return Array.from(unique.values());
}

/* ----------------------------------------------------------------- AniList */

/**
 * AniList stores character lists per anime/manga entry. The search endpoint is
 * ambiguous: "Demon Slayer" can return "Onigiri" because the latter has that
 * exact synonym. We therefore search a page of candidates, score their English
 * title, romaji title and synonyms, and only then fetch the character roster
 * for the best-matching work by its stable media id.
 */
const ANILIST_MEDIA_PAGE_QUERY = `
  query ($search: String, $type: MediaType) {
    Page(page: 1, perPage: 10) {
      media(
        search: $search
        type: $type
        sort: SEARCH_MATCH
        isAdult: false
      ) {
        id
        title { romaji english }
        synonyms
        format
        popularity
      }
    }
  }
`;

const ANILIST_MEDIA_CHARACTERS_QUERY = `
  query ($id: Int, $page: Int) {
    Media(id: $id) {
      id
      title { romaji english }
      characters(
        page: $page
        perPage: ${ANILIST_CHARACTER_PAGE_SIZE}
        sort: [FAVOURITES_DESC]
      ) {
        pageInfo { hasNextPage }
        edges {
          role
          node {
            id
            favourites
            name { full userPreferred }
            image { large }
          }
        }
      }
    }
  }
`;

const ANILIST_FORMAT_SCORE: Record<string, number> = {
  TV: 30,
  TV_SHORT: 0,
  MOVIE: 20,
  SPECIAL: 0,
  OVA: 5,
  ONA: 5,
  MANGA: 25,
  NOVEL: 5,
  ONE_SHOT: 0,
  MUSIC: -10,
};

/** Removes generic suffixes so "Naruto characters" still finds "Naruto". */
function toMediaSearchTerm(topic: string): string {
  const cleaned = topic
    .replace(/\s+(characters?|series|franchise|universe)$/i, "")
    .trim();

  return cleaned || topic.trim();
}

function titleMatchScore(
  target: string,
  targetTokens: string[],
  title: string,
  synonym: boolean
): number {
  let score = 0;

  if (title === target) {
    score = 100;
  } else if (title.startsWith(`${target} `)) {
    score = 82;
  } else if (target.startsWith(`${title} `) && title.length >= 4) {
    score = 72;
  } else {
    const titleTokens = new Set(title.split(" "));

    if (
      targetTokens.length > 0 &&
      targetTokens.every((token) => titleTokens.has(token))
    ) {
      score = 58;
    } else if (target.length >= 4 && title.includes(target)) {
      score = 45;
    }
  }

  // A synonym-only match is a weaker signal than the work's actual title.
  // Without this penalty, "Marvel" resolves to "Marvel Anime: Iron Man" (an
  // alias) instead of a work actually titled "Marvel Future Avengers".
  return score > 0 ? Math.max(0, score - (synonym ? 15 : 0)) : 0;
}

function anilistTitleScore(
  topic: string,
  media: AniListMediaSummary
): number {
  const target = normalizeTitle(toMediaSearchTerm(topic));

  if (target.length < 2) {
    return 0;
  }

  const targetTokens = target.split(" ").filter((token) => token.length > 1);
  const canonicalTitles = [media.title?.english, media.title?.romaji]
    .filter((title): title is string => Boolean(title?.trim()))
    .map(normalizeTitle)
    .filter(Boolean);
  const synonyms = (media.synonyms ?? [])
    .filter((title) => Boolean(title?.trim()))
    .map(normalizeTitle)
    .filter(Boolean);

  let score = 0;

  for (const title of canonicalTitles) {
    score = Math.max(
      score,
      titleMatchScore(target, targetTokens, title, false)
    );
  }

  for (const title of synonyms) {
    score = Math.max(
      score,
      titleMatchScore(target, targetTokens, title, true)
    );
  }

  return score;
}

function scoreAniListMedia(
  topic: string,
  media: AniListMediaSummary
): number {
  const titleScore = anilistTitleScore(topic, media);

  // Require at least a whole-token match. A loose substring match is not
  // enough to risk mixing an unrelated franchise into the roster.
  if (titleScore < 50) {
    return Number.NEGATIVE_INFINITY;
  }

  const popularity = Math.log10(Math.max(media.popularity ?? 0, 0) + 1) * 8;
  const formatScore = ANILIST_FORMAT_SCORE[media.format ?? ""] ?? 0;

  return titleScore + popularity + formatScore;
}

async function anilistRequest<T extends AniListEnvelope>(
  query: string,
  variables: Record<string, unknown>,
  attempt = 1
): Promise<T> {
  const cacheKey = `${query}\u0000${JSON.stringify(variables)}`;

  if (attempt === 1) {
    const cached = readCache(anilistCache, cacheKey);

    if (cached !== undefined) {
      return cached as T;
    }
  }

  let response: Response;

  try {
    response = await fetchWithTimeout(
      ANILIST_ENDPOINT,
      {
        method: "POST",
        headers: {
          ...REQUEST_HEADERS,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query, variables }),
      },
      15000
    );
  } catch (error) {
    if (attempt < 3) {
      await sleep(500 * attempt + randomInt(250));
      return anilistRequest<T>(query, variables, attempt + 1);
    }

    throw error;
  }

  if ((response.status === 429 || response.status >= 500) && attempt < 3) {
    const retryAfter = Number(response.headers.get("retry-after"));
    const delay =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 3000)
        : 1000 * attempt;

    await sleep(delay + randomInt(250));
    return anilistRequest<T>(query, variables, attempt + 1);
  }

  if (!response.ok) {
    throw new Error(
      `AniList request failed with status ${response.status}`
    );
  }

  const data = (await response.json()) as T;

  if (data.errors?.length) {
    throw new Error(
      `AniList error: ${data.errors
        .map((error) => error.message ?? "unknown error")
        .join("; ")}`
    );
  }

  writeCache(anilistCache, cacheKey, data);

  return data;
}

async function queryAniListPage(
  search: string,
  type: "ANIME" | "MANGA"
): Promise<AniListMediaSummary[]> {
  const data = await anilistRequest<AniListPageResponse>(
    ANILIST_MEDIA_PAGE_QUERY,
    { search, type }
  );

  return data.data?.Page?.media ?? [];
}

async function queryAniListCharacters(
  mediaId: number,
  page: number
): Promise<AniListMedia | null> {
  const data = await anilistRequest<AniListMediaResponse>(
    ANILIST_MEDIA_CHARACTERS_QUERY,
    { id: mediaId, page }
  );

  return data.data?.Media ?? null;
}

function addAniListCharacter(
  character: AniListCharacter | undefined,
  topic: string,
  seenNames: Set<string>,
  seenIds: Set<string>,
  pool: CharacterInfo[]
): void {
  if (!character) {
    return;
  }

  const name = (character.name?.userPreferred || character.name?.full || "")
    .replace(/\s+/g, " ")
    .trim();
  const key = characterNameKey(name);
  const id = character.id ? `anilist-${character.id}` : "";

  if (
    name.length < 2 ||
    !key ||
    GENERIC_CHARACTER_NAMES.test(name) ||
    seenNames.has(key) ||
    (id && seenIds.has(id))
  ) {
    return;
  }

  seenNames.add(key);

  if (id) {
    seenIds.add(id);
  }

  const imageUrl = character.image?.large?.trim() ?? "";
  const isPlaceholder = /\/default\.(?:jpg|png)$/i.test(imageUrl);

  pool.push({
    id: id || `anilist-name-${key.replace(/\s+/g, "-")}`,
    name,
    universe: topic,
    extract: "",
    imageUrl: isPlaceholder ? "" : imageUrl,
    sourcePopularity: character.favourites ?? 0,
  });
}

function collectAniListCharacters(
  media: AniListMedia,
  topic: string,
  seenNames: Set<string>,
  seenIds: Set<string>,
  pool: CharacterInfo[]
): void {
  const edges = media.characters?.edges ?? [];

  if (edges.length > 0) {
    for (const edge of edges) {
      // Background cameos regularly include real people (for example Stan Lee
      // in Marvel Future Avengers). Keep genuinely popular background
      // characters (Minato Namikaze is BACKGROUND in Naruto) while dropping
      // low-signal cameos and real-person walk-ons.
      const isBackground = (edge.role ?? "").toUpperCase() === "BACKGROUND";
      const favourites = edge.node?.favourites ?? 0;

      if (isBackground && favourites < 100) {
        continue;
      }

      addAniListCharacter(edge.node, topic, seenNames, seenIds, pool);
    }

    return;
  }

  // Fallback for any response that used the legacy nodes shape.
  for (const character of media.characters?.nodes ?? []) {
    addAniListCharacter(character, topic, seenNames, seenIds, pool);
  }
}

async function discoverFromAniList(
  topic: string,
  requested: number
): Promise<CharacterInfo[]> {
  const search = toMediaSearchTerm(topic);
  const pool: CharacterInfo[] = [];
  const seenNames = new Set<string>();
  const seenIds = new Set<string>();
  const searchedMedia = new Set<number>();
  const poolTarget = Math.min(
    Math.max(requested + 5, 15),
    ANILIST_MAX_POOL
  );

  for (const type of ["ANIME", "MANGA"] as const) {
    let candidates: AniListMediaSummary[];

    try {
      candidates = await queryAniListPage(search, type);
    } catch (error) {
      console.warn(`AniList ${type} search failed for "${search}":`, error);
      continue;
    }

    const ranked = candidates
      .map((media) => ({ media, score: scoreAniListMedia(topic, media) }))
      .filter(({ score }) => Number.isFinite(score))
      .sort((left, right) => right.score - left.score);

    // Fetch the best work first. If it is a short movie/series or a narrow
    // adaptation, merge the next-best distinct works until the pool is deep
    // enough. This is what turns a broad "Marvel" request into a pool of
    // Avengers rather than one obscure adaptation's side characters.
    for (const { media: candidate } of ranked.slice(0, 3)) {
      if (!candidate.id || searchedMedia.has(candidate.id)) {
        continue;
      }

      searchedMedia.add(candidate.id);

      let page = 1;
      let hasNextPage = true;

      while (
        hasNextPage &&
        page <= ANILIST_MAX_PAGES &&
        pool.length < poolTarget
      ) {
        let media: AniListMedia | null = null;

        try {
          media = await queryAniListCharacters(candidate.id, page);
        } catch (error) {
          console.warn(
            `AniList character page ${page} failed for "${search}":`,
            error
          );
          break;
        }

        if (!media) {
          break;
        }

        collectAniListCharacters(media, topic, seenNames, seenIds, pool);
        hasNextPage = Boolean(media.characters?.pageInfo?.hasNextPage);
        page += 1;
      }

      if (pool.length >= poolTarget) {
        break;
      }
    }

    if (pool.length >= poolTarget) {
      break;
    }
  }

  return pool;
}

/* ------------------------------------------- Wikidata topic characters (P674) */

/**
 * Many works list their characters on Wikidata through P674. This is a strong
 * topic check because the characters are attached directly to the requested
 * work, not to a fuzzy search result. It also gives us a useful fallback for
 * universes whose Wikipedia category contains only list pages.
 */
async function discoverFromWikidataCharacters(
  topic: string,
  requested: number
): Promise<CharacterInfo[]> {
  let searchResults: SearchResult[];

  try {
    searchResults = await searchWikipedia(topic, 8);
  } catch (error) {
    console.warn(`Wikidata topic search failed for "${topic}":`, error);
    return [];
  }

  const titles = searchResults
    .map((result) => result.title?.trim())
    .filter((title): title is string => Boolean(title))
    .slice(0, 8);

  if (titles.length === 0) {
    return [];
  }

  const pages = await fetchWikipediaPages(titles);
  const topicQids = Array.from(
    new Set(
      pages
        .filter(
          (page) =>
            page.pageprops?.wikibase_item &&
            page.title &&
            pageTitleMatchesTopic(page.title, topic)
        )
        .map((page) => page.pageprops?.wikibase_item as string)
    )
  );

  if (topicQids.length === 0) {
    return [];
  }

  const entities = await fetchWikidataEntities(topicQids);
  const characterQids = new Set<string>();

  for (const entity of entities.values()) {
    for (const qid of entity.characters) {
      characterQids.add(qid);
    }
  }

  if (characterQids.size === 0) {
    return [];
  }

  const candidateLimit = Math.min(Math.max(requested * 3, 24), 60);
  const sampledQids = shuffle(Array.from(characterQids)).slice(
    0,
    candidateLimit
  );
  const details = await fetchWikidataCharacterDetails(sampledQids);
  const thumbnails = await fetchWikipediaThumbnails(
    details
      .map((detail) => detail.enwikiTitle)
      .filter((title): title is string => Boolean(title))
  );

  const pool: CharacterInfo[] = [];
  const seenNames = new Set<string>();

  for (const detail of details) {
    const name = cleanName(detail.label);
    const key = characterNameKey(name);

    if (!key || !isPlausibleCharacterName(name) || seenNames.has(key)) {
      continue;
    }

    seenNames.add(key);
    pool.push({
      id: `wikidata-${detail.qid}`,
      name,
      universe: topic,
      extract: "",
      imageUrl: detail.enwikiTitle
        ? thumbnails.get(normalizeTitle(detail.enwikiTitle)) ?? ""
        : "",
    });
  }

  return pool;
}

async function fetchWikidataCharacterDetails(
  qids: string[]
): Promise<TopicCharacter[]> {
  const characters: TopicCharacter[] = [];

  for (let index = 0; index < qids.length; index += 50) {
    const batch = qids.slice(index, index + 50);
    const url = `${WIKIDATA_API}?action=wbgetentities&ids=${batch.join(
      "|"
    )}&props=labels%7Csitelinks&languages=en&sitefilter=enwiki&format=json&origin=*`;

    try {
      const data = await fetchJson<WikidataCharactersResponse>(url);

      for (const qid of batch) {
        const entity = data.entities?.[qid];
        const label = entity?.labels?.en?.value?.trim();

        if (!label) {
          continue;
        }

        characters.push({
          qid,
          label,
          enwikiTitle: entity?.sitelinks?.enwiki?.title?.trim(),
        });
      }
    } catch (error) {
      console.warn(
        `Wikidata character details failed for ${batch.length} items:`,
        error
      );
    }
  }

  return characters;
}

async function fetchWikipediaThumbnails(
  titles: string[]
): Promise<Map<string, string>> {
  const thumbnails = new Map<string, string>();
  const uniqueTitles = Array.from(
    new Set(titles.map((title) => title.trim()).filter(Boolean))
  );

  for (let index = 0; index < uniqueTitles.length; index += 25) {
    const batch = uniqueTitles.slice(index, index + 25);
    // pilicense=any is required for non-free character portraits (Harry
    // Potter, comics, film characters). The default "free" mode silently
    // drops almost all of them.
    const url = `${WIKIPEDIA_API}?action=query&prop=pageimages%7Ccategories&piprop=thumbnail&pithumbsize=400&pilicense=any&cllimit=max&clshow=!hidden&redirects=1&titles=${encodeURIComponent(
      batch.join("|")
    )}&format=json&origin=*`;

    try {
      const data = await fetchJson<WikipediaPagesResponse>(url);
      const batchThumbnails = new Map<string, string>();
      const requested = new Set(uniqueTitles.map(normalizeTitle));

      for (const page of Object.values(data.query?.pages ?? {})) {
        const source = page.thumbnail?.source?.trim();
        const title = page.title?.trim();

        if (
          !source ||
          !title ||
          NON_CHARACTER_TITLE.test(title) ||
          !isUsableThumbnailUrl(source)
        ) {
          continue;
        }

        const directCharacterPage = requested.has(normalizeTitle(title));

        if (directCharacterPage || hasCharacterCategory(page.categories)) {
          batchThumbnails.set(normalizeTitle(title), source);
        }
      }

      // Follow Wikipedia's normalisation and redirect mappings so a sitelink
      // title still finds the thumbnail of its canonical page. Redirects that
      // land on a list/film/object page are ignored: those images describe the
      // page, not the requested character (e.g. "Delphini Riddle" redirects to
      // the Cursed Child poster).
      for (let pass = 0; pass < 2; pass += 1) {
        for (const entry of [
          ...(data.query?.normalized ?? []),
          ...(data.query?.redirects ?? []),
        ]) {
          // A section redirect means the image belongs to the whole list or
          // group page, not to this individual character.
          if (entry.tofragment) {
            continue;
          }

          const from = entry.from ? normalizeTitle(entry.from) : "";
          const to = entry.to ? normalizeTitle(entry.to) : "";
          const source = to ? batchThumbnails.get(to) : undefined;

          if (from && source) {
            batchThumbnails.set(from, source);
          }
        }
      }

      for (const [title, source] of batchThumbnails) {
        thumbnails.set(title, source);
      }
    } catch (error) {
      console.warn("Wikipedia thumbnail lookup failed:", error);
    }
  }

  return thumbnails;
}

/* --------------------------------------------------------------- Wikipedia */

async function searchWikipedia(
  query: string,
  limit = 20
): Promise<SearchResult[]> {
  const url = `${WIKIPEDIA_API}?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=${Math.min(Math.max(limit, 1), 50)}&format=json&origin=*`;

  const data = await fetchJson<SearchResponse>(url);
  return data.query?.search ?? [];
}

function isTopicCharacterCategory(
  categoryTitle: string,
  topic: string
): boolean {
  const title = categoryTitle.replace(/^category:\s*/i, "").trim();

  if (!/\bcharacters?$/i.test(title)) {
    return false;
  }

  if (NON_CHARACTER_TITLE.test(title)) {
    return false;
  }

  const normalized = normalizeTitle(title);
  const words = new Set(normalized.split(" "));
  const topicTokens = significantTopicTokens(topic);

  return (
    topicTokens.length > 0 &&
    topicTokens.every((token) => words.has(token))
  );
}

function pageHasTopicCategory(
  page: WikipediaPage,
  topic: string
): boolean {
  return (page.categories ?? []).some((category) =>
    isTopicCharacterCategory(category.title ?? "", topic)
  );
}

function pageTitleMatchesTopic(title: string, topic: string): boolean {
  if (!title || NON_CHARACTER_TITLE.test(title)) {
    return false;
  }

  const target = normalizeTitle(toMediaSearchTerm(topic));
  const candidate = normalizeTitle(title);

  if (!target || !candidate) {
    return false;
  }

  if (candidate === target || candidate.startsWith(`${target} `)) {
    return true;
  }

  const candidateTokens = new Set(candidate.split(" "));
  const targetTokens = significantTopicTokens(topic);

  return (
    targetTokens.length > 0 &&
    targetTokens.every((token) => candidateTokens.has(token))
  );
}

async function findCharacterCategories(topic: string): Promise<string[]> {
  const categories: string[] = [];

  const addCategory = (title: string): void => {
    if (
      isTopicCharacterCategory(title, topic) &&
      !categories.includes(title)
    ) {
      categories.push(title);
    }
  };

  const categorySearchUrl = `${WIKIPEDIA_API}?action=query&list=search&srsearch=${encodeURIComponent(
    `${topic} characters`
  )}&srnamespace=14&srlimit=20&format=json&origin=*`;

  try {
    const data = await fetchJson<CategorySearchResponse>(
      categorySearchUrl
    );

    for (const entry of data.query?.search ?? []) {
      addCategory(entry.title);
    }
  } catch (error) {
    console.warn(`Category search failed for "${topic}":`, error);
  }

  for (const category of [
    `Category:${topic} characters`,
    `Category:${topic} Characters`,
  ]) {
    if (categories.includes(category)) {
      continue;
    }

    try {
      const members = await getCategoryMembers(category, 2);

      if (members.length > 0) {
        addCategory(category);
      }
    } catch {
      // Try the next candidate.
    }
  }

  return categories.slice(0, 3);
}

async function getCategoryMembers(
  category: string,
  limit = 50
): Promise<CategoryMember[]> {
  const members: CategoryMember[] = [];
  let continuation: string | undefined;

  do {
    const params = new URLSearchParams({
      action: "query",
      list: "categorymembers",
      cmtitle: category,
      cmlimit: String(Math.min(Math.max(limit, 1), 100)),
      cmtype: "page",
      format: "json",
      origin: "*",
    });

    if (continuation) {
      params.set("cmcontinue", continuation);
    }

    const data = await fetchJson<CategoryMembersResponse>(
      `${WIKIPEDIA_API}?${params.toString()}`
    );

    members.push(...(data.query?.categorymembers ?? []));
    continuation = data.continue?.cmcontinue;
  } while (continuation && members.length < limit);

  return members.slice(0, limit);
}

/**
 * Fetches Wikidata ids, lead images and categories for candidate titles in
 * batches. The category payload lets us verify that a search-derived candidate
 * belongs to a character category for the requested topic.
 */
async function fetchWikipediaPages(
  titles: string[]
): Promise<WikipediaPage[]> {
  const uniqueTitles = Array.from(
    new Set(titles.map((title) => title.trim()).filter(Boolean))
  );
  const pages: WikipediaPage[] = [];

  for (let index = 0; index < uniqueTitles.length; index += 25) {
    const batch = uniqueTitles.slice(index, index + 25);
    const url = `${WIKIPEDIA_API}?action=query&prop=pageprops%7Cpageimages%7Ccategories&ppprop=wikibase_item&piprop=thumbnail&pithumbsize=400&pilicense=any&pilimit=max&cllimit=100&redirects=1&titles=${encodeURIComponent(
      batch.join("|")
    )}&format=json&origin=*`;

    try {
      const data = await fetchJson<WikipediaPagesResponse>(url);
      pages.push(...Object.values(data.query?.pages ?? {}));
    } catch (error) {
      console.warn("Wikipedia metadata lookup failed:", error);
    }
  }

  return pages;
}

/**
 * Wikidata classes that directly represent fictional characters. Unknown
 * classes are additionally accepted when their English label says "fictional"
 * or "character". This keeps validation fail-closed without the slow SPARQL
 * subclass queries that previously made generic topics time out.
 */
const KNOWN_CHARACTER_CLASSES = new Set([
  "Q95074", // fictional character
  "Q15632617", // fictional human
  "Q87576284", // manga character
  "Q80447738", // anime character
  "Q3658341", // literary character
  "Q15773347", // film character
  "Q3375722", // theatrical character
  "Q1569167", // video game character
  "Q126398920", // anime film character
  "Q1114461", // comics character
  "Q15711870", // animated character
  "Q15773317", // television character
  "Q89050960", // fictional humanoid extraterrestrial
  "Q17624054", // fictional deity
  "Q14831768", // mutate (fictional character class in comics)
  "Q34315358", // fictional demon
]);

const classDecisionCache = new Map<string, boolean>();

async function fetchWikidataEntities(
  qids: string[]
): Promise<Map<string, WikidataClaims>> {
  const unique = Array.from(new Set(qids.filter(Boolean)));
  const result = new Map<string, WikidataClaims>();

  for (let index = 0; index < unique.length; index += 50) {
    const batch = unique.slice(index, index + 50);
    const url = `${WIKIDATA_API}?action=wbgetentities&ids=${batch.join(
      "|"
    )}&props=claims%7Clabels&languages=en&format=json&origin=*`;

    try {
      const data = await fetchJson<WikidataEntitiesResponse>(url);

      for (const [qid, entity] of Object.entries(data.entities ?? {})) {
        const valuesFor = (property: string) =>
          (entity.claims?.[property] ?? [])
            .map((claim) => claim.mainsnak?.datavalue?.value?.id)
            .filter((id): id is string => Boolean(id));

        result.set(qid, {
          p31: valuesFor("P31"),
          characters: valuesFor("P674"),
          label: entity.labels?.en?.value,
        });
      }
    } catch (error) {
      console.warn(
        `Wikidata lookup failed for ${batch.length} items:`,
        error
      );
    }
  }

  return result;
}

async function classifyCharacterClasses(
  classIds: string[]
): Promise<Map<string, boolean>> {
  const decisions = new Map<string, boolean>();
  const unknown: string[] = [];

  for (const id of classIds) {
    if (KNOWN_CHARACTER_CLASSES.has(id)) {
      decisions.set(id, true);
    } else if (classDecisionCache.has(id)) {
      decisions.set(id, classDecisionCache.get(id) as boolean);
    } else {
      unknown.push(id);
    }
  }

  if (unknown.length > 0) {
    const classes = await fetchWikidataEntities(unknown);

    for (const id of unknown) {
      const label = classes.get(id)?.label?.trim() ?? "";
      const isCharacter = CHARACTER_CLASS_LABEL.test(label);

      decisions.set(id, isCharacter);

      // Only cache a positive label match. A failed/empty lookup should be
      // retried on the next game instead of permanently rejecting a class.
      if (label) {
        classDecisionCache.set(id, isCharacter);
      }
    }
  }

  return decisions;
}

/**
 * Confirms via Wikidata that each item is an instance of a character class.
 * Series, films, games, franchises, organizations, story arcs and real people
 * all fail this check and are discarded.
 */
async function validateCharacterEntities(
  qids: string[]
): Promise<Set<string>> {
  const claims = await fetchWikidataEntities(qids);
  const classIds = new Set<string>();

  for (const entity of claims.values()) {
    for (const classId of entity.p31) {
      classIds.add(classId);
    }
  }

  const decisions = await classifyCharacterClasses(Array.from(classIds));
  const valid = new Set<string>();

  for (const [qid, entity] of claims) {
    if (entity.p31.some((classId) => decisions.get(classId) === true)) {
      valid.add(qid);
    }
  }

  return valid;
}

function addCandidateTitle(
  candidate: { title?: string },
  topic: string,
  candidates: Map<string, Candidate>,
  trusted: boolean
): void {
  const title = candidate.title?.trim();

  if (!title || !isPlausibleCharacterTitle(title, topic)) {
    return;
  }

  const key = normalizeTitle(cleanName(title));

  if (!key) {
    return;
  }

  const existing = candidates.get(key);

  if (existing) {
    if (trusted) {
      existing.trusted = true;
    }

    return;
  }

  candidates.set(key, { title, trusted });
}

/**
 * Generic fallback for topics AniList and Wikidata do not cover. Wikipedia
 * supplies candidate titles, but a candidate only becomes a game character
 * after (a) it belongs to a character category for this topic and (b) Wikidata
 * confirms it is an instance of a fictional-character class. Unvalidated
 * search results are never merged, which prevents unrelated characters from
 * other franchises leaking into the roster.
 */
async function discoverFromWikipedia(
  topic: string,
  requested: number
): Promise<CharacterInfo[]> {
  const candidates = new Map<string, Candidate>();
  const candidateLimit = Math.min(Math.max(requested * 3, 24), 80);

  const categories = await findCharacterCategories(topic);

  for (const category of categories) {
    try {
      const members = await getCategoryMembers(
        category,
        Math.min(candidateLimit * 3, 240)
      );

      // Shuffle so different members are inspected on every game.
      for (const member of shuffle(members)) {
        addCandidateTitle(member, topic, candidates, true);
      }
    } catch (error) {
      console.warn(`Category lookup failed for "${category}":`, error);
    }
  }

  if (candidates.size < candidateLimit) {
    const queries = [`${topic} characters`, `${topic} character`];

    for (const query of queries) {
      if (candidates.size >= candidateLimit) {
        break;
      }

      let results: SearchResult[] = [];

      try {
        results = await searchWikipedia(query, 50);
      } catch (error) {
        console.warn(`Wikipedia search failed for "${query}":`, error);
        continue;
      }

      for (const result of shuffle(results)) {
        addCandidateTitle(result, topic, candidates, false);
      }
    }
  }

  const selected = shuffle(Array.from(candidates.values())).slice(
    0,
    candidateLimit
  );

  if (selected.length === 0) {
    throw new Error(`No character candidates found for topic: ${topic}`);
  }

  const pages = await fetchWikipediaPages(
    selected.map((candidate) => candidate.title)
  );
  const trustedKeys = new Set(
    selected
      .filter((candidate) => candidate.trusted)
      .map((candidate) => normalizeTitle(cleanName(candidate.title)))
  );

  const eligible = pages.filter((page) => {
    const title = page.title?.trim();
    const qid = page.pageprops?.wikibase_item;

    if (page.missing !== undefined || !qid || !title) {
      return false;
    }

    if (!isPlausibleCharacterTitle(title, topic)) {
      return false;
    }

    const trusted = trustedKeys.has(normalizeTitle(cleanName(title)));

    return trusted || pageHasTopicCategory(page, topic);
  });

  const validQids = await validateCharacterEntities(
    eligible
      .map((page) => page.pageprops?.wikibase_item)
      .filter((qid): qid is string => Boolean(qid))
  );

  const pool: CharacterInfo[] = [];
  const seenNames = new Set<string>();
  const seenQids = new Set<string>();

  for (const page of eligible) {
    const qid = page.pageprops?.wikibase_item;
    const title = page.title?.trim();

    if (
      !qid ||
      !title ||
      !validQids.has(qid) ||
      seenQids.has(qid)
    ) {
      continue;
    }

    const name = cleanName(title);
    const key = characterNameKey(name);

    if (!key || seenNames.has(key)) {
      continue;
    }

    seenNames.add(key);
    seenQids.add(qid);
    pool.push({
      id: `wiki-${qid}`,
      name,
      universe: topic,
      extract: "",
      imageUrl: isUsableThumbnailUrl(page.thumbnail?.source)
        ? page.thumbnail?.source?.trim() ?? ""
        : "",
    });
  }

  if (pool.length === 0) {
    throw new Error(
      `No verified individual characters were found for "${topic}".`
    );
  }

  return pool;
}

function addCharactersToPool(
  characters: CharacterInfo[],
  pool: CharacterInfo[],
  seenNames: Set<string>,
  seenIds: Set<string>
): void {
  for (const character of characters) {
    const key = characterNameKey(character.name);

    if (!key || seenNames.has(key) || seenIds.has(character.id)) {
      continue;
    }

    seenNames.add(key);
    seenIds.add(character.id);
    pool.push(character);
  }
}

/**
 * Selects a randomized roster while preferring characters with meaningful
 * source-level popularity when there are enough of them. This keeps broad
 * franchises (Marvel, Naruto) from filling every slot with one-off side
 * characters, without turning the roster into a fixed "top N" list.
 */
function pickRoster(pool: CharacterInfo[], count: number): CharacterInfo[] {
  if (pool.length <= count) {
    return shuffle(pool);
  }

  const maxPopularity = Math.max(
    ...pool.map((character) => character.sourcePopularity ?? 0)
  );

  if (maxPopularity > 0) {
    const threshold = Math.max(1, maxPopularity * 0.01);
    const notable = pool.filter(
      (character) => (character.sourcePopularity ?? 0) >= threshold
    );

    if (notable.length >= count) {
      return pickRandomUnique(notable, count);
    }
  }

  return pickRandomUnique(pool, count);
}

/** Removes internal ranking hints before the roster leaves the server. */
function toPublicRoster(characters: CharacterInfo[]): CharacterInfo[] {
  return characters.map((character) => ({
    id: character.id,
    name: character.name,
    universe: character.universe,
    extract: character.extract,
    imageUrl: character.imageUrl,
  }));
}

/**
 * Discovers a fresh, randomized roster for a topic.
 *
 * Pokémon topics use PokéAPI exclusively. Anime/manga topics use AniList's
 * structured character lists, with a ranked multi-candidate media search so
 * ambiguous synonyms cannot hijack the roster. Other topics use characters
 * attached directly to the requested work on Wikidata, then fall back to
 * Wikipedia character categories with Wikidata entity validation. Every source
 * is deduplicated by source id and normalised name; every request performs a
 * new random selection.
 */
export async function discover(
  topic: string,
  characterCount: number
): Promise<CharacterInfo[]> {
  const requested = Math.max(
    1,
    Math.min(Math.trunc(characterCount) || 10, 30)
  );
  const trimmedTopic = topic.trim();

  if (!trimmedTopic) {
    throw new Error("Topic is required");
  }

  if (isPokemonTopic(trimmedTopic)) {
    return discoverPokemon(requested);
  }

  const pool: CharacterInfo[] = [];
  const seenNames = new Set<string>();
  const seenIds = new Set<string>();

  try {
    addCharactersToPool(
      await withDeadline(
        discoverFromAniList(trimmedTopic, requested),
        15000,
        "AniList discovery"
      ),
      pool,
      seenNames,
      seenIds
    );
  } catch (error) {
    console.warn(`AniList discovery failed for "${trimmedTopic}":`, error);
  }

  if (pool.length < requested) {
    try {
      addCharactersToPool(
        await withDeadline(
          discoverFromWikidataCharacters(trimmedTopic, requested),
          12000,
          "Wikidata discovery"
        ),
        pool,
        seenNames,
        seenIds
      );
    } catch (error) {
      console.warn(
        `Wikidata character discovery failed for "${trimmedTopic}":`,
        error
      );
    }
  }

  if (pool.length < requested) {
    try {
      addCharactersToPool(
        await withDeadline(
          discoverFromWikipedia(trimmedTopic, requested),
          15000,
          "Wikipedia discovery"
        ),
        pool,
        seenNames,
        seenIds
      );
    } catch (error) {
      console.warn(
        `Wikipedia fallback failed for "${trimmedTopic}":`,
        error
      );
    }
  }

  if (pool.length === 0) {
    throw new Error(
      `No verified individual characters were found for "${trimmedTopic}". Try a specific fictional universe.`
    );
  }

  return toPublicRoster(pickRoster(pool, requested));
}
