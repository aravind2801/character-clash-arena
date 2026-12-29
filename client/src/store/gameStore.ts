import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  recordCompletedBattle,
  resolveDisplayImageUrl,
} from "../services/characterService";
import {
  BID_INCREMENT,
  MAX_BUDGET,
  MIN_BUDGET,
  acceptInAuction,
  bidInAuction,
  createIdleAuctionState,
  isAuctionLocked,
  passInAuction,
  skipInAuction,
  startAuctionEngine,
  takeInAuction,
  type AuctionPlayer,
  type AuctionState,
  type AuctionTransition,
  type BidIncrement,
} from "../auction/auctionEngine";
import type {
  BattleBreakdown,
  BattleEngine,
  BattleMode,
  BattleMvp,
  Character,
} from "../types";

export type { Character } from "../types";

export interface TeamAssignment {
  team1: Character[];
  team2: Character[];
  unassigned: Character[];
}

export interface BattleResult {
  winner: "team1" | "team2" | "tie" | null;
  explanation: string;
  completed: boolean;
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

export type GameStatus = "selecting" | "auction" | "battle" | "complete";

export interface AuctionActionOutcome {
  ok: boolean;
  error?: string;
}

export interface StartGameParams {
  topic: string;
  characters: Character[];
  budget: number;
  characterCount?: number;
  discoveryNotice?: string;
}

export interface GameState {
  gameId: string;
  topic: string;
  characterCount: number;
  budgetPerPlayer: number;
  characters: Character[];
  teams: TeamAssignment;
  auction: AuctionState;
  battleResult: BattleResult;
  status: GameStatus;
  discoveryNotice: string;

