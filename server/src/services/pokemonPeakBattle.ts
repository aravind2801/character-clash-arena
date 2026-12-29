/**
 * 100% Peak Strength Pokémon Team Battle Engine
 *
 * Canonical peak forms (Mega, Primal, Crowned, Complete, etc.) are scored with
 * the same exponential tier curve as the anime engine. Peak BST is mapped onto
 * the 1.0–10.0 tier scale (300 BST = 1.0, 800 BST = 10.0), so box-art
 * legendaries and mythicals naturally sit above ordinary fully evolved picks.
 *
 * On top of individual power the engine applies real team-level Pokémon
 * mechanics:
 *   - weather setter abilities and the teammates that benefit from them
 *   - shared STAB type pressure against the opposing roster
 *
 * The engine is pure and deterministic: identical inputs always produce the
 * same result.
 */

export type PokemonTeamLabel = "Team 1" | "Team 2";

export interface PokemonBattleProfile {
  /** Highest canonical form's base-stat total (e.g. 770 for Primal Kyogre). */
  peakBaseStatTotal: number;
  types: string[];
  abilities?: string[];
  peakSpeed?: number;
  /** Highest of Attack / Special Attack in the peak form. */
  peakOffense?: number;
}

export interface PokemonBattleCharacter {
  name: string;
  /** Canonical peak form label, used only for output and explanations. */
  peakForm?: string;
  pokemon: PokemonBattleProfile;
}

export type PokemonBonusName =
  | "Weather Offense"
  | "Weather Speed"
  | "Type Advantage"
  | "Type Disadvantage";

export interface PokemonAppliedBonus {
  team: PokemonTeamLabel;
  name: PokemonBonusName;
  /** Decimal multiplier delta, e.g. 0.12 for +12%. */
  multiplier: number;
  detail: string;
}

export interface PokemonBattleMvp {
  name: string;
  peakForm: string;
  team: PokemonTeamLabel;
  peakBaseStatTotal: number;
  peakTier: number;
  characterTotal: number;
  types: string[];
  abilities: string[];
}

export interface PokemonTeamBattleResult {
  winner: PokemonTeamLabel;
  team1Score: number;
  team2Score: number;
  winProbability: number;
  mvp: PokemonBattleMvp;
  appliedBonuses: PokemonAppliedBonus[];
}

export interface PokemonWeatherInsight {
  weather: string | null;
  setterName: string | null;
  setterAbility: string | null;
  speedAbility: string | null;
  speeders: string[];
  boosters: string[];
  boostTypes: string[];
  offenseApplied: boolean;
  speedApplied: boolean;
}

export interface PokemonTeamInsight {
  rawTeamPower: number;
  finalScore: number;
  typePressure: number;
  typeMultiplier: number;
  weather: PokemonWeatherInsight;
  bonusNames: PokemonBonusName[];
}

export interface PokemonBattleEvaluation extends PokemonTeamBattleResult {
  insights: {
    team1: PokemonTeamInsight;
    team2: PokemonTeamInsight;
  };
}

export const POKEMON_POWER_RULES = {
  powerBase: 2.3,
  basePowerMultiplier: 10,
  tierMinBst: 300,
  tierMaxBst: 800,
  minTier: 1,
  maxTier: 10,
  weatherOffenseBonus: 0.12,
  weatherSpeedBonus: 0.08,
  typeEdgeFactor: 0.25,
  maxTypeShift: 0.12,
  minWinProbability: 51,
  maxWinProbability: 99.9,
} as const;

/* -----------------------------------------------------------------------
 * Canonical type chart
 * ----------------------------------------------------------------------- */

interface TypeRow {
  double: string[];
  half: string[];
  zero?: string[];
}

