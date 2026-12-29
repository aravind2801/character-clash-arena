/**
 * Battle Simulation Service
 *
 * Routes each matchup to the right deterministic engine:
 *   - Pokémon teams with hidden canonical stats → peak-form Pokémon engine
 *   - Anime teams with hidden anime peak profiles → Peak Tier anime engine
 *   - Everything else → the generic strength/powers formula
 *
 * Character names are never part of the generic calculation, and the same two
 * lineups always produce the same result.
 */

import type { BattleBreakdown, BattleMode, CombatProfile } from "../types";
import {
  evaluatePokemonBattle,
  explainPokemonBattle,
  type PokemonBattleCharacter,
} from "./pokemonPeakBattle";
import {
  ROLES,
  evaluateAnimeBattle,
  explainAnimeBattle,
  type Character as AnimeCharacter,
  type FormMode,
  type Role,
} from "./peakStrengthBattle";

export interface BattleCharacter {
  name?: string;
  universe?: string;
  extract?: string;
  combat?: Partial<CombatProfile> | null;
}

export interface BattleMvpSummary {
  name: string;
  team: "team1" | "team2";
  peakForm: string;
  signatureMove?: string;
}

export interface BattleOutcome {
  winner: "team1" | "team2" | "tie";
  explanation: string;
  teamAnalysis: string[];
  mode: BattleMode;
  engine: "anime-peak" | "pokemon-peak" | "generic";
  closeMatch: boolean;
  winChance: number;
  scoreShare: { team1: number; team2: number };
  mvp?: BattleMvpSummary;
  breakdown?: {
    team1: BattleBreakdown;
    team2: BattleBreakdown;
  };
}

export interface SimulateBattleOptions {
  mode?: BattleMode;
}

const FALLBACK_STRENGTH = 30;
const MAX_STRENGTH = 500;
const MAX_CHARACTERS_PER_TEAM = 40;
const MAX_POWERS_PER_CHARACTER = 8;
const SYNERGY_PER_UNIQUE_POWER = 3;
const MAX_SYNERGY_BONUS = 15;
const CLOSE_MATCH_THRESHOLD = 0.05;

interface TeamSummary {
  characters: CombatProfile[];
  totalStrength: number;
  strongestStrength: number;
  /** Unique team powers, most common first. */
  powers: string[];
  powerCounts: Map<string, number>;
}

function normalizeMode(mode: unknown): BattleMode {
  return mode === "base" ? "base" : "peak";
}

function sanitizeCharacter(raw: unknown): CombatProfile {
  const character =
    raw && typeof raw === "object"
      ? (raw as Partial<BattleCharacter>)
      : {};
  const combat = character.combat;

  const rawStrength = combat?.strength;
  const strength =
    typeof rawStrength === "number" &&
    Number.isFinite(rawStrength) &&
    rawStrength > 0
      ? Math.min(rawStrength, MAX_STRENGTH)
      : FALLBACK_STRENGTH;

  const powers: string[] = [];
  if (Array.isArray(combat?.powers)) {
    for (const power of combat.powers) {
      if (typeof power !== "string") continue;
      const clean = power.trim().slice(0, 40);
      if (!clean || powers.includes(clean)) continue;
      powers.push(clean);
      if (powers.length >= MAX_POWERS_PER_CHARACTER) break;
    }
  }

  return { strength, powers };
}

function summarizeTeam(team: unknown[]): TeamSummary {
  const characters = team
    .slice(0, MAX_CHARACTERS_PER_TEAM)
    .map(sanitizeCharacter);
  const powerCounts = new Map<string, number>();
  let totalStrength = 0;
  let strongestStrength = 0;

  for (const character of characters) {
    totalStrength += character.strength;
    strongestStrength = Math.max(strongestStrength, character.strength);

    for (const power of character.powers) {
      powerCounts.set(power, (powerCounts.get(power) ?? 0) + 1);
    }
  }

  const powers = [...powerCounts.entries()]
    .sort((left, right) => {
      if (right[1] !== left[1]) return right[1] - left[1];
      return left[0].localeCompare(right[0]);
    })
    .map(([power]) => power);

  return {
    characters,
    totalStrength,
    strongestStrength,
    powers,
    powerCounts,
  };
}

