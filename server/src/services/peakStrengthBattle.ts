/**
 * 100% Peak Strength Anime Team Battle Engine
 *
 * Scores are anchored to each fighter's Peak Tier (1.0–10.0): the tier core
 * makes up at least 80% of a fighter's raw score, while Speed and IQ only add
 * a small stat layer (at most 20%). Team-level synergies and combat-style tags
 * (healing, tactics, style coverage, hax, speed blitz) are strictly capped
 * tie-breakers worth at most +15% in total, so a strong tag such as "Tailed
 * Beast" or "Elemental Control" can never outweigh a higher Peak Tier.
 *
 * The engine is pure and deterministic: identical inputs and mode always
 * produce the same result.
 */

export type Role = "Striker" | "Tank" | "Healer" | "Strategist" | "Hax";

export type TeamLabel = "Team 1" | "Team 2";

export type FormMode = "base" | "peak";

export interface Character {
  name: string;
  /** The character's absolute strongest canon version. */
  peakForm: string;
  /** Short badge form used in battle narratives, e.g. "Eighth Gate". */
  shortForm?: string;
  /** Canonical peak tier from 1.0 to 10.0. */
  peakTier: number;
  role: Role;
  elements: string[];
  /** Combat styles / signature tags, e.g. "Eight Inner Gates". */
  styles?: string[];
  /** Signature move, e.g. "Night Guy". */
  signatureMove?: string;
  /** Integer from 1 to 100. */
  speedStat: number;
  /** Integer from 1 to 100. */
  iqStat: number;
  /** Base / portrait form details for the mode toggle. */
  baseForm?: string;
  baseTier?: number;
  baseSpeedStat?: number;
  baseIqStat?: number;
}

export type BonusName =
  | "Healer Sustain"
  | "Tactical Leadership"
  | "Style Coverage"
  | "Hax Advantage"
  | "Speed Blitz";

export interface AppliedBonus {
  team: TeamLabel;
  name: BonusName;
  /** Decimal multiplier, e.g. 0.05 for +5%. */
  multiplier: number;
  detail: string;
}

export interface MvpResult extends Character {
  team: TeamLabel;
  characterTotal: number;
  peakForm: string;
  shortForm: string;
  signatureMove: string;
}

export interface TeamBreakdown {
  /** Relative raw power bar (0–100 against the stronger team). */
  rawPower: number;
  /** Relative team speed bar (0–100). */
  speed: number;
  /** Relative team IQ / strategy bar (0–100). */
  iqStrategy: number;
  /** Total synergy bonus as a percentage, e.g. 12 for +12%. */
  synergyBonus: number;
}

export interface TeamBattleResult {
  winner: TeamLabel;
  team1Score: number;
  team2Score: number;
  winProbability: number;
  team1Share: number;
  team2Share: number;
  mvp: MvpResult;
  appliedBonuses: AppliedBonus[];
  mode: FormMode;
  closeMatch: boolean;
  breakdown: {
    team1: TeamBreakdown;
    team2: TeamBreakdown;
  };
  /** Best fighter on the losing side, used for battle narratives. */
  opposingAce: {
    name: string;
    shortForm: string;
    signatureMove: string;
  };
  /** Defensive anchor on the losing side, used for battle narratives. */
  defender: {
    name: string;
    shortForm: string;
  };
}

export const ROLES: readonly Role[] = [
  "Striker",
  "Tank",
  "Healer",
  "Strategist",
  "Hax",
];

export const POWER_BASE = 2.3;
export const BASE_POWER_MULTIPLIER = 10;
/** Peak Tier anchors ~80% of individual raw power; stats add at most ~20%. */
export const TIER_ANCHOR_SHARE = 0.8;
export const STAT_SHARE = 0.2;

export const BONUSES = {
  healerSustain: 0.05,
  tacticalLeadership: 0.05,
  styleCoverage: 0.04,
  haxPerMember: 0.03,
  speedBlitz: 0.05,
  maxSynergy: 0.15,
} as const;

