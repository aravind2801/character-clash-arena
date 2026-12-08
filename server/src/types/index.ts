export interface CharacterInfo {
  id: string;
  name: string;
  universe: string;
  extract: string;
  imageUrl: string;
}

export interface DiscoverRequest {
  topic: string;
  characterCount: number;
}

export interface DiscoverResponse {
  characters: CharacterInfo[];
}

export interface BattleRequest {
  team1: Array<{ name: string; universe: string }>;
  team2: Array<{ name: string; universe: string }>;
}

export interface BattleResult {
  winner: "team1" | "team2" | "tie";
  explanation: string;
}