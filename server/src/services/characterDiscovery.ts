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

const FANDOM_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 CharacterClashArena/1.0",
  Accept: "application/json",
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 400;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const jsonCache = new Map<string, CacheEntry<unknown>>();
const thumbnailCache = new Map<string, CacheEntry<string>>();
const anilistCache = new Map<string, CacheEntry<CharacterInfo[]>>();
const wikipediaCache = new Map<string, CacheEntry<CharacterInfo[]>>();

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

interface AniListCharacter {
  id?: number;
  favourites?: number;
  name?: {
    first?: string;
    middle?: string;
    last?: string;
    full?: string;
    userPreferred?: string;
  };
  image?: { large?: string };
}

interface AniListCharacterEdge {
  role?: string | null;
  node?: AniListCharacter;
}

interface AniListMediaSummary {
  id?: number;
  title?: { romaji?: string; english?: string };
  format?: string;
  popularity?: number;
}

interface AniListMedia {
  id?: number;
  popularity?: number;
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

interface TopicConfig {
  /** Name shown in API metadata. */
  canonical: string;
  /** Title used for AniList and Wikipedia source searches. */
  sourceTitle: string;
  aliases: string[];
}

const TOPIC_CONFIGS: TopicConfig[] = [
  { canonical: "Ben 10", sourceTitle: "Ben 10", aliases: ["Ben Ten", "Ben10"] },
  {
    canonical: "Chhota Bheem",
    sourceTitle: "Chhota Bheem",
    aliases: ["Chota Bheem", "Chotta Bheem"],
  },
  {
    canonical: "Jackie Chan Adventures",
    sourceTitle: "Jackie Chan Adventures",
    aliases: ["Jackie Chan's Adventures", "Jackie Chan Adventures"],
  },
  { canonical: "Doraemon", sourceTitle: "Doraemon", aliases: [] },
  {
    canonical: "Shinchan",
    sourceTitle: "Crayon Shin-chan",
    aliases: ["Crayon Shin-chan", "Shin Chan", "Crayon Shinchan"],
  },
  { canonical: "Motu Patlu", sourceTitle: "Motu Patlu", aliases: [] },
  {
    canonical: "Ninja Hattori",
    sourceTitle: "Ninja Hattori-kun",
    aliases: ["Ninja Hattori-kun", "Hattori"],
  },
  { canonical: "Perman", sourceTitle: "Perman", aliases: ["Paa-man", "Paaman"] },
  {
    canonical: "Oggy and the Cockroaches",
    sourceTitle: "Oggy and the Cockroaches",
    aliases: ["Oggy", "Oggy and Cockroaches"],
  },
  {
    canonical: "Tom and Jerry",
    sourceTitle: "Tom and Jerry",
    aliases: ["Tom & Jerry", "Tom Jerry"],
  },
  { canonical: "Pokémon", sourceTitle: "Pokémon", aliases: ["Pokemon"] },
  {
    canonical: "Beyblade",
    sourceTitle: "Beyblade",
    aliases: ["Beyblade Burst", "Beyblade Metal Fusion"],
  },
  {
    canonical: "Power Rangers",
    sourceTitle: "Power Rangers",
    aliases: ["Mighty Morphin Power Rangers", "Power Rangers Dino Thunder",
      "Power Rangers Samurai", "Power Rangers Ninja Storm"],
  },
  {
    canonical: "SpongeBob SquarePants",
    sourceTitle: "SpongeBob SquarePants",
    aliases: ["SpongeBob", "Sponge Bob"],
  },
  {
    canonical: "The Amazing World of Gumball",
    sourceTitle: "The Amazing World of Gumball",
    aliases: [],
  },
  {
    canonical: "Teen Titans",
    sourceTitle: "Teen Titans",
    aliases: ["Teen Titans Go!", "Teen Titans"],
  },
  { canonical: "Dragon Ball", sourceTitle: "Dragon Ball", aliases: [] },
];

const TOPIC_LOOKUP = new Map<string, TopicConfig>();

for (const config of TOPIC_CONFIGS) {
  for (const name of [config.canonical, ...config.aliases]) {
    TOPIC_LOOKUP.set(normalizeTopic(name), config);
  }
}

/**
 * Resolves a user-entered topic (including aliases) to a canonical universe
 * and the title that external sources should search for.
 */
function resolveTopic(topic: string): { canonical: string; sourceTitle: string } {
  const normalized = normalizeTopic(topic);
  const config = TOPIC_LOOKUP.get(normalized);
  if (config) {
    return { canonical: config.canonical, sourceTitle: config.sourceTitle };
  }
  return { canonical: topic, sourceTitle: topic };
}

/* -----------------------------------------------------------------------
 * Fandom community-wiki character discovery
 * ----------------------------------------------------------------------- */

const FANDOM_URL = /^https?:\/\/[a-z0-9-]+\.fandom\.com\//i;

const FANDOM_WIKIS = new Map<string, {
  subdomain: string;
  categories: ReadonlyArray<string>;
}>();

for (const [topic, subdomain, categories] of [
  ["Ben 10", "ben10", ["Category:Main Characters", "Category:Characters"]],
  ["Chhota Bheem", "chhotabheem", ["Category:Characters"]],
  ["Jackie Chan Adventures", "jackiechanadventures", ["Category:Characters"]],
  ["Doraemon", "doraemon", ["Category:Characters"]],
  ["Shinchan", "shinchan", ["Category:Characters"]],
  ["Motu Patlu", "motupatlu", ["Category:Main characters", "Category:Characters"]],
  ["Ninja Hattori", "ninjahattori", ["Category:Characters"]],
  ["Perman", "perman", ["Category:Characters"]],
  ["Oggy and the Cockroaches", "oggyandthecockroaches",
    ["Category:Characters in Oggy and the Cockroaches",
      "Category:Characters"]],
  ["Tom and Jerry", "tomandjerry", ["Category:Characters"]],
  ["Beyblade", "beyblade", ["Category:Characters"]],
  ["Power Rangers", "powerrangers",
    ["Category:Ranger", "Category:PR Villains", "Category:PR Allies",
      "Category:Characters"]],
  ["SpongeBob SquarePants", "spongebob", ["Category:Main characters", "Category:Characters"]],
  ["The Amazing World of Gumball", "theamazingworldofgumball",
    ["Category:Main Characters", "Category:Characters"]],
  ["Teen Titans", "teentitans", ["Category:Characters"]],
  ["Dragon Ball", "dragonball", ["Category:Characters"]],
] as const) {
  FANDOM_WIKIS.set(normalizeTopic(topic), { subdomain, categories });
}

interface FandomPage {
  pageid?: number;
  ns?: number;
  title?: string;
  missing?: string;
  redirect?: string;
  length?: number;
  thumbnail?: { source?: string; width?: number; height?: number };
  original?: { source?: string; width?: number; height?: number };
  categories?: Array<{ title?: string } | undefined>;
}

interface FandomPagesResponse {
  query?: { pages?: Record<string, FandomPage> };
}

interface FandomQueryPageResponse {
  query?: {
    querypage?: {
      results?: Array<{ title?: string; value?: number; ns?: number }>;
    };
  };
  continue?: Record<string, string>;
}

function fandomCategoryName(title: string): string {
  return normalizeTitle(title.replace(/^category:/i, ""));
}

const FANDOM_NON_CHARACTER_CATEGORIES = new Set([
  "zords",
  "locations",
  "places",
  "organizations",
  "organisations",
  "companies",
  "episodes",
  "seasons",
  "movies",
  "films",
  "video games",
  "games",
  "comics",
  "books",
  "soundtracks",
  "albums",
  "songs",
  "weapons",
  "items",
  "objects",
  "vehicles",
  "real people",
  "real world",
  "cast",
  "crew",
  "staff",
  "production",
  "merchandise",
  "images",
  "galleries",
  "templates",
  "files",
  "lists",
  "disambiguations",
  "non-canon",
  "fanon",
  "species",
  "groups",
  "group",
  "teams",
  "team",
  "factions",
  "faction",
  "maintenance",
  "stubs",
  "article stubs",
  "actors",
  "actresses",
  "voice actors",
]);

const FANDOM_CHARACTER_CATEGORY =
  /\b(characters?|rangers?|heroes|hero|villains?|protagonists?|antagonists?|ninjas?|pirates?|saiyans?|aliens?|mutants?|deities|gods?|demons?|monsters?|creatures?|robots?|androids?)\b/i;

/**
 * Wikis name their non-character categories inconsistently: "Episodes",
 * "Episodes from season 2 (Oggy and the Cockroaches)", "Episode Galleries".
 * Matching the whole name misses most of them, so episodes, seasons, galleries,
 * images, and similar artefacts are rejected by pattern instead.
 */
const FANDOM_NON_CHARACTER_CATEGORY_PATTERN =
  /\b(episodes?|seasons?|serials?|galler(?:y|ies)|images?|videos?|screenshots?|title ?cards?|covers?|files?|templates?|stubs?|maintenance|hidden categories|site administration|soundtracks?|merchandise|transcripts?)\b/i;

function isNonCharacterFandomCategory(title: string): boolean {
  const name = fandomCategoryName(title);

  return (
    FANDOM_NON_CHARACTER_CATEGORIES.has(name) ||
    FANDOM_NON_CHARACTER_CATEGORY_PATTERN.test(name)
  );
}

function isCharacterFandomCategory(title: string): boolean {
  const name = fandomCategoryName(title);
  if (!name || isNonCharacterFandomCategory(title)) return false;
  return FANDOM_CHARACTER_CATEGORY.test(name);
}

// Generic one-off set-dressing names that appear on community wikis but are
// not individual characters a player would recognise.
const FANDOM_GENERIC_WORDS = new Set([
  "man", "men", "woman", "women", "boy", "boys", "girl", "girls", "kid", "kids",
  "baby", "babies", "doctor", "doctors", "nurse", "nurses", "teacher", "teachers",
  "policeman", "policemen", "police", "officer", "officers", "soldier", "soldiers",
  "guard", "guards", "waiter", "waitress", "chef", "cook", "driver", "farmer",
  "monk", "monks", "witch", "witches", "wizard", "wizards", "king", "queen",
  "prince", "princess", "santa", "claus", "cow", "cows", "dog", "dogs", "cat",
  "cats", "mouse", "mice", "kitten", "kittens", "puppy", "puppies", "hedgehog",
  "hedgehogs", "bird", "birds", "duck", "ducks", "pig", "pigs", "goat", "goats",
  "bear", "bears", "wolf", "wolves", "fish", "frog", "frogs", "rabbit", "rabbits",
  "horse", "horses", "pony", "ponies", "monkey", "monkeys", "alien", "aliens",
  "robot", "robots", "monster", "monsters", "demon", "demons", "dragon", "dragons",
  "dinosaur", "dinosaurs", "pterodactyl", "pterodactyls", "cockroach", "cockroaches",
]);

const FANDOM_GENERIC_MODIFIERS = new Set([
  "the", "a", "an", "el", "big", "little", "small", "old", "young", "baby",
  "giant", "mega", "super", "dinner",
]);

function isGenericFandomName(title: string): boolean {
  const tokens = normalizeTitle(cleanName(title)).split(" ").filter(Boolean);
  const meaningful = tokens.filter(
    (token) => !FANDOM_GENERIC_MODIFIERS.has(token)
  );

  if (!meaningful.length) {
    return true;
  }

  return meaningful.every((token) => FANDOM_GENERIC_WORDS.has(token));
}

function cleanName(title: string): string {
  return title
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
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

function normalizeTopic(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function fandomApiUrl(subdomain: string, params: Record<string, string>): string {
  return `https://${subdomain}.fandom.com/api.php?${new URLSearchParams({
    ...params,
    format: "json",
    origin: "*",
  }).toString()}`;
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: FANDOM_URL.test(url) ? FANDOM_HEADERS : REQUEST_HEADERS,
  });
  if (!response.ok) {
    const text = await response.text();
    console.warn(`Fandom API error ${response.status}: ${text.slice(0, 200)}`);
    return {} as T;
  }
  return response.json();
}

async function fetchFandomCategoryMembers(
  subdomain: string,
  category: string,
  limit = 500
): Promise<Map<string, string>> {
  const members = new Map<string, string>();
  let continuation: Record<string, string> | undefined;

  for (let page = 0; page < 3 && members.size < limit; page += 1) {
    const params: Record<string, string> = {
      action: "query",
      list: "categorymembers",
      cmtitle: category,
      cmlimit: "500",
      cmnamespace: "0",
    };

    if (continuation) {
      Object.assign(params, continuation);
    }

    try {
      const data = await fetchJson<{ query?: { categorymembers?: CategoryMember[] }; continue?: Record<string, string> }>(
        fandomApiUrl(subdomain, params)
      );

      for (const member of data.query?.categorymembers ?? []) {
        if (member.title && member.ns === 0) {
          members.set(normalizeTitle(member.title), member.title);
        }
      }

      continuation = data.continue;
      if (!continuation) break;
    } catch (error) {
      console.warn(
        `Fandom category lookup failed for ${subdomain}/${category}:`,
        error
      );
      break;
    }

    await new Promise((r) => setTimeout(r, 120));
  }

  return members;
}

async function fetchFandomMostLinked(
  subdomain: string,
  limit = 1000
): Promise<Map<string, number>> {
  const linked = new Map<string, number>();
  let continuation: Record<string, string> | undefined;

  for (let page = 0; page < 4 && linked.size < limit; page += 1) {
    const params: Record<string, string> = {
      action: "query",
      list: "querypage",
      qppage: "Mostlinked",
      qplimit: "500",
    };

    if (continuation) {
      Object.assign(params, continuation);
    }

    try {
      const data = await fetchJson<FandomQueryPageResponse>(
        fandomApiUrl(subdomain, params)
      );

      for (const entry of data.query?.querypage?.results ?? []) {
        if (entry.ns === 0 && entry.title) {
          linked.set(normalizeTitle(entry.title), entry.value ?? 0);
        }
      }

      continuation = data.continue;
      if (!continuation) break;
    } catch (error) {
      console.warn(`Fandom popularity lookup failed for ${subdomain}:`, error);
      break;
    }

    await new Promise((r) => setTimeout(r, 120));
  }

  return linked;
}

async function fetchFandomPages(
  subdomain: string,
  titles: string[]
): Promise<FandomPage[]> {
  const pages: FandomPage[] = [];

  for (let index = 0; index < titles.length; index += 20) {
    const batch = titles.slice(index, index + 20);

    try {
      const data = await fetchJson<FandomPagesResponse>(
        fandomApiUrl(subdomain, {
          action: "query",
          titles: batch.join("|"),
          prop: "info|pageimages|categories",
          piprop: "thumbnail|original|name",
          pithumbsize: "512",
          cllimit: "max",
          clshow: "!hidden",
        })
      );

      pages.push(...Object.values(data.query?.pages ?? {}));
    } catch (error) {
      console.warn(`Fandom page lookup failed for ${subdomain}:`, error);
    }

    await new Promise((r) => setTimeout(r, 120));
  }

  return pages;
}

function isFandomTitleCandidate(title: string): boolean {
  if (!title || title.includes("/")) return false;
  if (NON_CHARACTER_TITLE.test(title) || NON_INDIVIDUAL_TITLE.test(title)) {
    return false;
  }
  if (FANDOM_NON_CHARACTER_CATEGORIES.has(fandomCategoryName(title))) return false;
  if (FANDOM_GENERIC_WORDS.has(cleanName(title).toLowerCase())) return false;
  if (cleanName(title).length < 2) return false;
  return true;
}

// --- Cross-source name dedupe -----------------------------------------------

function namesReferToSameCharacter(left: string, right: string): boolean {
  const leftTokens = normalizeTitle(left).split(" ").filter(Boolean);
  const rightTokens = normalizeTitle(right).split(" ").filter(Boolean);

  if (!leftTokens.length || !rightTokens.length) {
    return false;
  }

  // Sources frequently shorten a character to a single given name while a
  // community wiki uses the full article title (Tom / Tom Cat, Jerry /
  // Jerry Mouse).  Treat an exact first-name match as the same character, but
  // only for simple two-word bare names – possessives such as "Oggy's grandmother"
  // are distinct relatives, not aliases.
  if (leftTokens.length === 1 || rightTokens.length === 1) {
    const single = leftTokens.length === 1 ? leftTokens[0] : rightTokens[0];
    const longer = leftTokens.length === 1 ? rightTokens : leftTokens;

    return longer.length === 2 && single.length >= 3 && longer[0] === single;
  }

  const leftLast = leftTokens[leftTokens.length - 1];
  const rightLast = rightTokens[rightTokens.length - 1];

  if (leftLast !== rightLast || leftLast.length < 2) {
    return false;
  }

  const leftFirst = leftTokens[0];
  const rightFirst = rightTokens[0];

  if (leftFirst.length < 3 || rightFirst.length < 3) {
    return false;
  }

  return (
    leftFirst.startsWith(rightFirst) || rightFirst.startsWith(leftFirst)
  );
}

function characterNameKey(value: string): string {
  return normalizeTitle(value)
    .split(" ")
    .filter(Boolean)
    .map((token) => token.replace(/(ou|uu|aa|ii|ee)$/, (match) => match[0]))
    .sort()
    .join(" ");
}

// --- Ranking helpers --------------------------------------------------------

function pickRandomUnique<T>(array: T[], count: number): T[] {
  const copy = [...array];
  const result: T[] = [];

  for (let i = 0; i < count && copy.length > 0; i += 1) {
    const idx = randomInt(0, copy.length);
    result.push(copy.splice(idx, 1)[0]);
  }

  return result;
}

function shuffle<T>(array: T[]): T[] {
  const copy = [...array];

  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

/* -----------------------------------------------------------------------
 * discover() – multi-source character discovery pipeline
 * ----------------------------------------------------------------------- */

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

/* --- PokéAPI types -------------------------------------------------------- */

interface EvolutionChainNode {
  species?: { name?: string; url?: string };
  evolves_to?: EvolutionChainNode[];
}

interface EvolutionChainResponse {
  id?: number;
  chain?: EvolutionChainNode;
}

interface EvolutionChainListResponse {
  results?: Array<{ url?: string }>;
}

interface PokemonTypeSlot {
  slot?: number;
  type?: { name?: string };
}

interface PokemonStatSlot {
  base_stat?: number;
}

interface PokemonApiResponse {
  id?: number;
  name?: string;
  types?: PokemonTypeSlot[];
  stats?: PokemonStatSlot[];
  sprites?: {
    other?: {
      "official-artwork"?: { front_default?: string | null };
    };
  };
}

interface PokemonSpeciesResponse {
  id?: number;
  name?: string;
  is_legendary?: boolean;
  is_mythical?: boolean;
  generation?: { name?: string };
  names?: Array<{ name?: string; language?: { name?: string } }>;
}

type PokemonTier = "average" | "strong" | "exceptional";

interface PokemonLeaf {
  name: string;
  id: number;
}

interface PokemonCandidate {
  speciesName: string;
  /** Evolution-chain id – used to guarantee one Pokémon per family. */
  familyKey: string;
  displayName: string;
  artworkUrl: string;
  types: string[];
  generation: string;
  baseStatTotal: number;
  isLegendary: boolean;
  isMythical: boolean;
  tier: PokemonTier;
}

const POKEAPI_POOL_MULTIPLIER = 4;
const POKEAPI_MIN_POOL = 24;
const POKEAPI_MAX_POOL = 64;
const POKEAPI_CHAIN_CONCURRENCY = 8;
const POKEAPI_ENRICH_CONCURRENCY = 6;

/**
 * Typed views over the shared unknown cache. PokéAPI species, chains, and
 * forms are static data, so caching them makes repeat games fast without ever
 * caching a generated roster.
 */
function readPokemonCache<T>(key: string): T | undefined {
  const hit = jsonCache.get(key);

  if (!hit) {
    return undefined;
  }

  if (hit.expiresAt <= Date.now()) {
    jsonCache.delete(key);
    return undefined;
  }

  return hit.value as T;
}

function writePokemonCache<T>(key: string, value: T): void {
  if (jsonCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = jsonCache.keys().next().value;

    if (oldest) {
      jsonCache.delete(oldest);
    }
  }

  jsonCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

/** Formats a PokéAPI slug ("mr-mime") into a safe fallback display name. */
function formatPokemonSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/**
 * Loads every evolution-chain id once. Chains are static data, so caching the
 * index keeps repeat games fast without caching any roster.
 */
async function getPokemonEvolutionChainIds(): Promise<number[]> {
  const cacheKey = "pokemon:evolution-chain-ids";
  const cached = readPokemonCache<number[]>(cacheKey);

  if (cached && cached.length > 0) {
    return cached;
  }

  const data = await fetchJson<EvolutionChainListResponse>(
    `${POKEAPI_BASE}/evolution-chain?limit=1000`
  );

  const ids = (data.results ?? [])
    .map((entry) => (entry.url ? parsePokemonId(entry.url) : null))
    .filter((id): id is number => id !== null);

  if (ids.length > 0) {
    writePokemonCache(cacheKey, ids);
  }

  return ids;
}

async function getPokemonEvolutionChain(
  chainId: number
): Promise<EvolutionChainNode | null> {
  const cacheKey = `pokemon:evolution-chain:${chainId}`;
  const cached = readPokemonCache<EvolutionChainNode>(cacheKey);

  if (cached) {
    return cached;
  }

  const data = await fetchJson<EvolutionChainResponse>(
    `${POKEAPI_BASE}/evolution-chain/${chainId}`
  );

  if (!data.chain) {
    return null;
  }

  writePokemonCache(cacheKey, data.chain);
  return data.chain;
}

/** Collects only the species that cannot evolve any further (final forms). */
function collectFinalEvolutions(
  node: EvolutionChainNode,
  out: PokemonLeaf[] = []
): PokemonLeaf[] {
  const name = node.species?.name;
  const url = node.species?.url;
  const children = node.evolves_to ?? [];

  if (children.length === 0) {
    const id = url ? parsePokemonId(url) : null;

    if (name && id !== null) {
      out.push({ name, id });
    }

    return out;
  }

  for (const child of children) {
    collectFinalEvolutions(child, out);
  }

  return out;
}

/** Runs async work with a bounded number of parallel workers. */
async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function run(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index]);
    }
  }

  const workers = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    () => run()
  );

  await Promise.all(workers);
  return results;
}