export const RULES = {
  haxCap: 0.06,
  styleCoverageThreshold: 3,
  tacticalIqThreshold: 90,
  blitzSpeedGap: 20,
  blitzMinimumTier: 8.0,
  closeMatchThreshold: 0.05,
  minWinProbability: 51,
  maxWinProbability: 99.9,
} as const;

/* -----------------------------------------------------------------------
 * Validation
 * ----------------------------------------------------------------------- */

function assertNumberInRange(
  label: string,
  value: number,
  min: number,
  max: number,
  integerOnly = false
): void {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`);
  }
  if (integerOnly && !Number.isInteger(value)) {
    throw new Error(`${label} must be an integer.`);
  }
  if (value < min || value > max) {
    throw new Error(`${label} must be between ${min} and ${max}.`);
  }
}

export function validateCharacter(character: Character): void {
  if (!character || typeof character !== "object") {
    throw new Error("Each character must be an object.");
  }
  if (!character.name || typeof character.name !== "string") {
    throw new Error("Each character requires a non-empty name.");
  }
  if (!character.peakForm || typeof character.peakForm !== "string") {
    throw new Error(`${character.name} requires a non-empty peakForm.`);
  }
  assertNumberInRange(
    `${character.name}.peakTier`,
    character.peakTier,
    1.0,
    10.0
  );
  if (!ROLES.includes(character.role)) {
    throw new Error(
      `${character.name}.role must be one of: ${ROLES.join(", ")}.`
    );
  }
  if (
    !Array.isArray(character.elements) ||
    character.elements.some((element) => typeof element !== "string")
  ) {
    throw new Error(`${character.name}.elements must be an array of strings.`);
  }
  if (
    character.styles !== undefined &&
    (!Array.isArray(character.styles) ||
      character.styles.some((style) => typeof style !== "string"))
  ) {
    throw new Error(`${character.name}.styles must be an array of strings.`);
  }
  assertNumberInRange(
    `${character.name}.speedStat`,
    character.speedStat,
    1,
    100,
    true
  );
  assertNumberInRange(`${character.name}.iqStat`, character.iqStat, 1, 100, true);

  if (character.baseTier !== undefined) {
    assertNumberInRange(
      `${character.name}.baseTier`,
      character.baseTier,
      1.0,
      10.0
    );
  }
  if (character.baseSpeedStat !== undefined) {
    assertNumberInRange(
      `${character.name}.baseSpeedStat`,
      character.baseSpeedStat,
      1,
      100,
      true
    );
  }
  if (character.baseIqStat !== undefined) {
    assertNumberInRange(
      `${character.name}.baseIqStat`,
      character.baseIqStat,
      1,
      100,
      true
    );
  }
}

export function validateTeam(team: Character[], label: string): void {
  if (!Array.isArray(team) || team.length === 0) {
    throw new Error(`${label} must contain at least one character.`);
  }
  for (const character of team) {
    validateCharacter(character);
  }
}

/* -----------------------------------------------------------------------
 * Form mode and individual power
 * ----------------------------------------------------------------------- */

export interface EffectiveCharacter {
  tier: number;
  speedStat: number;
  iqStat: number;
  form: string;
  shortForm: string;
  styles: string[];
  signatureMove: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function shortFormFromPeakForm(peakForm: string): string {
  const [first] = peakForm.split(/[:(—–-]/);
  return (first ?? peakForm).trim() || peakForm;
}

export function resolveEffectiveCharacter(
  character: Character,
  mode: FormMode = "peak"
): EffectiveCharacter {
  const isBase = mode === "base";
  const tier = clamp(
    isBase && typeof character.baseTier === "number"
      ? character.baseTier
      : character.peakTier,
    1,
    10
  );
  const speedStat = clamp(
    Math.round(
      isBase && typeof character.baseSpeedStat === "number"
        ? character.baseSpeedStat
        : character.speedStat
    ),
    1,
    100
  );
  const iqStat = clamp(
    Math.round(
      isBase && typeof character.baseIqStat === "number"
        ? character.baseIqStat
        : character.iqStat
    ),
    1,
    100
  );

  const form = isBase
    ? character.baseForm?.trim() || `Base ${character.name}`
    : character.peakForm;
  const shortForm = isBase
    ? "Base Form"
    : character.shortForm?.trim() || shortFormFromPeakForm(character.peakForm);

  return {
    tier,
    speedStat,
    iqStat,
    form,
    shortForm,
    styles: (character.styles ?? []).filter(
      (style) => typeof style === "string" && style.trim().length > 0
    ),
    signatureMove: character.signatureMove?.trim() || "Signature Technique",
  };
}

export interface CharacterPower {
  basePower: number;
  statBonus: number;
  characterTotal: number;
}

/**
 * A. Peak-tier anchored individual power.
 *
 * tierCore = 2.3^tier * 10  (≈80% anchor)
 * statBonus = tierCore * 0.20 * ((speed + iq) / 200)  (at most ≈20%)
 * characterTotal = tierCore + statBonus
 */
export function calculateCharacterPower(
  character: Character,
  mode: FormMode = "peak"
): CharacterPower {
  const effective = resolveEffectiveCharacter(character, mode);
  const basePower = Math.pow(POWER_BASE, effective.tier) * BASE_POWER_MULTIPLIER;
  const statIndex = (effective.speedStat + effective.iqStat) / 200;
  const statBonus = basePower * STAT_SHARE * statIndex;

  return {
    basePower,
    statBonus,
    characterTotal: basePower + statBonus,
  };
}

export function calculateCharacterTotal(
  character: Character,
  mode: FormMode = "peak"
): number {
  return calculateCharacterPower(character, mode).characterTotal;
}

/* -----------------------------------------------------------------------
 * Team evaluation
 * ----------------------------------------------------------------------- */

interface EvaluatedMember {
  character: Character;
  effective: EffectiveCharacter;
  power: CharacterPower;
}

interface TeamEvaluation {
  label: TeamLabel;
  members: EvaluatedMember[];
  rawTeamPower: number;
  synergyMultiplier: number;
  finalScore: number;
  bonuses: AppliedBonus[];
  fastest: EvaluatedMember | null;
  averageSpeed: number;
  averageIq: number;
  hasStrategist: boolean;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function formatMultiplier(multiplier: number): string {
  return `${roundTo(multiplier * 100, 1)}%`;
}

function findFastest(members: EvaluatedMember[]): EvaluatedMember | null {
  if (members.length === 0) return null;

  return members.reduce((best, current) => {
    if (current.effective.speedStat !== best.effective.speedStat) {
      return current.effective.speedStat > best.effective.speedStat
        ? current
        : best;
    }
    if (current.effective.tier !== best.effective.tier) {
      return current.effective.tier > best.effective.tier ? current : best;
    }
    return best;
  });
}

function collectStyleTags(members: EvaluatedMember[]): string[] {
  const normalized = new Map<string, string>();
  for (const member of members) {
    for (const raw of [
      ...member.effective.styles,
      ...member.character.elements,
    ]) {
      const tag = raw.trim();
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (!normalized.has(key)) normalized.set(key, tag);
    }
  }
  return [...normalized.values()];
}

function hasHealingStyle(member: EvaluatedMember): boolean {
  if (member.character.role === "Healer") return true;
  return member.effective.styles.some((style) =>
    /heal|medical|regenerat|creation rebirth|byakugou/i.test(style)
  );
}

function hasHaxStyle(member: EvaluatedMember): boolean {
  if (member.character.role === "Hax") return true;
  return member.effective.styles.some((style) =>
    /hax|genjutsu|curse|immortal|reality|mind transfer|edo tensei/i.test(style)
  );
}

function evaluateTeam(
  team: Character[],
  label: TeamLabel,
  mode: FormMode
): TeamEvaluation {
  const members: EvaluatedMember[] = team.map((character) => {
    const effective = resolveEffectiveCharacter(character, mode);
    return {
      character,
      effective,
      power: calculateCharacterPower(character, mode),
    };
  });

  const rawTeamPower = sum(members.map((member) => member.power.characterTotal));
  const averageSpeed =
    members.length > 0
      ? sum(members.map((member) => member.effective.speedStat)) / members.length
      : 0;
  const averageIq =
    members.length > 0
      ? sum(members.map((member) => member.effective.iqStat)) / members.length
      : 0;

  const bonuses: AppliedBonus[] = [];
  let synergySum = 0;

  // Every bonus is clipped to the remaining 15% synergy budget so the
  // applied bonuses always add up to the team's actual synergy multiplier.
  const addBonus = (
    name: BonusName,
    multiplier: number,
    describe: (applied: number) => string
  ) => {
    const remaining = Math.max(0, BONUSES.maxSynergy - synergySum);
    const applied = roundTo(Math.min(multiplier, remaining), 6);
    if (applied <= 0) return;
    synergySum += applied;
    bonuses.push({
      team: label,
      name,
      multiplier: applied,
      detail: describe(applied),
    });
  };

  // C1. Healer Sustain (+5%).
  const healers = members.filter(hasHealingStyle);
  if (healers.length > 0) {
    addBonus(
      "Healer Sustain",
      BONUSES.healerSustain,
      (applied) =>
        `Healing support: ${healers
          .map((member) => member.character.name)
          .join(", ")} (+${formatMultiplier(applied)})`
    );
  }

  // C2. Tactical Leadership (+5%).
  const strategists = members.filter(
    (member) =>
      member.character.role === "Strategist" ||
      member.effective.iqStat >= RULES.tacticalIqThreshold
  );
  if (strategists.length > 0) {
    addBonus(
      "Tactical Leadership",
      BONUSES.tacticalLeadership,
      (applied) =>
        `Battle IQ leadership: ${strategists
          .map((member) => member.character.name)
          .join(", ")} (+${formatMultiplier(applied)})`
    );
  }

  // C3. Style Coverage (+4%) — small tie-breaker from diverse combat styles.
  const styleTags = collectStyleTags(members);
  if (styleTags.length >= RULES.styleCoverageThreshold) {
    addBonus(
      "Style Coverage",
      BONUSES.styleCoverage,
      (applied) =>
        `${styleTags.length} distinct combat styles/elements: ${styleTags
          .slice(0, 6)
          .join(", ")} (+${formatMultiplier(applied)})`
    );
  }

  // C4. Hax Advantage (+3% per hax member, capped at +6%).
  const haxMembers = members.filter(hasHaxStyle);
  if (haxMembers.length > 0) {
    const haxMultiplier = Math.min(
      RULES.haxCap,
      BONUSES.haxPerMember * haxMembers.length
    );
    addBonus(
      "Hax Advantage",
      haxMultiplier,
      (applied) =>
        `${haxMembers.length} hax specialist${
          haxMembers.length === 1 ? "" : "s"
        }: ${haxMembers
          .map((member) => member.character.name)
          .join(", ")} (+${formatMultiplier(applied)})`
    );
  }

  const synergyMultiplier = roundTo(
    Math.min(BONUSES.maxSynergy, synergySum),
    6
  );
  const finalScore = rawTeamPower * (1 + synergyMultiplier);

  return {
    label,
    members,
    rawTeamPower,
    synergyMultiplier,
    finalScore,
    bonuses,
    fastest: findFastest(members),
    averageSpeed,
    averageIq,
    hasStrategist: members.some(
      (member) => member.character.role === "Strategist"
    ),
  };
}

/* -----------------------------------------------------------------------
 * D. Speed Blitz — capped tie-breaker inside the 15% synergy budget
 * ----------------------------------------------------------------------- */

function applySpeedBlitz(
  team1: TeamEvaluation,
  team2: TeamEvaluation
): void {
  if (!team1.fastest || !team2.fastest) return;

  const speedGap =
    team1.fastest.effective.speedStat - team2.fastest.effective.speedStat;
  if (Math.abs(speedGap) < RULES.blitzSpeedGap) return;

  const faster = speedGap > 0 ? team1 : team2;
  const slower = speedGap > 0 ? team2 : team1;

  if (!faster.fastest || !slower.fastest) return;
  if (faster.fastest.effective.tier < RULES.blitzMinimumTier) return;

  const remaining = Math.max(
    0,
    BONUSES.maxSynergy - faster.synergyMultiplier
  );
  const applied = Math.min(BONUSES.speedBlitz, remaining);
  if (applied <= 0) return;

  faster.synergyMultiplier = roundTo(faster.synergyMultiplier + applied, 6);
  faster.finalScore =
    faster.rawTeamPower * (1 + faster.synergyMultiplier);
  faster.bonuses.push({
    team: faster.label,
    name: "Speed Blitz",
    multiplier: applied,
    detail: `${faster.fastest.character.name} outpaces ${slower.fastest.character.name} by ${Math.abs(
      speedGap
    )} speed points (+${formatMultiplier(applied)})`,
  });
}

/* -----------------------------------------------------------------------
 * Winner, MVP, breakdown and probability
 * ----------------------------------------------------------------------- */

function determineWinner(
  team1: TeamEvaluation,
  team2: TeamEvaluation
): TeamLabel {
  const EPSILON = 1e-9;
  const scoreDifference = team1.finalScore - team2.finalScore;

  if (Math.abs(scoreDifference) > EPSILON) {
    return scoreDifference > 0 ? "Team 1" : "Team 2";
  }

  // Deterministic tie-breakers for exact score ties.
  const strongest1 = Math.max(
    ...team1.members.map((member) => member.power.characterTotal)
  );
  const strongest2 = Math.max(
    ...team2.members.map((member) => member.power.characterTotal)
  );
  if (Math.abs(strongest1 - strongest2) > EPSILON) {
    return strongest1 > strongest2 ? "Team 1" : "Team 2";
  }

  const fastest1 = team1.fastest?.effective.speedStat ?? 0;
  const fastest2 = team2.fastest?.effective.speedStat ?? 0;
  if (fastest1 !== fastest2) {
    return fastest1 > fastest2 ? "Team 1" : "Team 2";
  }

  return "Team 1";
}

function toMvp(member: EvaluatedMember, team: TeamLabel): MvpResult {
  const { character, effective, power } = member;
  return {
    ...character,
    peakForm: effective.form,
    shortForm: effective.shortForm,
    signatureMove: effective.signatureMove,
    elements: [...character.elements],
    styles: [...effective.styles],
    team,
    characterTotal: roundTo(power.characterTotal, 2),
  };
}

function findStrongestMember(evaluation: TeamEvaluation): EvaluatedMember {
  return evaluation.members.reduce((best, current) =>
    current.power.characterTotal > best.power.characterTotal ? current : best
  );
}

function findMvp(
  team1: TeamEvaluation,
  team2: TeamEvaluation,
  winner: TeamLabel
): MvpResult {
  const winnerTeam = winner === "Team 1" ? team1 : team2;
  return toMvp(findStrongestMember(winnerTeam), winnerTeam.label);
}

function pickDefender(evaluation: TeamEvaluation): EvaluatedMember {
  const sorted = [...evaluation.members].sort((left, right) => {
    const leftDefense =
      (left.character.role === "Tank" ? 2 : 0) +
      (left.effective.styles.some((style) =>
        /defen|sand|shield|armor|wall|absolute/i.test(style)
      )
        ? 1
        : 0);
    const rightDefense =
      (right.character.role === "Tank" ? 2 : 0) +
      (right.effective.styles.some((style) =>
        /defen|sand|shield|armor|wall|absolute/i.test(style)
      )
        ? 1
        : 0);
    if (rightDefense !== leftDefense) return rightDefense - leftDefense;
    return right.power.characterTotal - left.power.characterTotal;
  });
  return sorted[0];
}

function buildBreakdowns(
  team1: TeamEvaluation,
  team2: TeamEvaluation
): { team1: TeamBreakdown; team2: TeamBreakdown } {
  const maxRaw = Math.max(team1.rawTeamPower, team2.rawTeamPower, 1e-9);
  const maxSpeed = Math.max(team1.averageSpeed, team2.averageSpeed, 1e-9);
  const strategyScore = (team: TeamEvaluation) =>
    team.averageIq + (team.hasStrategist ? 5 : 0);
  const maxStrategy = Math.max(
    strategyScore(team1),
    strategyScore(team2),
    1e-9
  );

  const mapTeam = (team: TeamEvaluation): TeamBreakdown => ({
    rawPower: roundTo((team.rawTeamPower / maxRaw) * 100, 1),
    speed: roundTo((team.averageSpeed / maxSpeed) * 100, 1),
    iqStrategy: roundTo((strategyScore(team) / maxStrategy) * 100, 1),
    synergyBonus: roundTo(team.synergyMultiplier * 100, 1),
  });

  return { team1: mapTeam(team1), team2: mapTeam(team2) };
}

/* -----------------------------------------------------------------------
 * Public entry points
 * ----------------------------------------------------------------------- */

export interface AnimeBattleOptions {
  mode?: FormMode;
}

export function evaluateAnimeBattle(
  team1: Character[],
  team2: Character[],
  options: AnimeBattleOptions = {}
): TeamBattleResult {
  const mode: FormMode = options.mode === "base" ? "base" : "peak";
  validateTeam(team1, "Team 1");
  validateTeam(team2, "Team 2");

  const evaluation1 = evaluateTeam(team1, "Team 1", mode);
  const evaluation2 = evaluateTeam(team2, "Team 2", mode);

  // D. Speed-blitz tie-breaker check (inside the 15% synergy cap).
  applySpeedBlitz(evaluation1, evaluation2);

  const team1Score = roundTo(evaluation1.finalScore, 2);
  const team2Score = roundTo(evaluation2.finalScore, 2);
  const winner = determineWinner(evaluation1, evaluation2);

  const totalScore = team1Score + team2Score;
  const team1Share =
    totalScore > 0 ? roundTo((team1Score / totalScore) * 100, 2) : 50;
  const team2Share =
    totalScore > 0 ? roundTo((team2Score / totalScore) * 100, 2) : 50;

  const winnerScore = winner === "Team 1" ? team1Score : team2Score;
  const rawProbability =
    totalScore > 0
      ? (winnerScore / totalScore) * 100
      : RULES.minWinProbability;
  const winProbability = clamp(
    roundTo(rawProbability, 2),
    RULES.minWinProbability,
    RULES.maxWinProbability
  );

  const highest = Math.max(team1Score, team2Score);
  const closeMatch =
    highest > 0 &&
    Math.abs(team1Score - team2Score) / highest <= RULES.closeMatchThreshold;

  const winnerTeam = winner === "Team 1" ? evaluation1 : evaluation2;
  const loserTeam = winner === "Team 1" ? evaluation2 : evaluation1;
  const opposingAce = toMvp(findStrongestMember(loserTeam), loserTeam.label);
  const defenderMember = pickDefender(loserTeam);

  return {
    winner,
    team1Score,
    team2Score,
    winProbability,
    team1Share,
    team2Share,
    mvp: findMvp(evaluation1, evaluation2, winner),
    appliedBonuses: [...evaluation1.bonuses, ...evaluation2.bonuses],
    mode,
    closeMatch,
    breakdown: buildBreakdowns(evaluation1, evaluation2),
    opposingAce: {
      name: opposingAce.name,
      shortForm: opposingAce.shortForm,
      signatureMove: opposingAce.signatureMove,
    },
    defender: {
      name: defenderMember.character.name,
      shortForm: defenderMember.effective.shortForm,
    },
  };
}

export function calculateTeamBattle(
  team1: Character[],
  team2: Character[],
  options: AnimeBattleOptions = {}
): TeamBattleResult {
  return evaluateAnimeBattle(team1, team2, options);
}

/* -----------------------------------------------------------------------
 * Qualitative explanation (MVP + signature move, no numeric stats)
 * ----------------------------------------------------------------------- */

export function explainAnimeBattle(result: TeamBattleResult): string {
  const winner = result.winner;
  const loser: TeamLabel = winner === "Team 1" ? "Team 2" : "Team 1";
  const mvp = result.mvp;
  const defender = result.defender.name;

  const leadVerb =
    result.winProbability >= 60
      ? "wins largely due to"
      : result.winProbability >= 55
        ? "wins thanks to"
        : "edges out the opposition through";

  const sentences: string[] = [];

  sentences.push(
    `${winner} ${leadVerb} ${mvp.name} (${mvp.shortForm}) overwhelming ${defender}'s defenses with ${mvp.signatureMove}.`
  );

  sentences.push(
    `${loser}'s strongest fighter, ${result.opposingAce.name} (${result.opposingAce.shortForm}), answered with ${result.opposingAce.signatureMove}, but could not turn the tide.`
  );

  const winnerBonuses = result.appliedBonuses
    .filter((bonus) => bonus.team === winner)
    .map((bonus) => bonus.name);

  if (winnerBonuses.length > 0) {
    const bonusList =
      winnerBonuses.length === 1
        ? winnerBonuses[0]
        : `${winnerBonuses.slice(0, -1).join(", ")} and ${
            winnerBonuses[winnerBonuses.length - 1]
          }`;
    sentences.push(
      `${winner}'s ${bonusList} gave them the final tie-breaking edge.`
    );
  } else {
    sentences.push(
      `${winner} simply had the higher Peak Tier anchor, with no synergy needed to separate the teams.`
    );
  }

  return sentences.join(" ");
}

