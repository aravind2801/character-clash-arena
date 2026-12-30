import dotenv from "dotenv";
import { randomInt } from "node:crypto";
import {
  classifyCharacters,
  rememberSelectedRoster,
  selectBalancedRoster,
  type BalancedCandidate,
  type SelectionOptions,
  type StrengthTier,
} from "./characterBalance";
import type { AppearancePreference } from "./appearanceOptions";
import { buildCombatProfile } from "./powerProfile";
import {
  buildAnimeCombatProfile,
  isAnimeCharacterInfo,
} from "./animeProfiles";
import {
  getRotationContext,
  normalizeHistoryKey,
  recordGeneratedRoster,
  type RotationContext,
} from "./rosterHistory";
import {
  BEN10_ALIEN_ENTRIES,
  BEN10_ALIEN_PAGE_TITLES,
} from "./ben10Roster";
import { MARVEL_MCU_ENTRIES } from "./marvelRoster";
import {
  applySoloLevelingRosterRules,
  isSoloLevelingTopic,
} from "./soloLevelingRules";
import { SOLO_LEVELING_ROSTER_ENTRIES } from "./soloLevelingRoster";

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
const ANILIST_EXPANDED_MAX_POOL = 220;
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
const curatedFandomCache = new Map<string, CacheEntry<CharacterInfo[]>>();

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

interface CharacterInfo extends BalancedCandidate {
  id: string;
  name: string;
  universe: string;
  extract: string;
  imageUrl: string;
  /**
   * Internal provenance proof attached only after a source has verified the
   * character's identity and franchise. Stripped by toPublicRoster().
   */
  sourceVerified?: boolean;
  sourceUniverse?: string;
  /** Verified alternate names supplied by the discovery source (internal). */
  sourceAliases?: string[];
  /** True when the character came from the anime/manga AniList source. */
  sourceAnime?: boolean;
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
    alternative?: string[];
  };
  image?: { large?: string };
  description?: string | null;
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
    canonical: "Marvel",
    sourceTitle: "Marvel Cinematic Universe",
    aliases: [
      "Marvel Comics",
      "Marvel Cinematic Universe",
      "MCU",
      "Avengers",
    ],
  },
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
  {
    canonical: "Dragon Ball",
    sourceTitle: "Dragon Ball",
    aliases: ["Dragon Ball Z", "Dragon Ball Super", "Dragon Ball GT", "DBZ", "DBS", "DBGT", "DB"],
  },
  {
    canonical: "Naruto",
    sourceTitle: "Naruto",
    aliases: [
      "Naruto Shippuden",
      "Naruto: Shippuden",
      "Naruto Shippūden",
      "Boruto",
      "Boruto: Naruto Next Generations",
    ],
  },
  {
    canonical: "Demon Slayer",
    sourceTitle: "Demon Slayer: Kimetsu no Yaiba",
    aliases: [
      "Demon Slayer",
      "Demon Slayer: Kimetsu no Yaiba",
      "Kimetsu no Yaiba",
      "Kimetsu no Yaiba: Demon Slayer",
    ],
  },
  { canonical: "Black Clover", sourceTitle: "Black Clover", aliases: [] },
  {
    canonical: "Solo Leveling",
    sourceTitle: "Solo Leveling",
    aliases: ["Solo Levelling", "Only I Level Up", "Na Honjaman Level Up"],
  },
];

const TOPIC_LOOKUP = new Map<string, TopicConfig>();

for (const config of TOPIC_CONFIGS) {
  for (const name of [config.canonical, ...config.aliases]) {
    TOPIC_LOOKUP.set(normalizeTopic(name), config);
  }
}

/**
 * Resolves a topic only when it is one of the configured universes (including
 * aliases). Used by the topic-understanding layer to keep canonical names and
 * source titles consistent for already-supported franchises.
 */
export function resolveConfiguredTopic(
  topic: string
): { canonical: string; sourceTitle: string } | null {
  const config = TOPIC_LOOKUP.get(normalizeTopic(topic));
  if (!config) {
    return null;
  }
  return { canonical: config.canonical, sourceTitle: config.sourceTitle };
}

/**
 * Resolves a user-entered topic (including aliases) to a canonical universe
 * and the title that external sources should search for.
 */
function resolveTopic(topic: string): { canonical: string; sourceTitle: string } {
  const configured = resolveConfiguredTopic(topic);
  if (configured) {
    return configured;
  }
  return { canonical: topic, sourceTitle: topic };
}

/* -----------------------------------------------------------------------
 * Fandom community-wiki character discovery
 * ----------------------------------------------------------------------- */

const FANDOM_URL = /^https?:\/\/[a-z0-9-]+\.fandom\.com\//i;

interface FandomWikiConfig {
  subdomain: string;
  categories: ReadonlyArray<string>;
  /**
   * Wikis that document multiple franchises or share a parent comic universe
   * require an explicit franchise/topic match in the character's own lead or
   * categories. This stops guest/crossover characters from being trusted just
   * because they have a page on the wiki.
   */
  requireTopicEvidence: boolean;
  /**
   * Exact page titles that are allowed for this universe. When present the
   * generic category crawl is skipped and only these verified pages are used
   * (Ben 10: alien transformations only).
   */
  allowedTitles?: ReadonlyArray<string>;
  /**
   * Hand-picked official artwork for allowed pages, keyed by normalised page
   * title. The Ben 10 wiki mixes Classic/Omniverse renders with Reboot,
   * Dynamite and alternate-counterpart files on the same page, so the lead
   * image is pinned per alien instead of trusting pageimages.
   */
  preferredImages?: ReadonlyMap<string, string>;
}

const FANDOM_WIKIS = new Map<string, FandomWikiConfig>();

const BEN10_PREFERRED_IMAGES = new Map(
  BEN10_ALIEN_ENTRIES.map((entry) => [
    normalizeTitle(entry.page),
    entry.image,
  ])
);

for (const config of [
  {
    topic: "Ben 10",
    subdomain: "ben10",
    categories: ["Category:Transformations"],
    requireTopicEvidence: false,
    allowedTitles: BEN10_ALIEN_PAGE_TITLES,
    preferredImages: BEN10_PREFERRED_IMAGES,
  },
  {
    topic: "Marvel",
    subdomain: "marvelcinematicuniverse",
    categories: [],
    requireTopicEvidence: false,
  },
  { topic: "Chhota Bheem", subdomain: "chhotabheem", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Jackie Chan Adventures", subdomain: "jackiechanadventures", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Doraemon", subdomain: "doraemon", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Shinchan", subdomain: "shinchan", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Motu Patlu", subdomain: "motupatlu", categories: ["Category:Main characters", "Category:Characters"], requireTopicEvidence: false },
  { topic: "Ninja Hattori", subdomain: "ninjahattori", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Perman", subdomain: "perman", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Oggy and the Cockroaches", subdomain: "oggyandthecockroaches",
    categories: ["Category:Characters in Oggy and the Cockroaches", "Category:Characters"], requireTopicEvidence: false },
  { topic: "Tom and Jerry", subdomain: "tomandjerry", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Beyblade", subdomain: "beyblade", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Power Rangers", subdomain: "powerrangers",
    categories: ["Category:Ranger", "Category:PR Villains", "Category:PR Allies", "Category:Characters"], requireTopicEvidence: false },
  { topic: "SpongeBob SquarePants", subdomain: "spongebob", categories: ["Category:Main characters", "Category:Characters"], requireTopicEvidence: false },
  { topic: "The Amazing World of Gumball", subdomain: "theamazingworldofgumball",
    categories: ["Category:Main Characters", "Category:Characters"], requireTopicEvidence: false },
  { topic: "Teen Titans", subdomain: "teentitans", categories: ["Category:Characters"], requireTopicEvidence: true },
  { topic: "Dragon Ball", subdomain: "dragonball", categories: ["Category:Characters"], requireTopicEvidence: true },
  { topic: "Dune", subdomain: "dune", categories: ["Category:Characters"], requireTopicEvidence: false },
  { topic: "Avatar (franchise)", subdomain: "jamescameronsavatar",
    categories: ["Category:Characters", "Category:Na'vi", "Category:Avatars", "Category:Humans"], requireTopicEvidence: false },
] as const) {
  FANDOM_WIKIS.set(normalizeTopic(config.topic), {
    subdomain: config.subdomain,
    categories: config.categories,
    requireTopicEvidence: config.requireTopicEvidence,
    allowedTitles:
      "allowedTitles" in config ? config.allowedTitles : undefined,
    preferredImages:
      "preferredImages" in config ? config.preferredImages : undefined,
  });
}

// Franchises whose community wiki is authoritative enough that a shortfall
// should be reported instead of mixing in unrelated AniList/Wikipedia results.
const FANDOM_ONLY_TOPICS = new Set([
  "dune",
  "avatar franchise",
  "avatar (franchise)",
  "ben 10",
  "marvel",
]);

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
  revisions?: Array<{
    slots?: {
      main?: {
        "*"?: string;
      };
    };
  }>;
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
  "fanon",
  "species",
  "families",
  "groups",
  "group",
  "teams",
  "team",
  "factions",
  "faction",
  "maintenance",
  "article stubs",
  "actors",
  "actresses",
  "voice actors",
]);

const FANDOM_CHARACTER_CATEGORY =
  /\b(characters?|rangers?|heroes|hero|villains?|protagonists?|antagonists?|ninjas?|pirates?|saiyans?|aliens?|mutants?|deities|gods?|demons?|monsters?|creatures?|robots?|androids?)\b/i;

const FANDOM_IMPLICITLY_UNNAMED_CATEGORY =
  /\b(?:unnamed|unidentified|conjectur\w*|placeholder|nameless|no[- ]?name|unseen|incidental|uncredited)\b/i;

const FANDOM_MAINTENANCE_CATEGORY_PATTERN =
  /\b(?:articles? (?:in need|needing|with (?:unsourced|broken|dead|missing|multiple|no|an? image|images|references|citations|sources|empty|sections?)|containing|that|to be)|pages? (?:with|needing|in need|using|that|to be)|cleanup|stubs?|empty sections|under construction|maintenance|hidden categories|site administration|candidates? for deletion|rewrite|expand|references? needed|citation needed|unsourced quotes|featured (?:articles?|media)|protected pages|locked pages|image sizes|broken links|formatting|infobox needed|wikify|articles? with sections)\b/i;

/**
 * Wikis name their non-character categories inconsistently: "Episodes",
 * "Episodes from season 2 (Oggy and the Cockroaches)", "Episode Galleries",
 * "Vechicles-type gadgets". Maintenance categories are ignored so a genuine
 * character page is not rejected because it is also in "Pages with image
 * sizes..." or "Articles in need of major additions". Unnamed/conjectural
 * categories are checked before maintenance so "Articles With Conjectural
 * Titles" is still treated as a rejected identity category.
 */
const FANDOM_HARD_REJECT_CATEGORY_PATTERN =
  /\b(?:real[- ]?(?:world|people|persons?|life)|non[- ]?fictional|voice[- ]?(?:actors?|actresses?)|seiyuu|fanon|fan[- ]?(?:made|on|fiction)|unofficial|non[- ]?canon|crossover|cross[- ]?over|cross over|terms? and meanings?)\b/i;

const FANDOM_HARD_REJECT_CATEGORY_NAMES = new Set([
  "actors",
  "actresses",
  "cast",
  "cast members",
  "crew",
  "production",
  "staff",
  "real people",
  "real world",
  "fanon",
  "fanon characters",
  "unofficial",
]);

const FANDOM_NON_CHARACTER_CATEGORY_PATTERN =
  /\b(?:episodes?|seasons?|serials?|galler(?:y|ies)|images?|videos?|screenshots?|title ?cards?|covers?|templates?|files?|maintenance|hidden categories|site administration|soundtracks?|merchandise|transcripts?|non[- ]?fictional|locations?|places?|organi[sz]ations?|gadgets?|vechicles?|vehicles?|weapons?|items?|objects?|fauna|flora|species|animals?|plants?|foods?|beverages?|dishes?|terms?|meanings?|religions?|occupations?|professions?|jobs?|ranks?|titles?|concepts?|biology|anatomy)\b/i;

const FANDOM_CROSSOVER_CATEGORY_PATTERN =
  /\b(?:crossover|cross-over|cross over)\b/i;

function isHardRejectFandomCategory(title: string): boolean {
  const name = fandomCategoryName(title);
  if (!name) return false;

  return (
    FANDOM_IMPLICITLY_UNNAMED_CATEGORY.test(name) ||
    FANDOM_HARD_REJECT_CATEGORY_NAMES.has(name) ||
    FANDOM_HARD_REJECT_CATEGORY_PATTERN.test(name) ||
    FANDOM_CROSSOVER_CATEGORY_PATTERN.test(name)
  );
}

function isMaintenanceFandomCategory(title: string): boolean {
  const name = fandomCategoryName(title);
  if (!name || FANDOM_IMPLICITLY_UNNAMED_CATEGORY.test(name)) return false;
  return FANDOM_MAINTENANCE_CATEGORY_PATTERN.test(name);
}

/**
 * Soft non-character categories (Objects, Locations, Food Characters, ...).
 * Community wikis sometimes add these to genuine characters (Dirty Bubble is
 * filed under Objects; Gumball characters under Food/Animal Characters), so
 * they only reject when the page has no explicit character-category evidence.
 */
function isNonCharacterFandomCategory(title: string): boolean {
  const name = fandomCategoryName(title);
  if (!name) return false;

  if (isHardRejectFandomCategory(title)) return true;
  if (isMaintenanceFandomCategory(title)) return false;

  return (
    FANDOM_NON_CHARACTER_CATEGORIES.has(name) ||
    FANDOM_NON_CHARACTER_CATEGORY_PATTERN.test(name)
  );
}

