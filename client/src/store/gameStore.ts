import { create } from "zustand";
import { persist } from "zustand/middleware";
import { resolveDisplayImageUrl } from "../services/characterService";

export interface Character {
  id: string;
  name: string;
  imageUrl: string;
  universe: string;
  extract?: string;
}

export interface TeamAssignment {
  team1: Character[];
  team2: Character[];
  unassigned: Character[];
}

export interface BattleResult {
  winner: "team1" | "team2" | "tie" | null;
  explanation: string;
  completed: boolean;
}

export type GameStatus =
  | "selecting"
  | "revealing"
  | "gallery"
  | "teams"
  | "battle"
  | "complete";

export interface GameState {
  gameId: string;
  topic: string;
  characterCount: number;
  characters: Character[];
  revealed: string[];
  revealIndex: number;
  teams: TeamAssignment;
  battleResult: BattleResult;
  status: GameStatus;
  discoveryNotice: string;

  setTopic: (topic: string) => void;
  setCharacterCount: (count: number) => void;
  initializeCharacters: (
    characters: Character[],
    discoveryNotice?: string
  ) => void;
  revealCharacter: (characterId: string) => void;
  assignCharacterToTeam1: (character: Character) => void;
  assignCharacterToTeam2: (character: Character) => void;
  unassignCharacter: (character: Character) => void;
  setBattleResult: (result: BattleResult) => void;
  newGame: () => void;
  setStatus: (status: GameStatus) => void;
}

const emptyTeams = (): TeamAssignment => ({
  team1: [],
  team2: [],
  unassigned: [],
});

const emptyBattleResult = (): BattleResult => ({
  winner: null,
  explanation: "",
  completed: false,
});

function createGameId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `game-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Defensive de-duplication. The backend already guarantees unique characters,
 * but the store enforces it so a roster can never contain the same fighter
 * twice even if an API response is malformed.
 */
function dedupeCharacters(characters: Character[]): Character[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const unique: Character[] = [];

  for (const character of characters) {
    const nameKey = character.name.trim().toLowerCase();

    if (!nameKey || seenIds.has(character.id) || seenNames.has(nameKey)) {
      continue;
    }

    seenIds.add(character.id);
    seenNames.add(nameKey);
    unique.push(character);
  }

  return unique;
}

function withoutCharacter(characters: Character[], id: string): Character[] {
  return characters.filter((character) => character.id !== id);
}

function buildTeams(
  state: GameState,
  character: Character,
  team: "team1" | "team2"
): TeamAssignment {
  const team1 = withoutCharacter(state.teams.team1, character.id);
  const team2 = withoutCharacter(state.teams.team2, character.id);
  const target = team === "team1" ? team1 : team2;

  if (!target.some((entry) => entry.id === character.id)) {
    target.push(character);
  }

  const unassigned = state.characters.filter(
    (entry) =>
      state.revealed.includes(entry.id) &&
      !team1.some((member) => member.id === entry.id) &&
      !team2.some((member) => member.id === entry.id)
  );

  return { team1, team2, unassigned };
}

export const useGameStore = create<GameState>()(
  persist(
    (set) => ({
      gameId: "",
      topic: "",
      characterCount: 10,
      characters: [],
      revealed: [],
      revealIndex: 0,
      teams: emptyTeams(),
      battleResult: emptyBattleResult(),
      status: "selecting",
      discoveryNotice: "",

      setTopic: (topic) => set({ topic }),

      setCharacterCount: (count) =>
        set({
          characterCount: Math.min(Math.max(Math.trunc(count) || 10, 1), 30),
        }),

      initializeCharacters: (characters, discoveryNotice) =>
        set(() => {
          const roster = dedupeCharacters(characters);

          return {
            gameId: createGameId(),
            characters: roster,
            revealed: [],
            revealIndex: 0,
            teams: { team1: [], team2: [], unassigned: [...roster] },
            battleResult: emptyBattleResult(),
            status: "revealing",
            discoveryNotice: discoveryNotice?.trim() ?? "",
          };
        }),

      revealCharacter: (characterId) =>
        set((state) => {
          if (state.revealed.includes(characterId)) {
            return {};
          }

          return {
            revealed: [...state.revealed, characterId],
            revealIndex: state.revealed.length + 1,
          };
        }),

      assignCharacterToTeam1: (character) =>
        set((state) => ({ teams: buildTeams(state, character, "team1") })),

      assignCharacterToTeam2: (character) =>
        set((state) => ({ teams: buildTeams(state, character, "team2") })),

      unassignCharacter: (character) =>
        set((state) => {
          const team1 = withoutCharacter(state.teams.team1, character.id);
          const team2 = withoutCharacter(state.teams.team2, character.id);
          const unassigned = state.characters.filter(
            (entry) =>
              state.revealed.includes(entry.id) &&
              !team1.some((member) => member.id === entry.id) &&
              !team2.some((member) => member.id === entry.id)
          );

          return { teams: { team1, team2, unassigned } };
        }),

      setBattleResult: (battleResult) => set({ battleResult }),

      newGame: () =>
        set({
          gameId: "",
          topic: "",
          characterCount: 10,
          characters: [],
          revealed: [],
          revealIndex: 0,
          teams: emptyTeams(),
          battleResult: emptyBattleResult(),
          status: "selecting",
          discoveryNotice: "",
        }),

      setStatus: (status) => set({ status }),
    }),
    {
      name: "character-clash-arena-state",
      version: 4,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<GameState>;

        if (version < 3) {
          // Clear rosters created by the previous store version. A new game
          // always performs a fresh discovery instead of restoring old cards.
          return {
            ...state,
            gameId: "",
            characters: [],
            revealed: [],
            revealIndex: 0,
            teams: emptyTeams(),
            battleResult: emptyBattleResult(),
            status: "selecting",
            discoveryNotice: "",
          } as GameState;
        }

        // v4: route images saved before the proxy existed through the API so
        // hotlink-protected wiki artwork loads in an in-progress game.
        const withDisplayImage = (character: Character): Character => ({
          ...character,
          imageUrl: resolveDisplayImageUrl(character.imageUrl),
        });
        const teams = state.teams ?? emptyTeams();

        return {
          ...state,
          characters: (state.characters ?? []).map(withDisplayImage),
          teams: {
            team1: (teams.team1 ?? []).map(withDisplayImage),
            team2: (teams.team2 ?? []).map(withDisplayImage),
            unassigned: (teams.unassigned ?? []).map(withDisplayImage),
          },
        } as GameState;
      },
    }
  )
);

/**
 * Convenience hook that exposes the whole game store.
 * Pages use this to read state and call actions in one place.
 */
export const useGame = () => useGameStore();