/* -----------------------------------------------------------------------
 * Test case — Might Guy (Team 1) vs Boruto & Gaara (Team 2)
 * ----------------------------------------------------------------------- */

export const animeTestTeam1: Character[] = [
  {
    name: "Might Guy",
    peakForm: "Eighth Gate of Death",
    shortForm: "Eighth Gate",
    peakTier: 10.0,
    baseForm: "Base Might Guy",
    baseTier: 6.0,
    role: "Striker",
    elements: [],
    speedStat: 100,
    iqStat: 84,
    baseSpeedStat: 86,
    baseIqStat: 80,
    styles: ["Eight Inner Gates", "Taijutsu Master"],
    signatureMove: "Night Guy",
  },
  {
    name: "Rock Lee",
    peakForm: "Seventh Gate of Wonder",
    shortForm: "Seventh Gate",
    peakTier: 8.4,
    baseForm: "Base Rock Lee",
    baseTier: 5.2,
    role: "Striker",
    elements: [],
    speedStat: 97,
    iqStat: 62,
    baseSpeedStat: 82,
    baseIqStat: 58,
    styles: ["Eight Inner Gates", "Taijutsu Master"],
    signatureMove: "Hidden Lotus",
  },
  {
    name: "Naruto Uzumaki",
    peakForm: "Baryon Mode",
    shortForm: "Baryon Mode",
    peakTier: 9.5,
    baseForm: "Base Naruto Uzumaki",
    baseTier: 5.4,
    role: "Striker",
    elements: ["Wind", "Yang"],
    speedStat: 96,
    iqStat: 84,
    baseSpeedStat: 76,
    baseIqStat: 78,
    styles: ["Six Paths Sage Mode", "Kurama Chakra Mode", "Shadow Clones"],
    signatureMove: "Baryon Rasengan",
  },
  {
    name: "Sakura Haruno",
    peakForm: "Hundred Healings: Strength of a Hundred Seal",
    shortForm: "Hundred Healings",
    peakTier: 7.6,
    baseForm: "Base Sakura Haruno",
    baseTier: 4.6,
    role: "Healer",
    elements: ["Earth", "Medical"],
    speedStat: 82,
    iqStat: 90,
    baseSpeedStat: 68,
    baseIqStat: 88,
    styles: ["Hundred Healings", "Chakra Enhanced Strength", "Medical Ninjutsu"],
    signatureMove: "Cherry Blossom Impact",
  },
  {
    name: "Kakashi Hatake",
    peakForm: "Double Mangekyo Sharingan (Sixth Hokage)",
    shortForm: "Double Mangekyo",
    peakTier: 8.5,
    baseForm: "Base Kakashi Hatake",
    baseTier: 5.8,
    role: "Strategist",
    elements: ["Lightning", "Earth", "Water"],
    speedStat: 90,
    iqStat: 96,
    baseSpeedStat: 84,
    baseIqStat: 94,
    styles: ["Sharingan", "Lightning Release", "Kamui"],
    signatureMove: "Kamui Raikiri",
  },
];

