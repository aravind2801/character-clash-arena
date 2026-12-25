import type { AuctionState } from "../auction/auctionEngine";

export interface TopicInput {
  topic: string;
  characterCount: number;
}

export interface Character {
  id: string;
  name: string;
  imageUrl: string;
  universe: string;
  extract?: string;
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
  battleResult: {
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
