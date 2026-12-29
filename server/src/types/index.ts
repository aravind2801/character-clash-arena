/**
 * Hidden battle metadata derived from a character's strength tier, base stats
 * and described powers. It is carried with the roster for simulation but is
 * never rendered on cards or in the UI.
 */
export interface PokemonCombatDetails {
  /** Canonical strongest form name, e.g. "Primal Kyogre" or "Mega Diancie". */
  peakFormName?: string;
  /** Base-stat total of the strongest canonical form. */
  peakBaseStatTotal: number;
  types: string[];
  abilities: string[];
  peakSpeed?: number;
  peakOffense?: number;
  isLegendary?: boolean;
  isMythical?: boolean;
}

export type AnimeRole = "Striker" | "Tank" | "Healer" | "Strategist" | "Hax";

/**
 * Canonical anime battle profile. Peak tier (1–10) anchors the score; combat
 * styles, elements, role and signature move are only tie-breaking synergies.
 */
export interface AnimeCombatDetails {
  /** Canonical peak tier from 1.0 to 10.0. */
  peakTier: number;
  /** Strongest canonical form, e.g. "Eighth Gate of Death". */
  peakForm: string;
  /** Short form badge used in battle narratives, e.g. "Eighth Gate". */
  shortForm: string;
  /** Base / portrait form name, e.g. "Base Might Guy". */
  baseForm: string;
  /** Tier of the base / portrait form (1.0–10.0). */
  baseTier: number;
  role: AnimeRole;
  elements: string[];
  /** Combat styles / signature tags, e.g. "Eight Inner Gates". */
  styles: string[];
  signatureMove: string;
  speedStat: number;
  iqStat: number;
  baseSpeedStat: number;
  baseIqStat: number;
  universe?: string;
}

export interface CombatProfile {
  strength: number;
  powers: string[];
  /** Present for Pokémon; enables peak-form battle evaluation. */
  pokemon?: PokemonCombatDetails;
  /** Present for anime characters; enables the anime peak-form engine. */
  anime?: AnimeCombatDetails;
}

export interface CharacterInfo {
  id: string;
  name: string;
  universe: string;
  extract: string;
  imageUrl: string;
  combat?: CombatProfile;
}

export interface DiscoverRequest {
  topic: string;
  characterCount: number;
}

export interface DiscoverResponse {
  characters: CharacterInfo[];
}

export interface BattleRequest {
  team1: Array<{
    name: string;
    universe: string;
    combat?: CombatProfile;
  }>;
  team2: Array<{
    name: string;
    universe: string;
    combat?: CombatProfile;
  }>;
  mode?: BattleMode;
}

export type BattleMode = "base" | "peak";

export interface BattleResult {
  winner: "team1" | "team2" | "tie";
  explanation: string;
  mode?: BattleMode;
  engine?: "anime-peak" | "pokemon-peak" | "generic";
  closeMatch?: boolean;
  winChance?: number;
  mvp?: {
    name: string;
    team: "team1" | "team2";
    peakForm: string;
    signatureMove: string;
  };
  scoreShare?: { team1: number; team2: number };
  breakdown?: {
    team1: BattleBreakdown;
    team2: BattleBreakdown;
  };
}

export interface BattleBreakdown {
  rawPower: number;
  speed: number;
  iqStrategy: number;
  synergyBonus: number;
}
