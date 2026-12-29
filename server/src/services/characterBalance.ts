import { randomInt } from "node:crypto";
import type { CombatProfile } from "../types";

/**
 * Internal strength / rarity tiers used only by the selection engine.
 * They are never sent to the client or shown in the UI.
 */
export type StrengthTier =
  | "average"
  | "strong"
  | "very_strong"
  | "rare_elite"
  | "legendary";

export const STRENGTH_TIERS: ReadonlyArray<StrengthTier> = [
  "average",
  "strong",
  "very_strong",
  "rare_elite",
  "legendary",
];

/**
 * Target share of a roster for each tier. For a 30-character roster this is:
 * 9 average, 9 strong, 6 very strong, 4-5 rare/elite and 1-2 legendary.
 * When a universe has no evidence of a tier (for example no legendary
 * characters), its share is redistributed among the tiers that do exist.
 */
export const TIER_DISTRIBUTION: Record<StrengthTier, number> = {
  average: 0.3,
  strong: 0.3,
  very_strong: 0.2,
  rare_elite: 0.15,
  legendary: 0.05,
};

export interface BalancedCandidate {
  id: string;
  name: string;
  universe: string;
  extract: string;
  imageUrl: string;
  /** Internal prominence signal from the discovery source. */
  sourcePopularity?: number;
  /** Internal tier assigned by a specialized source (e.g. PokéAPI). */
  tier?: StrengthTier;
  /**
   * Internal text used only to infer a tier: wiki categories, AniList
   * descriptions, Wikipedia lead text, etc. Never returned to the client.
   */
  classificationText?: string;
  /** AniList-style cast role ("MAIN", "SUPPORTING", ...). */
  sourceRole?: string;
  /** Traits used to encourage variety (e.g. Pokémon type/generation). */
  traits?: string[];
  /** At most one candidate per group is selected (e.g. evolution family). */
  groupKey?: string;
  /** A source-verified tier that must not be overridden by text heuristics. */
  fixedTier?: StrengthTier;
  /** Hidden strength/powers profile used only for battle simulation. */
  combat?: CombatProfile;
}

export interface SelectionOptions {
  universeKey: string;
  /** Prefer candidates that add new traits to the roster. */
  preferNewTraits?: boolean;
  /**
   * Optional per-universe tier weights. Universes that omit this keep the
   * default global distribution.
   */
  tierWeights?: Partial<Record<StrengthTier, number>>;
  /**
   * Optional maximum number of characters from a tier per roster. Useful for
   * universes such as Pokémon that want to keep weaker picks rare.
   */
  tierCaps?: Partial<Record<StrengthTier, number>>;
  /**
   * IDs used in recent games that should be strongly deprioritised so
   * rotations favour characters that have not appeared lately.
   */
  discourageIds?: ReadonlySet<string>;
  /**
   * Skip updating the in-memory recent-selection list. Rotation-aware
   * discovery composes several partial selections and records the final
   * combined roster once instead.
   */
  skipRecentTracking?: boolean;
}

export interface ClassifyOptions {
  /** Skip text classification when every candidate is source-classified. */
  skip?: boolean;
}

/* -----------------------------------------------------------------------
 * Tier classification
 * ----------------------------------------------------------------------- */

const LEGENDARY_SIGNALS: RegExp[] = [
  /\blegendary\b/,
  /\bmythical?\b/,
  /\bmythos\b/,
  /\bgods?\b/,
  /\bgoddess(?:es)?\b/,
  /\bdeit(?:y|ies)\b/,
  /\bdivine\b/,
  /\bgod of destruction\b/,
  /\bangels?\b/,
  /\bomnipotent\b/,
  /\bomniscient\b/,
  /\bprimordial\b/,
  /\bcosmic\b/,
  /\bcelestial\b/,
  /\barchangels?\b/,
  /\bcreator of\b/,
  /\bprogenitor\b/,
  /\b(?:demon|devil) king\b/,
  /\b(?:demon|devil) god\b/,
  /\b(?:supreme|ultimate|highest)[- ](?:god|deity|being|devil|demon)\b/,
  /\btitans?\b/,
  /\bancient one\b/,
  /\bomni[- ]?king\b/,
  /\bfinal boss\b/,
  /\b(?:ten|nine|eight|seven|six|five|four|three|two|one)[- ]?tails?\b/,
  /\bsix paths?\b/,
  /\botsutsuki\b/,
  /\btenseigan\b/,
  /\bultra instinct\b/,
  /\bsuper saiyan god\b/,
  /\blegendary super saiyan\b/,
  /\bworld tree\b/,
];