const TYPE_CHART: Record<string, TypeRow> = {
  Normal: { double: [], half: [] },
  Fire: { double: ["Grass", "Ice", "Bug", "Steel"], half: ["Fire", "Water", "Rock", "Dragon"] },
  Water: { double: ["Fire", "Ground", "Rock"], half: ["Water", "Grass", "Dragon"] },
  Electric: { double: ["Water", "Flying"], half: ["Electric", "Grass", "Dragon"] },
  Grass: {
    double: ["Water", "Ground", "Rock"],
    half: ["Fire", "Grass", "Poison", "Flying", "Bug", "Dragon", "Steel"],
  },
  Ice: { double: ["Grass", "Ground", "Flying", "Dragon"], half: ["Fire", "Water", "Ice", "Steel"] },
  Fighting: {
    double: ["Normal", "Ice", "Rock", "Dark", "Steel"],
    half: ["Poison", "Flying", "Psychic", "Bug", "Fairy"],
  },
  Poison: { double: ["Grass", "Fairy"], half: ["Poison", "Ground", "Rock", "Ghost"] },
  Ground: { double: ["Fire", "Electric", "Poison", "Rock", "Steel"], half: ["Grass", "Bug"] },
  Flying: { double: ["Grass", "Fighting", "Bug"], half: ["Electric", "Rock", "Steel"] },
  Psychic: { double: ["Fighting", "Poison"], half: ["Psychic", "Steel"] },
  Bug: {
    double: ["Grass", "Psychic", "Dark"],
    half: ["Fire", "Fighting", "Poison", "Flying", "Ghost", "Steel"],
  },
  Rock: { double: ["Fire", "Ice", "Flying", "Bug"], half: ["Fighting", "Ground", "Steel"] },
  Ghost: { double: ["Psychic", "Ghost"], half: ["Dark"], zero: ["Normal"] },
  Dragon: { double: ["Dragon"], half: ["Steel"], zero: ["Fairy"] },
  Dark: { double: ["Psychic", "Ghost"], half: ["Fighting", "Dark", "Fairy"] },
  Steel: {
    double: ["Ice", "Rock", "Fairy"],
    half: ["Fire", "Water", "Electric", "Steel"],
  },
  Fairy: { double: ["Fighting", "Dragon", "Dark"], half: ["Fire", "Poison", "Steel"] },
};

const TYPE_LOOKUP = new Map(
  Object.keys(TYPE_CHART).map((type) => [type.toLowerCase(), type])
);

function canonicalType(raw: string): string | null {
  return TYPE_LOOKUP.get(raw.trim().toLowerCase()) ?? null;
}

function normalizeTypes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const types: string[] = [];

  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const type = canonicalType(entry);
    if (!type || seen.has(type)) continue;
    seen.add(type);
    types.push(type);
  }

  return types;
}

function normalizeAbilities(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const abilities: string[] = [];

  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const ability = entry.trim().toLowerCase();
    if (!ability || seen.has(ability)) continue;
    seen.add(ability);
    abilities.push(ability);
  }

  return abilities;
}

function typeEffectiveness(attackType: string, defenderTypes: string[]): number {
  const row = TYPE_CHART[attackType];
  if (!row || defenderTypes.length === 0) return 1;

  let multiplier = 1;
  for (const defenseType of defenderTypes) {
    if (row.zero?.includes(defenseType)) return 0;
    if (row.double.includes(defenseType)) multiplier *= 2;
    if (row.half.includes(defenseType)) multiplier *= 0.5;
  }

  return multiplier;
}

/* -----------------------------------------------------------------------
 * Peak-form normalization and individual power
 * ----------------------------------------------------------------------- */