/**
 * Enriches a final-evolution species with real typing, base-stat total,
 * legendary/mythical flags, generation, and official artwork.
 */
async function buildPokemonCandidate(
  leaf: PokemonLeaf,
  familyKey: string
): Promise<PokemonCandidate | null> {
  const pokemonCacheKey = `pokemon:mon:${leaf.id}`;
  const speciesCacheKey = `pokemon:species:${leaf.id}`;

  let pokemon = readPokemonCache<PokemonApiResponse>(pokemonCacheKey);
  let species = readPokemonCache<PokemonSpeciesResponse>(speciesCacheKey);

  if (!pokemon || !species) {
    const [pokemonData, speciesData] = await Promise.all([
      pokemon
        ? Promise.resolve(pokemon)
        : fetchJson<PokemonApiResponse>(`${POKEAPI_BASE}/pokemon/${leaf.id}`),
      species
        ? Promise.resolve(species)
        : fetchJson<PokemonSpeciesResponse>(
            `${POKEAPI_BASE}/pokemon-species/${leaf.id}`
          ),
    ]);

    pokemon = pokemonData;
    species = speciesData;

    if (pokemon.id) {
      writePokemonCache(pokemonCacheKey, pokemon);
    }

    if (species.id) {
      writePokemonCache(speciesCacheKey, species);
    }
  }

  if (!pokemon.id || !species.id) {
    console.warn(`Skipping Pokémon "${leaf.name}" – incomplete PokéAPI data.`);
    return null;
  }

  const types = (pokemon.types ?? [])
    .slice()
    .sort((left, right) => (left.slot ?? 0) - (right.slot ?? 0))
    .map((slot) => slot.type?.name ?? "")
    .filter(Boolean);

  const baseStatTotal = (pokemon.stats ?? []).reduce(
    (total, stat) => total + (stat.base_stat ?? 0),
    0
  );

  const englishName = species.names?.find(
    (entry) => entry.language?.name === "en"
  )?.name;

  const displayName =
    englishName?.trim() || formatPokemonSlug(species.name ?? leaf.name);

  const artworkUrl =
    pokemon.sprites?.other?.["official-artwork"]?.front_default ||
    `${POKEAPI_ARTWORK_BASE}/${pokemon.id}.png`;

  const isLegendary = species.is_legendary === true;
  const isMythical = species.is_mythical === true;

  let tier: PokemonTier;

  if (isLegendary || isMythical || baseStatTotal >= 540) {
    tier = "exceptional";
  } else if (baseStatTotal >= 460) {
    tier = "strong";
  } else {
    tier = "average";
  }

  return {
    speciesName: species.name ?? leaf.name,
    familyKey,
    displayName,
    artworkUrl,
    types,
    generation: species.generation?.name ?? "unknown",
    baseStatTotal,
    isLegendary,
    isMythical,
    tier,
  };
}