const RARE_ELITE_SIGNALS: RegExp[] = [
  /\bkage\b/,
  /\bhokage\b/,
  /\bkazekage\b/,
  /\bmizukage\b/,
  /\braikage\b/,
  /\btsuchikage\b/,
  /\bkage[- ]level\b/,
  /\bhashira\b/,
  /\bpillars?\b/,
  /\bupper (?:rank|ranks|moon|moons|demon moons?)\b/,
  /\btwelve (?:kizuki|demon moons?)\b/,
  /\bkizuki\b/,
  /\bwizard kings?\b/,
  /\bmagic emperors?\b/,
  /\bmagic knight captains?\b/,
  /\bcaptains?\b/,
  /\bdevils?\b/,
  /\bdevil hosts?\b/,
  /\bakatsuki\b/,
  /\bsannin\b/,
  /\bjinch(?:u|uu)riki\b/,
  /\btailed beasts?\b/,
  /\bbiju(?:u)?\b/,
  /\bsuper saiyan\b/,
  /\bsaiyans?\b/,
  /\bsupreme kai\b/,
  /\bkai(?:o|oshin)?\b/,
  /\bnamekians?\b/,
  /\bandroids?\b/,
  /\btyrants?\b/,
  /\b(?:supreme|ultimate|elite|royal|high)[- ](?:rank|class|level|guard|knight|mage|ninja|warrior|soldier)\b/,
  /\belite\b/,
  /\bchampions?\b/,
  /\bcommander\b/,
  /\bgenerals?\b/,
  /\bgrandmasters?\b/,
  /\barch(?:mage|demon|villain|enemy|devil)\b/,
  /\bmain (?:villain|antagonist)\b/,
  /\bmajor villain\b/,
  /\btyrant\b/,
  /\bmonarch\b/,
  /\brulers?\b/,
  /\brinnegan\b/,
  /\bsage mode\b/,
  /\bmangekyo\b/,
  /\bsusanoo?\b/,
  /\bstage zero\b/,
  /\btrue magic\b/,
  /\bmana zone\b/,
  /\bimmortal\b/,
];

const VERY_STRONG_SIGNALS: RegExp[] = [
  /\bmain characters?\b/,
  /\bprotagonists?\b/,
  /\bhero(?:es)?\b/,
  /\bpowerful\b/,
  /\bstrongest\b/,
  /\bmighty\b/,
  /\bimmense (?:power|strength)\b/,
  /\bprodigy\b/,
  /\bgenius\b/,
  /\bmasters?\b/,
  /\bveterans?\b/,
  /\bchosen one\b/,
  /\bwarriors?\b/,
  /\bfighters?\b/,
  /\bcombatants?\b/,
  /\bhighly skilled\b/,
  /\btalented\b/,
  /\bskilled\b/,
  /\bexceptional\b/,
  /\bsuperhuman\b/,
  /\bbattle maniac\b/,
  /\bmagic knights?\b/,
  /\bdemon slayers?\b/,
  /\bdemon hunters?\b/,
  /\bshinobi\b/,
  /\bninjas?\b/,
  /\bswordsm(?:an|en)\b/,
  /\bmartial artists?\b/,
  /\bz fighters?\b/,
  /\bgolden dawn\b/,
  /\bblack bulls?\b/,
  /\brobin hood\b/,
  /\bknight\b/,
  /\bspirit magic\b/,
  /\btrue magic\b/,
  /\bultimate magic\b/,
  /\bforbidden magic\b/,
  /\bbreath(?:ing)?\b/,
  /\bcombat style\b/,
  /\bchakra\b/,
  /\bsharingan\b/,
  /\bbyakugan\b/,
  /\banbu\b/,
  /\bjonin\b/,
  /\bplanet[- ](?:buster|destroyer|level)\b/,
  /\benergy (?:blast|attack|projection)\b/,
];