interface PreparedMember {
  name: string;
  peakForm: string;
  peakBaseStatTotal: number;
  types: string[];
  abilities: string[];
  peakSpeed: number;
  peakOffense: number;
  peakTier: number;
  speedStat: number;
  offenseStat: number;
  basePower: number;
  statBonus: number;
  characterTotal: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function finiteOrDefault(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Maps canonical peak BST onto the shared 1.0–10.0 peak tier scale:
 * 300 BST = 1.0, 800 BST = 10.0. Primal Kyogre (770) becomes ~9.46 and
 * Mega Diancie (700) becomes 8.2, while a 600 BST pseudo-legendary is 6.4.
 */
export function peakTierFromBst(baseStatTotal: number): number {
  const { tierMinBst, tierMaxBst, minTier, maxTier } = POKEMON_POWER_RULES;
  const normalized = (baseStatTotal - tierMinBst) / (tierMaxBst - tierMinBst);
  return clamp(minTier + normalized * (maxTier - minTier), minTier, maxTier);
}

function prepareMember(character: PokemonBattleCharacter): PreparedMember {
  const profile = character.pokemon ?? { peakBaseStatTotal: 400, types: [] };
  const peakBaseStatTotal = clamp(
    finiteOrDefault(profile.peakBaseStatTotal, 400),
    1,
    1200
  );
  const types = normalizeTypes(profile.types);
  const abilities = normalizeAbilities(profile.abilities);
  const fallbackStat = clamp(
    Math.round(40 + ((peakBaseStatTotal - 300) / 500) * 20),
    1,
    100
  );
  const peakSpeed = clamp(
    finiteOrDefault(profile.peakSpeed, fallbackStat * 2),
    1,
    300
  );
  const peakOffense = clamp(
    finiteOrDefault(profile.peakOffense, fallbackStat * 2),
    1,
    300
  );

  const peakTier = peakTierFromBst(peakBaseStatTotal);
  const speedStat = clamp(Math.round(peakSpeed / 2), 1, 100);
  const offenseStat = clamp(Math.round(peakOffense / 2), 1, 100);
  const basePower =
    Math.pow(POKEMON_POWER_RULES.powerBase, peakTier) *
    POKEMON_POWER_RULES.basePowerMultiplier;
  const statBonus = basePower * ((speedStat + offenseStat) / 1000);

  return {
    name: character.name || "Unknown Fighter",
    peakForm: character.peakForm || character.name || "Peak Form",
    peakBaseStatTotal,
    types,
    abilities,
    peakSpeed,
    peakOffense,
    peakTier,
    speedStat,
    offenseStat,
    basePower,
    statBonus,
    characterTotal: basePower + statBonus,
  };
}

/* -----------------------------------------------------------------------
 * Weather / ability synergy
 * ----------------------------------------------------------------------- */

interface WeatherRule {
  id: string;
  label: string;
  setters: string[];
  boostTypes: string[];
  speedAbilities: string[];
}

const WEATHER_RULES: WeatherRule[] = [
  {
    id: "rain",
    label: "rain",
    setters: ["primordial-sea", "drizzle"],
    boostTypes: ["Water"],
    speedAbilities: ["swift-swim"],
  },
  {
    id: "sun",
    label: "harsh sunlight",
    setters: ["desolate-land", "orichalcum-pulse", "drought"],
    boostTypes: ["Fire"],
    speedAbilities: ["chlorophyll"],
  },
  {
    id: "sand",
    label: "a sandstorm",
    setters: ["sand-stream"],
    boostTypes: ["Rock", "Ground", "Steel"],
    speedAbilities: ["sand-rush"],
  },
  {
    id: "snow",
    label: "snow",
    setters: ["snow-warning"],
    boostTypes: ["Ice"],
    speedAbilities: ["slush-rush"],
  },
];

interface WeatherEvaluation {
  insight: PokemonWeatherInsight;
  multiplier: number;
  bonuses: PokemonAppliedBonus[];
}

function titleCaseAbility(slug: string): string {
  return slug
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function evaluateWeather(
  team: PreparedMember[],
  label: PokemonTeamLabel
): WeatherEvaluation {
  let best:
    | {
        rule: WeatherRule;
        setter: PreparedMember;
        setterAbility: string;
        boosters: PreparedMember[];
        speeders: PreparedMember[];
        speedAbility: string | null;
        score: number;
      }
    | undefined;

  for (const rule of WEATHER_RULES) {
    let setter: PreparedMember | undefined;
    let setterAbility: string | undefined;

    for (const ability of rule.setters) {
      const match = team.find((member) => member.abilities.includes(ability));
      if (match) {
        setter = match;
        setterAbility = ability;
        break;
      }
    }

    if (!setter || !setterAbility) continue;

    const boosters = team.filter((member) =>
      member.types.some((type) => rule.boostTypes.includes(type))
    );

    let speeders: PreparedMember[] = [];
    let speedAbility: string | null = null;
    for (const ability of rule.speedAbilities) {
      const matches = team.filter((member) => member.abilities.includes(ability));
      if (matches.length > 0) {
        speeders = matches;
        speedAbility = ability;
        break;
      }
    }

    const score =
      (boosters.length > 0 ? POKEMON_POWER_RULES.weatherOffenseBonus : 0) +
      (speeders.length > 0 ? POKEMON_POWER_RULES.weatherSpeedBonus : 0);

    if (score > 0 && (!best || score > best.score)) {
      best = {
        rule,
        setter,
        setterAbility,
        boosters,
        speeders,
        speedAbility,
        score,
      };
    }
  }

  if (!best) {
    return {
      insight: {
        weather: null,
        setterName: null,
        setterAbility: null,
        speedAbility: null,
        speeders: [],
        boosters: [],
        boostTypes: [],
        offenseApplied: false,
        speedApplied: false,
      },
      multiplier: 1,
      bonuses: [],
    };
  }

  const { rule, setter, setterAbility, boosters, speeders, speedAbility } = best;
  const offenseApplied = boosters.length > 0;
  const speedApplied = speeders.length > 0;
  const bonuses: PokemonAppliedBonus[] = [];

  if (offenseApplied) {
    bonuses.push({
      team: label,
      name: "Weather Offense",
      multiplier: POKEMON_POWER_RULES.weatherOffenseBonus,
      detail: `${setter.peakForm}'s ${titleCaseAbility(
        setterAbility
      )} sets ${rule.label}; ${boosters
        .map((member) => member.peakForm)
        .join(", ")} gain stronger ${rule.boostTypes.join("/")} attacks (+${roundTo(
        POKEMON_POWER_RULES.weatherOffenseBonus * 100,
        1
      )}%)`,
    });
  }

  if (speedApplied && speedAbility) {
    bonuses.push({
      team: label,
      name: "Weather Speed",
      multiplier: POKEMON_POWER_RULES.weatherSpeedBonus,
      detail: `${setter.peakForm}'s ${titleCaseAbility(
        setterAbility
      )} sets ${rule.label}; ${titleCaseAbility(speedAbility)} accelerates ${speeders
        .map((member) => member.peakForm)
        .join(", ")} (+${roundTo(
        POKEMON_POWER_RULES.weatherSpeedBonus * 100,
        1
      )}%)`,
    });
  }

  return {
    insight: {
      weather: rule.id,
      setterName: setter.peakForm,
      setterAbility,
      speedAbility,
      speeders: speeders.map((member) => member.peakForm),
      boosters: boosters.map((member) => member.peakForm),
      boostTypes: [...rule.boostTypes],
      offenseApplied,
      speedApplied,
    },
    multiplier: 1 + (offenseApplied ? POKEMON_POWER_RULES.weatherOffenseBonus : 0) +
      (speedApplied ? POKEMON_POWER_RULES.weatherSpeedBonus : 0),
    bonuses,
  };
}

/* -----------------------------------------------------------------------
 * Type pressure
 * ----------------------------------------------------------------------- */

function teamTypePressure(
  attackers: PreparedMember[],
  defenders: PreparedMember[]
): number {
  if (attackers.length === 0 || defenders.length === 0) return 1;

  let total = 0;
  for (const defender of defenders) {
    let best = 1;
    for (const attacker of attackers) {
      for (const attackType of attacker.types) {
        const effectiveness = typeEffectiveness(attackType, defender.types);
        if (effectiveness > best) best = effectiveness;
      }
    }
    total += best;
  }

  return total / defenders.length;
}

/* -----------------------------------------------------------------------
 * Main evaluation
 * ----------------------------------------------------------------------- */

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function findWinner(
  team1Score: number,
  team2Score: number,
  team1: PreparedMember[],
  team2: PreparedMember[]
): PokemonTeamLabel {
  const epsilon = 1e-9;
  const difference = team1Score - team2Score;
  if (Math.abs(difference) > epsilon) {
    return difference > 0 ? "Team 1" : "Team 2";
  }

  const strongest1 = Math.max(...team1.map((member) => member.characterTotal));
  const strongest2 = Math.max(...team2.map((member) => member.characterTotal));
  if (Math.abs(strongest1 - strongest2) > epsilon) {
    return strongest1 > strongest2 ? "Team 1" : "Team 2";
  }

  const fastest1 = Math.max(...team1.map((member) => member.speedStat));
  const fastest2 = Math.max(...team2.map((member) => member.speedStat));
  if (fastest1 !== fastest2) return fastest1 > fastest2 ? "Team 1" : "Team 2";

  return "Team 1";
}

function findMvp(
  team1: PreparedMember[],
  team2: PreparedMember[]
): PokemonBattleMvp {
  const candidates: Array<{ member: PreparedMember; team: PokemonTeamLabel }> = [
    ...team1.map((member) => ({ member, team: "Team 1" as const })),
    ...team2.map((member) => ({ member, team: "Team 2" as const })),
  ];

  const best = candidates.reduce((current, candidate) =>
    candidate.member.characterTotal > current.member.characterTotal
      ? candidate
      : current
  );

  return {
    name: best.member.name,
    peakForm: best.member.peakForm,
    team: best.team,
    peakBaseStatTotal: best.member.peakBaseStatTotal,
    peakTier: roundTo(best.member.peakTier, 2),
    characterTotal: roundTo(best.member.characterTotal, 2),
    types: [...best.member.types],
    abilities: [...best.member.abilities],
  };
}

export function evaluatePokemonBattle(
  team1: PokemonBattleCharacter[],
  team2: PokemonBattleCharacter[]
): PokemonBattleEvaluation {
  if (!Array.isArray(team1) || team1.length === 0) {
    throw new Error("Team 1 must contain at least one Pokémon.");
  }
  if (!Array.isArray(team2) || team2.length === 0) {
    throw new Error("Team 2 must contain at least one Pokémon.");
  }

  const prepared1 = team1.map(prepareMember);
  const prepared2 = team2.map(prepareMember);

  const rawTeam1 = sum(prepared1.map((member) => member.characterTotal));
  const rawTeam2 = sum(prepared2.map((member) => member.characterTotal));

  const weather1 = evaluateWeather(prepared1, "Team 1");
  const weather2 = evaluateWeather(prepared2, "Team 2");

  const pressure1 = teamTypePressure(prepared1, prepared2);
  const pressure2 = teamTypePressure(prepared2, prepared1);
  const typeShift = clamp(
    (pressure1 - pressure2) * POKEMON_POWER_RULES.typeEdgeFactor,
    -POKEMON_POWER_RULES.maxTypeShift,
    POKEMON_POWER_RULES.maxTypeShift
  );
  const typeMultiplier1 = 1 + typeShift;
  const typeMultiplier2 = 1 - typeShift;

  const typeBonuses: PokemonAppliedBonus[] = [];
  if (Math.abs(typeShift) >= 0.005) {
    const leader = typeShift > 0 ? "Team 1" : "Team 2";
    const trailer = typeShift > 0 ? "Team 2" : "Team 1";
    const magnitude = roundTo(Math.abs(typeShift) * 100, 1);
    const shiftMagnitude = roundTo(Math.abs(typeShift), 4);
    typeBonuses.push({
      team: leader,
      name: "Type Advantage",
      multiplier: shiftMagnitude,
      detail: `${leader}'s shared STAB coverage pressures more of ${trailer}'s roster (+${magnitude}%)`,
    });
    typeBonuses.push({
      team: trailer,
      name: "Type Disadvantage",
      multiplier: -shiftMagnitude,
      detail: `${leader}'s coverage asks more of ${trailer}'s defensive typing (-${magnitude}%)`,
    });
  }

  const team1Final = rawTeam1 * weather1.multiplier * typeMultiplier1;
  const team2Final = rawTeam2 * weather2.multiplier * typeMultiplier2;

  const team1Score = roundTo(team1Final, 2);
  const team2Score = roundTo(team2Final, 2);
  const winner = findWinner(team1Score, team2Score, prepared1, prepared2);

  const winnerScore = winner === "Team 1" ? team1Score : team2Score;
  const totalScore = team1Score + team2Score;
  const rawProbability =
    totalScore > 0
      ? (winnerScore / totalScore) * 100
      : POKEMON_POWER_RULES.minWinProbability;
  const winProbability = clamp(
    roundTo(rawProbability, 2),
    POKEMON_POWER_RULES.minWinProbability,
    POKEMON_POWER_RULES.maxWinProbability
  );

  const bonusMap = new Map<PokemonTeamLabel, PokemonAppliedBonus[]>();
  for (const bonus of [...weather1.bonuses, ...weather2.bonuses, ...typeBonuses]) {
    const list = bonusMap.get(bonus.team) ?? [];
    list.push(bonus);
    bonusMap.set(bonus.team, list);
  }
  const appliedBonuses = [
    ...(bonusMap.get("Team 1") ?? []),
    ...(bonusMap.get("Team 2") ?? []),
  ];

  return {
    winner,
    team1Score,
    team2Score,
    winProbability,
    mvp: findMvp(prepared1, prepared2),
    appliedBonuses,
    insights: {
      team1: {
        rawTeamPower: roundTo(rawTeam1, 2),
        finalScore: team1Score,
        typePressure: roundTo(pressure1, 3),
        typeMultiplier: roundTo(typeMultiplier1, 4),
        weather: weather1.insight,
        bonusNames: (bonusMap.get("Team 1") ?? []).map((bonus) => bonus.name),
      },
      team2: {
        rawTeamPower: roundTo(rawTeam2, 2),
        finalScore: team2Score,
        typePressure: roundTo(pressure2, 3),
        typeMultiplier: roundTo(typeMultiplier2, 4),
        weather: weather2.insight,
        bonusNames: (bonusMap.get("Team 2") ?? []).map((bonus) => bonus.name),
      },
    },
  };
}

/** Returns the clean, structured result requested by the calculation spec. */
export function calculatePokemonTeamBattle(
  team1: PokemonBattleCharacter[],
  team2: PokemonBattleCharacter[]
): PokemonTeamBattleResult {
  const evaluation = evaluatePokemonBattle(team1, team2);
  return {
    winner: evaluation.winner,
    team1Score: evaluation.team1Score,
    team2Score: evaluation.team2Score,
    winProbability: evaluation.winProbability,
    mvp: evaluation.mvp,
    appliedBonuses: evaluation.appliedBonuses,
  };
}

/* -----------------------------------------------------------------------
 * Qualitative explanation (no numeric stats shown to players)
 * ----------------------------------------------------------------------- */

function joinClauses(clauses: string[]): string {
  if (clauses.length <= 1) return clauses[0] ?? "";
  if (clauses.length === 2) return `${clauses[0]} and ${clauses[1]}`;
  return `${clauses.slice(0, -1).join(", ")}, and ${clauses[clauses.length - 1]}`;
}

export function explainPokemonBattle(
  evaluation: PokemonBattleEvaluation,
  teamSizes?: { team1: number; team2: number }
): string {
  const winner = evaluation.winner;
  const loser: PokemonTeamLabel = winner === "Team 1" ? "Team 2" : "Team 1";
  const winnerInsight =
    winner === "Team 1" ? evaluation.insights.team1 : evaluation.insights.team2;
  const loserInsight =
    loser === "Team 1" ? evaluation.insights.team1 : evaluation.insights.team2;
  const winnerHasTypeEdge = winnerInsight.bonusNames.includes("Type Advantage");
  const loserHasTypeGap = loserInsight.bonusNames.includes("Type Disadvantage");

  const sentences: string[] = [
    `${winner} wins on canonical peak strength. ${evaluation.mvp.peakForm} leads the field.`,
  ];

  const weather = winnerInsight.weather;
  if (weather.offenseApplied || weather.speedApplied) {
    const clauses: string[] = [];
    if (weather.setterName && weather.setterAbility) {
      clauses.push(
        `${weather.setterName}'s ${titleCaseAbility(
          weather.setterAbility
        )} controls the weather`
      );
    }
    if (weather.speedApplied && weather.speeders.length > 0) {
      clauses.push(
        `${weather.speedAbility ? titleCaseAbility(weather.speedAbility) : "Weather speed"} turns ${joinClauses(
          weather.speeders
        )} into a speed threat`
      );
    }
    if (weather.offenseApplied && weather.boosters.length > 0) {
      clauses.push(
        `${weather.boostTypes.join("/")} attacks from ${joinClauses(
          weather.boosters
        )} hit much harder`
      );
    }
    if (clauses.length > 0) {
      sentences.push(`${joinClauses(clauses)}.`);
    }
  }

  if (winnerHasTypeEdge) {
    sentences.push(
      "Its shared type coverage also exploits key matchups across the opposing roster."
    );
  }

  if (loserHasTypeGap) {
    sentences.push(
      `${loser} is held back by unfavorable type matchups.`
    );
  } else if (loserInsight.bonusNames.includes("Type Advantage")) {
    sentences.push(
      `${winner} even overcomes ${loser}'s favorable type matchups.`
    );
  }

  if (
    teamSizes &&
    ((winner === "Team 1" && teamSizes.team1 < teamSizes.team2) ||
      (winner === "Team 2" && teamSizes.team2 < teamSizes.team1))
  ) {
    sentences.push(
      `${loser} fields more fighters, but depth cannot close the peak-power gap.`
    );
  }

  return sentences.join(" ");
}

/* -----------------------------------------------------------------------
 * Test case — exact 100% peak Pokémon ratings
 * ----------------------------------------------------------------------- */

export const pokemonTestTeam1: PokemonBattleCharacter[] = [
  {
    name: "Primal Kyogre",
    peakForm: "Primal Kyogre",
    pokemon: {
      peakBaseStatTotal: 770,
      types: ["Water"],
      abilities: ["primordial-sea"],
      peakSpeed: 90,
      peakOffense: 180,
    },
  },
  {
    name: "Mega Diancie",
    peakForm: "Mega Diancie",
    pokemon: {
      peakBaseStatTotal: 700,
      types: ["Rock", "Fairy"],
      abilities: ["magic-bounce"],
      peakSpeed: 110,
      peakOffense: 160,
    },
  },
  {
    name: "Poliwrath",
    peakForm: "Poliwrath",
    pokemon: {
      peakBaseStatTotal: 510,
      types: ["Water", "Fighting"],
      abilities: ["water-absorb", "damp", "swift-swim"],
      peakSpeed: 70,
      peakOffense: 95,
    },
  },
  {
    name: "Thievul",
    peakForm: "Thievul",
    pokemon: {
      peakBaseStatTotal: 455,
      types: ["Dark"],
      abilities: ["run-away", "unburden", "stakeout"],
      peakSpeed: 90,
      peakOffense: 87,
    },
  },
];

export const pokemonTestTeam2: PokemonBattleCharacter[] = [
  {
    name: "Suicune",
    peakForm: "Suicune",
    pokemon: {
      peakBaseStatTotal: 580,
      types: ["Water"],
      abilities: ["pressure", "inner-focus"],
      peakSpeed: 85,
      peakOffense: 90,
    },
  },
  {
    name: "Iron Crown",
    peakForm: "Iron Crown",
    pokemon: {
      peakBaseStatTotal: 590,
      types: ["Steel", "Psychic"],
      abilities: ["quark-drive"],
      peakSpeed: 98,
      peakOffense: 122,
    },
  },
  {
    name: "Baxcalibur",
    peakForm: "Baxcalibur",
    pokemon: {
      peakBaseStatTotal: 600,
      types: ["Dragon", "Ice"],
      abilities: ["thermal-exchange", "ice-body"],
      peakSpeed: 87,
      peakOffense: 145,
    },
  },
  {
    name: "Bombirdier",
    peakForm: "Bombirdier",
    pokemon: {
      peakBaseStatTotal: 485,
      types: ["Flying", "Dark"],
      abilities: ["big-pecks", "keen-eye", "rocky-payload"],
      peakSpeed: 82,
      peakOffense: 103,
    },
  },
  {
    name: "Furfrou",
    peakForm: "Furfrou",
    pokemon: {
      peakBaseStatTotal: 472,
      types: ["Normal"],
      abilities: ["fur-coat"],
      peakSpeed: 102,
      peakOffense: 80,
    },
  },
];

if (typeof require !== "undefined" && require.main === module) {
  const result = calculatePokemonTeamBattle(pokemonTestTeam1, pokemonTestTeam2);
  console.log(JSON.stringify(result, null, 2));
}