/**
 * Picks candidates while preferring unused primary types and generations.
 * The input is already shuffled, and the result is shuffled again, so tier
 * grouping never leaks into the reveal order.
 */
function pickPokemonWithDiversity(
  candidates: PokemonCandidate[],
  count: number,
  usedTypes: Set<string>,
  usedGenerations: Set<string>
): PokemonCandidate[] {
  if (count <= 0) {
    return [];
  }

  const remaining = shuffle(candidates);
  const picked: PokemonCandidate[] = [];

  const take = (accept: (candidate: PokemonCandidate) => boolean) => {
    let index = 0;

    while (index < remaining.length && picked.length < count) {
      const candidate = remaining[index];

      if (!accept(candidate)) {
        index += 1;
        continue;
      }

      picked.push(candidate);
      remaining.splice(index, 1);

      const primaryType = candidate.types[0];

      if (primaryType) {
        usedTypes.add(primaryType);
      }

      usedGenerations.add(candidate.generation);
    }
  };

  // First pass: a new primary type and a new generation.
  take((candidate) => {
    const primaryType = candidate.types[0];
    return (
      !primaryType ||
      (!usedTypes.has(primaryType) &&
        !usedGenerations.has(candidate.generation))
    );
  });

  // Second pass: at least a new primary type.
  take((candidate) => {
    const primaryType = candidate.types[0];
    return !primaryType || !usedTypes.has(primaryType);
  });

  // Final pass: accept whatever is left.
  take(() => true);

  return shuffle(picked);
}

