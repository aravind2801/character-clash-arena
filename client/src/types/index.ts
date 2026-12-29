import type { AuctionState } from "../auction/auctionEngine";

export interface TopicInput {
  topic: string;
  characterCount: number;
}

/**
 * Hidden battle metadata derived from a character's strength and powers.
 * It is carried in state for simulation but never rendered on cards.
 */
export interface PokemonCombatDetails {
  peakFormName?: string;
  peakBaseStatTotal: number;
  types: string[];
  abilities: string[];
  peakSpeed?: number;
  peakOffense?: number;
  isLegendary?: boolean;
  isMythical?: boolean;
}

export type AnimeRole = "Striker" | "Tank" | "Healer" | "Strategist" | "Hax";

export interface AnimeCombatDetails {
  peakTier: number;
  peakForm: string;
  shortForm: string;
  baseForm: string;
  baseTier: number;
  role: AnimeRole;
  elements: string[];
  styles: string[];
  signatureMove: string;
  speedStat: number;
  iqStat: number;
  baseSpeedStat: number;
  baseIqStat: number;
  universe?: string;
}

export interface CharacterCombat {
  strength: number;
  powers: string[];
  pokemon?: PokemonCombatDetails;
  anime?: AnimeCombatDetails;
}

export interface Character {
  id: string;
  name: string;
  imageUrl: string;
  universe: string;
  extract?: string;
  combat?: CharacterCombat;
}

export type BattleMode = "base" | "peak";

export type BattleEngine = "anime-peak" | "pokemon-peak" | "generic";

export interface BattleBreakdown {
  rawPower: number;
  speed: number;
  iqStrategy: number;
  synergyBonus: number;
}

export interface BattleMvp {
  name: string;
  team: "team1" | "team2";
  peakForm: string;
  signatureMove?: string;
}

export interface BattleResultDetails {
  mode: BattleMode;
  engine?: BattleEngine;
  closeMatch: boolean;
  winChance?: number;
  scoreShare?: { team1: number; team2: number };
  mvp?: BattleMvp;
  breakdown?: {
    team1: BattleBreakdown;
    team2: BattleBreakdown;
  };
}

export interface GameState {
  gameId: string;
  topic: string;
  characterCount: number;
  budgetPerPlayer: number;
  characters: Character[];
  auction: AuctionState;
  teams: {
    team1: Character[];
    team2: Character[];
    unassigned: Character[];
  };
  battleResult: BattleResultDetails & {
    winner: "team1" | "team2" | "tie" | null;
    explanation: string;
    completed: boolean;
  };
  status: "selecting" | "auction" | "battle" | "complete";
}

export interface BattleComparison {
  team1Name: string;
  team2Name: string;
  team1Characters: string[];
  team2Characters: string[];
}