const STRONG_SIGNALS: RegExp[] = [
  /\bsupporting\b/,
  /\bally\b/,
  /\ballies\b/,
  /\brecurring\b/,
  /\bnotable\b/,
  /\bnotorious\b/,
  /\bsoldiers?\b/,
  /\bguards?\b/,
  /\bofficers?\b/,
  /\bapprentices?\b/,
  /\bmercenar(?:y|ies)\b/,
  /\bhunters?\b/,
  /\bassassins?\b/,
  /\bmonsters?\b/,
  /\bdemons?\b/,
  /\bel(?:f|ves)\b/,
  /\bmages?\b/,
  /\bwizards?\b/,
  /\bwitches?\b/,
  /\bearthlings?\b/,
  /\bmartial arts champions?\b/,
  /\btournament fighters?\b/,
  /\bformer villains?\b/,
  /\bvillains?\b/,
  /\bantagonists?\b/,
  /\bformer captains?\b/,
  /\bmembers?\b/,
  /\bro(?:yals?|yalty)\b/,
  /\bnobles?\b/,
  /\bprinces(?:s|es)?\b/,
  /\bkings?\b/,
  /\bqueens?\b/,
  /\bgenin\b/,
  /\bchunin\b/,
  /\bmagic\b/,
];

const WEAK_SIGNALS: RegExp[] = [
  /\bbackground\b/,
  /\bminor characters?\b/,
  /\bcivilians?\b/,
  /\bvillagers?\b/,
  /\bchildren?\b/,
  /\bmaid\b/,
  /\bwaitress\b/,
  /\bshopkeepers?\b/,
  /\bstudents?\b/,
  /\bcompanions?\b/,
  /\bpets?\b/,
];

/** Universe-specific rank vocabulary layered on top of the generic signals. */
const UNIVERSE_SIGNALS: Array<{
  match: RegExp;
  legendary?: RegExp[];
  rareElite?: RegExp[];
  veryStrong?: RegExp[];
  strong?: RegExp[];
}> = [
  {
    match: /\bnaruto\b|\bboruto\b/,
    legendary: [/\bsix paths?\b/, /\botsutsuki\b/, /\btenseigan\b/, /\b(?:ten|nine|eight|seven|six|five|four|three|two|one)[- ]?tails?\b/],
    rareElite: [/\bkage\b/, /\bhokage\b/, /\bakatsuki\b/, /\bsannin\b/, /\bjinch(?:u|uu)riki\b/, /\brinnegan\b/, /\bsage mode\b/, /\bmangekyo\b/, /\bimmortal\b/, /\b(?:ten|nine|eight|seven|six|five|four|three|two|one)[- ]?tails?\b/],
    veryStrong: [/\bshinobi\b/, /\bninjas?\b/, /\bchakra\b/, /\bsharingan\b/, /\bbyakugan\b/, /\banbu\b/, /\bjonin\b/],
    strong: [/\bgenin\b/, /\bchunin\b/, /\bacademy\b/],
  },
  {
    match: /\bdragon\s*ball\b|\bdbz\b|\bdbs\b/,
    legendary: [
      /\bgod of destruction\b/,
      /\bangels?\b/,
      /\bomni[- ]?king\b/,
      /\bgrand priest\b/,
      /\bsuper saiyan god\b/,
      /\bultra instinct\b/,
      /\blegendary super saiyan\b/,
      /\bdeit(?:y|ies)\b/,
    ],
    rareElite: [/\bsaiyans?\b/, /\bsuper saiyan\b/, /\bnamekians?\b/, /\bkai(?:o|oshin)?\b/, /\bsupreme kai\b/, /\bandroids?\b/, /\btyrants?\b/, /\bz fighters?\b/, /\bgalactic\b/],
    veryStrong: [/\bmartial arts? champions?\b/, /\bmartial artists?\b/, /\bz fighters?\b/, /\bki\b/, /\bplanet\b/, /\benergy\b/],
  },
  {
    match: /\bdemon slayer\b|\bkimetsu\b/,
    legendary: [/\bdemon king\b/, /\bprogenitor\b/],
    rareElite: [/\bhashira\b/, /\bpillars?\b/, /\bupper (?:rank|ranks|moon|moons|demon moons?)\b/, /\btwelve (?:kizuki|demon moons?)\b/, /\bkizuki\b/, /\bsun breath(?:ing)?\b/, /\boriginal breath(?:ing)?\b/, /\btransparent world\b/],
    veryStrong: [/\bdemon slayers?\b/, /\bdemon hunters?\b/, /\bbreath(?:ing)?\b/, /\bcorps\b/, /\bcombat style\b/],
    strong: [/\bdemons?\b/, /\boni\b/],
  },
  {
    match: /\bblack clover\b/,
    legendary: [/\bwizard kings?\b/, /\bmagic emperors?\b/, /\b(?:supreme|highest)[- ](?:devil|demon)\b/, /\b(?:devil|demon) king\b/, /\bworld tree\b/],
    rareElite: [/\bcaptains?\b/, /\bdevils?\b/, /\bdevil hosts?\b/, /\bspirit magic\b/, /\bro(?:yal|bin hood) knights?\b/, /\bmagic knights?\b/, /\bel(?:f|ves)\b/, /\bstage zero\b/, /\btrue magic\b/, /\bmana zone\b/, /\bultimate magic\b/],
    veryStrong: [/\bmagic knights?\b/, /\bblack bulls?\b/, /\bgolden dawn\b/, /\bclover royals?\b/, /\bgr?imoire\b/, /\bmagic\b/],
  },
  {
    match: /\bone piece\b/,
    legendary: [/\bemperor\b/, /\byonko\b/, /\bking of the pirates\b/, /\bancient weapons?\b/, /\bgods?\b/],
    rareElite: [/\bshi(chibukai)?\b/, /\badmirals?\b/, /\bvice admirals?\b/, /\byonko\b/, /\bcommander\b/, /\bwarlords?\b/, /\bdevil fruit\b/],
    veryStrong: [/\bpirates?\b/, /\bmarines?\b/, /\bswordsm(?:an|en)\b/, /\bhaki\b/, /\bfighters?\b/],
  },
  {
    match: /\bbleach\b/,
    legendary: [/\bsoul king\b/, /\btranscendent\b/, /\bgods?\b/],
    rareElite: [/\bcaptains?\b/, /\beyespn\b/, /\bespada\b/, /\bquincy\b/, /\bshinigami\b/, /\bvisored\b/, /\bbankai\b/],
    veryStrong: [/\bsoul reapers?\b/, /\bswordsm(?:an|en)\b/, /\bzanpakuto\b/, /\bhollows?\b/],
  },
];