/**
 * Pokémon discovery exclusively through PokéAPI.
 *
 * Evolution chains are inspected so only final evolutions are considered, and
 * at most one Pokémon per evolutionary family is ever returned. Legendary and
 * mythical Pokémon are capped to a small share of the roster, while average,
 * strong, and exceptional Pokémon are mixed together.
 */
export async function discoverFromPokemon(
  sourceTopic: string,
  requested: number
): Promise<CharacterInfo[]> {
  const requestedClamped = Math.max(
    1,
    Math.min(Math.trunc(requested) || 10, 30)
  );

  const chainIds = await getPokemonEvolutionChainIds();

  if (chainIds.length === 0) {
    throw new Error("PokéAPI evolution data is unavailable right now.");
  }

  const poolTarget = Math.min(
    POKEAPI_MAX_POOL,
    Math.max(requestedClamped * POKEAPI_POOL_MULTIPLIER, POKEAPI_MIN_POOL)
  );

  const shuffledChainIds = shuffle(chainIds);
  const candidates: PokemonCandidate[] = [];
  const seenFamilies = new Set<string>();

  for (
    let cursor = 0;
    cursor < shuffledChainIds.length && candidates.length < poolTarget;
    cursor += POKEAPI_CHAIN_CONCURRENCY
  ) {
    const batch = shuffledChainIds.slice(
      cursor,
      cursor + POKEAPI_CHAIN_CONCURRENCY
    );

    const chains = await runWithConcurrency(
      batch,
      POKEAPI_CHAIN_CONCURRENCY,
      async (chainId) => {
        try {
          return { chainId, chain: await getPokemonEvolutionChain(chainId) };
        } catch (error) {
          console.warn(`PokéAPI evolution chain ${chainId} failed:`, error);
          return { chainId, chain: null };
        }
      }
    );

    const leaves: Array<{ leaf: PokemonLeaf; familyKey: string }> = [];

    for (const { chainId, chain } of chains) {
      if (!chain) {
        continue;
      }

      const familyKey = String(chainId);

      if (seenFamilies.has(familyKey)) {
        continue;
      }

      const finalEvolutions = collectFinalEvolutions(chain);

      if (finalEvolutions.length === 0) {
        continue;
      }

      seenFamilies.add(familyKey);

      // One final evolution per family guarantees that no game can contain
      // two Pokémon from the same evolutionary family.
      leaves.push({
        leaf: finalEvolutions[randomInt(0, finalEvolutions.length)],
        familyKey,
      });
    }

    const enriched = await runWithConcurrency(
      leaves,
      POKEAPI_ENRICH_CONCURRENCY,
      async ({ leaf, familyKey }) => {
        try {
          return await buildPokemonCandidate(leaf, familyKey);
        } catch (error) {
          console.warn(`PokéAPI lookup for "${leaf.name}" failed:`, error);
          return null;
        }
      }
    );

    for (const candidate of enriched) {
      if (candidate) {
        candidates.push(candidate);
      }
    }
  }

  if (candidates.length === 0) {
    throw new Error("PokéAPI returned no usable Pokémon right now.");
  }

  const usedTypes = new Set<string>();
  const usedGenerations = new Set<string>();
  const selected: PokemonCandidate[] = [];
  const selectedFamilies = new Set<string>();

  const remember = (picks: PokemonCandidate[]) => {
    for (const candidate of picks) {
      selected.push(candidate);
      selectedFamilies.add(candidate.familyKey);
    }
  };

  // Legendary and mythical Pokémon stay a small, capped share of the roster
  // and only appear occasionally rather than in every single game.
  const legendaryPool = candidates.filter(
    (candidate) => candidate.isLegendary || candidate.isMythical
  );
  const desiredLegendary = Math.max(1, Math.round(requestedClamped * 0.15));
  const legendaryCap = Math.min(
    3,
    legendaryPool.length,
    Math.floor(requestedClamped / 3)
  );
  const legendaryTarget =
    legendaryCap > 0
      ? randomInt(0, Math.min(legendaryCap, desiredLegendary) + 1)
      : 0;

  remember(
    pickPokemonWithDiversity(
      legendaryPool,
      legendaryTarget,
      usedTypes,
      usedGenerations
    )
  );

  const regularPool = candidates.filter(
    (candidate) =>
      !candidate.isLegendary &&
      !candidate.isMythical &&
      !selectedFamilies.has(candidate.familyKey)
  );

  const remainingCount = requestedClamped - selected.length;
  let averageTarget = Math.round(remainingCount * 0.45);
  let strongTarget = Math.round(remainingCount * 0.35);
  let exceptionalTarget =
    remainingCount - averageTarget - strongTarget;

  // Guarantee at least one average and one strong Pokémon when the roster is
  // large enough and the data allows it.
  if (remainingCount >= 3) {
    averageTarget = Math.max(1, averageTarget);
    strongTarget = Math.max(1, strongTarget);
    exceptionalTarget = Math.max(
      0,
      remainingCount - averageTarget - strongTarget
    );
  }

  const averagePool = regularPool.filter(
    (candidate) => candidate.tier === "average"
  );
  const strongPool = regularPool.filter(
    (candidate) => candidate.tier === "strong"
  );
  const exceptionalPool = regularPool.filter(
    (candidate) => candidate.tier === "exceptional"
  );

  remember(
    pickPokemonWithDiversity(
      averagePool,
      averageTarget,
      usedTypes,
      usedGenerations
    )
  );
  remember(
    pickPokemonWithDiversity(
      strongPool,
      strongTarget,
      usedTypes,
      usedGenerations
    )
  );
  remember(
    pickPokemonWithDiversity(
      exceptionalPool,
      exceptionalTarget,
      usedTypes,
      usedGenerations
    )
  );

  // Fill any shortfall from the remaining pool so the requested count is met
  // whenever enough valid Pokémon were discovered. Legendary and mythical
  // Pokémon are excluded here so they can never exceed the small capped share.
  if (selected.length < requestedClamped) {
    const leftovers = candidates.filter(
      (candidate) =>
        !candidate.isLegendary &&
        !candidate.isMythical &&
        !selectedFamilies.has(candidate.familyKey)
    );

    remember(
      pickPokemonWithDiversity(
        leftovers,
        requestedClamped - selected.length,
        usedTypes,
        usedGenerations
      )
    );
  }

  if (selected.length < requestedClamped) {
    console.warn(
      `Pokémon discovery returned ${selected.length} of ${requestedClamped} ` +
        `requested characters because the verified pool was too small.`
    );
  }

  // Selection order is randomised separately from the client's reveal order.
  return shuffle(selected)
    .slice(0, requestedClamped)
    .map((candidate) => ({
      id: `pokemon-${candidate.speciesName}`,
      name: candidate.displayName,
      universe: sourceTopic,
      extract: "",
      imageUrl: candidate.artworkUrl,
    }));
}