export const animeTestTeam2: Character[] = [
  {
    name: "Gaara",
    peakForm: "Kazekage (Shukaku's Power)",
    shortForm: "Kazekage",
    peakTier: 8.3,
    baseForm: "Base Gaara",
    baseTier: 5.0,
    role: "Tank",
    elements: ["Earth", "Wind", "Sand"],
    speedStat: 72,
    iqStat: 88,
    baseSpeedStat: 58,
    baseIqStat: 82,
    styles: ["Sand Manipulation", "Absolute Defense", "Magnet Release"],
    signatureMove: "Sand Burial",
  },
  {
    name: "Boruto Uzumaki",
    peakForm: "Two Blue Vortex (Karma)",
    shortForm: "Karma",
    peakTier: 9.2,
    baseForm: "Base Boruto Uzumaki",
    baseTier: 5.0,
    role: "Striker",
    elements: ["Lightning", "Wind", "Water", "Yin", "Yang"],
    speedStat: 95,
    iqStat: 86,
    baseSpeedStat: 80,
    baseIqStat: 80,
    styles: ["Karma", "Jougan", "Rasengan"],
    signatureMove: "Vanishing Rasengan",
  },
  {
    name: "Shikamaru Nara",
    peakForm: "Prime Shikamaru Nara (Shadow Possession Mastery)",
    shortForm: "Shadow Mastery",
    peakTier: 5.8,
    baseForm: "Base Shikamaru Nara",
    baseTier: 4.6,
    role: "Strategist",
    elements: ["Shadow", "Earth"],
    speedStat: 62,
    iqStat: 99,
    baseSpeedStat: 56,
    baseIqStat: 98,
    styles: ["Shadow Possession", "Tactical Genius"],
    signatureMove: "Shadow Possession Jutsu",
  },
  {
    name: "Hinata Hyuga",
    peakForm: "Twin Lion Fists (Hamura's Chakra)",
    shortForm: "Twin Lion Fists",
    peakTier: 6.4,
    baseForm: "Base Hinata Hyuga",
    baseTier: 4.3,
    role: "Striker",
    elements: ["Gentle Fist"],
    speedStat: 84,
    iqStat: 78,
    baseSpeedStat: 70,
    baseIqStat: 74,
    styles: ["Gentle Fist", "Byakugan"],
    signatureMove: "Twin Lion Fists",
  },
  {
    name: "Kiba Inuzuka",
    peakForm: "Two-Headed Wolf (Fang Passing Fang)",
    shortForm: "Two-Headed Wolf",
    peakTier: 5.3,
    baseForm: "Base Kiba Inuzuka",
    baseTier: 4.0,
    role: "Striker",
    elements: ["Wind", "Beast"],
    speedStat: 86,
    iqStat: 56,
    baseSpeedStat: 76,
    baseIqStat: 52,
    styles: ["Beast Mimicry", "Taijutsu Master"],
    signatureMove: "Fang Passing Fang",
  },
];

// Backwards-compatible aliases for earlier callers and imports.
export const testTeam1 = animeTestTeam1;
export const testTeam2 = animeTestTeam2;

/*
 * Pokémon has its own canonical peak-form extension: stats/BST replace anime
 * tiers, and weather/ability and type-matchup synergies are evaluated.
 */
export {
  evaluatePokemonBattle,
  calculatePokemonTeamBattle,
  explainPokemonBattle,
  pokemonTestTeam1,
  pokemonTestTeam2,
} from "./pokemonPeakBattle";

if (typeof require !== "undefined" && require.main === module) {
  const result = calculateTeamBattle(testTeam1, testTeam2);
  console.log(JSON.stringify(result, null, 2));
  console.log(explainAnimeBattle(result));
}