function isCharacterFandomCategory(title: string): boolean {
  const name = fandomCategoryName(title);
  if (!name || isHardRejectFandomCategory(title) || isMaintenanceFandomCategory(title)) {
    return false;
  }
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

// Broader vocabulary used only by the community-wiki validator. It lets us
// reject one-off descriptive/incidental page titles ("Alien judge",
// "Green bear", "Agent fish") without touching proper names such as
// "Raven", "The Brain" or "Captain Black".
const FANDOM_DESCRIPTIVE_NOUNS = new Set([
  // Roles and relations
  "librarian", "clown", "goblin", "matriarch", "patriarch", "leader",
  "commander", "captain", "lieutenant", "general", "admiral", "colonel",
  "major", "sergeant", "private", "soldier", "soldiers", "warrior", "warriors",
  "fighter", "fighters", "hunter", "hunters", "ninja", "ninjas", "pirate",
  "pirates", "samurai", "knight", "knights", "wizard", "wizards", "witch",
  "witches", "sorcerer", "sorceress", "mage", "priest", "priestess", "monk",
  "nun", "saint", "angel", "angels", "demon", "demons", "devil", "god", "gods",
  "goddess", "deity", "deities", "spirit", "spirits", "ghost", "ghosts",
  "skeleton", "zombie", "zombies", "mummy", "vampire", "werewolf", "monster",
  "monsters", "creature", "creatures", "mutant", "mutants", "alien", "aliens",
  "robot", "robots", "android", "androids", "cyborg", "cyborgs", "clone",
  "clones", "copy", "copies", "original", "prototype", "variant", "variants",
  "alternate", "double", "twin", "twins", "hero", "heroes", "heroine",
  "villain", "villains", "antihero", "sidekick", "minion", "minions",
  "henchman", "henchmen", "servant", "servants", "assistant", "assistants",
  "helper", "guard", "guards", "officer", "officers", "cop", "cops",
  "policeman", "policewoman", "detective", "detectives", "agent", "agents",
  "spy", "spies", "thief", "thieves", "robber", "robbers", "criminal",
  "criminals", "prisoner", "prisoners", "inmate", "merchant", "merchants",
  "dealer", "dealers", "vendor", "vendors", "seller", "sellers", "buyer",
  "shopkeeper", "owner", "manager", "worker", "workers", "employee",
  "employees", "clerk", "waiter", "waitress", "chef", "cook", "baker",
  "farmer", "fisherman", "sailor", "pilot", "pilots", "driver", "drivers",
  "rider", "racer", "shooter", "shooters", "gunner", "sniper", "trapper",
  "miner", "builder", "carpenter", "plumber", "electrician", "mechanic",
  "engineer", "inventor", "scientist", "scientists", "professor", "teacher",
  "teachers", "student", "students", "principal", "doctor", "doctors", "nurse",
  "nurses", "dentist", "patient", "patients", "lawyer", "judge", "mayor",
  "governor", "president", "king", "kings", "queen", "queens", "prince",
  "princes", "princess", "princesses", "emperor", "empress", "chief",
  "chieftain", "elder", "elders", "shaman", "healer", "artist", "artists",
  "painter", "writer", "writers", "author", "authors", "poet", "reporter",
  "reporters", "journalist", "journalists", "photographer", "photographers",
  "actor", "actors", "actress", "actresses", "singer", "singers", "musician",
  "musicians", "dancer", "dancers", "performer", "performers", "magician",
  "jester", "cleaner", "janitor", "gardener", "florist", "vet", "zookeeper",
  "ranger", "scout", "explorer", "adventurer", "traveler", "tourist",
  "visitor", "visitors", "guest", "guests", "host", "hostess", "announcer",
  "presenter", "narrator", "commentator", "dj", "gamer", "bully", "jock",
  "nerd", "geek", "punk", "goth", "hippie", "hobo", "bum", "beggar", "orphan",
  "widow", "widower", "bride", "groom", "neighbor", "neighbour", "stranger",
  "passenger", "commuter", "pedestrian", "citizen", "citizens", "resident",
  "residents", "villager", "villagers", "townsman", "townsperson",
  "countryman", "foreigner", "outsider", "newcomer", "adult", "adults",
  "teenager", "teenagers", "teen", "teens", "toddler", "child", "children",
  "kid", "kids", "baby", "babies", "senior", "seniors", "mother", "mothers",
  "father", "fathers", "parent", "parents", "brother", "brothers", "sister",
  "sisters", "sibling", "siblings", "son", "sons", "daughter", "daughters",
  "uncle", "uncles", "aunt", "aunts", "grandmother", "grandfather",
  "grandparents", "grandma", "grandpa", "cousin", "cousins", "nephew", "niece",
  "wife", "wives", "husband", "husbands", "girlfriend", "girlfriends",
  "boyfriend", "boyfriends", "friend", "friends", "enemy", "enemies", "rival",
  "rivals", "partner", "partners", "teammate", "teammates", "boss", "master",
  "mistress", "maid", "butler", "nanny", "babysitter", "coach", "trainer",
  "instructor", "tutor", "pupil", "graduate", "freshman", "sophomore",
  "junior", "boy", "boys", "girl", "girls", "man", "men", "woman", "women",
  "guy", "guys", "person", "people", "human", "humans", "individual",
  "individuals", "figure", "character", "characters", "being", "beings",
  "entity", "entities", "subject", "specimen", "experiment", "creation",
  // Animals and creatures (proper names such as Raven and Robin deliberately
  // are not listed; a single proper name should survive the check).
  "cat", "cats", "dog", "dogs", "puppy", "puppies", "kitten", "kittens",
  "mouse", "mice", "rat", "rats", "hamster", "hamsters", "parrot", "parrots",
  "bird", "birds", "duck", "ducks", "goose", "geese", "chicken", "chickens",
  "hen", "hens", "rooster", "cow", "cows", "pig", "pigs", "goat", "goats",
  "sheep", "lamb", "horse", "horses", "pony", "ponies", "donkey", "mule",
  "camel", "elephant", "elephants", "giraffe", "zebra", "lion", "lions",
  "tiger", "tigers", "bear", "bears", "wolf", "wolves", "fox", "foxes",
  "rabbit", "rabbits", "bunny", "bunnies", "squirrel", "squirrels",
  "chipmunk", "raccoon", "skunk", "deer", "moose", "elk", "buffalo", "bison",
  "rhino", "rhinoceros", "hippo", "hippopotamus", "monkey", "monkeys", "ape",
  "gorilla", "chimpanzee", "orangutan", "lemur", "sloth", "koala", "kangaroo",
  "wallaby", "possum", "opossum", "hedgehog", "hedgehogs", "mole", "bat", "bats",
  "owl", "owls", "eagle", "eagles", "hawk", "falcon", "crow", "crows",
  "pigeon", "pigeons", "sparrow", "cardinal", "bluejay", "magpie",
  "woodpecker", "stork", "crane", "flamingo", "peacock", "swan", "pelican",
  "seagull", "penguin", "ostrich", "emu", "kiwi", "dodo", "turkey", "quail",
  "pheasant", "canary", "finch", "hummingbird", "vulture", "condor", "fish",
  "fishes", "shark", "sharks", "whale", "whales", "dolphin", "dolphins",
  "seal", "walrus", "octopus", "squid", "jellyfish", "crab", "lobster",
  "shrimp", "starfish", "eel", "stingray", "seahorse", "turtle", "turtles",
  "tortoise", "frog", "frogs", "toad", "lizard", "snake", "snakes", "serpent",
  "serpents", "crocodile", "alligator", "dinosaur", "dinosaurs",
  "tyrannosaurus", "raptor", "pterodactyl", "dragon", "dragons", "wyvern",
  "worm", "worms", "snail", "slug", "spider", "spiders", "scorpion", "ant",
  "ants", "bee", "bees", "wasp", "hornet", "mosquito", "fly", "flies", "moth",
  "butterfly", "butterflies", "beetle", "cockroach", "cockroaches", "cricket",
  "grasshopper", "mantis", "termite", "flea", "tick", "centipede",
  "millipede", "cyclops", "mermaid", "fairy", "fairies", "elf", "dwarf",
  "orc", "troll", "ogre", "unicorn", "centaur", "minotaur", "yeti", "bigfoot",
  "mushroom", "mushrooms", "bacteria", "bacterium", "germ", "germs", "spore",
  "fungus", "mold", "plant", "flower", "tree", "grass", "leaf", "vine",
  // Objects, food, places and abstract concepts
  "bubble", "bubbles", "ball", "balls", "balloon", "balloons", "box", "boxes",
  "bag", "bottle", "cup", "glass", "plate", "bowl", "spoon", "fork", "knife",
  "sword", "shield", "armor", "helmet", "crown", "ring", "necklace", "gem",
  "key", "lock", "map", "compass", "book", "books", "paper", "pencil", "pen",
  "brush", "paint", "canvas", "camera", "phone", "computer", "television",
  "radio", "clock", "watch", "lamp", "candle", "chair", "table", "bed",
  "door", "window", "wall", "floor", "roof", "house", "building", "tower",
  "castle", "palace", "temple", "church", "tomb", "prison", "jail", "cage",
  "bridge", "road", "street", "track", "train", "bus", "car", "truck", "taxi",
  "van", "jeep", "bike", "bicycle", "motorcycle", "scooter", "skateboard",
  "boat", "ship", "submarine", "plane", "airplane", "helicopter", "rocket",
  "spaceship", "sled", "sleigh", "cart", "wagon", "tractor", "bulldozer",
  "crane", "tank", "vehicle", "vehicles", "gadget", "gadgets", "device",
  "machine", "contraption", "invention", "potions", "potion", "antidote",
  "serum", "formula", "bomb", "missile", "gun", "blaster", "laser", "cannon",
  "axe", "hammer", "spear", "staff", "wand", "club", "net", "trap", "rope",
  "chain", "anchor", "flag", "banner", "sign", "poster", "photo", "picture",
  "painting", "statue", "doll", "toy", "puppet", "buggy", "avatar",
  "apple", "banana", "grape", "lemon", "lime", "cherry", "berry",
  "strawberry", "blueberry", "raspberry", "watermelon", "melon", "peach",
  "pear", "pineapple", "mango", "coconut", "avocado", "tomato", "potato",
  "carrot", "onion", "garlic", "pepper", "cucumber", "lettuce", "cabbage",
  "broccoli", "corn", "bean", "pea", "nut", "peanut", "almond", "bread",
  "toast", "bun", "roll", "bagel", "donut", "doughnut", "cookie", "cake",
  "cupcake", "pie", "tart", "candy", "chocolate", "cream", "pizza", "burger",
  "hamburger", "sandwich", "hotdog", "taco", "burrito", "nacho", "fries",
  "chips", "popcorn", "cheese", "butter", "milk", "yogurt", "egg", "eggs",
  "bacon", "ham", "sausage", "meat", "steak", "soup", "stew", "salad",
  "pasta", "noodle", "noodles", "rice", "cereal", "oatmeal", "pancake",
  "waffle", "muffin", "croissant", "pretzel", "cracker", "biscuit", "gravy",
  "sauce", "ketchup", "mustard", "mayo", "honey", "jam", "jelly", "syrup",
  "sugar", "salt", "spice", "coffee", "tea", "juice", "soda", "water",
  "shake", "smoothie", "soup", "dessert", "snack", "meal", "breakfast",
  "lunch", "dinner", "feast", "party", "exercise", "race", "game", "sport",
  "music", "song", "dance", "story", "movie", "film", "show", "series",
  "land", "world", "city", "town", "village", "country", "kingdom", "empire",
  "planet", "planets", "moon", "sun", "star", "stars", "galaxy", "universe",
  "dimension", "space", "earth", "sky", "sea", "ocean", "river", "lake",
  "pond", "waterfall", "mountain", "hill", "valley", "forest", "woods",
  "jungle", "desert", "swamp", "cave", "island", "beach", "coast", "harbor",
  "port", "station", "airport", "park", "zoo", "farm", "factory", "mall",
  "store", "shop", "market", "bank", "school", "academy", "university",
  "college", "hospital", "clinic", "hotel", "motel", "inn", "restaurant",
  "cafe", "diner", "bar", "club", "gym", "pool", "library", "museum",
  "theater", "cinema", "studio", "office", "lab", "laboratory", "workshop",
  "garage", "warehouse", "barn", "shed", "hut", "cabin", "home", "room",
  "kitchen", "bedroom", "bathroom", "basement", "attic", "yard", "garden",
  "highway", "tunnel", "gate", "fence", "shrine", "grave", "cemetery",
  "anger", "fear", "sadness", "joy", "jealousy", "envy", "pride", "greed",
  "lust", "gluttony", "sloth", "wrath", "love", "hate", "hope", "despair",
  "courage", "cowardice", "kindness", "cruelty", "happiness", "loneliness",
  "friendship", "magic", "power", "energy", "light", "darkness", "shadow",
  "death", "life", "time", "dream", "nightmare", "luck", "faith", "soul",
  "mind", "voice", "sound", "noise", "silence", "chaos", "order", "balance",
  "war", "peace", "battle", "fight", "conflict", "trouble", "problem",
  "mystery", "secret", "clue", "case", "mission", "quest", "journey",
  "adventure", "story", "legend", "myth", "prophecy", "curse", "spell",
  "wish", "miracle", "accident", "mistake", "error", "failure", "success",
  "victory", "defeat", "prize", "treasure", "gift", "present", "surprise",
  "holiday", "vacation", "birthday", "wedding", "festival", "carnival",
  "circus", "concert", "competition", "tournament", "contest", "challenge",
  "test", "exam", "homework", "lesson", "class", "meeting", "date",
  "relationship", "marriage", "divorce", "family", "friend", "enemy",
  "team", "group", "club", "gang", "army", "crew", "squad", "tribe", "clan",
  "organization", "organisation", "company", "corporation", "agency",
  "network", "alliance", "union", "fleet", "council", "committee", "empire",
  "kingdom", "nation", "country", "government", "militia", "syndicate",
  "religion", "cult", "race", "species", "class", "order", "kind", "type",
  "form", "version", "mode", "level", "stage", "phase", "step", "part",
  "piece", "side", "end", "beginning", "start", "finish",
]);

const FANDOM_DESCRIPTIVE_MODIFIERS = new Set([
  "big", "little", "small", "tiny", "giant", "huge", "old", "young", "baby",
  "ancient", "modern", "future", "past", "new", "classic", "original", "evil",
  "good", "bad", "wild", "tame", "mutant", "mutated", "flying", "swimming",
  "running", "dancing", "singing", "talking", "speaking", "living", "undead",
  "dead", "robotic", "mechanical", "underwater", "cosmic", "galactic", "super",
  "mega", "mini", "micro", "ultra", "hyper", "invisible", "mysterious",
  "secret", "dark", "fiery", "icy", "electric", "magical", "legendary",
  "mythical", "forgotten", "lost", "hidden", "final", "first", "second",
  "third", "last", "next", "previous", "another", "other", "normal",
  "regular", "special", "prototype", "evolved", "ultimate", "upgraded",
  "enhanced", "enlarged", "toxic", "radioactive", "poisonous", "ghostly",
  "skeletal", "haunted", "cursed", "enchanted", "psychic", "blonde",
  "brunette", "redhead", "male", "female", "municipal", "corporate",
  "military", "scientific", "medical", "royal", "imperial", "medieval",
  "futuristic", "cyber", "digital", "virtual", "alternate", "mirror",
  "parallel", "dirty", "angry", "happy", "sad", "crazy", "silly", "weird",
  "strange", "creepy", "scary", "spooky", "mean", "kind", "wise", "foolish",
  "brave", "cowardly", "strong", "weak", "fast", "slow", "smart", "dumb",
  "lazy", "busy", "rich", "poor", "famous", "unknown", "brown", "orange",
  "purple", "yellow", "golden", "silver", "bronze", "wooden", "stone",
  "metal", "plastic", "rubber", "paper", "glass", "ice", "snow", "storm",
  "solar", "lunar", "forest", "mountain", "sea", "ocean", "sky", "space",
  "fire", "water", "earth", "air", "wind", "magma", "lava", "smoke", "steam",
  "sand", "mud", "slime", "jelly", "dust", "ash", "crystal", "diamond",
  "radio", "nuclear", "atomic", "chemical", "toxic", "medical", "musical",
  "athletic", "acrobatic", "aerobic", "artistic", "creative", "magical",
  "psychic", "psycho", "cyber", "bionic", "genetic", "synthetic",
  "artificial", "holographic", "hologram", "pixel", "painted", "wooden",
  "clay", "ceramic", "candy", "cookie", "chocolate", "cheese", "banana",
  "apple", "orange", "grape", "lemon", "peach", "mango", "tomato", "potato",
  "carrot", "onion", "garlic", "pepper", "cucumber", "lettuce", "cabbage",
  "broccoli", "corn", "bean", "pea", "peanut", "almond", "bread", "toast",
  "donut", "doughnut", "cookie", "cake", "cupcake", "pie", "candy", "pizza",
  "burger", "hamburger", "sandwich", "hotdog", "taco", "burrito", "nacho",
  "fries", "chips", "popcorn", "butter", "milk", "yogurt", "egg", "bacon",
  "ham", "sausage", "meat", "steak", "soup", "stew", "salad", "pasta",
  "noodle", "rice", "cereal", "oatmeal", "pancake", "waffle", "muffin",
  "croissant", "pretzel", "cracker", "biscuit", "gravy", "sauce", "ketchup",
  "mustard", "mayo", "honey", "jam", "jelly", "syrup", "sugar", "salt",
  "spice", "coffee", "tea", "juice", "soda", "water", "shake", "smoothie",
  "dessert", "snack", "meal", "breakfast", "lunch", "dinner", "feast",
  "party", "exercise", "race", "sport", "music", "song", "dance", "story",
  "movie", "film", "show", "series",
]);

const FANDOM_DESCRIPTIVE_MODIFIERS_2 = new Set([
  "african", "american", "brazilian", "moroccan", "mexican", "spanish",
  "french", "german", "italian", "british", "english", "irish", "scottish",
  "russian", "chinese", "japanese", "korean", "indian", "arabian", "egyptian",
  "roman", "greek", "atlantean", "amazonian", "tokyo", "paris", "london",
  "new", "york", "california", "texas", "american", "canadian", "australian",
  "european", "asian", "african", "alien", "galactic", "cosmic", "urban",
  "suburban", "rural", "wild", "western", "eastern", "northern", "southern",
]);

const FANDOM_GENERIC_COLORS = new Set([
  "red", "blue", "green", "yellow", "orange", "purple", "pink", "brown",
  "black", "white", "gray", "grey", "gold", "silver", "bronze", "cyan",
  "magenta", "violet", "indigo", "maroon", "navy", "teal", "turquoise",
  "beige", "tan", "crimson", "scarlet", "azure", "amber", "emerald",
]);

const FANDOM_TITLE_CONNECTORS = new Set([
  "the", "a", "an", "of", "and", "or", "in", "on", "from", "with", "without",
  "for", "to", "at", "by", "de", "la", "el", "del", "da", "di", "van", "von",
  "jr", "sr", "mr", "mrs", "ms", "miss", "dr",
]);

const FANDOM_EXTRA_DESCRIPTIVE_WORDS = new Set([
  "interdimensional", "acrobat", "clipboard", "shooting", "peddler", "mercenary",
  "courier", "couriers", "banker", "bankers", "railroad", "gummy",
  "basketball", "soccer", "football", "baseball", "tennis", "hockey", "golf",
  "volleyball", "cricket", "boxing", "swimming", "skating", "skiing",
  "surfing", "cycling", "skateboarding", "snowboarding", "cheerleader",
  "marching", "gymnast", "gymnastics", "wrestler", "wrestling", "dancer",
]);

const FANDOM_ROLE_WORDS = new Set([
  "captain", "commander", "doctor", "professor", "teacher", "coach", "king",
  "queen", "prince", "princess", "president", "mayor", "chief", "leader",
  "lord", "lady", "sir", "madam", "mister", "officer", "manager", "owner",
  "boss", "head", "master", "mistress", "guardian", "ruler", "emperor",
  "empress", "general", "admiral", "colonel", "major", "sergeant", "private",
  "detective", "agent", "scientist", "inventor", "engineer", "mechanic",
  "pilot", "driver", "ninja", "samurai", "knight", "wizard", "witch", "monk",
  "priest", "priestess", "shaman", "healer", "elder",
]);

const FANDOM_POSSESSIVE_DESCRIPTOR_PATTERN =
  /\b['’]s\s+(?:dog|dogs|cat|cats|pet|pets|puppy|puppies|kitten|kittens|banshee|banshees|victim|victims|mother|father|mom|dad|parent|parents|wife|husband|girlfriend|boyfriend|ex-girlfriend|ex-boyfriend|ex-wife|ex-husband|son|daughter|child|children|kid|kids|brother|brother|sister|siblings?|uncle|aunt|cousin|grandmother|grandfather|grandma|grandpa|grandparents?|nephew|niece|baby|clone|copy|creation|invention|experiment|assistant|sidekick|partner|boss|teacher|student|rival|enemy|friend|best friend|guard|bodyguard|army|gang|family|minions?|henchmen|havildars?|horse|wingman|driver|pilot|robot|android|servant|maid|butler)\b/i;

const FANDOM_ROLE_OF_PLACE_PATTERN =
  /^(?:the\s+)?(?:mayor|king|queen|prince|princess|president|chief|leader|commander|captain|doctor|professor|teacher|coach|lord|lady|sir|madam|mister|mr|mrs|ms|miss|doktor|dr|head|master|mistress|guardian|ruler|emperor|empress|officer|manager|owner|boss)\s+of\b/i;

const FANDOM_DESCRIPTIVE_STATE_PATTERN =
  /\b(?:controlled|possessed|hypnotized|brainwashed|captured|infected|cloned|enlarged|mutated|transformed|converted|reformed|reborn|revived|resurrected)\b/i;

const FANDOM_GROUP_TITLE_SUFFIX =
  /\b(?:family|families|clan|clans|gang|gangs|army|armies|team|teams|squad|squads|group|groups|tribe|tribes|council|councils|organi[sz]ation|organi[sz]ations|syndicate|syndicates|empire|empires|kingdom|kingdoms|company|companies|corporation|corporations|agency|agencies|network|networks|alliance|alliances|union|unions|fleet|fleets|crew|crews|force|forces|guards|minions|serpents|spirits|hens|aliens|twins|siblings|brothers|sisters|parents|children|kids|people|men|women|residents|students|staff|members|friends|enemies|robots|clones|soldiers|warriors|rangers|troopers|troops|bots|droids|machines|creatures|animals|pets|hybrids|mutants|zombies|ghosts|demons|angels|gods|deities|weapons|gadgets|vehicles|ships|buildings|locations|planets|worlds|dimensions|universes|couples|couple|duo|duos|trio|trios|quartet|quartets|quintet|orchestra|orchestras|band|bands|choir|choirs|circus|circuses|troupe|troupes|cockroaches|havildars|minions)\b/i;

const FANDOM_UNNAMED_TITLE_PATTERN =
  /^\s*(?:unnamed|unidentified|unknown|incidental|placeholder|no[- ]?name|nameless)\b|\bincidental\s*#?\d+\b|\b(?:the\s+)?(?:unnamed|unidentified)\s+(?:male|female|human|alien|avatar|character|person|individual|creature|animal|child|baby|kid|boy|girl|man|woman)\b/i;

function fandomTitleTokens(title: string): string[] {
  return (
    cleanName(title)
      .replace(/[’]/g, "'")
      .match(/[A-Za-z0-9]+(?:'[A-Za-z]+)?/g)
      ?.map((token) => token.toLowerCase()) ?? []
  );
}

function isFandomUnnamedTitle(title: string): boolean {
  return (
    FANDOM_UNNAMED_TITLE_PATTERN.test(title) ||
    /^(?:another|other|unknown|unnamed|unidentified|placeholder|none|nobody|someone|something|anything|everything|nothing)$/i.test(
      cleanName(title)
    )
  );
}

function isFandomGroupOrDescriptorTitle(title: string): boolean {
  const cleaned = cleanName(title);
  return (
    FANDOM_GROUP_TITLE_SUFFIX.test(cleaned) ||
    FANDOM_POSSESSIVE_DESCRIPTOR_PATTERN.test(cleaned) ||
    FANDOM_ROLE_OF_PLACE_PATTERN.test(cleaned) ||
    FANDOM_DESCRIPTIVE_STATE_PATTERN.test(cleaned)
  );
}

function isGenericColorOrDemonymToken(
  token: string,
  index: number,
  tokens: ReadonlyArray<string>
): boolean {
  if (!FANDOM_GENERIC_COLORS.has(token) && !FANDOM_DESCRIPTIVE_MODIFIERS_2.has(token)) {
    return false;
  }

  // "Captain Black" / "Mr. White" use a colour as a surname after a role or
  // honorific; those are proper names, not descriptive colour titles.
  if (index === tokens.length - 1 && index > 0) {
    const previous = tokens[index - 1] ?? "";
    if (
      FANDOM_ROLE_WORDS.has(previous) ||
      ["mr", "mrs", "ms", "miss", "dr", "sir", "lady", "lord"].includes(previous)
    ) {
      return false;
    }
  }

  return true;
}

function isGenericFandomTitle(title: string): boolean {
  const rawTokens = fandomTitleTokens(title);
  const tokens = rawTokens.filter(
    (token) =>
      !FANDOM_TITLE_CONNECTORS.has(token) &&
      !/^\d+$/.test(token)
  );

  if (!tokens.length) return true;

  let hasDescriptor = false;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const originalIndex = rawTokens.indexOf(token);

    if (isGenericColorOrDemonymToken(token, originalIndex, rawTokens)) {
      hasDescriptor = true;
      continue;
    }

    if (
      FANDOM_DESCRIPTIVE_NOUNS.has(token) ||
      FANDOM_DESCRIPTIVE_MODIFIERS.has(token) ||
      FANDOM_EXTRA_DESCRIPTIVE_WORDS.has(token)
    ) {
      hasDescriptor = true;
      continue;
    }

    // A single clean token that is not in the generic vocabulary is treated
    // as a proper name (Raven, Slade, Pikachu, Doraemon, ...).
    return false;
  }

  return hasDescriptor || tokens.length > 0;
}

function hasStrongFandomCharacterCategory(
  categories: ReadonlyArray<string>
): boolean {
  return categories.some((category) => {
    if (isHardRejectFandomCategory(category) || isMaintenanceFandomCategory(category)) {
      return false;
    }

    const name = fandomCategoryName(category);
    return (
      /\b(?:main|major|primary|supporting|recurring|featured|key|central)\s+(?:pr\s+|power\s+rangers?\s+|comic\s+|game\s+)?(?:characters?|cast|villains?|heroes|heroines|rangers?|protagonists?|antagonists?|allies)\b/i.test(
        name
      ) ||
      /\b(?:protagonists?|deuteragonists?|tritagonists?|main\s+cast)\b/i.test(name)
    );
  });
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

/**
 * Builds the normalized names a reliable source may use for the selected
 * universe (canonical name, source-search title, configured aliases and any
 * caller-supplied extra titles). All matching compares normalized phrases.
 */
function collectTopicAliases(...values: Array<string | undefined>): string[] {
  const aliases = new Set<string>();

  const add = (value?: string) => {
    const raw = value?.trim() ?? "";
    if (!raw) return;

    for (const candidate of [
      raw,
      raw.replace(/\s*\([^)]*\)\s*$/, "").trim(),
    ]) {
      const normalized = normalizeTitle(candidate);
      if (normalized.length >= 2) {
        aliases.add(normalized);
      }
    }
  };

  for (const value of values) {
    if (!value) continue;
    add(value);

    const config = TOPIC_LOOKUP.get(normalizeTopic(value));
    if (config) {
      add(config.canonical);
      add(config.sourceTitle);
      for (const alias of config.aliases) add(alias);
    }
  }

  return [...aliases];
}

function mentionsAnyAlias(
  text: string,
  aliases: ReadonlyArray<string>
): boolean {
  const haystack = ` ${normalizeTitle(text)} `;
  if (haystack.trim().length === 0) return false;

  return aliases.some(
    (alias) => alias.length >= 2 && haystack.includes(` ${alias} `)
  );
}

/**
 * Quotes/case/punctuation-insensitive validation applied to every source
 * before a candidate can enter the selection pool.
 */
function isUsableCharacterIdentity(character: CharacterInfo): boolean {
  const name = character.name?.trim() ?? "";

  if (!name || name.length < 2 || GENERIC_CHARACTER_NAMES.test(name)) {
    return false;
  }

  if (!/^https:\/\//i.test(character.imageUrl ?? "")) {
    return false;
  }

  // Reject known placeholder/default image assets regardless of source.
  if (
    /(?:placeholder|default[-_/]?(?:avatar|image)|no[-_]?image|generic[-_]?character)/i.test(
      character.imageUrl
    )
  ) {
    return false;
  }

  return true;
}

function isVerifiedCharacterForUniverse(
  character: CharacterInfo,
  expectedUniverse?: string
): boolean {
  if (character.sourceVerified !== true) {
    return false;
  }

  if (
    expectedUniverse &&
    normalizeTitle(character.sourceUniverse ?? "") !==
      normalizeTitle(expectedUniverse)
  ) {
    return false;
  }

  return isUsableCharacterIdentity(character);
}

/**
 * Extracts the readable filename from a character image URL. Community wiki
 * image URLs include a `/revision/latest` suffix after the filename, while
 * Wikimedia URLs point directly at the file.
 */
function imageFilenameFromUrl(imageUrl: string): string {
  const withoutQuery = imageUrl.split(/[?#]/)[0];
  const beforeRevision = withoutQuery.split("/revision/")[0];
  const segment = beforeRevision.split("/").pop() ?? "";

  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Splits an image filename into comparable lowercase tokens, including
 * camelCase names such as "NarutoUzumaki.png".
 */
function imageFilenameTokens(imageUrl: string): {
  tokens: string[];
  joined: string;
} {
  const filename = imageFilenameFromUrl(imageUrl).replace(
    /\.[a-z0-9]{2,5}$/i,
    ""
  );
  const spaced = filename
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/['\u2019`]/g, "");
  const tokens = normalizeTitle(spaced).split(" ").filter(Boolean);

  return { tokens, joined: tokens.join("") };
}

/**
 * Confirms that a character's lead image filename identifies that character.
 * This prevents a page's generic/actor/crossover image or an unrelated image
 * with a similar title from being served, without relying on image-search
 * result titles.
 */
function imageConfirmsCharacterName(
  imageUrl: string,
  name: string
): boolean {
  const { tokens: fileTokens, joined } = imageFilenameTokens(imageUrl);
  if (fileTokens.length === 0) return false;

  const fullName = normalizeTitle(cleanName(name));
  const compactName = fullName.replace(/ /g, "");

  if (compactName.length >= 2 && fileTokens.includes(compactName)) {
    return true;
  }

  if (compactName.length >= 5 && joined.includes(compactName)) {
    return true;
  }

  const nameTokens = fullName
    .split(" ")
    .filter(
      (token) => token.length >= 3 || /^\d{2,}$/.test(token)
    );

  return nameTokens.some(
    (token) =>
      fileTokens.includes(token) ||
      (token.length >= 4 && joined.includes(token))
  );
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
  limit = 1500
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

    await new Promise((r) => setTimeout(r, 25));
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

    await new Promise((r) => setTimeout(r, 25));
  }

  return linked;
}

async function fetchFandomPages(
  subdomain: string,
  titles: string[]
): Promise<FandomPage[]> {
  const batches: string[][] = [];

  // Keep each batch small: MediaWiki caps category results per request, and
  // 20+ titles with full category lists can silently truncate the last pages'
  // categories (which made Ben 10 transformations look uncategorised).
  for (let index = 0; index < titles.length; index += 10) {
    batches.push(titles.slice(index, index + 10));
  }

  const results: FandomPage[][] = batches.map(() => []);
  let nextBatch = 0;

  const worker = async () => {
    while (nextBatch < batches.length) {
      const batchIndex = nextBatch;
      nextBatch += 1;

      try {
        const data = await fetchJson<FandomPagesResponse>(
          fandomApiUrl(subdomain, {
            action: "query",
            titles: batches[batchIndex].join("|"),
            prop: "info|pageimages|categories|revisions",
            piprop: "thumbnail|original|name",
            pithumbsize: "512",
            cllimit: "max",
            clshow: "!hidden",
            rvprop: "content",
            rvslots: "main",
            rvsection: "0",
          })
        );

        results[batchIndex] = Object.values(data.query?.pages ?? {});
      } catch (error) {
        console.warn(`Fandom page lookup failed for ${subdomain}:`, error);
      }

      await new Promise((r) => setTimeout(r, 25));
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(8, Math.max(1, batches.length)) },
      () => worker()
    )
  );

  return results.flat();
}

function isUsableFandomFilename(filename: string): boolean {
  if (!filename || !/\.(?:png|jpe?g|gif|webp)$/i.test(filename)) {
    return false;
  }

  return !/(site[-_]?logo|wordmark|favicon|placeholder|no[-_]?image|noimage|question|unknown|disambig|symbol|logo|banner|background|transparent|nav|button|badge|icon|sprite|map|flag|cover|poster|title[-_]?card|titlecard|dvd|soundtrack)/i.test(
    filename
  );
}

function extractFandomLeadImageFilenames(rawWikitext: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();

  const add = (candidate: string) => {
    let value = candidate
      .replace(/<[^>]*>/g, " ")
      .replace(/\[\[|\]\]/g, "")
      .replace(/^(?:File|Image)\s*:\s*/i, "")
      .split("|")[0]
      .trim();

    if (/^https?:\/\//i.test(value)) {
      try {
        value = decodeURIComponent(value.split("/").pop() ?? "");
      } catch {
        return;
      }
    }

    try {
      value = decodeURIComponent(value);
    } catch {
      // Keep the raw filename when it is not valid percent-encoding.
    }

    value = value.replace(/_/g, " ").replace(/\s+/g, " ").trim();

    if (!isUsableFandomFilename(value)) return;

    const key = normalizeTitle(value);
    if (!key || seen.has(key)) return;
    seen.add(key);
    found.push(value);
  };

  // 1. Infobox image parameters (image=, image1=, DEimage=, 2005 anime
  //    image=, 1981=, 2012=, ...). Gallery/caption/width params are skipped
  //    here and handled separately below.
  const fieldPattern = /\|\s*([^|=\n{}]{1,50}?)\s*=\s*([^|\n{}]+)/gi;
  let fieldMatch: RegExpExecArray | null;

  while ((fieldMatch = fieldPattern.exec(rawWikitext))) {
    const key = normalizeTitle(fieldMatch[1] ?? "");
    if (!key) continue;

    const isImageField =
      (/^[a-z0-9 ]*image[a-z0-9 ]*$/.test(key) ||
        /^(?:19|20)\d{2}$/.test(key)) &&
      !/(?:caption|width|size|tab|gallery|header|colour|color|background|bg)/.test(
        key
      );

    if (!isImageField) continue;
    add(fieldMatch[2] ?? "");
  }

  // 2. Gallery blocks: <gallery> File:Foo.png|Caption ... </gallery>
  const galleryPattern = /<gallery[^>]*>([\s\S]*?)<\/gallery>/gi;
  let galleryMatch: RegExpExecArray | null;

  while ((galleryMatch = galleryPattern.exec(rawWikitext))) {
    const galleryPattern = /(?:^|\n|\|)\s*(?:File:|Image:)?\s*([^|\n<>\]]+?\.(?:png|jpe?g|gif|webp))/gi;
    let imageMatch: RegExpExecArray | null;

    while ((imageMatch = galleryPattern.exec(galleryMatch[1] ?? ""))) {
      add(imageMatch[1] ?? "");
    }
  }

  // 3. Explicit file links anywhere in the lead section.
  const fileLinkPattern = /\[\[\s*(?:File|Image)\s*:\s*([^|\]]+?)(?:\||\]\])/gi;
  let fileMatch: RegExpExecArray | null;

  while ((fileMatch = fileLinkPattern.exec(rawWikitext))) {
    add(fileMatch[1] ?? "");
  }

  // 4. Last-resort bare filename in section 0 wikitext.
  const barePattern = /([A-Za-z0-9_%][A-Za-z0-9_%().,' -]*\.(?:png|jpe?g|gif|webp))/gi;
  let bareMatch: RegExpExecArray | null;

  while ((bareMatch = barePattern.exec(rawWikitext))) {
    add(bareMatch[1] ?? "");
  }

  return found;
}

function fandomFilenameConfirmsName(filename: string, name: string): boolean {
  return imageConfirmsCharacterName(
    `https://static.wikia.nocookie.net/x/images/x/${encodeURIComponent(filename)}`,
    name
  );
}

interface FandomImageInfoPage {
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    width?: number;
    height?: number;
    thumbwidth?: number;
    thumbheight?: number;
  }>;
}

/**
 * Filename lookup key that preserves non-Latin characters. `normalizeTitle`
 * strips everything outside a-z0-9, which makes distinct Korean wiki files
 * like "병규1.jpg" and "신상1.jpg" collide on the same key.
 */
function normalizeFandomFilenameKey(value: string): string {
  return value
    .normalize("NFC")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function resolveFandomImageUrls(
  subdomain: string,
  filenames: string[]
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  const unique = new Map<string, string>();

  for (const filename of filenames) {
    const key = normalizeFandomFilenameKey(filename);
    if (key && !unique.has(key)) unique.set(key, filename);
  }

  const entries = [...unique.values()];
  const batches: string[][] = [];

  for (let index = 0; index < entries.length; index += 40) {
    batches.push(entries.slice(index, index + 40));
  }

  let nextBatch = 0;

  const worker = async () => {
    while (nextBatch < batches.length) {
      const batchIndex = nextBatch;
      nextBatch += 1;
      const batch = batches[batchIndex] ?? [];

      try {
        const data = await fetchJson<{
          query?: {
            pages?: Record<string, FandomImageInfoPage>;
            redirects?: Array<{ from?: string; to?: string }>;
            normalized?: Array<{ from?: string; to?: string }>;
          };
        }>(
          fandomApiUrl(subdomain, {
            action: "query",
            titles: batch.map((filename) => `File:${filename}`).join("|"),
            prop: "imageinfo",
            iiprop: "url|size",
            iiurlwidth: "512",
            redirects: "1",
          })
        );

        const batchResolved = new Map<string, string>();

        for (const page of Object.values(data.query?.pages ?? {})) {
          const info = page.imageinfo?.[0];
          if (!info) continue;

          const url = (info.thumburl || info.url || "").trim();
          if (!/^https:\/\/static\.wikia\.nocookie\.net\//i.test(url)) continue;

          const width = info.thumbwidth ?? info.width ?? 0;
          const height = info.thumbheight ?? info.height ?? 0;
          if (width > 0 && height > 0 && (width < 80 || height < 80)) continue;

          const returned = (page.title ?? "").replace(/^File:/i, "");
          const key = normalizeFandomFilenameKey(returned);
          if (!key) continue;

          const servedFilename = imageFilenameFromUrl(url);
          if (!isUsableFandomFilename(servedFilename)) continue;

          batchResolved.set(key, url);
        }

        // File redirects (e.g. File:20298.png -> File:Wolfy.png) return the
        // target page title, so also index the URL under every requested
        // alias/normalised title that points at a resolved file.
        for (const alias of [
          ...(data.query?.redirects ?? []),
          ...(data.query?.normalized ?? []),
        ]) {
          const fromKey = normalizeFandomFilenameKey(
            (alias.from ?? "").replace(/^File:/i, "")
          );
          const toKey = normalizeFandomFilenameKey(
            (alias.to ?? "").replace(/^File:/i, "")
          );
          const url = toKey ? batchResolved.get(toKey) : undefined;
          if (fromKey && url) {
            batchResolved.set(fromKey, url);
          }
        }

        for (const [key, url] of batchResolved) {
          resolved.set(key, url);
        }
      } catch (error) {
        console.warn(`Fandom image info lookup failed for ${subdomain}:`, error);
      }

      await new Promise((r) => setTimeout(r, 25));
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(3, Math.max(1, batches.length)) },
      () => worker()
    )
  );

  return resolved;
}

function fandomPageImageKey(page: FandomPage): string {
  return String(page.pageid ?? normalizeTitle(page.title ?? ""));
}

/**
 * Resolves the artwork used to identify a page's subject. The pageimages
 * thumbnail is kept only when it is verifiably this page's lead image or its
 * filename names the subject. Otherwise the lead image filename is read from
 * the page's own section-0 wikitext and resolved through the file API, which
 * avoids stale pageimages thumbnails on older community wikis.
 */
async function resolveFandomLeadImages(
  subdomain: string,
  pages: FandomPage[]
): Promise<Map<string, string>> {
  const images = new Map<string, string>();
  const pending: Array<{ key: string; filename: string }> = [];

  for (const page of pages) {
    const title = page.title?.trim() ?? "";
    if (!title) continue;

    const key = fandomPageImageKey(page);
    const raw = page.revisions?.[0]?.slots?.main?.["*"] ?? "";
    const name = cleanName(title);
    const thumbnail = isUsableFandomImage(page);

    if (thumbnail && isFandomPageImageVerified(thumbnail, raw, name)) {
      images.set(key, thumbnail);
      continue;
    }

    const candidates = extractFandomLeadImageFilenames(raw);
    if (!candidates.length) continue;

    const chosen =
      candidates.find((filename) =>
        fandomFilenameConfirmsName(filename, name)
      ) ?? candidates[0];

    pending.push({ key, filename: chosen });
  }

  if (pending.length) {
    const resolved = await resolveFandomImageUrls(
      subdomain,
      pending.map((entry) => entry.filename)
    );

    for (const entry of pending) {
      const url = resolved.get(normalizeFandomFilenameKey(entry.filename));
      if (!url) continue;
      const filename = imageFilenameFromUrl(url);
      if (!isUsableFandomFilename(filename)) continue;
      images.set(entry.key, url);
    }
  }

  return images;
}

function isFandomTitleCandidate(title: string): boolean {
  if (!title || title.includes("/")) return false;
  if (NON_CHARACTER_TITLE.test(title) || NON_INDIVIDUAL_TITLE.test(title)) {
    return false;
  }
  if (FANDOM_NON_CHARACTER_CATEGORIES.has(fandomCategoryName(title))) return false;
  if (FANDOM_GENERIC_WORDS.has(cleanName(title).toLowerCase())) return false;
  if (isFandomUnnamedTitle(title) || isFandomGroupOrDescriptorTitle(title)) {
    return false;
  }
  if (cleanName(title).length < 2) return false;
  return true;
}

/* --- Fandom lead verification --------------------------------------------- */

const FANDOM_INLINE_TEMPLATES = new Set([
  "nihongo",
  "nihongo2",
  "nihongo3",
  "nihongo4",
  "nihongo5",
  "ruby",
  "small",
  "nowrap",
  "nobr",
  "abbr",
  "tooltip",
  "span",
  "lang en",
  "lang ja",
  "lang jp",
]);

const FANDOM_MULTIPLE_SUBJECT_PATTERN =
  /\b(there (?:are|is|were|was)\s+(?:two|three|four|several|multiple|many)|two (?:different )?(?:people|characters|individuals)|multiple (?:people|characters)|several characters|a list of|list of)\b/i;

const FANDOM_REAL_PERSON_DEFINITION =
  /\b(?:is|was|are|were)\s+(?:an?|the)?\s*(?:[A-Za-z]+\s+){0,3}(?:voice actor|actor|actress|seiyuu|singer|musician|rapper|comedian|model|politician|wrestler|footballer|athlete|businessman|businesswoman|entrepreneur|presenter|announcer|film director|director|producer|screenwriter|writer|author|manga artist|illustrator|novelist|statesman|founding father|founders? of the united states|president of the united states)\b/i;

const FANDOM_GROUP_OR_WORK_DEFINITION =
  /\b(?:is|was|are|were)\s+(?:a|an|the)?\s*(?:(?:fictional|fictitious|fictive|ancient|secret|evil|criminal|terrorist|military|political|religious|powerful|major|minor|recurring|famous|notorious|special|small|large|international|global|different|similar|various|several|many|two|three|four|five|several|specialized)\s+){0,3}(?:organi[sz]ations?|factions?|arm(?:y|ies)|clans?|groups?|teams?|squads?|villages?|nations?|countries|kingdoms?|empires?|corporations?|companies|institutions?|schools?|academies|religions?|cults?|races?|species|tribes?|families|governments?|agencies|militias?|syndicates?|gangs?|councils?|committees?|fleets?|divisions?|unions?|alliances?|networks?|series|manga|anime|television series|film series|novel series|video game series|franchise|episode|film|movie|novel|video game|comic series|location|planet|city|town|country|universe|dimension|weapon|vehicle|device|object|titles?|terms?|phrases?|words?|names?|concepts?|beliefs?|ideolog[a-z]*|occupations?|professions?|jobs?|ranks?|positions?|roles?|status(?:es)?|states?|conditions?|feelings?|emotions?|phenomena|phenomenon|substances?|materials?|elements?|chemicals?|individuals?)\b/i;

const FANDOM_PLAIN_DISAMBIGUATION_PATTERN =
  /\b(?:may|can|might)\s+refer\s+to\b|\bis\s+a\s+disambiguation\b/i;

const FANDOM_ORIGIN_FIELD =
  /^\s*\|\s*[^=]*(?:debut|first appearance|first manga|first anime|first comic|appearance|appears in|origin|series|franchise|home ?world|world|universe|dimension|planet|nationality|species|race)[^=]*=/i;

function findMatchingDelimiter(
  text: string,
  start: number,
  open: string,
  close: string
): { innerEnd: number; end: number } {
  let depth = 1;
  let index = start;

  while (index < text.length && depth > 0) {
    if (text.startsWith(open, index)) {
      depth += 1;
      index += open.length;
      continue;
    }

    if (text.startsWith(close, index)) {
      depth -= 1;
      if (depth === 0) {
        return { innerEnd: index, end: index + close.length };
      }
      index += close.length;
      continue;
    }

    index += 1;
  }

  return { innerEnd: text.length, end: text.length };
}

function splitFandomTemplateParts(text: string): string[] {
  const parts: string[] = [];
  let curly = 0;
  let bracket = 0;
  let angle = 0;
  let start = 0;

  for (let index = 0; index < text.length; index += 1) {
    const two = text.slice(index, index + 2);

    if (two === "{{") {
      curly += 1;
      index += 1;
      continue;
    }

    if (two === "}}" && curly > 0) {
      curly -= 1;
      index += 1;
      continue;
    }

    if (two === "[[") {
      bracket += 1;
      index += 1;
      continue;
    }

    if (two === "]]" && bracket > 0) {
      bracket -= 1;
      index += 1;
      continue;
    }

    if (text[index] === "<") {
      angle += 1;
    } else if (text[index] === ">" && angle > 0) {
      angle -= 1;
    }

    if (
      text[index] === "|" &&
      curly === 0 &&
      bracket === 0 &&
      angle === 0
    ) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }

  parts.push(text.slice(start));
  return parts;
}

function fandomTemplateToProse(inner: string, depth: number): string {
  if (depth > 4) return "";

  const parts = splitFandomTemplateParts(inner);
  const name = normalizeTitle(parts[0] ?? "");

  if (
    [
      "disambignew",
      "disambig",
      "disambiguation",
      "lead",
      "charactertop",
      "intro",
    ].includes(name)
  ) {
    for (const part of parts.slice(1)) {
      const equals = part.indexOf("=");
      if (equals < 0) continue;

      const key = normalizeTitle(part.slice(0, equals));
      if (["intro", "lead", "description", "text", "summary"].includes(key)) {
        return fandomWikitextToProse(part.slice(equals + 1), depth + 1);
      }
    }

    return "";
  }

  if (FANDOM_INLINE_TEMPLATES.has(name)) {
    for (const part of parts.slice(1)) {
      if (part.includes("=")) continue;
      if (part.trim()) return fandomWikitextToProse(part, depth + 1);
    }
  }

  return "";
}

/**
 * Converts a Fandom lead section (section 0 wikitext) into readable prose.
 * Infoboxes, navigation boxes, tables, references and galleries are dropped,
 * while inline name templates (nihongo/ruby) and the {{DisambigNew|intro=...}}
 * lead pattern used by some wikis are unwrapped so the actual character
 * definition can be verified.
 */
function fandomWikitextToProse(wikitext: string, depth = 0): string {
  if (depth > 4) return "";

  const text = wikitext
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<nowiki\b[^>]*>[\s\S]*?<\/nowiki>/gi, " ")
    .replace(/<nowiki\s*\/>/gi, " ");

  let out = "";
  let index = 0;

  while (index < text.length) {
    const two = text.slice(index, index + 2);

    if (two === "{{") {
      const match = findMatchingDelimiter(text, index + 2, "{{", "}}");
      out += ` ${fandomTemplateToProse(
        text.slice(index + 2, match.innerEnd),
        depth
      )} `;
      index = match.end;
      continue;
    }

    if (two === "{|") {
      const match = findMatchingDelimiter(text, index + 2, "{|", "|}");
      index = match.end;
      continue;
    }

    if (two === "[[") {
      const match = findMatchingDelimiter(text, index + 2, "[[", "]]");
      const inner = text.slice(index + 2, match.innerEnd);
      const pipe = inner.indexOf("|");
      const target = (pipe >= 0 ? inner.slice(0, pipe) : inner).trim();

      if (/^(?:file|image|category|:\s*category)\s*:/i.test(target)) {
        index = match.end;
        continue;
      }

      if (/^w:c:/i.test(target)) {
        if (pipe >= 0) {
          out += ` ${fandomWikitextToProse(inner.slice(pipe + 1), depth + 1)} `;
        }
      } else {
        const display = pipe >= 0 ? inner.slice(pipe + 1) : inner;
        const renderedDisplay = fandomWikitextToProse(display, depth + 1);
        const renderedTarget =
          renderedDisplay ||
          fandomWikitextToProse(pipe >= 0 ? inner.slice(0, pipe) : inner, depth + 1);
        out += ` ${renderedTarget} `;
      }

      index = match.end;
      continue;
    }

    if (text[index] === "<") {
      const close = text.indexOf(">", index);
      const tag = close >= 0 ? text.slice(index, close + 1) : "";

      if (/^<ref\b/i.test(tag)) {
        if (/\/>$/.test(tag)) {
          index = close + 1;
          continue;
        }

        const refEnd = text.toLowerCase().indexOf("</ref>", index + tag.length);
        index = refEnd >= 0 ? refEnd + 6 : close + 1;
        continue;
      }

      if (
        /^<(?:gallery|tabber|noinclude|includeonly|timeline|imagemap)\b/i.test(
          tag
        )
      ) {
        const tagName = tag.match(/^<([a-z]+)/i)?.[1]?.toLowerCase() ?? "";
        const endTag = `</${tagName}>`;
        const endIndex = text.toLowerCase().indexOf(endTag, index + tag.length);
        index = endIndex >= 0 ? endIndex + endTag.length : text.length;
        continue;
      }

      if (/^<br\b|^<\/(?:p|div|li|span|td|tr)\b/i.test(tag)) {
        out += " ";
      }

      index = close >= 0 ? close + 1 : text.length;
      continue;
    }

    out += text[index];
    index += 1;
  }

  out = out
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, " $1 ")
    .replace(/\[https?:\/\/\S+\]/g, " ")
    .replace(/'''''?/g, "")
    .replace(/'''?/g, "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/__[A-Z]+__/g, " ");

  return out.replace(/\s+/g, " ").trim();
}

function fandomForeignWikiLinks(
  text: string,
  subdomain: string
): string[] {
  const current = normalizeTitle(subdomain);
  const foreign = new Set<string>();
  const pattern = /\[\[\s*(?:w:c:|w:)([^:\]|]+):/gi;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text))) {
    const wiki = normalizeTitle(match[1] ?? "");
    if (wiki && wiki !== current && !wiki.includes(current)) {
      foreign.add(wiki);
    }
  }

  return [...foreign];
}

function hasForeignTopicCategory(
  categories: ReadonlyArray<string>,
  topicAliases: ReadonlyArray<string>
): boolean {
  return categories.some((category) => {
    const name = normalizeTitle(fandomCategoryName(category));
    if (!name) return false;

    return topicAliases.some((alias) => {
      const normalizedAlias = normalizeTitle(alias);
      if (normalizedAlias.length < 2) return false;

      return new RegExp(
        `\\bnon[- ]?${escapeRegExp(normalizedAlias)}\\b`
      ).test(name);
    });
  });
}

/**
 * The lead artwork must either be explicitly used by this page's own lead
 * section or clearly name the character. This rejects stale/generic page
 * images without relying on image search titles.
 */
function isFandomPageImageVerified(
  imageUrl: string,
  rawWikitext: string,
  name: string
): boolean {
  const filename = imageFilenameFromUrl(imageUrl);
  const stem = filename.replace(/\.[a-z0-9]{2,5}$/i, "").trim();
  const rawKey = normalizeTitle(rawWikitext);

  if (stem.length >= 2) {
    const stemKey = normalizeTitle(stem);
    if (stemKey && rawKey.includes(stemKey)) {
      return true;
    }
  }

  return imageConfirmsCharacterName(imageUrl, name);
}

export function __debugFandomLead(raw: string): string {
  return fandomWikitextToProse(raw);
}

function firstFandomSentence(prose: string): string {
  const sentences = splitLeadSentences(prose);
  return (sentences[0] ?? prose).trim();
}

function hasExplicitFandomCharacterCategory(
  categories: ReadonlyArray<string>
): boolean {
  return categories.some((category) => isCharacterFandomCategory(category));
}

function isFandomPlainDisambiguation(raw: string, prose: string): boolean {
  if (FANDOM_PLAIN_DISAMBIGUATION_PATTERN.test(prose.slice(0, 500))) {
    return true;
  }

  const templateIndex = raw.search(
    /\{\{\s*(?:disambig(?:uation)?(?:new)?|disambig)\b/i
  );
  if (templateIndex < 0) return false;

  const segment = raw.slice(templateIndex, templateIndex + 1400);
  return !/\|\s*(?:intro|lead|description|summary|text)\s*=/i.test(
    segment.slice(0, 800)
  );
}

function fandomLeadProperlyNamesSubject(
  raw: string,
  prose: string,
  name: string
): boolean {
  const core = cleanName(name).replace(/^(?:The|A|An)\s+/i, "").trim();
  const normalizedCore = normalizeTitle(core);
  if (!core || !normalizedCore) return false;

  const boldPattern = /'''([^'\n]{1,120})'''/g;
  let match: RegExpExecArray | null;

  while ((match = boldPattern.exec(raw))) {
    const cleanedBold = (match[1] ?? "")
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
      .replace(/\{\{[^{}]*\}\}/g, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/''/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const normalizedBold = normalizeTitle(cleanedBold);
    if (!normalizedBold) continue;

    if (
      normalizedBold === normalizedCore ||
      normalizedBold.startsWith(`${normalizedCore} `) ||
      normalizedBold.includes(normalizedCore)
    ) {
      const first = cleanedBold.replace(/^[^A-Za-z0-9]+/, "").charAt(0);
      return /[A-Z]/.test(first);
    }
  }

  const escaped = escapeRegExp(core);
  return new RegExp(
    `(?:^|[^A-Za-z0-9])${escaped}(?:[^A-Za-z0-9]|$)`
  ).test(prose.slice(0, 450));
}

const FANDOM_NAME_HONORIFICS = new Set([
  "mr", "mrs", "ms", "miss", "missus", "dr", "doctor", "prof", "professor",
  "sir", "madam", "lady", "lord", "master", "mistress", "captain", "cpt",
  "sensei", "san", "chan", "kun", "sama", "senpai", "kohai",
]);

function fandomLeadConfirmsName(
  prose: string,
  raw: string,
  name: string
): boolean {
  const normalizedTitle = normalizeTitle(cleanName(name));
  if (!normalizedTitle) return false;

  const leadWindow = prose.slice(0, 700);
  const leadNorm = normalizeTitle(leadWindow);
  if (leadNorm.includes(normalizedTitle)) return true;

  const tokens = normalizedTitle
    .split(" ")
    .filter(
      (token) =>
        token.length >= 2 &&
        !FANDOM_TITLE_CONNECTORS.has(token) &&
        !FANDOM_NAME_HONORIFICS.has(token) &&
        !FANDOM_ROLE_WORDS.has(token) &&
        !/^\d+$/.test(token)
    );

  if (!tokens.length) return false;

  const leadTokenSet = new Set(leadNorm.split(" ").filter(Boolean));
  const leadCompact = leadNorm.replace(/ /g, "");
  const allInLead = tokens.every(
    (token) =>
      leadTokenSet.has(token) ||
      (token.length >= 5 && leadCompact.includes(token))
  );
  if (allInLead) return true;

  // Some wikis list a character's full legal name (including middle names)
  // only in the infobox while the lead uses the shorter article title.
  const infoboxNameFields = [
    ...raw.matchAll(
      /\|\s*(?:name|full[ _]?name|real[ _]?name|box title|title1)\s*=\s*([^\n|}]+)/gi
    ),
  ]
    .map((match) => match[1] ?? "")
    .join(" ");
  const infoboxNorm = normalizeTitle(infoboxNameFields);
  if (!infoboxNorm) return false;

  const infoboxTokens = new Set(infoboxNorm.split(" ").filter(Boolean));
  const infoboxCompact = infoboxNorm.replace(/ /g, "");
  const allInInfobox = tokens.every(
    (token) =>
      infoboxTokens.has(token) ||
      (token.length >= 5 && infoboxCompact.includes(token))
  );

  return allInInfobox && leadNorm.includes(tokens[0]);
}

/**
 * A Fandom page is accepted only after its lead section verifies a real
 * individual character for the selected franchise. Cross-wiki debut links,
 * explicit non-franchise categories and strict-evidence wikis catch
 * crossover-only guests (for example Dr. Slump / Nekomajin pages on the
 * Dragon Ball wiki), while plain wiki membership, categories or image search
 * titles are never enough.
 */
function isVerifiedFandomCharacterPage(
  page: FandomPage,
  options: {
    subdomain: string;
    topicAliases: ReadonlyArray<string>;
    imageUrl?: string;
    categories: ReadonlyArray<string>;
    requireTopicEvidence: boolean;
    fromCharacterCategory: boolean;
    /**
     * Curated allowlist pages are already confirmed transformation pages.
     * Some of them use a wiki-specific {{Disambig|main=...}} hatnote to link
     * their normal form or debut episode, which is not a real disambiguation
     * page, so that check is skipped for them.
     */
    curatedAllowlist?: boolean;
  }
): boolean {
  const title = page.title?.trim() ?? "";
  const name = cleanName(title);
  const raw = page.revisions?.[0]?.slots?.main?.["*"] ?? "";

  if (!title || !name || !raw) {
    return false;
  }

  if (
    !isFandomTitleCandidate(title) ||
    NON_CHARACTER_TITLE.test(title) ||
    NON_INDIVIDUAL_TITLE.test(title) ||
    isFandomUnnamedTitle(title) ||
    isFandomGroupOrDescriptorTitle(title)
  ) {
    return false;
  }

  if (options.categories.some(isHardRejectFandomCategory)) {
    return false;
  }

  if (hasForeignTopicCategory(options.categories, options.topicAliases)) {
    return false;
  }

  const hasCharacterEvidence =
    options.fromCharacterCategory ||
    hasExplicitFandomCharacterCategory(options.categories);

  if (!hasCharacterEvidence) {
    return false;
  }

  if (
    options.categories.some(isNonCharacterFandomCategory) &&
    !hasCharacterEvidence
  ) {
    return false;
  }

  if (
    !options.curatedAllowlist &&
    isFandomPlainDisambiguation(raw, fandomWikitextToProse(raw))
  ) {
    return false;
  }

  const prose = fandomWikitextToProse(raw);
  if (prose.length < 40) {
    return false;
  }

  const leadWindow = prose.slice(0, 700);
  const firstSentence = firstFandomSentence(prose);

  if (FANDOM_MULTIPLE_SUBJECT_PATTERN.test(prose.slice(0, 400))) {
    return false;
  }

  if (
    FANDOM_REAL_PERSON_DEFINITION.test(firstSentence) &&
    !/\b(?:fictional|fictitious|fictive|character)\b/i.test(firstSentence)
  ) {
    return false;
  }

  if (
    FANDOM_GROUP_OR_WORK_DEFINITION.test(firstSentence) ||
    FANDOM_GROUP_OR_WORK_DEFINITION.test(prose.slice(0, 320))
  ) {
    return false;
  }

  if (!/\b(?:is|was|are|were|refers? to|known as|teaches)\b/i.test(leadWindow)) {
    return false;
  }

  if (isGenericFandomTitle(title)) {
    const strongCategory = hasStrongFandomCharacterCategory(
      options.categories
    );
    if (
      !strongCategory &&
      !fandomLeadProperlyNamesSubject(raw, prose, name)
    ) {
      return false;
    }
  }

  if (!fandomLeadConfirmsName(prose, raw, name)) {
    return false;
  }

  if (options.imageUrl && !isFandomPageImageVerified(options.imageUrl, raw, name)) {
    return false;
  }

  const leadHasTopic = mentionsAnyAlias(firstSentence, options.topicAliases);
  const categoryHasTopic = options.categories.some((category) =>
    mentionsAnyAlias(category, options.topicAliases)
  );

  if (options.requireTopicEvidence && !leadHasTopic && !categoryHasTopic) {
    return false;
  }

  // An infobox whose debut/origin fields point at another community wiki
  // documents a character imported from that franchise, not a native one.
  const withoutRefs = raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const originFields = withoutRefs
    .split("\n")
    .filter((line) => FANDOM_ORIGIN_FIELD.test(line))
    .join("\n");

  if (fandomForeignWikiLinks(originFields, options.subdomain).length > 0) {
    return false;
  }

  if (
    options.imageUrl &&
    !isUsableCharacterIdentity({
      id: "fandom-preview",
      name,
      universe: "",
      extract: "",
      imageUrl: options.imageUrl,
    })
  ) {
    return false;
  }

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
  // Jerry Mouse). Only merge those when the longer title is the single name
  // followed by an obvious species/descriptor word. Otherwise distinct
  // characters such as "Goku" and "Goku Black" would collide.
  const singleNameSuffixes = new Set([
    "cat",
    "mouse",
    "pig",
    "dog",
    "duck",
    "rabbit",
    "bunny",
    "bird",
    "robot",
    "alien",
    "monkey",
    "turtle",
    "hedgehog",
    "kid",
    "boy",
    "girl",
    "man",
    "woman",
  ]);

  if (leftTokens.length === 1 || rightTokens.length === 1) {
    const single = leftTokens.length === 1 ? leftTokens[0] : rightTokens[0];
    const longer = leftTokens.length === 1 ? rightTokens : leftTokens;

    return (
      longer.length === 2 &&
      single.length >= 3 &&
      longer[0] === single &&
      singleNameSuffixes.has(longer[1])
    );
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
  stat?: { name?: string };
}

interface PokemonAbilitySlot {
  ability?: { name?: string };
  is_hidden?: boolean;
}

interface PokemonApiResponse {
  id?: number;
  name?: string;
  species?: { name?: string; url?: string };
  types?: PokemonTypeSlot[];
  stats?: PokemonStatSlot[];
  abilities?: PokemonAbilitySlot[];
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
  varieties?: Array<{
    is_default?: boolean;
    pokemon?: { name?: string; url?: string };
  }>;
}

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
  /** Base-stat total of the strongest canonical form (base, Mega, Primal, ...). */
  baseStatTotal: number;
  peakFormName: string;
  peakSpeed: number;
  peakOffense: number;
  abilities: string[];
  isLegendary: boolean;
  isMythical: boolean;
  tier: StrengthTier;
}

// A large pool is sampled each game so every Pokémon strength band has enough
// verified candidates. Final evolutions at ~160 chains enrich in a few
// seconds, and repeat games reuse cached PokéAPI records.
const POKEAPI_POOL_MULTIPLIER = 6;
const POKEAPI_MIN_POOL = 100;
const POKEAPI_MAX_POOL = 180;
const POKEAPI_EXPANDED_MAX_POOL = 300;
const POKEAPI_CHAIN_CONCURRENCY = 12;
const POKEAPI_ENRICH_CONCURRENCY = 12;

/**
 * Pokémon-only roster mix, mapped onto the shared internal tiers:
 * average = basic, strong = medium evolved, very_strong = strong,
 * rare_elite = rare/epic, legendary = legendary/mythical.
 *
 * For 10 characters this targets 0-1 basic, 2 medium, 3 strong, 2 rare/epic
 * and 2-3 legendary/mythical.
 */
const POKEMON_TIER_WEIGHTS: Record<StrengthTier, number> = {
  average: 0.05,
  strong: 0.2,
  very_strong: 0.3,
  rare_elite: 0.2,
  legendary: 0.25,
};

// Weak basic picks are capped at one per game regardless of roster size.
const POKEMON_TIER_CAPS: Partial<Record<StrengthTier, number>> = {
  average: 1,
};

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

function pokemonBaseStatTotal(pokemon: PokemonApiResponse): number {
  return (pokemon.stats ?? []).reduce(
    (total, stat) => total + (stat.base_stat ?? 0),
    0
  );
}

function pokemonStatValue(pokemon: PokemonApiResponse, statName: string): number {
  const slot = (pokemon.stats ?? []).find(
    (stat) => stat.stat?.name?.toLowerCase() === statName
  );
  return slot?.base_stat ?? 0;
}

function pokemonAbilitySlugs(pokemon: PokemonApiResponse): string[] {
  const seen = new Set<string>();
  const abilities: string[] = [];

  for (const slot of pokemon.abilities ?? []) {
    const slug = slot.ability?.name?.trim().toLowerCase();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    abilities.push(slug);
  }

  return abilities;
}

const PEAK_FORM_PREFIXES: Record<string, string> = {
  mega: "Mega",
  primal: "Primal",
  gmax: "Gigantamax",
  eternamax: "Eternamax",
  ultra: "Ultra",
  origin: "Origin",
  therian: "Therian",
  crowned: "Crowned",
  black: "Black",
  white: "White",
  resolute: "Resolute",
  complete: "Complete",
  hero: "Hero",
  school: "School",
  blade: "Blade",
  shield: "Shield",
  dusk: "Dusk Mane",
  dawn: "Dawn Wings",
  ice: "Ice Rider",
  shadow: "Shadow Rider",
  stellar: "Stellar",
  terastal: "Terastal",
  rapid: "Rapid Strike",
  single: "Single Strike",
  bloodmoon: "Bloodmoon",
  wellspring: "Wellspring",
  hearthflame: "Hearthflame",
  cornerston: "Cornerstone",
};

/** Builds a canonical peak-form label such as "Primal Kyogre" or "Mega Diancie". */
function formatPokemonPeakFormName(
  displayName: string,
  formSlug: string,
  speciesSlug: string
): string {
  const normalizedForm = formSlug.trim().toLowerCase();
  const normalizedSpecies = speciesSlug.trim().toLowerCase();
  if (!normalizedForm || normalizedForm === normalizedSpecies) {
    return displayName;
  }

  const prefix = `${normalizedSpecies}-`;
  if (!normalizedForm.startsWith(prefix)) {
    return displayName;
  }

  const tokens = normalizedForm
    .slice(prefix.length)
    .split("-")
    .filter(Boolean);
  if (tokens.length === 0) return displayName;

  const nameParts: string[] = [];
  const trailingParts: string[] = [];

  for (const token of tokens) {
    if (token === "x" || token === "y") {
      trailingParts.push(token.toUpperCase());
    } else if (PEAK_FORM_PREFIXES[token]) {
      nameParts.push(PEAK_FORM_PREFIXES[token]);
    } else {
      nameParts.push(formatPokemonSlug(token));
    }
  }

  if (nameParts.length === 0) return displayName;

  const trailing = trailingParts.length > 0 ? ` ${trailingParts.join(" ")}` : "";
  const knownPrefix = tokens.some(
    (token) => PEAK_FORM_PREFIXES[token] && token !== "x" && token !== "y"
  );

  if (knownPrefix) {
    return `${nameParts.join(" ")} ${displayName}${trailing}`;
  }

  return `${displayName} (${formatPokemonSlug(tokens.join("-"))})${trailing}`;
}

async function fetchPokemonForm(name: string): Promise<PokemonApiResponse | null> {
  const slug = name.trim().toLowerCase();
  if (!slug) return null;
  const cacheKey = `pokemon:form:${slug}`;
  const cached = readPokemonCache<PokemonApiResponse>(cacheKey);
  if (cached) return cached;

  try {
    const data = await fetchJson<PokemonApiResponse>(
      `${POKEAPI_BASE}/pokemon/${encodeURIComponent(slug)}`
    );
    if (data.id) {
      writePokemonCache(cacheKey, data);
    }
    return data;
  } catch (error) {
    console.warn(`PokéAPI form lookup "${slug}" failed:`, error);
    return null;
  }
}

function isFormOfSpecies(
  pokemon: PokemonApiResponse,
  speciesId: number,
  speciesSlug: string
): boolean {
  const formSlug = pokemon.name?.trim().toLowerCase() ?? "";
  const linkedSpeciesId = pokemon.species?.url
    ? parsePokemonId(pokemon.species.url)
    : null;
  if (!pokemon.id || linkedSpeciesId !== speciesId || !formSlug) return false;
  const normalizedSpecies = speciesSlug.trim().toLowerCase();
  return (
    formSlug === normalizedSpecies ||
    formSlug.startsWith(`${normalizedSpecies}-`)
  );
}

function isStrongerPeakForm(
  candidate: PokemonApiResponse,
  current: PokemonApiResponse
): boolean {
  const candidateBst = pokemonBaseStatTotal(candidate);
  const currentBst = pokemonBaseStatTotal(current);
  if (candidateBst !== currentBst) return candidateBst > currentBst;

  const candidateTempo =
    Math.max(
      pokemonStatValue(candidate, "attack"),
      pokemonStatValue(candidate, "special-attack")
    ) + pokemonStatValue(candidate, "speed");
  const currentTempo =
    Math.max(
      pokemonStatValue(current, "attack"),
      pokemonStatValue(current, "special-attack")
    ) + pokemonStatValue(current, "speed");
  return candidateTempo > currentTempo;
}

/**
 * Resolves the species' strongest canonical form. PokéAPI exposes Mega,
 * Primal, Crowned, Complete and other battle forms as separate varieties, so
 * peak BST and peak stats are verified rather than assumed from the base form.
 */
export async function resolvePeakPokemonForm(
  basePokemon: PokemonApiResponse,
  species: PokemonSpeciesResponse,
  speciesSlug: string,
  speciesId: number
): Promise<PokemonApiResponse> {
  const peakCacheKey = `pokemon:peak-form:${speciesId}`;
  const cached = readPokemonCache<PokemonApiResponse>(peakCacheKey);
  if (cached && isFormOfSpecies(cached, speciesId, speciesSlug)) {
    return cached;
  }

  const baseSlug = basePokemon.name?.trim().toLowerCase() ?? "";
  const extraNames = [
    ...new Set(
      (species.varieties ?? [])
        .map((variety) => variety.pokemon?.name?.trim().toLowerCase() ?? "")
        .filter((name) => name.length > 0 && name !== baseSlug)
    ),
  ];

  const extraForms = (
    await runWithConcurrency(extraNames, 4, (name) => fetchPokemonForm(name))
  ).filter(
    (form): form is PokemonApiResponse =>
      form !== null && isFormOfSpecies(form, speciesId, speciesSlug)
  );

  const candidates = [basePokemon, ...extraForms].filter((form) =>
    isFormOfSpecies(form, speciesId, speciesSlug)
  );
  const peak = candidates.reduce((best, candidate) =>
    isStrongerPeakForm(candidate, best) ? candidate : best
  );

  writePokemonCache(peakCacheKey, peak);
  return peak;
}

/**
 * Enriches a final-evolution species with peak-form typing, base-stat total,
 * abilities, legendary/mythical flags, generation, and official artwork.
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

  const speciesUrlId = pokemon.species?.url
    ? parsePokemonId(pokemon.species.url)
    : null;
  const speciesSlug = species.name?.trim() ?? "";
  const pokemonFormName = pokemon.name?.trim() ?? "";

  // Identity check: the Pokémon record, its species record, and the
  // evolution-chain leaf must all describe the exact same Pokédex number and
  // species.  Forms of the same species (e.g. "deoxys-normal") are accepted
  // only when the form slug is prefixed by that species slug.
  if (
    !pokemon.id ||
    !species.id ||
    pokemon.id !== leaf.id ||
    species.id !== leaf.id ||
    speciesUrlId !== leaf.id ||
    !speciesSlug ||
    speciesSlug.toLowerCase() !== leaf.name.trim().toLowerCase() ||
    !pokemonFormName ||
    (pokemonFormName.toLowerCase() !== speciesSlug.toLowerCase() &&
      !pokemonFormName
        .toLowerCase()
        .startsWith(`${speciesSlug.toLowerCase()}-`))
  ) {
    console.warn(
      `Skipping Pokémon "${leaf.name}" — PokéAPI identity did not match species #${leaf.id}.`
    );
    return null;
  }

  const englishName = species.names
    ?.find((entry) => entry.language?.name === "en")
    ?.name?.trim();

  if (!englishName) {
    console.warn(
      `Skipping Pokémon "${leaf.name}" — PokéAPI returned no verified English species name.`
    );
    return null;
  }

  const displayName = englishName;
  const peakPokemon = await resolvePeakPokemonForm(
    pokemon,
    species,
    speciesSlug,
    leaf.id
  );

  const types = (peakPokemon.types ?? [])
    .slice()
    .sort((left, right) => (left.slot ?? 0) - (right.slot ?? 0))
    .map((slot) => slot.type?.name ?? "")
    .filter(Boolean);

  const baseStatTotal = pokemonBaseStatTotal(peakPokemon);
  const isDefaultForm =
    (peakPokemon.name ?? "").trim().toLowerCase() ===
    (pokemon.name ?? "").trim().toLowerCase();
  const peakFormName = isDefaultForm
    ? displayName
    : formatPokemonPeakFormName(
        displayName,
        peakPokemon.name ?? speciesSlug,
        speciesSlug
      );
  const abilities = pokemonAbilitySlugs(peakPokemon);
  const peakSpeed = pokemonStatValue(peakPokemon, "speed");
  const peakOffense = Math.max(
    pokemonStatValue(peakPokemon, "attack"),
    pokemonStatValue(peakPokemon, "special-attack")
  );

  // Image identity: only accept official artwork keyed to this exact Pokédex
  // number.  Anything else (or a missing sprite) uses the ID-keyed artwork
  // path rather than an unverified URL.
  const officialArtwork =
    pokemon.sprites?.other?.["official-artwork"]?.front_default?.trim() ?? "";
  const expectedArtworkPattern = new RegExp(
    `^https://raw\\.githubusercontent\\.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${leaf.id}\\.png$`,
    "i"
  );
  const artworkUrl = expectedArtworkPattern.test(officialArtwork)
    ? officialArtwork
    : `${POKEAPI_ARTWORK_BASE}/${leaf.id}.png`;

  const isLegendary = species.is_legendary === true;
  const isMythical = species.is_mythical === true;

  let tier: StrengthTier;

  if (isLegendary || isMythical) {
    tier = "legendary";
  } else if (baseStatTotal >= 540) {
    tier = "rare_elite";
  } else if (baseStatTotal >= 480) {
    tier = "very_strong";
  } else if (baseStatTotal >= 430) {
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
    peakFormName,
    peakSpeed,
    peakOffense,
    abilities,
    isLegendary,
    isMythical,
    tier,
  };
}

export interface PokemonDiscoveryDetails {
  characters: CharacterInfo[];
  /** Internal selection details used only by tests and diagnostics. */
  selected: BalancedCandidate[];
  poolSize: number;
}

export interface PokemonDiscoveryOptions {
  /** Expanded verified pool size used when rotation needs more candidates. */
  poolSize?: number;
  /** Stable IDs from the immediately previous game in this universe. */
  previousCharacterIds?: ReadonlySet<string>;
  /** Stable IDs used in the recent rotation window. */
  recentCharacterIds?: ReadonlySet<string>;
  /** Skip the in-memory recent-selection list (composition handles it). */
  skipRecentTracking?: boolean;
}

/**
 * Pokémon discovery exclusively through PokéAPI.
 *
 * Evolution chains are inspected so only final evolutions are considered, and
 * at most one Pokémon per evolutionary family is ever returned. The candidate
 * pool is sampled large enough that every strength band has verified options,
 * then selected with a Pokémon-specific mix that favours strong, rare and
 * fully evolved Pokémon while allowing multiple legendary/mythical picks.
 */
export async function discoverFromPokemonDetailed(
  sourceTopic: string,
  requested: number,
  appearancePreference?: AppearancePreference,
  options: PokemonDiscoveryOptions = {}
): Promise<PokemonDiscoveryDetails> {
  const requestedClamped = Math.max(
    1,
    Math.min(Math.trunc(requested) || 10, 30)
  );

  const chainIds = await getPokemonEvolutionChainIds();

  if (chainIds.length === 0) {
    throw new Error("PokéAPI evolution data is unavailable right now.");
  }

  const defaultPoolTarget = Math.min(
    POKEAPI_MAX_POOL,
    Math.max(requestedClamped * POKEAPI_POOL_MULTIPLIER, POKEAPI_MIN_POOL)
  );
  const poolTarget = Math.min(
    POKEAPI_EXPANDED_MAX_POOL,
    Math.max(
      defaultPoolTarget,
      Math.max(1, Math.trunc(options.poolSize ?? 0) || defaultPoolTarget)
    )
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

  // Pokémon uses the shared weighted sampler with a stronger tier mix:
  // evolution-family uniqueness, type/generation variety, recency penalties
  // and the final shuffle are all preserved.
  const verifiedUniverse = resolveTopic(sourceTopic).canonical;
  const balancedPool: CharacterInfo[] = candidates
    .map((candidate) => ({
      id: `pokemon-${candidate.speciesName}`,
      name: candidate.displayName,
      universe: sourceTopic,
      extract: "",
      imageUrl: candidate.artworkUrl,
      sourcePopularity: candidate.baseStatTotal,
      fixedTier: candidate.tier,
      groupKey: candidate.familyKey,
      sourceVerified: true,
      sourceUniverse: verifiedUniverse,
      combat: buildCombatProfile({
        baseStatTotal: candidate.baseStatTotal,
        types: candidate.types,
        abilities: candidate.abilities,
        peakSpeed: candidate.peakSpeed,
        peakOffense: candidate.peakOffense,
        peakFormName: candidate.peakFormName,
        isLegendary: candidate.isLegendary,
        isMythical: candidate.isMythical,
      }),
      traits: [
        ...(candidate.types[0] ? [`type:${candidate.types[0]}`] : []),
        `generation:${candidate.generation}`,
      ],
    }))
    .filter((candidate) =>
      isVerifiedCharacterForUniverse(candidate, verifiedUniverse)
    );

  const tierWeights =
    appearancePreference === "strongest-transformations"
      ? {
          ...POKEMON_TIER_WEIGHTS,
          legendary: 0.32,
          rare_elite: 0.25,
          very_strong: 0.3,
          strong: 0.13,
          average: 0,
        }
      : POKEMON_TIER_WEIGHTS;
  const tierCaps =
    appearancePreference === "strongest-transformations"
      ? { ...POKEMON_TIER_CAPS, average: 0 }
      : POKEMON_TIER_CAPS;

  const selectionOptions: SelectionOptions = {
    universeKey: `pokemon:${normalizeTopic(sourceTopic)}`,
    preferNewTraits: true,
    tierWeights,
    tierCaps,
    skipRecentTracking: Boolean(options.skipRecentTracking),
  };
  const previousIds = options.previousCharacterIds ?? new Set<string>();
  const recentIds = options.recentCharacterIds ?? new Set<string>();
  const hasRotationHistory = previousIds.size > 0 || recentIds.size > 0;
  const selected = hasRotationHistory
    ? selectRotationAwareRoster(
        balancedPool,
        requestedClamped,
        selectionOptions,
        previousIds,
        recentIds,
        Boolean(options.skipRecentTracking)
      )
    : selectBalancedRoster(balancedPool, requestedClamped, selectionOptions);

  if (selected.length < requestedClamped) {
    console.warn(
      `Pokémon discovery returned ${selected.length} of ${requestedClamped} ` +
        `requested characters because the verified pool was too small.`
    );
  }

  return {
    characters: toPublicRoster(selected),
    selected,
    poolSize: candidates.length,
  };
}

export async function discoverFromPokemon(
  sourceTopic: string,
  requested: number,
  appearancePreference?: AppearancePreference
): Promise<CharacterInfo[]> {
  const { characters } = await discoverFromPokemonDetailed(
    sourceTopic,
    requested,
    appearancePreference
  );
  return characters;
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
                alternative
              }
              image {
                large
              }
              description(asHtml: false)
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

/**
 * Detects crossover/collaboration titles (e.g. "NARUTO×NINKU") unless the
 * requested topic's own title uses the same marker (e.g. "Hunter x Hunter").
 * A crossover's cast mixes characters from other franchises, so it cannot be a
 * trustworthy source of characters for the selected universe.
 */
const ANILIST_CROSSOVER_MARKER =
  /[×✕✖＆&＋+]|\bx\b|\bvs\.?\b|\bversus\b|\bcrossover\b|\bcollab(?:oration)?\b|\bfeat(?:uring|\.)?\b|\bmeets?\b/i;

function matchCount(value: string, pattern: RegExp): number {
  const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
  return value.match(global)?.length ?? 0;
}

function isAniListCrossoverTitle(
  media: AniListMedia,
  searchTitle: string
): boolean {
  const targetMarkers = matchCount(searchTitle, ANILIST_CROSSOVER_MARKER);

  for (const rawTitle of [media.title?.english, media.title?.romaji]) {
    const title = (rawTitle ?? "").normalize("NFD");
    if (!title) continue;

    if (targetMarkers === 0) {
      if (ANILIST_CROSSOVER_MARKER.test(title)) {
        return true;
      }
      continue;
    }

    // Topic itself contains a marker (e.g. "Hunter x Hunter"): only treat the
    // media as a crossover when it adds more marker occurrences than the topic.
    if (matchCount(title, ANILIST_CROSSOVER_MARKER) > targetMarkers) {
      return true;
    }
  }

  return false;
}

/**
 * Verifies the image is AniList's character portrait for this exact character
 * node (the CDN filename is prefixed with "b<characterId>-"), not an unrelated
 * image or a similarly named character.
 */
function isVerifiedAniListImage(
  imageUrl: string,
  characterId: number
): boolean {
  try {
    const url = new URL(imageUrl);
    if (!/(^|\.)anilist\.(?:co|com)$/i.test(url.hostname)) {
      return false;
    }

    const filename = imageFilenameFromUrl(imageUrl);
    return (
      /\/anilistcdn\/character\//i.test(url.pathname) &&
      new RegExp(`^b${characterId}-[a-z0-9]+\\.(?:png|jpe?g|webp)$`, "i").test(
        filename
      )
    );
  } catch {
    return false;
  }
}

function sanitizeAniListAliases(
  aliases: ReadonlyArray<string | undefined> | undefined,
  primaryName: string
): string[] {
  const primaryKey = normalizeTitle(primaryName);
  const result: string[] = [];
  const seen = new Set<string>([primaryKey]);

  for (const raw of aliases ?? []) {
    const alias = (raw ?? "").replace(/\s+/g, " ").trim();
    if (!alias || alias.length < 2 || alias.length > 80) continue;

    const key = normalizeTitle(alias);
    if (!key || key === primaryKey || seen.has(key)) continue;
    if (GENERIC_CHARACTER_NAMES.test(alias)) continue;

    seen.add(key);
    result.push(alias);
    if (result.length >= 16) break;
  }

  return result;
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
    .filter((media) => !isAniListCrossoverTitle(media, searchTitle))
    .sort((left, right) => (right.popularity ?? 0) - (left.popularity ?? 0));

  const characters: CharacterInfo[] = [];
  const seen = new Set<number>();
  const verifiedUniverse = resolveTopic(universe).canonical;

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
        name.length < 2 ||
        GENERIC_CHARACTER_NAMES.test(name) ||
        !/^https:\/\//i.test(imageUrl) ||
        ANILIST_DEFAULT_IMAGE.test(imageUrl) ||
        !isVerifiedAniListImage(imageUrl, node.id)
      ) {
        continue;
      }

      const aliases = sanitizeAniListAliases(node.name?.alternative, name);

      seen.add(node.id);
      characters.push({
        id: `anilist-${node.id}`,
        name,
        universe,
        extract: "",
        imageUrl,
        sourcePopularity:
          node.favourites && node.favourites > 0
            ? node.favourites
            : (media.popularity ?? 0) / 100,
        classificationText: `${edge.role ?? ""} ${node.description ?? ""}`,
        sourceRole: edge.role ?? undefined,
        sourceVerified: true,
        sourceUniverse: verifiedUniverse,
        sourceAliases: aliases,
        sourceAnime: true,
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
 * Replaces AniList screenshots with the curated Solo Leveling Wiki portraits
 * so every card clearly identifies the exact character. If the wiki image
 * lookup is temporarily unavailable the existing verified image is kept.
 */
async function applySoloLevelingPinnedImages(
  characters: CharacterInfo[]
): Promise<CharacterInfo[]> {
  if (!characters.length) return characters;

  const imageByCharacterName = new Map(
    SOLO_LEVELING_ROSTER_ENTRIES.map((entry) => [entry.name, entry.image])
  );
  const filenames = characters
    .map((character) => imageByCharacterName.get(character.name))
    .filter((filename): filename is string => Boolean(filename));

  if (!filenames.length) return characters;

  const resolved = await resolveFandomImageUrls("solo-leveling", filenames);
  if (!resolved.size) return characters;

  return characters.map((character) => {
    const filename = imageByCharacterName.get(character.name);
    if (!filename) return character;
    const imageUrl = resolved.get(normalizeFandomFilenameKey(filename));
    return imageUrl ? { ...character, imageUrl } : character;
  });
}

/**
 * AniList discovery – searches anime and manga titles by name and returns the
 * main and supporting cast of the best-matching series.  This covers any anime
 * or manga topic, including ones with no community wiki configured.
 */
export async function discoverFromAniList(
  topic: string,
  requested: number,
  searchTitle: string = topic,
  poolSize?: number
): Promise<CharacterInfo[]> {
  const requestedClamped = Math.max(1, Math.min(requested, 30));
  const search = searchTitle.trim() || topic.trim();
  const defaultLimit = Math.min(
    ANILIST_MAX_POOL,
    Math.max(ANILIST_CHARACTER_PAGE_SIZE * 2, requestedClamped * 4)
  );
  const limit = Math.min(
    ANILIST_EXPANDED_MAX_POOL,
    Math.max(
      defaultLimit,
      Math.max(1, Math.trunc(poolSize ?? 0) || defaultLimit)
    )
  );
  const cacheKey = `anilist:${normalizeTopic(search)}:${requestedClamped}:${limit}`;
  const cached = readCache<CharacterInfo[]>(anilistCache, cacheKey);

  if (cached) {
    return cached;
  }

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

  if (isSoloLevelingTopic(topic) || isSoloLevelingTopic(search)) {
    pool = applySoloLevelingRosterRules(pool);
    pool = await applySoloLevelingPinnedImages(pool);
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
  /\b(characters?|protagonists?|antagonists?|villains?|heroes|heroines?)\b/i;

const WIKIPEDIA_NON_CHARACTER_CATEGORY =
  /\b(images?|files?|templates?|lists?|redirects?|stubs?|actors?|actresses?|voice|people|films?|novels?|books?|games?|episodes?|seasons?|franchises?|media|artists?|writers?|illustrators?|merchandise|locations?|soundtracks?|featured topics?|good content|good articles?|userboxes?|wikipedia|introduced in|debuts?|by year|by franchise|categories|categorization)\b/i;

const WIKIPEDIA_NON_CHARACTER_GROUP_TITLE =
  /\b(army|faction|organi[sz]ations?|clan|village|team|empire|kingdom|company|corporation|guild|fleet|civilization|species|race|planet|country|republic|corps|squad|brigade|division|institute|academy|school|university|hospital|police|government|military|navy|air force)\b/i;

const WIKIPEDIA_GROUP_DEFINITION =
  /\b(?:is|was|are)\s+(?:a|an|the)?\s*(?:(?:fictional|fictitious|fictive|ancient|secret|evil|criminal|terrorist|military|political|religious|powerful|major|minor|recurring|famous|notorious|special)\s+){0,3}(?:organi[sz]ations?|factions?|arm(?:y|ies)|clans?|groups?|teams?|squads?|villages?|nations?|countries|kingdoms?|empires?|corporations?|companies|institutions?|schools?|academies|religions?|cults?|races?|species|tribes?|families|governments?|agencies|militias?|syndicates?|gangs?|councils?|committees?|fleets?|divisions?|unions?|alliances?|networks?)\b/i;

// A character lead must define a fictional individual, not an actor, real
// person, film, organization, species, or other non-character article.
const WIKIPEDIA_REAL_PERSON_PROFESSION =
  /\b(actor|actress|voice actor|seiyuu|singer|musician|rapper|director|producer|screenwriter|author|writer|illustrator|manga artist|novelist|comedian|model|politician|wrestler|footballer|athlete|businessman|businesswoman|entrepreneur|presenter|announcer)\b/i;

const WIKIPEDIA_CHARACTER_ROLE_DEFINITION =
  /\b(?:is|was|are)\s+(?:a|an|the)?\s*(?:(?:fictional|fictitious|fictive|main|central|lead|titular|recurring|supporting|minor|major|secondary|primary|eponymous|female|male|young|teenage|anthropomorphic|Japanese|manga|anime|comic|video game|film|movie|television|tv|cartoon|virtual|superhero|supervillain)\s+){0,4}(?:characters?|protagonists?|antagonists?|heroes?|heroines?|villains?|deuteragonists?|tritagonists?|mascots?)\b/i;

const WIKIPEDIA_ONE_OF_DEFINITION =
  /\b(?:is|was|are)\s+one\s+of\s+(?:the\s+)?(?:(?:main|central|lead|titular|recurring|supporting|minor|major|primary|secondary|eponymous|fictional|fictitious|female|male|young|teenage|Japanese|manga|anime|comic|video game|film|movie|television|tv|cartoon)\s+){0,4}(?:characters?|protagonists?|antagonists?|heroes?|heroines?|villains?|deuteragonists?|tritagonists?)\b/i;

const WIKIPEDIA_FICTIONAL_BEING_DEFINITION =
  /\b(?:is|was|are)\s+(?:a|an|the)?\s*(?:fictional|fictitious|fictive)\s+(?:(?:Japanese|female|male|young|teenage|anthropomorphic|main|central|lead|titular|recurring|supporting|minor|major|manga|anime|comic|video game|film|movie)\s+){0,3}(?:ninjas?|shinobi|pirates?|samurai|warriors?|swordsm(?:a|e)n|fighters?|demons?|devils?|deit(?:y|ies)|gods?|goddesses?|spirits?|ghosts?|creatures?|monsters?|robots?|androids?|cyborgs?|aliens?|mutants?|witches|wizards?|vampires?|dragons?|fairies|fairy|angels?|mermaids?|animals?|cats?|dogs?|mice|mouse|pigs?|ducks?|rabbits?|turtles?|hedgehogs?|princess(?:es)?|princes?|kings?|queens?|emperors?|empresses?|thieves|thief|assassins?|detectives?|students?|teachers?|people|persons?|humans?|beings?|individuals?|figures?|soldiers?|sailors?|pirates?|knights?|mages?|sorcerers?|sorceresses?|alchemists?|hunters?|slayers?|hashira|scientists?|inventors?|doctors?|nurses?|chefs?|cooks?|singers?|dancers?|athletes?|pilots?|captains?|commanders?|generals?|officers?|bandits?|mercenaries|bounty hunters?|adventurers?|explorers?|journalists?|reporters?|politicians?|royals?|nobles?|legends?|heroic spirits?)\b/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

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

/**
 * A category proves franchise membership only when it is both a character
 * category and explicitly scoped to the selected universe (for example
 * "Category:Naruto characters"). Broad categories such as "Anime and manga
 * characters" or "Fictional characters introduced in 1999" mix franchises and
 * must never be walked for a specific universe.
 */
function isTopicScopedWikipediaCharacterCategory(
  title: string,
  topicAliases: ReadonlyArray<string>
): boolean {
  if (!isWikipediaCharacterCategory(title)) {
    return false;
  }

  const name = normalizeTitle(title.replace(/^category:/i, ""));
  if (!name || WIKIPEDIA_NON_CHARACTER_CATEGORY.test(name)) {
    return false;
  }

  return (
    /\b(characters?|protagonists?|antagonists?|villains?|heroes|heroines?)\b/.test(
      name
    ) && mentionsAnyAlias(name, topicAliases)
  );
}

function isWikipediaTitleCandidate(title: string): boolean {
  if (!title || title.includes("/")) {
    return false;
  }

  if (
    NON_CHARACTER_TITLE.test(title) ||
    NON_INDIVIDUAL_TITLE.test(title) ||
    WIKIPEDIA_NON_CHARACTER_GROUP_TITLE.test(title)
  ) {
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

function splitLeadSentences(extract: string): string[] {
  const sentences: string[] = [];
  const abbreviations = new Set([
    "mr",
    "mrs",
    "ms",
    "dr",
    "st",
    "jr",
    "sr",
    "vs",
    "prof",
    "capt",
    "lt",
    "sgt",
    "gen",
    "col",
    "rev",
    "hon",
    "no",
    "vol",
  ]);
  let start = 0;

  for (let index = 0; index < extract.length; index += 1) {
    const character = extract[index];
    if (character !== "." && character !== "!" && character !== "?") {
      continue;
    }

    let end = index + 1;
    while (end < extract.length && /["')\]]/.test(extract[end])) {
      end += 1;
    }

    if (end >= extract.length) {
      const tail = extract.slice(start).trim();
      if (tail) sentences.push(tail);
      start = extract.length;
      break;
    }

    if (!/\s/.test(extract[end]) || !/[A-Z0-9"“(]/.test(extract[end + 1] ?? "")) {
      continue;
    }

    if (character === ".") {
      const precedingWord =
        extract.slice(start, index).match(/([A-Za-z]+)$/)?.[1]?.toLowerCase() ??
        "";
      if (abbreviations.has(precedingWord)) {
        continue;
      }
    }

    const sentence = extract.slice(start, end).trim();
    if (sentence) sentences.push(sentence);
    start = end;
  }

  if (start < extract.length) {
    const tail = extract.slice(start).trim();
    if (tail) sentences.push(tail);
  }

  return sentences;
}

function isFictionalCharacterDefinition(definitionWindow: string): boolean {
  const sentences = splitLeadSentences(definitionWindow);
  const firstSentence = sentences[0] ?? definitionWindow;
  const window = sentences.slice(0, 2).join(" ") || definitionWindow;

  if (window.length < 20) {
    return false;
  }

  if (
    WIKIPEDIA_GROUP_DEFINITION.test(firstSentence) ||
    WIKIPEDIA_GROUP_DEFINITION.test(window)
  ) {
    return false;
  }

  if (
    WIKIPEDIA_REAL_PERSON_PROFESSION.test(firstSentence) &&
    !/\bfictional\b/i.test(firstSentence)
  ) {
    return false;
  }

  return (
    WIKIPEDIA_CHARACTER_ROLE_DEFINITION.test(window) ||
    WIKIPEDIA_ONE_OF_DEFINITION.test(window) ||
    WIKIPEDIA_FICTIONAL_BEING_DEFINITION.test(window)
  );
}

function leadConfirmsCharacterName(
  extract: string,
  name: string
): boolean {
  const sentences = splitLeadSentences(extract);
  const lead = normalizeTitle(sentences.slice(0, 2).join(" "));
  if (!lead) return false;

  const tokens = normalizeTitle(cleanName(name)).split(" ").filter(Boolean);
  if (tokens.length === 0) return false;

  const distinctive = tokens.filter(
    (token) => token.length >= 3 || /^\d{2,}$/.test(token)
  );
  const required = distinctive.length > 0 ? distinctive : tokens;

  return required.every((token) =>
    new RegExp(`(?:^| )${escapeRegExp(token)}(?: |$)`).test(lead)
  );
}

function leadEstablishesTopicFranchise(
  firstSentence: string,
  topicAliases: ReadonlyArray<string>
): boolean {
  if (!firstSentence || !mentionsAnyAlias(firstSentence, topicAliases)) {
    return false;
  }

  return /\b(manga|manhwa|manhua|webtoon|anime|series|franchise|novel|film|movie|video game|game|comic|book|universe|media|television|tv|show|ova|ona|cartoon|network|web series|light novel|visual novel)\b/i.test(
    firstSentence
  );
}

function isTopicCharacterCategoryMember(
  page: WikipediaContentPage,
  topicAliases: ReadonlyArray<string>
): boolean {
  return (page.categories ?? []).some(
    (category) =>
      typeof category?.title === "string" &&
      isTopicScopedWikipediaCharacterCategory(category.title, topicAliases)
  );
}

/**
 * A Wikipedia page is a verified character for a universe only when:
 *  - the title is an individual (not a list, duo, faction or work),
 *  - the lead defines a fictional individual and confirms the article name,
 *  - the lead's first sentence names the selected franchise/work,
 *  - category-derived candidates are still members of a topic-scoped
 *    character category, and
 *  - the lead image filename identifies the same character.
 * Nothing is trusted merely because it appeared on a "List of ... characters"
 * page: those pages mix cast/crew, songs, media and other franchises.
 */
function isVerifiedWikipediaCharacterPage(
  page: WikipediaContentPage,
  options: {
    trusted: boolean;
    topicAliases: ReadonlyArray<string>;
  }
): boolean {
  if (page.ns !== undefined && page.ns !== 0) {
    return false;
  }

  const title = page.title?.trim() ?? "";
  if (!title || !isWikipediaTitleCandidate(title)) {
    return false;
  }

  const extract = page.extract?.trim() ?? "";
  if (extract.length < 40) {
    return false;
  }

  const sentences = splitLeadSentences(extract);
  const firstSentence = sentences[0] ?? extract;
  const name = cleanName(title);

  if (!name || WIKIPEDIA_GROUP_DEFINITION.test(firstSentence)) {
    return false;
  }

  if (!isFictionalCharacterDefinition(extract)) {
    return false;
  }

  if (!leadConfirmsCharacterName(extract, name)) {
    return false;
  }

  if (!leadEstablishesTopicFranchise(firstSentence, options.topicAliases)) {
    return false;
  }

  if (options.trusted && !isTopicCharacterCategoryMember(page, options.topicAliases)) {
    return false;
  }

  const imageUrl = wikipediaImageUrl(page);
  if (!imageUrl || !imageConfirmsCharacterName(imageUrl, name)) {
    return false;
  }

  return isUsableCharacterIdentity({
    id: "wikipedia-preview",
    name,
    universe: "",
    extract: "",
    imageUrl,
  });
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
  searchTitle: string = topic,
  poolSize?: number
): Promise<CharacterInfo[]> {
  const requestedClamped = Math.max(1, Math.min(requested, 30));
  const search = searchTitle.trim() || topic.trim();
  const defaultPoolTarget = Math.max(40, requestedClamped * 3);
  const poolTarget = Math.min(
    320,
    Math.max(
      defaultPoolTarget,
      Math.max(1, Math.trunc(poolSize ?? 0) || defaultPoolTarget)
    )
  );
  const cacheKey = `wikipedia:${normalizeTopic(search)}:${requestedClamped}:${poolTarget}`;
  const cached = readCache<CharacterInfo[]>(wikipediaCache, cacheKey);

  if (cached) {
    return cached;
  }

  const verifiedUniverse = resolveTopic(topic).canonical;
  const topicAliases = collectTopicAliases(topic, searchTitle, verifiedUniverse);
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
    cllimit: "max",
    clshow: "!hidden",
    redirects: "1",
  });

  const articlePage = Object.values(article?.query?.pages ?? {})[0];
  const resolvedTitle = articlePage?.title?.trim() || search;
  const baseTitle =
    resolvedTitle.replace(/\s*\([^)]*\)\s*$/, "").trim() || resolvedTitle;

  const categories = new Set<string>();

  for (const seeded of [
    `Category:${baseTitle} characters`,
    `Category:${resolvedTitle} characters`,
  ]) {
    if (isTopicScopedWikipediaCharacterCategory(seeded, topicAliases)) {
      categories.add(seeded);
    }
  }

  for (const category of articlePage?.categories ?? []) {
    const title = category?.title?.trim() ?? "";

    if (title && isTopicScopedWikipediaCharacterCategory(title, topicAliases)) {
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
    if (
      hit.title &&
      isTopicScopedWikipediaCharacterCategory(hit.title, topicAliases)
    ) {
      categories.add(hit.title);
    }
  }

  const orderedCategories = [...categories]
    .filter((title) =>
      isTopicScopedWikipediaCharacterCategory(title, topicAliases)
    )
    .sort((left, right) => {
      const leftMatches = normalizeTitle(left).includes(normalizeTitle(baseTitle));
      const rightMatches = normalizeTitle(right).includes(normalizeTitle(baseTitle));
      return Number(rightMatches) - Number(leftMatches);
    })
    .slice(0, 5);

  for (const category of orderedCategories) {
    if (candidates.size >= Math.max(220, poolTarget * 3)) {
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
      prop: "extracts|pageimages|pageprops|categories",
      exintro: "1",
      explaintext: "1",
      exsentences: "3",
      piprop: "original|thumbnail",
      pithumbsize: "600",
      pilicense: "any",
      cllimit: "max",
      clshow: "!hidden",
      redirects: "1",
    });

    for (const page of Object.values(response?.query?.pages ?? {})) {
      const title = page.title?.trim() ?? "";

      if (
        !title ||
        page.missing !== undefined ||
        !isWikipediaTitleCandidate(title)
      ) {
        continue;
      }

      const trusted =
        candidates.get(normalizeTitle(title))?.trusted ?? false;

      if (
        !isVerifiedWikipediaCharacterPage(page, {
          trusted,
          topicAliases,
        })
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

      pool.push({
        id: `wikipedia-${page.pageid ?? normalizeTitle(title)}`,
        name,
        universe: topic,
        extract: "",
        imageUrl,
        sourcePopularity:
          (trusted ? 100000 : 0) + Math.min(page.length ?? 0, 50000),
        classificationText: page.extract?.trim() ?? "",
        sourceVerified: true,
        sourceUniverse: verifiedUniverse,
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

/**
 * Loads an explicit allowlist of community-wiki page titles (Ben 10 alien
 * transformations). Only pages that exist, carry a transformation/alien
 * category, pass the wiki identity checks and have a verified lead image are
 * returned, so human characters can never enter the roster.
 */
async function discoverFromAllowedFandomTitles(
  topic: string,
  subdomain: string,
  allowedTitles: ReadonlyArray<string>,
  preferredImages?: ReadonlyMap<string, string>
): Promise<CharacterInfo[]> {
  const cacheKey = `allowed:${subdomain}:${normalizeTopic(topic)}`;
  const cached = readCache(curatedFandomCache, cacheKey);
  if (cached) return cached;

  const verifiedUniverse = resolveTopic(topic).canonical;
  const topicAliases = collectTopicAliases(topic, verifiedUniverse);
  const pages = await fetchFandomPages(subdomain, [...allowedTitles]);
  const pageByTitle = new Map<string, FandomPage>();

  for (const page of pages) {
    const title = page.title?.trim() ?? "";
    if (
      !title ||
      page.ns !== 0 ||
      page.missing !== undefined ||
      page.redirect !== undefined
    ) {
      continue;
    }
    pageByTitle.set(normalizeTitle(title), page);
  }

  const eligible: Array<{
    title: string;
    index: number;
    page: FandomPage;
    categories: string[];
  }> = [];

  for (let index = 0; index < allowedTitles.length; index += 1) {
    const title = allowedTitles[index];
    const page = pageByTitle.get(normalizeTitle(title));
    if (!page) continue;

    const categories = (page.categories ?? [])
      .filter((category): category is { title: string } => !!category?.title)
      .map((category) => category.title ?? "");

    if (categories.some(isHardRejectFandomCategory)) continue;

    const isAlienTransformation = categories.some((category) =>
      /\b(?:transformations?|aliens?)\b/.test(fandomCategoryName(category))
    );
    if (!isAlienTransformation) continue;
    if ((page.length ?? 0) < 250) continue;

    if (
      !isVerifiedFandomCharacterPage(page, {
        subdomain,
        topicAliases,
        categories,
        requireTopicEvidence: false,
        fromCharacterCategory: true,
        curatedAllowlist: true,
      })
    ) {
      continue;
    }

    eligible.push({ title, index, page, categories });
  }

  const resolvedImages = new Map<string, string>();
  const pinnedPending: Array<{ key: string; filename: string }> = [];
  const pagesNeedingLead: FandomPage[] = [];

  for (const entry of eligible) {
    const key = fandomPageImageKey(entry.page);
    const pinned = preferredImages?.get(normalizeTitle(entry.title));
    if (pinned) {
      pinnedPending.push({ key, filename: pinned });
    } else {
      pagesNeedingLead.push(entry.page);
    }
  }

  if (pinnedPending.length) {
    const resolved = await resolveFandomImageUrls(
      subdomain,
      pinnedPending.map((entry) => entry.filename)
    );
    for (const entry of pinnedPending) {
      const url = resolved.get(normalizeFandomFilenameKey(entry.filename));
      if (url) resolvedImages.set(entry.key, url);
    }
  }

  if (pagesNeedingLead.length) {
    const leadImages = await resolveFandomLeadImages(subdomain, pagesNeedingLead);
    for (const [key, url] of leadImages) {
      if (!resolvedImages.has(key)) resolvedImages.set(key, url);
    }
  }

  const pool: CharacterInfo[] = [];

  for (const entry of eligible) {
    const name = cleanName(entry.title);
    const imageUrl =
      resolvedImages.get(fandomPageImageKey(entry.page)) ?? "";
    if (!imageUrl) continue;

    const raw = entry.page.revisions?.[0]?.slots?.main?.["*"] ?? "";
    const pinnedFilename = preferredImages?.get(normalizeTitle(entry.title));
    const verificationUrl = pinnedFilename
      ? `https://static.wikia.nocookie.net/x/images/x/${encodeURIComponent(
          pinnedFilename
        )}`
      : imageUrl;
    if (!isFandomPageImageVerified(verificationUrl, raw, name)) continue;

    if (
      !isUsableCharacterIdentity({
        id: "curated-preview",
        name,
        universe: topic,
        extract: "",
        imageUrl,
      })
    ) {
      continue;
    }

    pool.push({
      id: `fandom-${subdomain}-${entry.page.pageid ?? normalizeTitle(entry.title)}`,
      name,
      universe: topic,
      extract: "",
      imageUrl,
      sourcePopularity:
        (allowedTitles.length - entry.index) * 10000 +
        Math.min(entry.page.length ?? 0, 100000),
      classificationText: entry.categories.join(" | "),
      sourceVerified: true,
      sourceUniverse: verifiedUniverse,
    });
  }

  writeCache(curatedFandomCache, cacheKey, pool);
  return pool;
}

/**
 * Curated Marvel Cinematic Universe roster (Avengers / MCU film characters).
 * Page titles, display names and tiers come from marvelRoster.ts; artwork is
 * resolved from the Marvel Cinematic Universe Wiki so comic-only characters
 * and unrelated Marvel Comics entries can never appear.
 */
async function discoverMarvelMcuRoster(): Promise<CharacterInfo[]> {
  const cacheKey = "marvel-mcu";
  const cached = readCache(curatedFandomCache, cacheKey);
  if (cached) return cached;

  const subdomain = "marvelcinematicuniverse";
  const pages = await fetchFandomPages(
    subdomain,
    MARVEL_MCU_ENTRIES.map((entry) => entry.page)
  );
  const pageByTitle = new Map<string, FandomPage>();

  for (const page of pages) {
    const title = page.title?.trim() ?? "";
    if (
      !title ||
      page.ns !== 0 ||
      page.missing !== undefined ||
      page.redirect !== undefined
    ) {
      continue;
    }
    pageByTitle.set(normalizeTitle(title), page);
  }

  const ordered: Array<{
    entry: (typeof MARVEL_MCU_ENTRIES)[number];
    index: number;
    page: FandomPage;
  }> = [];

  for (let index = 0; index < MARVEL_MCU_ENTRIES.length; index += 1) {
    const entry = MARVEL_MCU_ENTRIES[index];
    const page = pageByTitle.get(normalizeTitle(entry.page));
    if (!page) continue;

    const raw = page.revisions?.[0]?.slots?.main?.["*"] ?? "";
    if (!raw || (page.length ?? 0) < 250) continue;
    ordered.push({ entry, index, page });
  }

  const resolvedImages = await resolveFandomLeadImages(
    subdomain,
    ordered.map((item) => item.page)
  );
  const pool: CharacterInfo[] = [];

  for (const item of ordered) {
    const imageUrl =
      resolvedImages.get(fandomPageImageKey(item.page)) ?? "";
    if (!imageUrl) continue;

    if (
      !isUsableCharacterIdentity({
        id: "mcu-preview",
        name: item.entry.name,
        universe: "Marvel",
        extract: "",
        imageUrl,
      })
    ) {
      continue;
    }

    pool.push({
      id: `fandom-mcu-${normalizeTitle(item.entry.page).replace(/\s+/g, "-")}`,
      name: item.entry.name,
      universe: "Marvel",
      extract: item.entry.description,
      imageUrl,
      sourcePopularity:
        (MARVEL_MCU_ENTRIES.length - item.index) * 10000,
      fixedTier: item.entry.tier,
      sourceVerified: true,
      sourceUniverse: "Marvel",
    });
  }

  writeCache(curatedFandomCache, cacheKey, pool);
  return pool;
}

/** Fandom community-wiki fallback.  Queries category members and Mostlinked
 * rankings, validates pages through categories, page length, title, and
 * images, then ranks by linkValue * 10000 + pageLength. */
export async function discoverFromFandom(
  topic: string,
  requested: number,
  poolSize?: number
): Promise<CharacterInfo[]> {
  const config = FANDOM_WIKIS.get(normalizeTopic(topic));

  if (!config) {
    return [];
  }

  if (normalizeTopic(topic) === "marvel") {
    return discoverMarvelMcuRoster();
  }

  if (config.allowedTitles?.length) {
    return discoverFromAllowedFandomTitles(
      topic,
      config.subdomain,
      config.allowedTitles,
      config.preferredImages
    );
  }

  const defaultPoolTarget = Math.max(40, requested * 3);
  const poolTarget = Math.min(
    320,
    Math.max(
      defaultPoolTarget,
      Math.max(1, Math.trunc(poolSize ?? 0) || defaultPoolTarget)
    )
  );
  const expanded = poolTarget > defaultPoolTarget;
  const verifiedUniverse = resolveTopic(topic).canonical;
  const topicAliases = collectTopicAliases(topic, verifiedUniverse);

  // 1. Pull category members from the wiki's character categories.  The
  //    configured list is extended with categories the wiki itself labels as
  //    characters, since several wikis file everyone under a differently
  //    named or singular category.  Both steps stop as soon as enough members
  //    have been collected so a large wiki does not blow the request budget.
  const primary = new Map<string, string>(); // normalised title -> canonical title
  const memberTarget = Math.max(
    150,
    requested * 8,
    expanded ? Math.min(640, poolTarget * 4) : 0
  );
  const seenCategories = new Set<string>();

  const mergeMembers = (members: Map<string, string>) => {
    for (const [key, title] of members) {
      if (!primary.has(key)) {
        primary.set(key, title);
      }
    }
  };

  const collectCategoryMembers = async (
    list: ReadonlyArray<string>,
    parallel = false
  ) => {
    if (parallel) {
      await Promise.all(
        list.map(async (category) => {
          const categoryKey = fandomCategoryName(category);
          if (!categoryKey || seenCategories.has(categoryKey)) return;
          seenCategories.add(categoryKey);
          const members = await fetchFandomCategoryMembers(
            config.subdomain,
            category
          );
          mergeMembers(members);
        })
      );
      return;
    }

    for (const category of list) {
      if (primary.size >= memberTarget) {
        return;
      }

      const categoryKey = fandomCategoryName(category);

      if (!categoryKey || seenCategories.has(categoryKey)) {
        continue;
      }

      seenCategories.add(categoryKey);

      const members = await fetchFandomCategoryMembers(
        config.subdomain,
        category
      );
      mergeMembers(members);
    }
  };

  // Mostlinked rankings are independent of category members; load them while
  // the category requests are in flight.
  const linkedPromise = fetchFandomMostLinked(config.subdomain, 1200);

  await collectCategoryMembers(config.categories);

  if (primary.size < memberTarget) {
    const discoveredCategories = (
      await findFandomCharacterCategories(config.subdomain)
    ).filter((category) => !seenCategories.has(fandomCategoryName(category)));

    if (discoveredCategories.length) {
      await collectCategoryMembers(discoveredCategories.slice(0, 4), true);
    }
  }

  // 2. Pull Mostlinked rankings as a popularity signal.
  const linked = await linkedPromise;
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

  // Combine category members with the wiki's Mostlinked ranking and sort by
  // prominence. Community wikis can have thousands of category members, so
  // paging the category alone can omit major characters whose titles sort late
  // alphabetically; the merged ranking keeps them in the sample.
  const sampleLimit = Math.min(
    320,
    Math.max(120, requested * 8, expanded ? poolTarget * 3 : 0)
  );
  const ordered = [...categoryCandidates, ...linkedOnlyCandidates]
    .sort((left, right) => right.linkValue - left.linkValue)
    .slice(0, sampleLimit);

  const popularity = new Map(
    ordered.map((entry) => [normalizeTitle(entry.title), entry.linkValue])
  );

  // 4. Fetch page data in waves (several 20-title API batches in parallel)
  //    and stop once enough usable characters have been validated. Dead pages
  //    and episode articles are common, so the sample has to be walked instead
  //    of trusting the top 80 titles.
  const pool: CharacterInfo[] = [];
  const waveSize = 80;

  for (
    let index = 0;
    index < ordered.length && pool.length < poolTarget;
    index += waveSize
  ) {
    const pages = await fetchFandomPages(
      config.subdomain,
      ordered.slice(index, index + waveSize).map((entry) => entry.title)
    );
    const passingPages: Array<{
      page: FandomPage;
      title: string;
      categories: string[];
    }> = [];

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

      if (categories.some(isHardRejectFandomCategory)) {
        continue;
      }

      // Pages found only through Mostlinked are not trusted automatically:
      // they must also carry a character-like category (Vegeta does, "Earth"
      // and "Saiyan" do not).
      const fromCharacterCategory = primary.has(normalizeTitle(title));

      if (
        !fromCharacterCategory &&
        !hasExplicitFandomCharacterCategory(categories)
      ) {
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

      // Reject very short pages (likely infobox-only or redirects).
      if ((page.length ?? 0) < 250) {
        continue;
      }

      if (
        !isVerifiedFandomCharacterPage(page, {
          subdomain: config.subdomain,
          topicAliases,
          categories,
          requireTopicEvidence: config.requireTopicEvidence,
          fromCharacterCategory,
        })
      ) {
        continue;
      }

      passingPages.push({ page, title, categories });
    }

    if (!passingPages.length) {
      continue;
    }

    // Resolve reliable lead artwork only for pages whose content passed.
    const resolvedImages = await resolveFandomLeadImages(
      config.subdomain,
      passingPages.map((entry) => entry.page)
    );

    for (const entry of passingPages) {
      const imageUrl =
        resolvedImages.get(fandomPageImageKey(entry.page)) ?? "";
      if (!imageUrl) {
        continue;
      }

      const name = cleanName(entry.title);
      const raw = entry.page.revisions?.[0]?.slots?.main?.["*"] ?? "";

      if (!isFandomPageImageVerified(imageUrl, raw, name)) {
        continue;
      }

      if (
        !isUsableCharacterIdentity({
          id: "fandom-preview",
          name,
          universe: topic,
          extract: "",
          imageUrl,
        })
      ) {
        continue;
      }

      const linkValue =
        popularity.get(normalizeTitle(entry.title)) ?? 0;

      pool.push({
        id: `fandom-${config.subdomain}-${entry.page.pageid ?? normalizeTitle(entry.title)}`,
        name,
        universe: topic,
        extract: "",
        imageUrl,
        sourcePopularity:
          linkValue * 10000 + Math.min(entry.page.length ?? 0, 100000),
        classificationText: entry.categories.join(" | "),
        sourceVerified: true,
        sourceUniverse: verifiedUniverse,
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

function pruneToProminent(
  pool: CharacterInfo[],
  requested: number,
  previousIds?: ReadonlySet<string>
): CharacterInfo[] {
  if (pool.length <= requested) {
    return pool;
  }

  const maxPopularity = Math.max(
    ...pool.map((character) => character.sourcePopularity ?? 0)
  );

  if (maxPopularity <= 0) {
    return pool;
  }

  // Keep a rich pool (about 1.5x the requested roster) made up of the most
  // recognisable characters, so the average tier is filled with notable cast
  // members instead of obscure one-off background characters.
  const keepCount = Math.min(
    pool.length,
    Math.max(requested + 10, Math.ceil(requested * 1.4))
  );
  const ranked = [...pool].sort(
    (left, right) =>
      (right.sourcePopularity ?? 0) - (left.sourcePopularity ?? 0)
  );

  if (!previousIds || previousIds.size === 0) {
    const threshold = maxPopularity * 0.002;
    const aboveThreshold = ranked.filter(
      (character) => (character.sourcePopularity ?? 0) >= threshold
    );

    if (aboveThreshold.length >= requested) {
      return aboveThreshold.slice(0, keepCount);
    }

    return ranked.slice(0, Math.max(keepCount, requested));
  }

  // During rotation, popular characters from the previous game must not crowd
  // fresh candidates out of the pool. Keep a generous set of the most
  // recognisable fresh characters, plus the previous game's top candidates for
  // the fallback repeat allowance when a universe genuinely has too few fresh
  // characters even after discovery expansion.
  const freshKeepCount = Math.min(
    pool.length,
    Math.max(keepCount, requested * 5)
  );
  const fresh = ranked.filter((character) => !previousIds.has(character.id));
  const previous = ranked.filter((character) => previousIds.has(character.id));
  const kept = [
    ...fresh.slice(0, freshKeepCount),
    ...previous.slice(0, Math.max(keepCount, requested)),
  ];

  if (kept.length >= Math.min(pool.length, Math.max(keepCount, requested))) {
    return kept;
  }

  return ranked.slice(0, Math.max(keepCount, requested));
}

/** Maximum number of roster slots that may repeat the previous game's cast. */
export function allowedPreviousOverlap(count: number): number {
  return Math.floor(Math.max(0, Math.trunc(count)) / 5);
}

/**
 * Rotation-aware variant of the balanced selector.
 *
 * The roster is assembled from fresh candidates first, using the exact same
 * balance, tier-cap, group-uniqueness and trait-diversity rules as
 * selectBalancedRoster. Only when there are not enough fresh characters to
 * fill the requested count are previous-game characters considered, and even
 * then the hard 80%-new rule is preserved: repeats never exceed 20% of the
 * final roster. If a universe genuinely has too few new characters, the
 * returned roster is shortened rather than violating the overlap cap.
 */
export function selectRotationAwareRoster(
  candidates: BalancedCandidate[],
  count: number,
  options: SelectionOptions,
  previousIds: ReadonlySet<string>,
  recentIds: ReadonlySet<string> = new Set<string>(),
  skipRecentTracking = false
): BalancedCandidate[] {
  const requested = Math.max(1, Math.trunc(count));
  const needsClassification = candidates.some(
    (candidate) => candidate.tier === undefined && candidate.fixedTier === undefined
  );
  const classified = needsClassification
    ? classifyCharacters(candidates[0]?.universe ?? "", candidates)
    : candidates.map((candidate) => ({
        ...candidate,
        tier: candidate.tier ?? candidate.fixedTier ?? "average",
      }));

  const freshCandidates = classified.filter(
    (candidate) => !previousIds.has(candidate.id)
  );
  const repeatCandidates = classified.filter((candidate) =>
    previousIds.has(candidate.id)
  );
  const discourageIds = new Set<string>(options.discourageIds ?? []);
  for (const id of recentIds) {
    discourageIds.add(id);
  }

  const freshSelection = selectBalancedRoster(freshCandidates, requested, {
    ...options,
    skipRecentTracking: true,
    discourageIds,
  });

  let combined = freshSelection;

  if (freshSelection.length < requested) {
    const freshCount = freshSelection.length;
    // fresh / (fresh + repeats) >= 0.8  =>  repeats <= fresh / 4
    const maxRepeats = Math.min(
      requested - freshCount,
      Math.floor(freshCount / 4)
    );

    if (maxRepeats > 0 && repeatCandidates.length > 0) {
      const usedIds = new Set(freshSelection.map((candidate) => candidate.id));
      const usedGroups = new Set(
        freshSelection
          .map((candidate) => candidate.groupKey)
          .filter((groupKey): groupKey is string => Boolean(groupKey))
      );
      const eligibleRepeats = repeatCandidates.filter(
        (candidate) =>
          !usedIds.has(candidate.id) &&
          (!candidate.groupKey || !usedGroups.has(candidate.groupKey))
      );

      let repeatOptions: SelectionOptions = {
        ...options,
        skipRecentTracking: true,
        discourageIds,
      };

      if (options.tierCaps) {
        const adjustedCaps: Partial<Record<StrengthTier, number>> = {};

        for (const [tier, cap] of Object.entries(options.tierCaps)) {
          if (typeof cap !== "number") continue;
          const usedInTier = freshSelection.filter(
            (candidate) => (candidate.tier ?? "average") === tier
          ).length;
          adjustedCaps[tier as StrengthTier] = Math.max(
            0,
            Math.floor(cap) - usedInTier
          );
        }

        repeatOptions = { ...repeatOptions, tierCaps: adjustedCaps };
      }

      const repeatSelection = selectBalancedRoster(
        eligibleRepeats,
        maxRepeats,
        repeatOptions
      );
      combined = [...freshSelection, ...repeatSelection];
    }
  }

  if (
    combined.length > 0 &&
    !skipRecentTracking &&
    !options.skipRecentTracking
  ) {
    rememberSelectedRoster(options.universeKey, combined);
  }

  return shuffle(combined);
}

export interface DiscoverOptions {
  /** Optional preference picked in the AI appearance step. */
  appearancePreference?: AppearancePreference;
  /** Optional source-search title confirmed by the AI topic step. */
  searchTitle?: string;
  /** Skip persistent rotation history (used for previews/diagnostics). */
  ignoreHistory?: boolean;
  /** Persist this generated roster as the latest game (default true). */
  recordHistory?: boolean;
  /** Optional client game identifier stored alongside the generated roster. */
  gameId?: string;
  /**
   * Browser-mirrored rotation history sent with discovery requests so game
   * history also survives deployments with read-only server storage.
   */
  clientHistory?: unknown;
}

export interface DiscoverMeta {
  universe: string;
  universeKey: string;
  historyId?: string;
  previousCharacterIds: string[];
  repeatedCharacterIds: string[];
  sourcesExpanded: boolean;
}

export interface DiscoverWithMetaResult {
  characters: CharacterInfo[];
  meta: DiscoverMeta;
}

const TRANSFORMATION_APPEARANCE_SIGNAL =
  /\b(transformation|transformed|awaken(?:ed|ing)?|bankai|super saiyan|gear (?:second|third|fourth|fifth|5)|baryon mode|sage mode|titan form|final form|ultimate form|true form|full release|demon form|power(?:ed)? up|evolved?|mega evolution|gigantamax|dynamax|terastal|resonance|release state)\b/i;

const ICONIC_APPEARANCE_SIGNAL =
  /\b(iconic|original|classic|signature|protagonist|main character|hero|chosen one|legendary hero)\b/i;

function applyAppearancePreference(
  pool: CharacterInfo[],
  preference: AppearancePreference | undefined
): CharacterInfo[] {
  if (
    !preference ||
    preference === "mixed-iconic" ||
    pool.length === 0
  ) {
    return pool;
  }

  return pool.map((character) => {
    const text = `${character.name} ${
      character.classificationText ?? ""
    } ${character.extract ?? ""}`;
    const basePopularity = Math.max(0, character.sourcePopularity ?? 0);
    let multiplier = 1;

    if (
      preference === "strongest-transformations" &&
      TRANSFORMATION_APPEARANCE_SIGNAL.test(text)
    ) {
      multiplier = 2.2;
    } else if (
      preference === "iconic" &&
      (ICONIC_APPEARANCE_SIGNAL.test(text) ||
        (character.sourceRole ?? "").toUpperCase() === "MAIN")
    ) {
      multiplier = 1.45;
    } else if (
      preference === "popular-costumes" &&
      basePopularity > 0
    ) {
      // Emphasise source prominence while keeping every candidate eligible.
      multiplier = 1 + Math.min(0.75, Math.log10(basePopularity + 10) / 8);
    }

    if (multiplier === 1) {
      return character;
    }

    return {
      ...character,
      sourcePopularity: Math.max(1, basePopularity) * multiplier,
    };
  });
}

/* -----------------------------------------------------------------------
 * Main discovery entry point
 * ----------------------------------------------------------------------- */

function countUniqueFreshCandidates(
  pool: CharacterInfo[],
  previousIds: ReadonlySet<string>
): number {
  const seen = new Set<string>();

  for (const character of pool) {
    if (previousIds.has(character.id)) continue;
    seen.add(character.id);
  }

  return seen.size;
}

export async function discoverWithMeta(
  topic: string,
  characterCount: number,
  options: DiscoverOptions = {}
): Promise<DiscoverWithMetaResult> {
  const requested = Math.max(
    1,
    Math.min(Math.trunc(characterCount) || 10, 30)
  );
  const trimmedTopic = topic.trim();

  if (!trimmedTopic) {
    throw new Error("Topic is required");
  }

  const resolved = resolveTopic(trimmedTopic);
  const requestedSearchTitle = options.searchTitle?.trim();
  const sourceTopic = requestedSearchTitle || resolved.sourceTitle;
  const universe = resolved.canonical;
  const universeKey = normalizeHistoryKey(universe);
  const useHistory = !options.ignoreHistory;
  const rotation = useHistory
    ? await getRotationContext(universeKey, undefined, options.clientHistory)
    : null;
  const previousIds = new Set<string>(rotation?.previousCharacterIds ?? []);
  const recentIds = new Set<string>(rotation?.recentCharacterIds ?? []);
  const hasPrevious = previousIds.size > 0;
  const freshRequired = requested - allowedPreviousOverlap(requested);

  let characters: CharacterInfo[] = [];
  let sourcesExpanded = false;

  if (isPokemonTopic(sourceTopic) || isPokemonTopic(trimmedTopic)) {
    const defaultPoolTarget = Math.min(
      POKEAPI_MAX_POOL,
      Math.max(requested * POKEAPI_POOL_MULTIPLIER, POKEAPI_MIN_POOL)
    );
    const selectionKey = `pokemon:${normalizeTopic(sourceTopic)}`;
    let poolSize: number | undefined;
    let details: PokemonDiscoveryDetails | null = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      details = await discoverFromPokemonDetailed(
        sourceTopic,
        requested,
        options.appearancePreference,
        {
          poolSize,
          previousCharacterIds: hasPrevious ? previousIds : undefined,
          recentCharacterIds: hasPrevious ? recentIds : undefined,
          skipRecentTracking: true,
        }
      );

      if (!hasPrevious) {
        break;
      }

      const selectedFreshCount = details.selected.filter(
        (candidate) => !previousIds.has(candidate.id)
      ).length;

      // Even a valid 80%-new roster with some repeats should first try the
      // expanded verified pool to find additional unseen characters.
      if (selectedFreshCount >= requested) {
        break;
      }

      const currentPoolSize = poolSize ?? defaultPoolTarget;

      if (currentPoolSize >= POKEAPI_EXPANDED_MAX_POOL) {
        break;
      }

      // Not enough fresh characters in the default sample. Raise the verified
      // PokéAPI pool to its expanded size before accepting fewer characters.
      poolSize = POKEAPI_EXPANDED_MAX_POOL;
      sourcesExpanded = true;
    }

    const finalDetails = details!;

    if (useHistory) {
      rememberSelectedRoster(selectionKey, finalDetails.selected);
    }
    characters = finalDetails.characters;
  } else {
    const pool: CharacterInfo[] = [];
    const seenNames = new Set<string>();
    const seenIds = new Set<string>();

    // 1. Community wikis first – most precise source for the requested universe.
    const fandomConfig = FANDOM_WIKIS.get(normalizeTopic(universe));
    const fandomOnly = FANDOM_ONLY_TOPICS.has(normalizeTopic(universe));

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
          seenIds,
          universe
        );
      } catch (error) {
        console.warn(`Fandom discovery failed for "${universe}":`, error);
      }
    }

    // 2. AniList next – anime/manga topics.
    if (!fandomOnly && pool.length < requested) {
      try {
        addCharactersToPool(
          await withDeadline(
            discoverFromAniList(universe, requested, sourceTopic),
            15000,
            "AniList discovery"
          ),
          pool,
          seenNames,
          seenIds,
          universe
        );
      } catch (error) {
        console.warn(`AniList discovery failed for "${sourceTopic}":`, error);
      }
    }

    // 3. Wikipedia/Wikidata fallbacks for topics that still need more characters.
    if (!fandomOnly && pool.length < requested) {
      try {
        addCharactersToPool(
          await withDeadline(
            discoverFromWikipedia(universe, requested, sourceTopic),
            15000,
            "Wikipedia discovery"
          ),
          pool,
          seenNames,
          seenIds,
          universe
        );
      } catch (error) {
        console.warn(`Wikipedia discovery failed for "${sourceTopic}":`, error);
      }
    }

    // 4. Select and randomise the roster. There is deliberately no Pokémon
    //    fallback here: filling a Tom and Jerry or Shinchan roster with Pikachu
    //    relatives is a wrong answer, and a shortfall is reported to the client
    //    instead of silently swapping universes.
    const selectForUniverse = (): BalancedCandidate[] => {
      const preferredPool = applyAppearancePreference(
        pool,
        options.appearancePreference
      );
      const prominentPool = pruneToProminent(
        preferredPool,
        requested,
        hasPrevious ? previousIds : undefined
      );
      const classified = classifyCharacters(universe, prominentPool);
      const selectionOptions: SelectionOptions = {
        universeKey: normalizeTopic(universe),
        skipRecentTracking: true,
      };

      return hasPrevious
        ? selectRotationAwareRoster(
            classified,
            requested,
            selectionOptions,
            previousIds,
            recentIds,
            true
          )
        : selectBalancedRoster(classified, requested, selectionOptions);
    };

    let roster = selectForUniverse();

    if (hasPrevious && !sourcesExpanded) {
      const selectedFreshCount = roster.filter(
        (candidate) => !previousIds.has(candidate.id)
      ).length;

      // Expand discovery if fresh candidates are still short of the requested
      // count, before allowing repeats (or shortening a genuinely tiny pool).
      if (selectedFreshCount < requested) {
        sourcesExpanded = true;
        const needsMoreFresh = (): boolean =>
          pool.length < requested ||
          countUniqueFreshCandidates(pool, previousIds) < freshRequired;

        // Expand each configured source to its larger verified pool before
        // falling back to repeats or shortening the roster.
        if (fandomConfig) {
          try {
            addCharactersToPool(
              await withDeadline(
                discoverFromFandom(universe, requested, 320),
                20000,
                "Expanded Fandom discovery"
              ),
              pool,
              seenNames,
              seenIds,
              universe
            );
          } catch (error) {
            console.warn(
              `Expanded Fandom discovery failed for "${universe}":`,
              error
            );
          }
        }

        if (!fandomOnly && needsMoreFresh()) {
          try {
            addCharactersToPool(
              await withDeadline(
                discoverFromAniList(
                  universe,
                  requested,
                  sourceTopic,
                  ANILIST_EXPANDED_MAX_POOL
                ),
                15000,
                "Expanded AniList discovery"
              ),
              pool,
              seenNames,
              seenIds,
              universe
            );
          } catch (error) {
            console.warn(
              `Expanded AniList discovery failed for "${sourceTopic}":`,
              error
            );
          }
        }

        if (!fandomOnly && needsMoreFresh()) {
          try {
            addCharactersToPool(
              await withDeadline(
                discoverFromWikipedia(universe, requested, sourceTopic, 320),
                15000,
                "Expanded Wikipedia discovery"
              ),
              pool,
              seenNames,
              seenIds,
              universe
            );
          } catch (error) {
            console.warn(
              `Expanded Wikipedia discovery failed for "${sourceTopic}":`,
              error
            );
          }
        }

        roster = selectForUniverse();
      }
    }

    if (useHistory) {
      rememberSelectedRoster(normalizeTopic(universe), roster);
    }
    characters = toPublicRoster(roster);
  }

  let historyId: string | undefined;

  if (useHistory && options.recordHistory !== false && characters.length > 0) {
    const recorded = await recordGeneratedRoster({
      universe,
      topic: trimmedTopic,
      characterIds: characters.map((character) => character.id),
      gameId: options.gameId,
    });
    historyId = recorded.historyId;
  }

  return {
    characters,
    meta: {
      universe,
      universeKey,
      historyId,
      previousCharacterIds: rotation?.previousCharacterIds ?? [],
      repeatedCharacterIds: characters
        .filter((character) => previousIds.has(character.id))
        .map((character) => character.id),
      sourcesExpanded,
    },
  };
}

export async function discover(
  topic: string,
  characterCount: number,
  options: DiscoverOptions = {}
): Promise<CharacterInfo[]> {
  const result = await discoverWithMeta(topic, characterCount, options);
  return result.characters;
}

function addCharactersToPool(
  characters: CharacterInfo[],
  pool: CharacterInfo[],
  seenNames: Set<string>,
  seenIds: Set<string>,
  expectedUniverse: string
): void {
  for (const character of characters) {
    if (!isVerifiedCharacterForUniverse(character, expectedUniverse)) {
      continue;
    }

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

      if (character.classificationText) {
        existing.classificationText = existing.classificationText
          ? `${existing.classificationText} | ${character.classificationText}`
          : character.classificationText;
      }

      if (
        (character.sourceRole ?? "").toUpperCase() === "MAIN" ||
        !existing.sourceRole
      ) {
        existing.sourceRole = character.sourceRole ?? existing.sourceRole;
      }

      if (character.sourceAnime) {
        existing.sourceAnime = true;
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

/* -----------------------------------------------------------------------
 * toPublicRoster – strips internal fields before sending to the client.
 * ----------------------------------------------------------------------- */

function toPublicRoster(characters: CharacterInfo[]): CharacterInfo[] {
  return characters.map((character) => {
    const tier = character.tier ?? character.fixedTier ?? "average";
    const descriptionText = [character.classificationText, character.extract]
      .filter(Boolean)
      .join(" ");

    let combat = character.combat;
    if (!combat) {
      if (
        isAnimeCharacterInfo({
          name: character.name,
          universe: character.universe,
          sourceAnime: character.sourceAnime,
        })
      ) {
        // Anime characters receive canonical peak-form metadata and combat
        // style tags (Never "no signature powers" for taijutsu fighters).
        combat = buildAnimeCombatProfile({
          name: character.name,
          universe: character.universe,
          tier,
          text: descriptionText,
        });
      } else {
        combat = buildCombatProfile({
          tier,
          // Only descriptive text is scanned for powers; the character's name is
          // intentionally excluded from every battle calculation.
          text: descriptionText,
        });
      }
    }

    return {
      id: character.id,
      name: character.name,
      universe: character.universe,
      extract: character.extract,
      imageUrl: character.imageUrl,
      combat,
    };
  });
}