/* -----------------------------------------------------------------------
 * AniList discovery – anime and manga character rosters
 * ----------------------------------------------------------------------- */

const ANILIST_DEFAULT_IMAGE =
  /\/default[-_]?(?:avatar|image)|placeholder|no[-_]?image/i;

const ANILIST_CHARACTER_QUERY = `
  query ($search: String, $perPage: Int, $type: MediaType) {
    Page(page: 1, perPage: $perPage) {
      media(search: $search, type: $type, sort: SEARCH_MATCH) {
        id
        popularity
        title {
          romaji
          english
        }
        characters(sort: [ROLE, RELEVANCE], perPage: 25) {
          edges {
            role
            node {
              id
              favourites
              name {
                first
                middle
                last
                full
                userPreferred
              }
              image {
                large
              }
            }
          }
        }
      }
    }
  }
`;

function anilistDisplayName(name: AniListCharacter["name"]): string {
  if (!name) {
    return "";
  }

  const composed = [name.first, name.middle, name.last]
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(" ");

  return (composed || name.full?.trim() || name.userPreferred?.trim() || "")
    .replace(/\s+/g, " ")
    .trim();
}

async function anilistGraphql<T>(
  query: string,
  variables: Record<string, unknown>
): Promise<T | null> {
  const response = await fetch(ANILIST_ENDPOINT, {
    method: "POST",
    headers: {
      ...REQUEST_HEADERS,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    console.warn(`AniList API error ${response.status}`);
    return null;
  }

  const payload = (await response.json()) as {
    data?: T;
    errors?: Array<{ message?: string }>;
  };

  if (payload.errors?.length) {
    console.warn(
      "AniList GraphQL error:",
      payload.errors.map((error) => error.message).join("; ")
    );
  }

  return payload.data ?? null;
}

const ANILIST_LEADING_ARTICLES = new Set(["the", "a", "an"]);

/**
 * Scores how well a media title answers the requested topic.
 *
 * 0 – the topic names the franchise: the title is the topic, starts with it
 *     (optionally after a leading article like "The"), or the topic is a more
 *     specific form of the title.
 * 1 – the topic only appears somewhere inside a longer, different title
 *     ("Fushigi na Melmo" for "Melmo").  Safe only when nothing scored 0,
 *     otherwise a Pokémon movie whose subtitle ends in "Marvel" would be
 *     served as a Marvel anime.
 * 2 – no match.
 */
function anilistTitleMatchTier(
  searchTitle: string,
  media: AniListMedia
): number {
  const target = normalizeTitle(searchTitle);

  if (!target) {
    return 2;
  }

  const targetTokens = target.split(" ");
  let best = 2;

  for (const rawTitle of [media.title?.english, media.title?.romaji]) {
    const title = normalizeTitle(rawTitle ?? "");

    if (!title) {
      continue;
    }

    if (title === target) {
      return 0;
    }

    let titleTokens = title.split(" ");

    while (
      titleTokens.length > targetTokens.length &&
      ANILIST_LEADING_ARTICLES.has(titleTokens[0])
    ) {
      titleTokens = titleTokens.slice(1);
    }

    const normalizedTitle = titleTokens.join(" ");

    if (
      normalizedTitle === target ||
      normalizedTitle.startsWith(`${target} `) ||
      target.startsWith(`${normalizedTitle} `)
    ) {
      return 0;
    }

    if (` ${title} `.includes(` ${target} `)) {
      best = Math.min(best, 1);
    }
  }

  return best;
}

function collectAniListCharacters(
  mediaList: AniListMedia[],
  universe: string,
  searchTitle: string,
  limit: number,
  tier: number
): CharacterInfo[] {
  const matching = mediaList
    .filter((media) => media.characters?.edges?.length)
    .filter((media) => anilistTitleMatchTier(searchTitle, media) === tier)
    .sort((left, right) => (right.popularity ?? 0) - (left.popularity ?? 0));

  const characters: CharacterInfo[] = [];
  const seen = new Set<number>();

  for (const media of matching) {
    for (const edge of media.characters?.edges ?? []) {
      const node = edge.node;

      if (!node?.id || (edge.role ?? "").toUpperCase() === "BACKGROUND") {
        continue;
      }

      if (seen.has(node.id)) {
        continue;
      }

      const name = anilistDisplayName(node.name);
      const imageUrl = node.image?.large?.trim() ?? "";

      if (
        !name ||
        GENERIC_CHARACTER_NAMES.test(name) ||
        !/^https:\/\//i.test(imageUrl) ||
        ANILIST_DEFAULT_IMAGE.test(imageUrl)
      ) {
        continue;
      }

      seen.add(node.id);
      characters.push({
        id: `anilist-${node.id}`,
        name,
        universe,
        extract: "",
        imageUrl,
        sourcePopularity: node.favourites ?? media.popularity ?? 0,
      });

      if (characters.length >= limit) {
        return characters;
      }
    }
  }

  return characters;
}

function mergeCharacterLists(
  base: CharacterInfo[],
  extra: CharacterInfo[]
): CharacterInfo[] {
  const merged = [...base];
  const seenIds = new Set(merged.map((character) => character.id));

  for (const character of extra) {
    if (seenIds.has(character.id)) {
      continue;
    }

    seenIds.add(character.id);
    merged.push(character);
  }

  return merged;
}

/**
 * AniList discovery – searches anime and manga titles by name and returns the
 * main and supporting cast of the best-matching series.  This covers any anime
 * or manga topic, including ones with no community wiki configured.
 */
export async function discoverFromAniList(
  topic: string,
  requested: number,
  searchTitle: string = topic
): Promise<CharacterInfo[]> {
  const requestedClamped = Math.max(1, Math.min(requested, 30));
  const search = searchTitle.trim() || topic.trim();
  const cacheKey = `anilist:${normalizeTopic(search)}:${requestedClamped}`;
  const cached = readCache<CharacterInfo[]>(anilistCache, cacheKey);

  if (cached) {
    return cached;
  }

  const limit = Math.min(
    ANILIST_MAX_POOL,
    Math.max(ANILIST_CHARACTER_PAGE_SIZE * 2, requestedClamped * 4)
  );

  let pool: CharacterInfo[] = [];

  const collectByTier = async (tier: number): Promise<CharacterInfo[]> => {
    let collected: CharacterInfo[] = [];

    for (const type of ["ANIME", "MANGA"] as const) {
      const data = await anilistGraphql<{
        Page?: { media?: AniListMedia[] };
      }>(ANILIST_CHARACTER_QUERY, {
        search,
        perPage: 8,
        type,
      });

      collected = mergeCharacterLists(
        collected,
        collectAniListCharacters(
          data?.Page?.media ?? [],
          topic,
          search,
          limit,
          tier
        )
      );

      if (collected.length >= limit) {
        break;
      }
    }

    return collected;
  };

  // Prefer titles that actually name the franchise.  Only when none exists do
  // we accept the topic appearing inside a longer title, so a movie subtitle
  // ending in "Marvel" cannot drag an unrelated cast into a Marvel roster.
  pool = await collectByTier(0);

  if (!pool.length) {
    pool = await collectByTier(1);
  }

  writeCache(anilistCache, cacheKey, pool);
  return pool;
}

/* -----------------------------------------------------------------------
 * Wikipedia discovery – article categories, validated by page text
 * ----------------------------------------------------------------------- */

const WIKIPEDIA_USER_AGENT =
  "CharacterClashArena/1.0 (https://character-clash-arena.vercel.app)";

const WIKIPEDIA_CHARACTER_CATEGORY =
  /\b(characters?|protagonists?|antagonists?|villains?|heroes)\b/i;

const WIKIPEDIA_NON_CHARACTER_CATEGORY =
  /\b(images?|files?|templates?|lists?|redirects?|stubs?|actors?|actresses?|voice|people|films?|novels?|books?|games?|episodes?|seasons?|franchises?|media|artists?|writers?|illustrators?|merchandise|locations?|soundtracks?)\b/i;

interface WikipediaContentPage extends WikipediaPage {
  ns?: number;
  extract?: string;
  original?: { source?: string; width?: number; height?: number };
  length?: number;
}

interface WikipediaContentResponse {
  query?: {
    pages?: Record<string, WikipediaContentPage>;
  };
}

async function fetchWikipedia<T>(
  params: Record<string, string>
): Promise<T | null> {
  const url = `${WIKIPEDIA_API}?${new URLSearchParams({
    ...params,
    format: "json",
    origin: "*",
  }).toString()}`;

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": WIKIPEDIA_USER_AGENT,
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      console.warn(`Wikipedia API error ${response.status}`);
      return null;
    }

    return (await response.json()) as T;
  } catch (error) {
    console.warn("Wikipedia request failed:", error);
    return null;
  }
}