  setTopic: (topic: string) => void;
  setCharacterCount: (count: number) => void;
  startGame: (params: StartGameParams) => AuctionActionOutcome;
  assignCharacterToTeam1: (character: Character) => void;
  assignCharacterToTeam2: (character: Character) => void;
  unassignCharacter: (character: Character) => void;
  placeAuctionBid: (
    player: AuctionPlayer,
    increment?: BidIncrement
  ) => AuctionActionOutcome;
  passAuctionCharacter: (player: AuctionPlayer) => AuctionActionOutcome;
  useAuctionSkip: (player: AuctionPlayer) => AuctionActionOutcome;
  acceptAuctionOffer: (player: AuctionPlayer) => AuctionActionOutcome;
  takeAuctionCharacter: (player: AuctionPlayer) => AuctionActionOutcome;
  setBattleResult: (result: BattleResult) => void;
  newGame: () => void;
  setStatus: (status: GameStatus) => void;
}

const DEFAULT_BUDGET = 20;
const STORE_VERSION = 7;

const emptyTeams = (): TeamAssignment => ({
  team1: [],
  team2: [],
  unassigned: [],
});

const emptyBattleResult = (): BattleResult => ({
  winner: null,
  explanation: "",
  completed: false,
  mode: "peak",
  closeMatch: false,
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

/** The auction always splits an even roster into two equal team sizes. */
function normalizeEvenRoster(characters: Character[]): Character[] {
  return characters.length % 2 === 0
    ? characters
    : characters.slice(0, -1);
}

function normalizeCharacterCount(count: number): number {
  const safe = Math.min(Math.max(Math.trunc(count) || 10, 2), 30);
  return safe % 2 === 0 ? safe : Math.min(safe + 1, 30);
}

function withoutCharacter(characters: Character[], id: string): Character[] {
  return characters.filter((character) => character.id !== id);
}

function slotsForCharacters(characters: Character[]): number {
  return Math.floor(characters.length / 2);
}

/**
 * Projects finalized auction results onto the existing TeamAssignment shape
 * used by Battle and the completion summary. Pending and unsold characters
 * stay out of both teams, so Battle can only ever use assigned characters.
 */
function syncTeamsFromAuction(
  auction: AuctionState,
  characters: Character[]
): TeamAssignment {
  const team1: Character[] = [];
  const team2: Character[] = [];
  const unassigned: Character[] = [];

  for (const character of characters) {
    const result = auction.results[character.id];

    if (result?.status === "player1") {
      team1.push(character);
    } else if (result?.status === "player2") {
      team2.push(character);
    } else {
      unassigned.push(character);
    }
  }

  return { team1, team2, unassigned };
}

function buildTeams(
  state: GameState,
  character: Character,
  team: "team1" | "team2"
): TeamAssignment {
  // Manual team assignment is locked once an auction has started.
  if (isAuctionLocked(state.auction)) {
    return state.teams;
  }

  const rosterCharacter = state.characters.find(
    (entry) => entry.id === character.id
  );

  if (!rosterCharacter) {
    return state.teams;
  }

  const slotLimit = slotsForCharacters(state.characters);
  const team1 = withoutCharacter(state.teams.team1, character.id);
  const team2 = withoutCharacter(state.teams.team2, character.id);
  const target = team === "team1" ? team1 : team2;

  if (target.length >= slotLimit) {
    return state.teams;
  }

  target.push(rosterCharacter);

  const unassigned = state.characters.filter(
    (entry) =>
      !team1.some((member) => member.id === entry.id) &&
      !team2.some((member) => member.id === entry.id)
  );

  return { team1, team2, unassigned };
}

function isAuctionStateShape(value: unknown): value is AuctionState {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Partial<AuctionState>;
  const p1 = candidate.players?.player1;
  const p2 = candidate.players?.player2;
  const validPlayer = (player: typeof p1) =>
    Boolean(
      player &&
        typeof player.budget === "number" &&
        typeof player.remainingBudget === "number" &&
        typeof player.slots === "number" &&
        typeof player.filled === "number" &&
        typeof player.skipUsed === "boolean"
    );

  return (
    (candidate.stage === "setup" ||
      candidate.stage === "bidding" ||
      candidate.stage === "complete") &&
    (candidate.phase === "open" ||
      candidate.phase === "pass-response" ||
      candidate.phase === "skip-response" ||
      candidate.phase === "zero-budget-choice") &&
    typeof candidate.budget === "number" &&
    Array.isArray(candidate.order) &&
    typeof candidate.currentIndex === "number" &&
    (candidate.starter === "player1" || candidate.starter === "player2") &&
    (candidate.turn === "player1" || candidate.turn === "player2") &&
    typeof candidate.currentBid === "number" &&
    (candidate.highestBidder === null ||
      candidate.highestBidder === "player1" ||
      candidate.highestBidder === "player2") &&
    Boolean(
      candidate.results &&
        typeof candidate.results === "object" &&
        !Array.isArray(candidate.results)
    ) &&
    validPlayer(p1) &&
    validPlayer(p2)
  );
}

function isBattleResultShape(value: unknown): value is BattleResult {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<BattleResult>;
  return (
    (candidate.winner === null ||
      candidate.winner === "team1" ||
      candidate.winner === "team2" ||
      candidate.winner === "tie") &&
    typeof candidate.explanation === "string" &&
    typeof candidate.completed === "boolean"
  );
}

function normalizeBattleResult(value: unknown): BattleResult {
  if (!isBattleResultShape(value)) return emptyBattleResult();
  const candidate = value as Partial<BattleResult> & Record<string, unknown>;
  const engine =
    candidate.engine === "anime-peak" ||
    candidate.engine === "pokemon-peak" ||
    candidate.engine === "generic"
      ? candidate.engine
      : undefined;
  const mvpRaw = candidate.mvp as Partial<BattleMvp> | undefined;
  const mvp =
    mvpRaw &&
    typeof mvpRaw.name === "string" &&
    typeof mvpRaw.peakForm === "string" &&
    (mvpRaw.team === "team1" || mvpRaw.team === "team2")
      ? {
          name: mvpRaw.name,
          team: mvpRaw.team,
          peakForm: mvpRaw.peakForm,
          ...(typeof mvpRaw.signatureMove === "string" &&
          mvpRaw.signatureMove.trim()
            ? { signatureMove: mvpRaw.signatureMove }
            : {}),
        }
      : undefined;
  const share = candidate.scoreShare as
    | { team1?: unknown; team2?: unknown }
    | undefined;
  const scoreShare =
    share &&
    typeof share.team1 === "number" &&
    Number.isFinite(share.team1) &&
    typeof share.team2 === "number" &&
    Number.isFinite(share.team2)
      ? { team1: share.team1, team2: share.team2 }
      : undefined;
  const breakdownRaw = candidate.breakdown as
    | { team1?: unknown; team2?: unknown }
    | undefined;
  const validBreakdownTeam = (
    team: unknown
  ): team is BattleBreakdown => {
    if (!team || typeof team !== "object") return false;
    const values = team as Record<string, unknown>;
    return ["rawPower", "speed", "iqStrategy", "synergyBonus"].every(
      (key) => typeof values[key] === "number" && Number.isFinite(values[key])
    );
  };
  const breakdown =
    breakdownRaw &&
    validBreakdownTeam(breakdownRaw.team1) &&
    validBreakdownTeam(breakdownRaw.team2)
      ? { team1: breakdownRaw.team1, team2: breakdownRaw.team2 }
      : undefined;

  return {
    winner: candidate.winner ?? null,
    explanation:
      typeof candidate.explanation === "string" ? candidate.explanation : "",
    completed: Boolean(candidate.completed),
    mode: candidate.mode === "base" ? "base" : "peak",
    ...(engine ? { engine } : {}),
    closeMatch: Boolean(candidate.closeMatch),
    ...(typeof candidate.winChance === "number" &&
    Number.isFinite(candidate.winChance)
      ? { winChance: candidate.winChance }
      : {}),
    ...(scoreShare ? { scoreShare } : {}),
    ...(mvp ? { mvp } : {}),
    ...(breakdown ? { breakdown } : {}),
  };
}

function createSelectionState(topic = "", characterCount = 10): GameState {
  return {
    gameId: "",
    topic,
    characterCount: normalizeCharacterCount(characterCount),
    budgetPerPlayer: DEFAULT_BUDGET,
    characters: [],
    teams: emptyTeams(),
    auction: createIdleAuctionState(),
    battleResult: emptyBattleResult(),
    status: "selecting",
    discoveryNotice: "",
  } as unknown as GameState;
}

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => {
      const applyAuctionTransition = (
        transition: (auction: AuctionState) => AuctionTransition
      ): AuctionActionOutcome => {
        const state = get();
        const result = transition(state.auction);

        if (!result.ok) {
          return { ok: false, error: result.error };
        }

        set({
          auction: result.state,
          teams: syncTeamsFromAuction(result.state, state.characters),
        });

        return { ok: true };
      };

      return {
        ...createSelectionState(),

        setTopic: (topic) => set({ topic }),

        setCharacterCount: (count) =>
          set({ characterCount: normalizeCharacterCount(count) }),

        startGame: ({
          topic,
          characters,
          budget,
          characterCount,
          discoveryNotice,
        }) => {
          const cleanTopic = topic.trim();

          if (!cleanTopic) {
            return {
              ok: false,
              error: "Enter a topic or universe before starting the game.",
            };
          }

          const roster = normalizeEvenRoster(dedupeCharacters(characters));

          if (roster.length < 2) {
            return {
              ok: false,
              error:
                "At least 2 unique characters are required to initialize the auction.",
            };
          }

          const auctionResult = startAuctionEngine(
            createIdleAuctionState(),
            roster.map((character) => character.id),
            budget
          );

          if (!auctionResult.ok) {
            return { ok: false, error: auctionResult.error };
          }

          set({
            gameId: createGameId(),
            topic: cleanTopic,
            characterCount: normalizeCharacterCount(
              characterCount ?? roster.length
            ),
            budgetPerPlayer: auctionResult.state.budget,
            characters: roster,
            teams: syncTeamsFromAuction(auctionResult.state, roster),
            auction: auctionResult.state,
            battleResult: emptyBattleResult(),
            status: "auction",
            discoveryNotice: discoveryNotice?.trim() ?? "",
          });

          return { ok: true };
        },

        assignCharacterToTeam1: (character) =>
          set((state) => {
            if (isAuctionLocked(state.auction)) return {};
            return { teams: buildTeams(state, character, "team1") };
          }),

        assignCharacterToTeam2: (character) =>
          set((state) => {
            if (isAuctionLocked(state.auction)) return {};
            return { teams: buildTeams(state, character, "team2") };
          }),

        unassignCharacter: (character) =>
          set((state) => {
            if (isAuctionLocked(state.auction)) return {};

            const team1 = withoutCharacter(state.teams.team1, character.id);
            const team2 = withoutCharacter(state.teams.team2, character.id);
            const unassigned = state.characters.filter(
              (entry) =>
                !team1.some((member) => member.id === entry.id) &&
                !team2.some((member) => member.id === entry.id)
            );

            return { teams: { team1, team2, unassigned } };
          }),

        placeAuctionBid: (player, increment = BID_INCREMENT) =>
          applyAuctionTransition((auction) =>
            bidInAuction(auction, player, increment)
          ),

        passAuctionCharacter: (player) =>
          applyAuctionTransition((auction) => passInAuction(auction, player)),

        useAuctionSkip: (player) =>
          applyAuctionTransition((auction) => skipInAuction(auction, player)),

        acceptAuctionOffer: (player) =>
          applyAuctionTransition((auction) => acceptInAuction(auction, player)),

        takeAuctionCharacter: (player) =>
          applyAuctionTransition((auction) => takeInAuction(auction, player)),

        setBattleResult: (battleResult) =>
          set((state) => {
            if (battleResult.completed && state.characters.length > 0) {
              // Persist completed-game character IDs for rotation. Fire-and-forget
              // so the result screen is never delayed or blocked by history I/O.
              void recordCompletedBattle({
                characters: state.characters,
                gameId: state.gameId || undefined,
                topic: state.topic || undefined,
              });
            }

            return { battleResult };
          }),

        newGame: () => set(createSelectionState()),

        setStatus: (status) => set({ status }),
      };
    },
    {
      name: "character-clash-arena-state",
      version: STORE_VERSION,
      migrate: (persisted, version) => {
        const state = (persisted ?? {}) as Partial<GameState>;

        if (version < 3) {
          // Clear rosters created by older store versions. A new game always
          // performs a fresh discovery instead of restoring old cards.
          return createSelectionState();
        }

        const withDisplayImage = (character: Character): Character => ({
          ...character,
          imageUrl: resolveDisplayImageUrl(character.imageUrl),
        });

        const mappedCharacters = (Array.isArray(state.characters)
          ? state.characters
          : []
        ).map(withDisplayImage);
        const characters = normalizeEvenRoster(
          dedupeCharacters(mappedCharacters)
        );
        const validIds = new Set(characters.map((character) => character.id));
        const teams = state.teams ?? emptyTeams();
        const slotLimit = slotsForCharacters(characters);

        const cleanTeam = (members: Character[] | undefined) =>
          (Array.isArray(members) ? members : [])
            .map(withDisplayImage)
            .filter((character) => validIds.has(character.id))
            .slice(0, slotLimit);

        const cleanedTeams: TeamAssignment = {
          team1: cleanTeam(teams.team1),
          team2: cleanTeam(teams.team2),
          unassigned: (Array.isArray(teams.unassigned) ? teams.unassigned : [])
            .map(withDisplayImage)
            .filter((character) => validIds.has(character.id)),
        };

        const rawCount =
          typeof state.characterCount === "number" &&
          Number.isFinite(state.characterCount)
            ? Math.trunc(state.characterCount)
            : 10;
        const evenCount = normalizeCharacterCount(rawCount);

        // v5 added persistent auction state; v6 removes the Reveal/Gallery
        // stages while keeping any active auction progress intact.
        const auction =
          version >= 5 && isAuctionStateShape(state.auction)
            ? state.auction
            : createIdleAuctionState();
        const battleResult = normalizeBattleResult(state.battleResult);

        const canResumeAuction =
          characters.length >= 2 &&
          (auction.stage === "bidding" || auction.stage === "complete");
        const canResumeBattle =
          auction.stage === "complete" &&
          cleanedTeams.team1.length > 0 &&
          cleanedTeams.team2.length > 0;
        const rawStatus = state.status;

        if (
          (rawStatus === "battle" || rawStatus === "complete") &&
          canResumeBattle
        ) {
          return {
            gameId: typeof state.gameId === "string" ? state.gameId : "",
            topic: typeof state.topic === "string" ? state.topic : "",
            characterCount: evenCount,
            budgetPerPlayer: auction.budget,
            characters,
            teams: cleanedTeams,
            auction,
            battleResult,
            status: rawStatus,
            discoveryNotice:
              typeof state.discoveryNotice === "string"
                ? state.discoveryNotice
                : "",
          } as GameState;
        }

        if (canResumeAuction) {
          return {
            gameId: typeof state.gameId === "string" ? state.gameId : "",
            topic: typeof state.topic === "string" ? state.topic : "",
            characterCount: evenCount,
            budgetPerPlayer: auction.budget,
            characters,
            teams: cleanedTeams,
            auction,
            battleResult,
            status: "auction",
            discoveryNotice:
              typeof state.discoveryNotice === "string"
                ? state.discoveryNotice
                : "",
          } as GameState;
        }

        // States that had not entered the auction yet (old Reveal, Gallery,
        // or Auction setup) cannot resume under the new flow. Return to the
        // Selection page with the form values preserved.
        return createSelectionState(
          typeof state.topic === "string" ? state.topic : "",
          evenCount
        );
      },
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<GameState>;
        const merged = { ...current, ...saved } as GameState;

        if (!Array.isArray(merged.characters)) merged.characters = [];
        if (
          !merged.teams ||
          !Array.isArray(merged.teams.team1) ||
          !Array.isArray(merged.teams.team2) ||
          !Array.isArray(merged.teams.unassigned)
        ) {
          merged.teams = emptyTeams();
        }
        if (!isAuctionStateShape(merged.auction)) {
          merged.auction = createIdleAuctionState();
        }
        merged.battleResult = normalizeBattleResult(merged.battleResult);
        if (
          !Number.isInteger(merged.budgetPerPlayer) ||
          merged.budgetPerPlayer < MIN_BUDGET ||
          merged.budgetPerPlayer > MAX_BUDGET
        ) {
          merged.budgetPerPlayer = DEFAULT_BUDGET;
        }
        if (
          merged.status !== "selecting" &&
          merged.status !== "auction" &&
          merged.status !== "battle" &&
          merged.status !== "complete"
        ) {
          merged.status =
            merged.characters.length > 0 &&
            merged.auction.stage !== "setup"
              ? "auction"
              : "selecting";
        }

        return merged;
      },
    }
  )
);

/**
 * Convenience hook that exposes the whole game store.
 * Pages use this to read state and call actions in one place.
 */
export const useGame = () => useGameStore();