function powerSynergyBonus(summary: TeamSummary): number {
  return Math.min(
    MAX_SYNERGY_BONUS,
    summary.powers.length * SYNERGY_PER_UNIQUE_POWER
  );
}

function teamScore(summary: TeamSummary): number {
  return summary.totalStrength + powerSynergyBonus(summary);
}

function compareSummaries(left: TeamSummary, right: TeamSummary): number {
  if (left.characters.length === 0 && right.characters.length === 0) return 0;
  if (left.characters.length === 0) return -1;
  if (right.characters.length === 0) return 1;

  const scoreDifference = teamScore(left) - teamScore(right);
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

function describeStrength(summary: TeamSummary): string {
  if (summary.strongestStrength >= 130) return "elite";
  if (summary.strongestStrength >= 95) return "rare-elite";
  if (summary.strongestStrength >= 70) return "very strong";
  if (summary.strongestStrength >= 50) return "strong";
  return "steady";
}

/**
 * Returns peak-form Pokémon battle inputs only when every fighter on the team
 * carries hidden Pokémon details. Mixed or generic teams keep the standard
 * strength/powers simulation.
 */
function toPokemonTeam(team: unknown[]): PokemonBattleCharacter[] | null {
  if (!Array.isArray(team) || team.length === 0) return null;

  const fighters: PokemonBattleCharacter[] = [];
  for (const raw of team) {
    if (!raw || typeof raw !== "object") return null;
    const character = raw as BattleCharacter;
    const pokemon = character.combat?.pokemon;
    if (
      !pokemon ||
      typeof pokemon !== "object" ||
      typeof pokemon.peakBaseStatTotal !== "number" ||
      !Number.isFinite(pokemon.peakBaseStatTotal) ||
      pokemon.peakBaseStatTotal <= 0 ||
      !Array.isArray(pokemon.types)
    ) {
      return null;
    }

    const name = character.name?.trim() || "Unknown Fighter";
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

/**
 * Returns anime peak-strength battle inputs only when every fighter on the
 * team carries a complete hidden anime profile.
 */
function toAnimeTeam(
  team: unknown[],
  mode: FormMode
): AnimeCharacter[] | null {
  if (!Array.isArray(team) || team.length === 0) return null;

  const fighters: AnimeCharacter[] = [];
  for (const raw of team) {
    if (!raw || typeof raw !== "object") return null;
    const character = raw as BattleCharacter;
    const anime = character.combat?.anime;
    if (
      !anime ||
      typeof anime !== "object" ||
      typeof anime.peakTier !== "number" ||
      !Number.isFinite(anime.peakTier) ||
      anime.peakTier < 1 ||
      anime.peakTier > 10 ||
      typeof anime.peakForm !== "string" ||
      !anime.peakForm.trim() ||
      !ROLES.includes(anime.role as Role) ||
      !Array.isArray(anime.elements) ||
      typeof anime.speedStat !== "number" ||
      !Number.isFinite(anime.speedStat) ||
      typeof anime.iqStat !== "number" ||
      !Number.isFinite(anime.iqStat)
    ) {
      return null;
    }

    const baseTier =
      typeof anime.baseTier === "number" &&
      Number.isFinite(anime.baseTier) &&
      anime.baseTier >= 1 &&
      anime.baseTier <= 10
        ? anime.baseTier
        : Math.max(1, anime.peakTier - 2);
    const baseSpeedStat =
      typeof anime.baseSpeedStat === "number" &&
      Number.isFinite(anime.baseSpeedStat)
        ? anime.baseSpeedStat
        : anime.speedStat;
    const baseIqStat =
      typeof anime.baseIqStat === "number" && Number.isFinite(anime.baseIqStat)
        ? anime.baseIqStat
        : anime.iqStat;

    const name = character.name?.trim() || "Unknown Fighter";
    fighters.push({
      name,
      peakForm: anime.peakForm.trim(),
      shortForm:
        typeof anime.shortForm === "string" && anime.shortForm.trim()
          ? anime.shortForm.trim()
          : undefined,
      peakTier: anime.peakTier,
      role: anime.role as Role,
      elements: anime.elements.filter(
        (element): element is string => typeof element === "string"
      ),
      styles: Array.isArray(anime.styles)
        ? anime.styles.filter(
            (style): style is string => typeof style === "string"
          )
        : [],
      signatureMove:
        typeof anime.signatureMove === "string" && anime.signatureMove.trim()
          ? anime.signatureMove.trim()
          : undefined,
      speedStat: Math.min(100, Math.max(1, Math.round(anime.speedStat))),
      iqStat: Math.min(100, Math.max(1, Math.round(anime.iqStat))),
      baseForm:
        typeof anime.baseForm === "string" && anime.baseForm.trim()
          ? anime.baseForm.trim()
          : `Base ${name}`,
      baseTier,
      baseSpeedStat: Math.min(100, Math.max(1, Math.round(baseSpeedStat))),
      baseIqStat: Math.min(100, Math.max(1, Math.round(baseIqStat))),
    });
  }

  return fighters;
}

function describeTeam(summary: TeamSummary): string {
  if (summary.characters.length === 0) {
    return "no fighters";
  }

  const fighterLabel = `${summary.characters.length} fighter${
    summary.characters.length === 1 ? "" : "s"
  }`;
  const peakLabel = `${describeStrength(summary)} peak strength`;
  const powerLabel =
    summary.powers.length > 0
      ? `powers led by ${summary.powers.slice(0, 3).join(", ")}`
      : "relying on raw combat skill";

  return `${fighterLabel}, ${peakLabel}, ${powerLabel}`;
}

function percentageShare(
  left: number,
  right: number
): { team1: number; team2: number } {
  const total = left + right;
  if (!(total > 0)) return { team1: 50, team2: 50 };
  const team1 = Math.round(((left / total) * 100 + Number.EPSILON) * 100) / 100;
  return { team1, team2: Math.round((100 - team1 + Number.EPSILON) * 100) / 100 };
}

function isCloseMatch(left: number, right: number): boolean {
  const highest = Math.max(left, right);
  if (!(highest > 0)) return false;
  return Math.abs(left - right) / highest <= CLOSE_MATCH_THRESHOLD;
}

function mapTeamLabel(label: "Team 1" | "Team 2"): "team1" | "team2" {
  return label === "Team 1" ? "team1" : "team2";
}

/**
 * Simulates a battle between two teams using the appropriate deterministic
 * engine. No numeric power values are exposed on cards.
 */
export function simulateBattle(
  team1: BattleCharacter[],
  team2: BattleCharacter[],
  options: SimulateBattleOptions = {}
): BattleOutcome {
  const mode = normalizeMode(options.mode);
  const safeTeam1 = Array.isArray(team1) ? team1 : [];
  const safeTeam2 = Array.isArray(team2) ? team2 : [];
  const summary1 = summarizeTeam(safeTeam1);
  const summary2 = summarizeTeam(safeTeam2);

  if (summary1.characters.length === 0 && summary2.characters.length === 0) {
    return {
      winner: "tie",
      explanation: "Both teams are empty. No battle can occur.",
      teamAnalysis: ["Team 1: Empty", "Team 2: Empty"],
      mode,
      engine: "generic",
      closeMatch: false,
      winChance: 50,
      scoreShare: { team1: 50, team2: 50 },
    };
  }

  if (summary1.characters.length === 0) {
    return {
      winner: "team2",
      explanation: `Team 2 wins by default as Team 1 has no characters. Team 2 fields ${describeTeam(
        summary2
      )}.`,
      teamAnalysis: ["Team 1: Empty", describeTeam(summary2)],
      mode,
      engine: "generic",
      closeMatch: false,
      winChance: 90,
      scoreShare: { team1: 10, team2: 90 },
    };
  }

  if (summary2.characters.length === 0) {
    return {
      winner: "team1",
      explanation: `Team 1 wins by default as Team 2 has no characters. Team 1 fields ${describeTeam(
        summary1
      )}.`,
      teamAnalysis: [describeTeam(summary1), "Team 2: Empty"],
      mode,
      engine: "generic",
      closeMatch: false,
      winChance: 90,
      scoreShare: { team1: 90, team2: 10 },
    };
  }

  // 1. Pokémon battles use canonical peak forms, weather/ability synergy and
  // shared type pressure. Both teams must carry the hidden Pokémon profile.
  const pokemonTeam1 = toPokemonTeam(safeTeam1);
  const pokemonTeam2 = toPokemonTeam(safeTeam2);
  if (pokemonTeam1 && pokemonTeam2) {
    try {
      const evaluation = evaluatePokemonBattle(pokemonTeam1, pokemonTeam2);
      const share = percentageShare(
        evaluation.team1Score,
        evaluation.team2Score
      );
      return {
        winner: mapTeamLabel(evaluation.winner),
        explanation: explainPokemonBattle(evaluation, {
          team1: pokemonTeam1.length,
          team2: pokemonTeam2.length,
        }),
        teamAnalysis: [describeTeam(summary1), describeTeam(summary2)],
        mode,
        engine: "pokemon-peak",
        closeMatch: isCloseMatch(evaluation.team1Score, evaluation.team2Score),
        winChance: evaluation.winProbability,
        scoreShare: share,
        mvp: {
          name: evaluation.mvp.name,
          team: mapTeamLabel(evaluation.mvp.team),
          peakForm: evaluation.mvp.peakForm,
        },
      };
    } catch (error) {
      console.warn(
        "Peak Pokémon evaluation failed; using standard battle simulation:",
        error
      );
    }
  }

  // 2. Anime battles use the Peak Tier anchored anime peak engine.
  const animeTeam1 = toAnimeTeam(safeTeam1, mode);
  const animeTeam2 = toAnimeTeam(safeTeam2, mode);
  if (animeTeam1 && animeTeam2) {
    try {
      const evaluation = evaluateAnimeBattle(animeTeam1, animeTeam2, {
        mode,
      });
      return {
        winner: mapTeamLabel(evaluation.winner),
        explanation: explainAnimeBattle(evaluation),
        teamAnalysis: [describeTeam(summary1), describeTeam(summary2)],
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
          team: mapTeamLabel(evaluation.mvp.team),
          peakForm: evaluation.mvp.peakForm,
          signatureMove: evaluation.mvp.signatureMove,
        },
        breakdown: evaluation.breakdown,
      };
    } catch (error) {
      console.warn(
        "Peak anime evaluation failed; using standard battle simulation:",
        error
      );
    }
  }

  // 3. Generic strength/powers formula for everything else.
  const comparison = compareSummaries(summary1, summary2);
  const winner: BattleOutcome["winner"] =
    comparison > 0 ? "team1" : comparison < 0 ? "team2" : "tie";

  const score1 = teamScore(summary1);
  const score2 = teamScore(summary2);
  const share = percentageShare(score1, score2);
  const winnerShare = winner === "team1" ? share.team1 : share.team2;

  const explanation =
    winner === "tie"
      ? `The battle ends in a tie. Both lineups are dead even on strength and powers. Team 1 fields ${describeTeam(
          summary1
        )}; Team 2 fields ${describeTeam(summary2)}.`
      : winner === "team1"
        ? `Team 1 wins on strength and powers. Team 1 fields ${describeTeam(
            summary1
          )}, while Team 2 counters with ${describeTeam(summary2)}.`
        : `Team 2 wins on strength and powers. Team 2 fields ${describeTeam(
            summary2
          )}, while Team 1 counters with ${describeTeam(summary1)}.`;

  return {
    winner,
    explanation,
    teamAnalysis: [describeTeam(summary1), describeTeam(summary2)],
    mode,
    engine: "generic",
    closeMatch: isCloseMatch(score1, score2),
    winChance: winner === "tie" ? 50 : Math.min(99.9, Math.max(51, winnerShare)),
    scoreShare: share,
  };
}