function isWikipediaCharacterCategory(title: string): boolean {
  const name = title.replace(/^category:/i, "").trim();

  if (!WIKIPEDIA_CHARACTER_CATEGORY.test(name)) {
    return false;
  }

  return !WIKIPEDIA_NON_CHARACTER_CATEGORY.test(name);
}

function isWikipediaTitleCandidate(title: string): boolean {
  if (!title || title.includes("/")) {
    return false;
  }

  if (NON_CHARACTER_TITLE.test(title) || NON_INDIVIDUAL_TITLE.test(title)) {
    return false;
  }

  const name = cleanName(title);

  return (
    name.length >= 2 &&
    !GENERIC_CHARACTER_NAMES.test(name) &&
    !isGenericFandomName(title)
  );
}

function wikipediaImageUrl(page: WikipediaContentPage): string {
  const raw = page.original?.source ?? page.thumbnail?.source ?? "";
  const source = raw.split("?")[0].trim();

  if (!source || !/^https:\/\/upload\.wikimedia\.org\//i.test(source)) {
    return "";
  }

  const filename = decodeURIComponent(source.split("/").pop() ?? "");

  if (
    !filename ||
    /\.svg$/i.test(filename) ||
    /(logo|wordmark|favicon|icon|placeholder|no[-_]?image|symbol|flag|map|chart|cover|poster|title[-_]?card|screenshot|question|disambig)/i.test(
      filename
    )
  ) {
    return "";
  }

  const width = page.original?.width ?? 0;
  const height = page.original?.height ?? 0;

  if (width > 0 && height > 0 && (width < 60 || height < 60)) {
    return "";
  }

  return source;
}

function isWikipediaCharacterPage(
  page: WikipediaContentPage,
  topicKey: string
): boolean {
  if (page.ns !== undefined && page.ns !== 0) {
    return false;
  }

  const extract = page.extract?.trim() ?? "";

  if (extract.length < 40) {
    return false;
  }

  const lower = extract.toLowerCase();
  const hasCharacterSignal =
    /fictional (character|person|creature|being|human|cat|dog|robot|alien|monster|deity|entity)|is (?:a|an|the) (?:fictional )?(?:character|protagonist|antagonist|superhero|supervillain)|titular character|main character|recurring character/.test(
      lower
    ) || CHARACTER_CLASS_LABEL.test(lower);

  if (!hasCharacterSignal) {
    return false;
  }

  if (/fictional (character|person|creature|being)/.test(lower)) {
    return true;
  }

  return topicKey.length >= 4 && normalizeTitle(extract).includes(topicKey);
}

async function fetchWikipediaCategoryMembers(
  category: string
): Promise<Array<{ title: string; pageid: number }>> {
  const data = await fetchWikipedia<{
    query?: { categorymembers?: CategoryMember[] };
  }>({
    action: "query",
    list: "categorymembers",
    cmtitle: category,
    cmnamespace: "0",
    cmlimit: "500",
  });

  return (data?.query?.categorymembers ?? []).filter(
    (member): member is CategoryMember => !!member?.title
  );
}

/**
 * Wikipedia fallback – resolves the topic article, walks its character
 * categories and validates each candidate by its lead section.  This covers
 * live-action, book and comic topics that AniList and Fandom do not.
 */
export async function discoverFromWikipedia(
  topic: string,
  requested: number,
  searchTitle: string = topic
): Promise<CharacterInfo[]> {
  const requestedClamped = Math.max(1, Math.min(requested, 30));
  const search = searchTitle.trim() || topic.trim();
  const cacheKey = `wikipedia:${normalizeTopic(search)}:${requestedClamped}`;
  const cached = readCache<CharacterInfo[]>(wikipediaCache, cacheKey);

  if (cached) {
    return cached;
  }

  const candidates = new Map<string, { title: string; trusted: boolean }>();

  const addCandidate = (title: string, trusted: boolean) => {
    const trimmed = title.trim();
    const key = normalizeTitle(trimmed);

    if (!trimmed || !key) {
      return;
    }

    const existing = candidates.get(key);

    if (!existing || (trusted && !existing.trusted)) {
      candidates.set(key, { title: trimmed, trusted });
    }
  };

  const article = await fetchWikipedia<WikipediaContentResponse>({
    action: "query",
    titles: search,
    prop: "categories|info",
    cllimit: "100",
    redirects: "1",
  });

  const articlePage = Object.values(article?.query?.pages ?? {})[0];
  const resolvedTitle = articlePage?.title?.trim() || search;
  const baseTitle =
    resolvedTitle.replace(/\s*\([^)]*\)\s*$/, "").trim() || resolvedTitle;
  const topicKey = normalizeTitle(baseTitle);

  const categories = new Set<string>([
    `Category:${baseTitle} characters`,
    `Category:${resolvedTitle} characters`,
  ]);

  for (const category of articlePage?.categories ?? []) {
    const title = category?.title?.trim() ?? "";

    if (title && isWikipediaCharacterCategory(title)) {
      categories.add(title);
    }
  }

  const categorySearch = await fetchWikipedia<CategorySearchResponse>({
    action: "query",
    list: "search",
    srsearch: `${baseTitle} character`,
    srnamespace: "14",
    srlimit: "20",
  });

  for (const hit of categorySearch?.query?.search ?? []) {
    if (hit.title && isWikipediaCharacterCategory(hit.title)) {
      categories.add(hit.title);
    }
  }

  const orderedCategories = [...categories]
    .filter(isWikipediaCharacterCategory)
    .sort((left, right) => {
      const leftMatches = normalizeTitle(left).includes(topicKey);
      const rightMatches = normalizeTitle(right).includes(topicKey);
      return Number(rightMatches) - Number(leftMatches);
    })
    .slice(0, 5);

  for (const category of orderedCategories) {
    if (candidates.size >= 220) {
      break;
    }

    for (const member of await fetchWikipediaCategoryMembers(category)) {
      addCandidate(member.title, true);
    }
  }

  // "List of <topic> characters" is a last resort for franchises whose
  // characters are only listed on a single article.
  if (candidates.size < requestedClamped) {
    const listTitle = `List of ${baseTitle} characters`;
    const links = await fetchWikipedia<{
      query?: {
        pages?: Record<
          string,
          { title?: string; missing?: string; links?: Array<{ title?: string }> }
        >;
      };
    }>({
      action: "query",
      titles: listTitle,
      prop: "links",
      plnamespace: "0",
      pllimit: "500",
      redirects: "1",
    });

    const listPage = Object.values(links?.query?.pages ?? {})[0];

    for (const link of listPage?.links ?? []) {
      if (link.title && isWikipediaTitleCandidate(link.title)) {
        addCandidate(link.title, false);
      }
    }
  }

  const pool: CharacterInfo[] = [];
  const poolTarget = Math.max(40, requestedClamped * 3);
  const ordered = [...candidates.values()];

  for (
    let index = 0;
    index < ordered.length && pool.length < poolTarget;
    index += 20
  ) {
    const batch = ordered.slice(index, index + 20);
    const response = await fetchWikipedia<WikipediaContentResponse>({
      action: "query",
      titles: batch.map((entry) => entry.title).join("|"),
      prop: "extracts|pageimages|pageprops",
      exintro: "1",
      explaintext: "1",
      exsentences: "3",
      piprop: "original|thumbnail",
      pithumbsize: "600",
      pilicense: "any",
      redirects: "1",
    });

    for (const page of Object.values(response?.query?.pages ?? {})) {
      const title = page.title?.trim() ?? "";

      if (
        !title ||
        page.missing !== undefined ||
        !isWikipediaTitleCandidate(title) ||
        !isWikipediaCharacterPage(page, topicKey)
      ) {
        continue;
      }

      const imageUrl = wikipediaImageUrl(page);

      if (!imageUrl) {
        continue;
      }

      const name = cleanName(title);
      const nameKey = characterNameKey(name);

      if (pool.some((entry) => characterNameKey(entry.name) === nameKey)) {
        continue;
      }

      const trusted = candidates.get(normalizeTitle(title))?.trusted ?? false;

      pool.push({
        id: `wikipedia-${page.pageid ?? normalizeTitle(title)}`,
        name,
        universe: topic,
        extract: "",
        imageUrl,
        sourcePopularity:
          (trusted ? 100000 : 0) + Math.min(page.length ?? 0, 50000),
      });
    }
  }

  writeCache(wikipediaCache, cacheKey, pool);
  return pool;
}