const ASPIRATIONAL_CLAUSE =
  /\b(?:dreams?|wants?|wishes?|hopes?|aspires?|aims?|aiming?|vows?|vowing|goal|plans?|intends?|destined|trying|seeks?|wish|closest)\b[^.!?]{0,160}/gi;

function cleanClassificationText(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(ASPIRATIONAL_CLAUSE, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function matchesAny(text: string, patterns: ReadonlyArray<RegExp>): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function normalizedUniverse(universe: string): string {
  return universe
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

interface SignalProfile {
  legendary: RegExp[];
  rareElite: RegExp[];
  veryStrong: RegExp[];
  strong: RegExp[];
  weak: RegExp[];
}

function buildSignalProfile(universe: string): SignalProfile {
  const key = normalizedUniverse(universe);
  const profile: SignalProfile = {
    legendary: [...LEGENDARY_SIGNALS],
    rareElite: [...RARE_ELITE_SIGNALS],
    veryStrong: [...VERY_STRONG_SIGNALS],
    strong: [...STRONG_SIGNALS],
    weak: [...WEAK_SIGNALS],
  };

  for (const extra of UNIVERSE_SIGNALS) {
    if (!extra.match.test(key)) {
      continue;
    }

    if (extra.legendary) profile.legendary.push(...extra.legendary);
    if (extra.rareElite) profile.rareElite.push(...extra.rareElite);
    if (extra.veryStrong) profile.veryStrong.push(...extra.veryStrong);
    if (extra.strong) profile.strong.push(...extra.strong);
  }

  return profile;
}

function popularityPercentiles(candidates: BalancedCandidate[]): Map<string, number> {
  const sorted = [...candidates].sort(
    (left, right) =>
      (left.sourcePopularity ?? 0) - (right.sourcePopularity ?? 0)
  );
  const percentiles = new Map<string, number>();

  sorted.forEach((candidate, index) => {
    const value =
      sorted.length <= 1 ? 0.5 : index / (sorted.length - 1);
    percentiles.set(candidate.id, value);
  });

  return percentiles;
}

function roleBonus(role: string | undefined): number {
  const normalized = (role ?? "").toUpperCase();

  if (normalized === "MAIN") return 10;
  if (normalized === "SUPPORTING") return 4;
  if (normalized === "BACKGROUND") return -30;
  return 0;
}

/**
 * Classifies a discovered pool into the five internal strength tiers.
 *
 * Priority:
 * 1. Source-verified `fixedTier` values (for example PokéAPI legendary flags).
 * 2. Universe-aware rank and power vocabulary found in wiki categories,
 *    AniList descriptions and Wikipedia lead text.
 * 3. Relative prominence/importance within the discovered pool, used to fill
 *    the remaining tiers so ordinary universes still get a healthy spread.
 *
 * Legendary classification is only created when the source text contains an
 * explicit legendary/mythical/god-level signal. Universes without such
 * signals simply never get a legendary pool.
 */
export function classifyCharacters(
  universe: string,
  candidates: BalancedCandidate[],
  options: ClassifyOptions = {}
): BalancedCandidate[] {
  if (candidates.length === 0) {
    return [];
  }

  if (
    options.skip ||
    candidates.every((candidate) => candidate.fixedTier !== undefined)
  ) {
    return candidates.map((candidate) => ({
      ...candidate,
      tier: candidate.fixedTier ?? candidate.tier ?? "average",
    }));
  }

  const profile = buildSignalProfile(universe);
  const percentiles = popularityPercentiles(candidates);

  interface Scored {
    candidate: BalancedCandidate;
    score: number;
    legendary: boolean;
  }

  const scored: Scored[] = candidates.map((candidate) => {
    const text = cleanClassificationText(
      `${candidate.name} ${candidate.classificationText ?? ""}`
    );
    const legendary = matchesAny(text, profile.legendary);
    const rare = matchesAny(text, profile.rareElite);
    const veryStrong = matchesAny(text, profile.veryStrong);
    const strong = matchesAny(text, profile.strong);
    const weak = matchesAny(text, profile.weak);

    let score = 0;
    if (legendary) score += 60;
    if (rare) score += 32;
    if (veryStrong) score += 15;
    if (strong) score += 7;
    if (weak) score -= 10;
    score += roleBonus(candidate.sourceRole);
    score += (percentiles.get(candidate.id) ?? 0) * 14;

    return { candidate, score, legendary };
  });

  const fixed = new Set<StrengthTier>(["average", "strong", "very_strong", "rare_elite", "legendary"]);
  const fixedCandidates = scored.filter(
    (entry) => entry.candidate.fixedTier && fixed.has(entry.candidate.fixedTier)
  );
  const flexible = scored.filter((entry) => !entry.candidate.fixedTier);

  // Legendary evidence is capped to a sensible share of the pool so a few
  // generic keywords cannot turn an entire universe legendary.
  const legendaryCap = Math.max(1, Math.ceil(scored.length * 0.25));
  const explicitLegendary = flexible
    .filter((entry) => entry.legendary)
    .sort((left, right) => right.score - left.score);
  const legendaryIds = new Set(
    explicitLegendary.slice(0, legendaryCap).map((entry) => entry.candidate.id)
  );

  const remaining = flexible
    .filter((entry) => !legendaryIds.has(entry.candidate.id))
    .sort((left, right) => right.score - left.score);

  const hasLegendary = legendaryIds.size > 0 || fixedCandidates.some(
    (entry) => entry.candidate.fixedTier === "legendary"
  );

  // Non-legendary share is distributed by relative score. This keeps every
  // universe supplied with average, strong, very strong and rare/elite
  // candidates even when its source text uses little power vocabulary.
  const nonLegendaryWeights: Array<[StrengthTier, number]> = [
    ["rare_elite", TIER_DISTRIBUTION.rare_elite],
    ["very_strong", TIER_DISTRIBUTION.very_strong],
    ["strong", TIER_DISTRIBUTION.strong],
    ["average", TIER_DISTRIBUTION.average],
  ];
  const nonLegendaryTotal = nonLegendaryWeights.reduce(
    (sum, [, weight]) => sum + weight,
    0
  );
  const remainingPoolSize =
    hasLegendary
      ? Math.max(0, 1 - TIER_DISTRIBUTION.legendary)
      : 1;
  const shares: Array<[StrengthTier, number]> = nonLegendaryWeights.map(
    ([tier, weight]) => [
      tier,
      (weight / nonLegendaryTotal) * remainingPoolSize,
    ]
  );

  const assignments = new Map<string, StrengthTier>();

  for (const entry of fixedCandidates) {
    assignments.set(entry.candidate.id, entry.candidate.fixedTier as StrengthTier);
  }

  for (const id of legendaryIds) {
    assignments.set(id, "legendary");
  }

  let cursor = 0;
  const total = remaining.length;

  for (const [tier, share] of shares) {
    const count =
      tier === "average"
        ? total - cursor
        : Math.max(0, Math.round(total * share));
    const end = Math.min(total, cursor + count);

    for (let index = cursor; index < end; index += 1) {
      assignments.set(remaining[index].candidate.id, tier);
    }

    cursor = end;
  }

  return candidates.map((candidate) => ({
    ...candidate,
    tier: candidate.fixedTier ?? assignments.get(candidate.id) ?? "average",
  }));
}

/* -----------------------------------------------------------------------
 * Balanced weighted selection
 * ----------------------------------------------------------------------- */

interface RecentEntry {
  key: string;
  ids: Set<string>;
}

const MAX_RECENT_GAMES = 4;
const MAX_TRACKED_UNIVERSES = 200;
const recentSelections = new Map<string, RecentEntry[]>();

/** Visible for tests: clears per-universe recent-selection memory. */
export function resetRecentSelections(): void {
  recentSelections.clear();
}

function recentMultiplier(universeKey: string, id: string): number {
  const history = recentSelections.get(universeKey);

  if (!history?.length) {
    return 1;
  }

  const penalties = [0.12, 0.35, 0.6, 0.82];

  for (let index = 0; index < history.length; index += 1) {
    if (history[index].ids.has(id)) {
      return penalties[index] ?? 0.82;
    }
  }

  return 1;
}

function selectionMultiplier(
  options: SelectionOptions,
  id: string
): number {
  const recency = recentMultiplier(options.universeKey, id);

  if (options.discourageIds?.has(id)) {
    return Math.min(recency, 0.01);
  }

  return recency;
}

function rememberSelection(
  universeKey: string,
  selected: BalancedCandidate[]
): void {
  const key = selected
    .map((candidate) => candidate.id)
    .sort()
    .join("|");
  const history = recentSelections.get(universeKey) ?? [];
  const next: RecentEntry[] = [
    { key, ids: new Set(selected.map((candidate) => candidate.id)) },
    ...history.filter((entry) => entry.key !== key),
  ].slice(0, MAX_RECENT_GAMES);

  if (!recentSelections.has(universeKey) && recentSelections.size >= MAX_TRACKED_UNIVERSES) {
    const oldest = recentSelections.keys().next().value;
    if (oldest) recentSelections.delete(oldest);
  }

  recentSelections.set(universeKey, next);
}

/**
 * Public wrapper used by rotation-aware discovery after it has assembled the
 * final roster from fresh and fallback selections.
 */
export function rememberSelectedRoster(
  universeKey: string,
  selected: BalancedCandidate[]
): void {
  if (selected.length > 0) {
    rememberSelection(universeKey, selected);
  }
}

function randomUnit(): number {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function weightedIndex(weights: number[]): number {
  const total = weights.reduce((sum, weight) => sum + weight, 0);

  if (total <= 0) {
    return 0;
  }

  let threshold = randomUnit() * total;

  for (let index = 0; index < weights.length; index += 1) {
    threshold -= weights[index];
    if (threshold <= 0) {
      return index;
    }
  }

  return weights.length - 1;
}

/**
 * Allocates exact tier counts using stochastic rounding, then redistributes
 * any quota that cannot be filled into tiers that still have candidates.
 */
export function allocateTierTargets(
  count: number,
  capacities: Record<StrengthTier, number>,
  weights: Record<StrengthTier, number> = TIER_DISTRIBUTION,
  random: () => number = randomUnit
): Record<StrengthTier, number> {
  const targets: Record<StrengthTier, number> = {
    average: 0,
    strong: 0,
    very_strong: 0,
    rare_elite: 0,
    legendary: 0,
  };

  const active = STRENGTH_TIERS.filter(
    (tier) => capacities[tier] > 0 && weights[tier] > 0
  );

  if (active.length === 0 || count <= 0) {
    return targets;
  }

  const totalWeight = active.reduce((sum, tier) => sum + weights[tier], 0);

  // Systematic (random-offset) rounding keeps the exact requested total while
  // giving every tier its target share in expectation, even for small counts
  // such as 5 where legendary has a 25% chance of one representative.
  const idealByTier = new Map<StrengthTier, number>();
  const offset = random();
  let cumulative = 0;
  let assigned = 0;

  for (const tier of active) {
    const ideal = (count * weights[tier]) / totalWeight;
    idealByTier.set(tier, ideal);

    const before = Math.floor(cumulative + offset);
    cumulative += ideal;
    const after = Math.floor(cumulative + offset);
    targets[tier] = Math.min(capacities[tier], Math.max(0, after - before));
    assigned += targets[tier];
  }

  let guard = 0;

  while (assigned < count && guard < 1000) {
    guard += 1;
    const available = active.filter((tier) => targets[tier] < capacities[tier]);

    if (available.length === 0) break;

    let best = available[0];
    let bestDeficit = -Infinity;

    for (const tier of available) {
      const deficit =
        (idealByTier.get(tier) ?? 0) - targets[tier] + random() * 0.1;

      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        best = tier;
      }
    }

    targets[best] += 1;
    assigned += 1;
  }

  guard = 0;

  while (assigned > count && guard < 1000) {
    guard += 1;
    const removable = active.filter((tier) => targets[tier] > 0);

    if (removable.length === 0) break;

    let worst = removable[0];
    let worstExcess = -Infinity;

    for (const tier of removable) {
      const excess =
        targets[tier] - (idealByTier.get(tier) ?? 0) + random() * 0.1;

      if (excess > worstExcess) {
        worstExcess = excess;
        worst = tier;
      }
    }

    targets[worst] -= 1;
    assigned -= 1;
  }

  // If capacities forced an unusual distribution, fill any remaining quota
  // from any tier with space so the requested character count is respected.
  guard = 0;
  while (assigned < count && guard < 1000) {
    guard += 1;
    const available = active.filter((tier) => targets[tier] < capacities[tier]);
    if (available.length === 0) break;
    const tier = available[randomInt(0, available.length)];
    targets[tier] += 1;
    assigned += 1;
  }

  return targets;
}

function prominenceWeight(
  candidate: BalancedCandidate,
  maxLogPopularity: number
): number {
  const popularity = Math.max(0, candidate.sourcePopularity ?? 0);
  const normalized =
    maxLogPopularity > 0
      ? Math.log1p(popularity) / maxLogPopularity
      : 0.5;
  const role = (candidate.sourceRole ?? "").toUpperCase();
  const roleBoost = role === "MAIN" ? 0.35 : role === "SUPPORTING" ? 0.1 : 0;

  return 0.35 + Math.pow(Math.max(0, Math.min(1, normalized)), 1.3) * 3.2 + roleBoost;
}

function selectWithRetries(
  pool: BalancedCandidate[],
  count: number,
  options: SelectionOptions
): BalancedCandidate[] {
  const previous = recentSelections.get(options.universeKey) ?? [];
  const previousKey = previous[0]?.key ?? "";
  let lastSelection: BalancedCandidate[] = [];

  for (let attempt = 0; attempt < 3; attempt += 1) {
    lastSelection = selectOnce(pool, count, options);
    const key = lastSelection
      .map((candidate) => candidate.id)
      .sort()
      .join("|");

    if (pool.length <= count || key !== previousKey) {
      return lastSelection;
    }
  }

  return lastSelection;
}

function selectOnce(
  pool: BalancedCandidate[],
  count: number,
  options: SelectionOptions
): BalancedCandidate[] {
  const capacities: Record<StrengthTier, number> = {
    average: 0,
    strong: 0,
    very_strong: 0,
    rare_elite: 0,
    legendary: 0,
  };

  // Count unique selectable candidates per tier, respecting group keys.
  const seenGroups = new Set<string>();

  for (const candidate of pool) {
    if (candidate.groupKey) {
      if (seenGroups.has(candidate.groupKey)) continue;
      seenGroups.add(candidate.groupKey);
    }
    capacities[candidate.tier ?? "average"] += 1;
  }

  const tierWeights = options.tierWeights
    ? { ...TIER_DISTRIBUTION, ...options.tierWeights }
    : TIER_DISTRIBUTION;

  if (options.tierCaps) {
    for (const tier of STRENGTH_TIERS) {
      const cap = options.tierCaps[tier];

      if (typeof cap === "number") {
        capacities[tier] = Math.min(
          capacities[tier],
          Math.max(0, Math.floor(cap))
        );
      }
    }
  }

  const targets = allocateTierTargets(count, capacities, tierWeights);
  const maxLogPopularity = Math.max(
    0,
    ...pool.map((candidate) => Math.log1p(Math.max(0, candidate.sourcePopularity ?? 0)))
  );

  const selected: BalancedCandidate[] = [];
  const selectedIds = new Set<string>();
  const usedGroups = new Set<string>();
  const usedTraits = new Set<string>();
  const selectedTierCounts: Record<StrengthTier, number> = {
    average: 0,
    strong: 0,
    very_strong: 0,
    rare_elite: 0,
    legendary: 0,
  };
  const remainingByTier = new Map<StrengthTier, BalancedCandidate[]>();

  for (const tier of STRENGTH_TIERS) {
    remainingByTier.set(
      tier,
      pool.filter((candidate) => (candidate.tier ?? "average") === tier)
    );
  }

  const pickFromTier = (tier: StrengthTier, amount: number) => {
    const candidates = remainingByTier.get(tier) ?? [];

    for (let pick = 0; pick < amount; pick += 1) {
      if (selected.length >= count) return;

      const eligible = candidates.filter(
        (candidate) =>
          !selectedIds.has(candidate.id) &&
          (!candidate.groupKey || !usedGroups.has(candidate.groupKey))
      );

      if (eligible.length === 0) return;

      const weights = eligible.map((candidate) => {
        const base = prominenceWeight(candidate, maxLogPopularity);
        const recency = selectionMultiplier(options, candidate.id);
        let diversity = 1;

        if (options.preferNewTraits && candidate.traits?.length) {
          const fresh = candidate.traits.filter(
            (trait) => !usedTraits.has(trait)
          ).length;
          diversity = 1 + (fresh / candidate.traits.length) * 0.9;
        }

        return Math.max(0.0001, base * recency * diversity);
      });

      const index = weightedIndex(weights);
      const chosen = eligible[index];

      selected.push(chosen);
      selectedIds.add(chosen.id);
      selectedTierCounts[chosen.tier ?? "average"] += 1;

      if (chosen.groupKey) usedGroups.add(chosen.groupKey);

      for (const trait of chosen.traits ?? []) {
        usedTraits.add(trait);
      }
    }
  };

  for (const tier of STRENGTH_TIERS) {
    pickFromTier(tier, targets[tier]);
  }

  // Fill any shortfall left by group restrictions from the entire remaining
  // pool, still respecting group uniqueness.
  if (selected.length < count) {
    while (selected.length < count) {
      const eligible = pool.filter((candidate) => {
        if (selectedIds.has(candidate.id)) return false;
        if (candidate.groupKey && usedGroups.has(candidate.groupKey)) {
          return false;
        }
        const tier = candidate.tier ?? "average";
        const cap = options.tierCaps?.[tier];

        return cap === undefined || selectedTierCounts[tier] < cap;
      });

      if (eligible.length === 0) break;

      const weights = eligible.map((candidate) => {
        const base = prominenceWeight(candidate, maxLogPopularity);
        const recency = selectionMultiplier(options, candidate.id);
        let diversity = 1;

        if (options.preferNewTraits && candidate.traits?.length) {
          const fresh = candidate.traits.filter(
            (trait) => !usedTraits.has(trait)
          ).length;
          diversity = 1 + (fresh / candidate.traits.length) * 0.9;
        }

        return Math.max(0.0001, base * recency * diversity);
      });

      const chosen = eligible[weightedIndex(weights)];
      selected.push(chosen);
      selectedIds.add(chosen.id);
      selectedTierCounts[chosen.tier ?? "average"] += 1;
      if (chosen.groupKey) usedGroups.add(chosen.groupKey);
      for (const trait of chosen.traits ?? []) usedTraits.add(trait);
    }
  }

  return shuffle(selected);
}

function shuffle<T>(items: readonly T[]): T[] {
  const result = [...items];

  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = randomInt(0, index + 1);
    [result[index], result[swap]] = [result[swap], result[index]];
  }

  return result;
}

/**
 * Selects a balanced, randomized roster and records it so the next game in
 * the same universe favours a fresh combination.
 */
export function selectBalancedRoster(
  candidates: BalancedCandidate[],
  count: number,
  options: SelectionOptions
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
  const selected = selectWithRetries(classified, requested, options);

  if (selected.length > 0 && !options.skipRecentTracking) {
    rememberSelection(options.universeKey, selected);
  }

  return shuffle(selected);
}