/**
 * Discovers character categories on a wiki by search. Hard-coded category names
 * go stale (Shinchan files almost everything under "Category:Character", Oggy
 * under "Category:Characters in Oggy and the Cockroaches"), so the configured
 * list is extended with categories the wiki itself labels as characters.
 */
const FANDOM_CATEGORY_NAME_ACCEPT =
  /\b(characters?|heroes|villains?|protagonists?|antagonists?|deuteragonists?|tritagonists?|cameos?|crossovers?|recurring|supporting|minor|main)\b/i;

const FANDOM_CATEGORY_NAME_REJECT =
  /\b(images?|galler(?:y|ies)|stubs?|templates?|files?|videos?|art|cover|promo|title ?cards?|screenshots?|maintenance|hidden|site|wiki|episodes?|seasons?|series|soundtracks?|games?|merchandise|real people|food|family)\b/i;

async function findFandomCharacterCategories(
  subdomain: string
): Promise<string[]> {
  const cacheKey = `fandom:character-categories:${subdomain}`;
  const cached = readPokemonCache<string[]>(cacheKey);

  if (cached) {
    return cached;
  }

  const found = new Map<string, string>();

  for (const term of ["character"]) {
    try {
      const data = await fetchJson<{
        query?: { search?: Array<{ title?: string; ns?: number }> };
      }>(
        fandomApiUrl(subdomain, {
          action: "query",
          list: "search",
          srsearch: term,
          srnamespace: "14",
          srlimit: "50",
        })
      );

      for (const entry of data.query?.search ?? []) {
        const title = entry.title?.trim() ?? "";

        if (!/^category:/i.test(title)) {
          continue;
        }

        const name = fandomCategoryName(title);

        if (
          !FANDOM_CATEGORY_NAME_ACCEPT.test(name) ||
          FANDOM_CATEGORY_NAME_REJECT.test(name) ||
          FANDOM_NON_CHARACTER_CATEGORIES.has(name)
        ) {
          continue;
        }

        if (!found.has(name)) {
          found.set(name, title);
        }
      }
    } catch (error) {
      console.warn(
        `Fandom category search failed for ${subdomain}/${term}:`,
        error
      );
    }
  }

  const categories = [...found.values()].slice(0, 6);
  writePokemonCache(cacheKey, categories);

  return categories;
}

/** Fandom community-wiki fallback.  Queries category members and Mostlinked
 * rankings, validates pages through categories, page length, title, and
 * images, then ranks by linkValue * 10000 + pageLength. */
async function discoverFromFandom(
  topic: string,
  requested: number
): Promise<CharacterInfo[]> {
  const config = FANDOM_WIKIS.get(normalizeTopic(topic));

  if (!config) {
    return [];
  }

  // 1. Pull category members from the wiki's character categories.  The
  //    configured list is extended with categories the wiki itself labels as
  //    characters, since several wikis file everyone under a differently
  //    named or singular category.  Both steps stop as soon as enough members
  //    have been collected so a large wiki does not blow the request budget.
  const primary = new Map<string, string>(); // normalised title -> canonical title
  const memberTarget = Math.max(150, requested * 8);
  const seenCategories = new Set<string>();

  const collectCategoryMembers = async (list: ReadonlyArray<string>) => {
    for (const category of list) {
      if (primary.size >= memberTarget) {
        return;
      }

      const categoryKey = fandomCategoryName(category);

      if (seenCategories.has(categoryKey)) {
        continue;
      }

      seenCategories.add(categoryKey);

      const members = await fetchFandomCategoryMembers(
        config.subdomain,
        category
      );

      for (const [key, title] of members) {
        if (!primary.has(key)) {
          primary.set(key, title);
        }
      }
    }
  };

  await collectCategoryMembers(config.categories);

  if (primary.size < memberTarget) {
    await collectCategoryMembers(
      await findFandomCharacterCategories(config.subdomain)
    );
  }

  // 2. Pull Mostlinked rankings as a popularity signal.
  const linked = await fetchFandomMostLinked(config.subdomain, 1200);
  const linkedEntries = [...linked.entries()].sort((a, b) => b[1] - a[1]);

  // 3. Rank category members first.  Editors filed these under a character
  //    category, which is far more reliable than raw link counts: several
  //    wikis list thousands of dead comic-book or merchandise pages in
  //    Mostlinked, and those used to fill the entire sample.
  const categoryCandidates = [...primary.values()]
    .filter(isFandomTitleCandidate)
    .map((title) => ({
      title,
      linkValue: linked.get(normalizeTitle(title)) ?? 0,
    }))
    .sort((a, b) => b.linkValue - a.linkValue);

  // Mostlinked entries outside the categories remain a last resort for wikis
  // with weak categories (Power Rangers), but only after real candidates.
  const linkedOnlyCandidates = linkedEntries
    .slice(0, 200)
    .filter(([key]) => !primary.has(key) && isFandomTitleCandidate(key))
    .map(([key, value]) => ({ title: key, linkValue: value }));

  const sampleLimit = Math.min(320, Math.max(120, requested * 8));
  const ordered = [
    ...categoryCandidates,
    ...linkedOnlyCandidates,
  ].slice(0, sampleLimit);

  const popularity = new Map(
    ordered.map((entry) => [normalizeTitle(entry.title), entry.linkValue])
  );

  // 4. Fetch page data in batches and stop once enough usable characters have
  //    been validated.  Dead pages and episode articles are common, so the
  //    sample has to be walked instead of trusting the top 80 titles.
  const pool: CharacterInfo[] = [];
  const poolTarget = Math.max(40, requested * 3);

  for (
    let index = 0;
    index < ordered.length && pool.length < poolTarget;
    index += 20
  ) {
    const pages = await fetchFandomPages(
      config.subdomain,
      ordered.slice(index, index + 20).map((entry) => entry.title)
    );

    for (const page of pages) {
      const title = page.title?.trim() ?? "";

      if (
        !title ||
        page.ns !== 0 ||
        page.missing !== undefined ||
        page.redirect !== undefined ||
        !isFandomTitleCandidate(title)
      ) {
        continue;
      }

      const categories = (page.categories ?? [])
        .filter((category): category is { title: string } => !!category?.title)
        .map((category) => category.title ?? "");

      // Reject pages that are not individual-character categories.
      if (categories.some(isNonCharacterFandomCategory)) {
        continue;
      }

      // For Power Rangers, also reject Japanese Super Sentai pages that lack
      // a Power Rangers categorisation.
      const hasSentaiCategory = categories.some((category) =>
        /\bsentai\b/i.test(category)
      );
      const hasPowerRangersCategory = categories.some((category) =>
        /\b(?:pr|power rangers)\b/i.test(category)
      );

      if (hasSentaiCategory && !hasPowerRangersCategory) {
        continue;
      }

      // Reject pages shorter than 400 bytes (likely infobox-only or redirect).
      if ((page.length ?? 0) < 400) {
        continue;
      }

      // Validate the image is a usable character portrait.
      const imageUrl = isUsableFandomImage(page);
      if (!imageUrl) {
        continue;
      }

      const linkValue = popularity.get(normalizeTitle(title)) ?? 0;

      pool.push({
        id: `fandom-${config.subdomain}-${page.pageid ?? normalizeTitle(title)}`,
        name: cleanName(title),
        universe: topic,
        extract: "",
        imageUrl,
        sourcePopularity:
          linkValue * 10000 + Math.min(page.length ?? 0, 100000),
      });
    }
  }

  return pool;
}

function isUsableFandomImage(page: FandomPage): string {
  const source =
    page.thumbnail?.source?.trim() || page.original?.source?.trim() || "";

  if (!source || !/^https:\/\/static\.wikia\.nocookie\.net\//i.test(source)) {
    return "";
  }

  const filename = decodeURIComponent(
    source.split("/revision/")[0].split("/").pop() ?? ""
  );

  if (
    !filename ||
    /\.svg$/i.test(filename) ||
    /(site[-_]?logo|wordmark|favicon|placeholder|no[-_]?image|noimage|question|unknown|disambig|symbol|logo|banner|background|transparent|nav|button|badge|icon|sprite|map|flag|cover|poster|title[-_]?card|titlecard|dvd|soundtrack)/i.test(
      filename
    )
  ) {
    return "";
  }

  const width = page.thumbnail?.width ?? page.original?.width ?? 0;
  const height = page.thumbnail?.height ?? page.original?.height ?? 0;

  if (width > 0 && height > 0 && (width < 80 || height < 80)) {
    return "";
  }

  return source;
}

/* -----------------------------------------------------------------------
 * Main discovery entry point
 * ----------------------------------------------------------------------- */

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

  const resolved = resolveTopic(trimmedTopic);
  const sourceTopic = resolved.sourceTitle;
  const universe = resolved.canonical;

  if (isPokemonTopic(sourceTopic) || isPokemonTopic(trimmedTopic)) {
    return await discoverFromPokemon(sourceTopic, requested);
  }

  const pool: CharacterInfo[] = [];
  const seenNames = new Set<string>();
  const seenIds = new Set<string>();

  // 1. Community wikis first – most precise source for the requested universe.
  const fandomConfig = FANDOM_WIKIS.get(normalizeTopic(universe));

  if (fandomConfig) {
    try {
      addCharactersToPool(
        await withDeadline(
          discoverFromFandom(universe, requested),
          20000,
          "Fandom discovery"
        ),
        pool,
        seenNames,
        seenIds
      );
    } catch (error) {
      console.warn(`Fandom discovery failed for "${universe}":`, error);
    }
  }

  // 2. AniList next – anime/manga topics.
  if (pool.length < requested) {
    try {
      addCharactersToPool(
        await withDeadline(
          discoverFromAniList(universe, requested, sourceTopic),
          15000,
          "AniList discovery"
        ),
        pool,
        seenNames,
        seenIds
      );
    } catch (error) {
      console.warn(`AniList discovery failed for "${sourceTopic}":`, error);
    }
  }

  // 3. Wikipedia/Wikidata fallbacks for topics that still need more characters.
  if (pool.length < requested) {
    try {
      addCharactersToPool(
        await withDeadline(
          discoverFromWikipedia(universe, requested, sourceTopic),
          15000,
          "Wikipedia discovery"
        ),
        pool,
        seenNames,
        seenIds
      );
    } catch (error) {
      console.warn(`Wikipedia discovery failed for "${sourceTopic}":`, error);
    }
  }

  // 4. Select and randomise the roster.  There is deliberately no Pokémon
  //    fallback here: filling a Tom and Jerry or Shinchan roster with Pikachu
  //    relatives is a wrong answer, and a shortfall is reported to the client
  //    instead of silently swapping universes.
  const roster = pickRoster(pool, requested);

  // Remove the internal ranking hint before returning to the client.
  return roster.map((character) => ({
    id: character.id,
    name: character.name,
    universe: character.universe,
    extract: character.extract,
    imageUrl: character.imageUrl,
  }));
}

function addCharactersToPool(
  characters: CharacterInfo[],
  pool: CharacterInfo[],
  seenNames: Set<string>,
  seenIds: Set<string>
): void {
  for (const character of characters) {
    const key = characterNameKey(character.name);

    if (!key) {
      continue;
    }

    const existing = pool.find(
      (candidate) =>
        characterNameKey(candidate.name) === key ||
        namesReferToSameCharacter(candidate.name, character.name)
    );

    if (existing) {
      existing.sourcePopularity = Math.max(
        existing.sourcePopularity ?? 0,
        character.sourcePopularity ?? 0
      );

      if (!existing.imageUrl && character.imageUrl) {
        existing.imageUrl = character.imageUrl;
      }

      if (!existing.extract && character.extract) {
        existing.extract = character.extract;
      }

      continue;
    }

    if (seenNames.has(key) || seenIds.has(character.id)) {
      continue;
    }

    seenNames.add(key);
    seenIds.add(character.id);
    pool.push(character);
  }
}

function withDeadline<T>(
  promise: Promise<T>,
  deadlineMs: number,
  label: string
): Promise<T> {
  let timedOut = false;

  const timeoutId = setTimeout(() => {
    timedOut = true;
  }, deadlineMs);

  return promise.then(
    (value) => {
      clearTimeout(timeoutId);
      if (!timedOut) return value;
      throw new Error(`Timed out after ${deadlineMs}ms (${label})`);
    },
    (reason) => {
      clearTimeout(timeoutId);
      if (!timedOut) throw reason;
      throw new Error(`Timed out after ${deadlineMs}ms (${label})`);
    }
  );
}

function pickRoster(pool: CharacterInfo[], count: number): CharacterInfo[] {
  if (pool.length <= count) {
    return shuffle(pool);
  }

  const maxPopularity = Math.max(
    ...pool.map((character) => character.sourcePopularity ?? 0)
  );

  let candidates = pool;

  if (maxPopularity > 0) {
    const threshold = Math.max(1, maxPopularity * 0.01);
    const notable = pool.filter(
      (character) => (character.sourcePopularity ?? 0) >= threshold
    );

    if (notable.length >= count) {
      candidates = notable;
    }
  }

  if (candidates.length <= count) {
    return shuffle(candidates);
  }

  // Anchor the two most recognisable characters and randomise the rest.
  // This keeps a Tom-and-Jerry roster from accidentally omitting Tom or Jerry
  // while still producing a fresh line-up on every game.
  const anchorCount = Math.min(2, count);
  const ranked = [...candidates].sort(
    (left, right) =>
      (right.sourcePopularity ?? 0) - (left.sourcePopularity ?? 0)
  );
  const anchors = ranked.slice(0, anchorCount);
  const anchorIds = new Set(anchors.map((character) => character.id));
  const rest = candidates.filter(
    (character) => !anchorIds.has(character.id)
  );

  return shuffle([
    ...anchors,
    ...pickRandomUnique(rest, count - anchors.length),
  ]);
}

/* -----------------------------------------------------------------------
 * toPublicRoster – strips internal fields before sending to the client.
 * ----------------------------------------------------------------------- */

function toPublicRoster(characters: CharacterInfo[]): CharacterInfo[] {
  return characters.map((character) => ({
    id: character.id,
    name: character.name,
    universe: character.universe,
    extract: character.extract,
    imageUrl: character.imageUrl,
  }));
}
