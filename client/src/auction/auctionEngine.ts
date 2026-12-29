/**
 * Pure two-player auction state machine.
 *
 * The engine has no React or storage dependencies so every rule can be
 * exercised deterministically in tests. Players are always "player1" and
 * "player2"; the store maps those outcomes onto Team 1 / Team 2.
 */

export const STARTING_BID = 1;
export const BID_INCREMENT = 1;
export const BIG_BID_INCREMENT = 3;
export type BidIncrement = 1 | 3;
export const AUTO_ASSIGN_COST = 1;
export const MIN_BUDGET = 1;
export const MAX_BUDGET = 9999;
export const SKIP_LIMIT = 1;

export type AuctionPlayer = "player1" | "player2";
export type AuctionPhase =
  | "open"
  | "pass-response"
  | "skip-response"
  | "zero-budget-choice";
export type AuctionStage = "setup" | "bidding" | "complete";
export type AuctionOutcome = "player1" | "player2" | "unsold";
export type AuctionAcquisition = "bid" | "free-skip" | "auto" | "take" | "gift";

export interface AuctionPlayerState {
  budget: number;
  remainingBudget: number;
  slots: number;
  filled: number;
  skipUsed: boolean;
}

export interface AuctionResult {
  characterId: string;
  status: AuctionOutcome;
  price: number;
  acquisition: AuctionAcquisition | null;
}

export interface AuctionState {
  stage: AuctionStage;
  budget: number;
  players: Record<AuctionPlayer, AuctionPlayerState>;
  order: string[];
  currentIndex: number;
  starter: AuctionPlayer;
  turn: AuctionPlayer;
  phase: AuctionPhase;
  currentBid: number;
  highestBidder: AuctionPlayer | null;
  results: Record<string, AuctionResult>;
}

export type AuctionTransition =
  | { ok: true; state: AuctionState }
  | { ok: false; error: string; state: AuctionState };

function emptyPlayer(): AuctionPlayerState {
  return {
    budget: 0,
    remainingBudget: 0,
    slots: 0,
    filled: 0,
    skipUsed: false,
  };
}

export function createIdleAuctionState(): AuctionState {
  return {
    stage: "setup",
    budget: 0,
    players: {
      player1: emptyPlayer(),
      player2: emptyPlayer(),
    },
    order: [],
    currentIndex: 0,
    starter: "player1",
    turn: "player1",
    phase: "open",
    currentBid: 0,
    highestBidder: null,
    results: {},
  };
}

export function otherPlayer(player: AuctionPlayer): AuctionPlayer {
  return player === "player1" ? "player2" : "player1";
}

export function getAuctionPlayerName(player: AuctionPlayer): string {
  return player === "player1" ? "Player 1" : "Player 2";
}

export function isAuctionLocked(state: AuctionState): boolean {
  return state.stage === "bidding" || state.stage === "complete";
}

export function getCurrentCharacterId(state: AuctionState): string | null {
  if (state.stage !== "bidding") return null;
  return state.order[state.currentIndex] ?? null;
}

/**
 * A BID +1 bid meets the 1 CR starting bid on opening and adds 1 CR to the
 * current bid thereafter. BID +3 adds 3 CR the same way (3 CR opening, then
 * current bid + 3 CR). A skip offer is free and cannot be bid on.
 */
export function getRequiredBid(
  state: AuctionState,
  increment: BidIncrement = BID_INCREMENT
): number | null {
  if (
    state.stage !== "bidding" ||
    state.phase === "skip-response" ||
    state.phase === "zero-budget-choice"
  ) {
    return null;
  }

  const baseBid = state.highestBidder === null ? 0 : state.currentBid;
  return Math.max(STARTING_BID, baseBid + increment);
}

/**
 * The player opening a character must place the first bid whenever they can
 * afford it before passing. Skipping remains available at any time.
 */
function isOpeningBidMandatory(
  state: AuctionState,
  player: AuctionPlayer
): boolean {
  if (
    state.stage !== "bidding" ||
    state.phase !== "open" ||
    state.highestBidder !== null ||
    state.turn !== player
  ) {
    return false;
  }

  const actor = state.players[player];
  return actor.filled < actor.slots && actor.remainingBudget >= STARTING_BID;
}

export function canPlayerBid(
  state: AuctionState,
  player: AuctionPlayer,
  increment: BidIncrement = BID_INCREMENT
): boolean {
  const requiredBid = getRequiredBid(state, increment);
  if (requiredBid === null || state.turn !== player) return false;

  const actor = state.players[player];
  return actor.filled < actor.slots && requiredBid <= actor.remainingBudget;
}

export function canPlayerPass(state: AuctionState, player: AuctionPlayer): boolean {
  return (
    state.stage === "bidding" &&
    state.turn === player &&
    !isOpeningBidMandatory(state, player)
  );
}

export function canPlayerSkip(state: AuctionState, player: AuctionPlayer): boolean {
  return (
    state.stage === "bidding" &&
    state.phase !== "zero-budget-choice" &&
    state.turn === player &&
    !state.players[player].skipUsed
  );
}

/**
 * When one player has 0 CR, the other player chooses each remaining card:
 * TAKE assigns it to the player with CR for the 1 CR starting bid, while PASS
 * sends it to the player without CR (or marks it UNSOLD if their team is full).
 */
export function canPlayerTake(
  state: AuctionState,
  player: AuctionPlayer
): boolean {
  if (
    state.stage !== "bidding" ||
    state.phase !== "zero-budget-choice" ||
    state.turn !== player
  ) {
    return false;
  }

  const actor = state.players[player];
  return actor.filled < actor.slots && actor.remainingBudget >= STARTING_BID;
}

export function canPlayerAcceptFree(
  state: AuctionState,
  player: AuctionPlayer
): boolean {
  return (
    state.stage === "bidding" &&
    state.phase === "skip-response" &&
    state.turn === player &&
    state.players[player].filled < state.players[player].slots
  );
}

function cloneState(state: AuctionState): AuctionState {
  return {
    ...state,
    order: [...state.order],
    players: {
      player1: { ...state.players.player1 },
      player2: { ...state.players.player2 },
    },
    results: { ...state.results },
  };
}

function fail(state: AuctionState, error: string): AuctionTransition {
  return { ok: false, error, state };
}

function succeed(state: AuctionState): AuctionTransition {
  return { ok: true, state };
}

export function startAuctionEngine(
  state: AuctionState,
  order: string[],
  budget: number
): AuctionTransition {
  if (state.stage !== "setup") {
    return fail(state, "The auction for this game has already started.");
  }

  const roster = [...order];

  if (roster.some((id) => typeof id !== "string" || id.trim().length === 0)) {
    return fail(state, "The roster contains an invalid character.");
  }

  if (new Set(roster).size !== roster.length) {
    return fail(state, "The roster contains duplicate characters.");
  }

  if (roster.length < 2 || roster.length % 2 !== 0) {
    return fail(
      state,
      "An even roster of at least two characters is required so both players receive equal team slots."
    );
  }

  if (
    !Number.isInteger(budget) ||
    budget < MIN_BUDGET ||
    budget > MAX_BUDGET
  ) {
    return fail(
      state,
      `Enter a whole-number budget between ${MIN_BUDGET} and ${MAX_BUDGET} CR per player.`
    );
  }

  const slots = roster.length / 2;
  const playerState = (): AuctionPlayerState => ({
    budget,
    remainingBudget: budget,
    slots,
    filled: 0,
    skipUsed: false,
  });

  return succeed({
    stage: "bidding",
    budget,
    players: {
      player1: playerState(),
      player2: playerState(),
    },
    order: roster,
    currentIndex: 0,
    starter: "player1",
    turn: "player1",
    phase: "open",
    currentBid: 0,
    highestBidder: null,
    results: {},
  });
}

/**
 * Records the current character's final status, then either advances to the
 * next character (alternating the starter) or resolves the remaining roster.
 */
function finalizeCurrent(
  base: AuctionState,
  outcome: AuctionOutcome,
  price: number,
  acquisition: AuctionAcquisition | null
): AuctionTransition {
  const state = cloneState(base);
  const characterId = state.order[state.currentIndex];

  if (!characterId) {
    return fail(base, "No character is currently up for auction.");
  }

  if (state.results[characterId]) {
    return fail(base, "This character has already been resolved.");
  }

  if (outcome === "unsold") {
    state.results[characterId] = {
      characterId,
      status: "unsold",
      price: 0,
      acquisition: null,
    };
  } else {
    if (acquisition === null) {
      return fail(base, "A resolved character needs an acquisition type.");
    }

    if (!Number.isInteger(price) || price < 0) {
      return fail(base, "The winning bid must be a non-negative whole number.");
    }

    const winner = state.players[outcome];

    if (winner.filled >= winner.slots) {
      return fail(
        base,
        `${getAuctionPlayerName(outcome)} has no open team slots left.`
      );
    }

    if (price > winner.remainingBudget) {
      return fail(
        base,
        `${getAuctionPlayerName(outcome)} does not have enough remaining budget.`
      );
    }

    winner.remainingBudget -= price;
    winner.filled += 1;
    state.results[characterId] = {
      characterId,
      status: outcome,
      price,
      acquisition,
    };
  }

  const total = state.order.length;
  const nextIndex = state.currentIndex + 1;
  const p1Full = state.players.player1.filled >= state.players.player1.slots;
  const p2Full = state.players.player2.filled >= state.players.player2.slots;

  const markComplete = () => {
    state.stage = "complete";
    state.currentIndex = total;
    state.phase = "open";
    state.currentBid = 0;
    state.highestBidder = null;
  };

  const markRemainingUnsold = () => {
    for (let index = nextIndex; index < total; index += 1) {
      const id = state.order[index];
      if (!state.results[id]) {
        state.results[id] = {
          characterId: id,
          status: "unsold",
          price: 0,
          acquisition: null,
        };
      }
    }
  };

  if (nextIndex >= total) {
    markComplete();
    return succeed(state);
  }

  if (p1Full && p2Full) {
    // Defensive: both teams cannot hold more characters. Any unexpected
    // extra entries are explicitly unsold rather than silently dropped.
    markRemainingUnsold();
    markComplete();
    return succeed(state);
  }

  const p1Broke = state.players.player1.remainingBudget === 0;
  const p2Broke = state.players.player2.remainingBudget === 0;

  if (p1Broke && p2Broke) {
    // Nobody can pay the 1 CR take cost: remaining cards cannot enter either
    // team, so they are all explicitly unsold.
    markRemainingUnsold();
    markComplete();
    return succeed(state);
  }

  if (p1Broke !== p2Broke) {
    // Exactly one player has 0 CR. The player who still has CR chooses each
    // remaining card: TAKE assigns it to them for 1 CR, PASS sends it to the
    // player with 0 CR when that player has an open slot (otherwise UNSOLD).
    const chooser: AuctionPlayer = p1Broke ? "player2" : "player1";
    state.currentIndex = nextIndex;
    state.starter = chooser;
    state.turn = chooser;
    state.phase = "zero-budget-choice";
    state.currentBid = 0;
    state.highestBidder = null;
    return succeed(state);
  }

  if (p1Full || p2Full) {
    // One team is full: every remaining character goes to the other player
    // without bidding, at the 1 CR starting bid, while slots and budget allow.
    const other: AuctionPlayer = p1Full ? "player2" : "player1";
    const receiver = state.players[other];

    for (let index = nextIndex; index < total; index += 1) {
      const id = state.order[index];
      if (state.results[id]) continue;

      if (
        receiver.filled < receiver.slots &&
        receiver.remainingBudget >= AUTO_ASSIGN_COST
      ) {
        receiver.remainingBudget -= AUTO_ASSIGN_COST;
        receiver.filled += 1;
        state.results[id] = {
          characterId: id,
          status: other,
          price: AUTO_ASSIGN_COST,
          acquisition: "auto",
        };
      } else {
        state.results[id] = {
          characterId: id,
          status: "unsold",
          price: 0,
          acquisition: null,
        };
      }
    }

    markComplete();
    return succeed(state);
  }

  state.currentIndex = nextIndex;
  state.starter = nextIndex % 2 === 0 ? "player1" : "player2";
  state.turn = state.starter;
  state.phase = "open";
  state.currentBid = 0;
  state.highestBidder = null;
  return succeed(state);
}

export function bidInAuction(
  base: AuctionState,
  player: AuctionPlayer,
  increment: BidIncrement = BID_INCREMENT
): AuctionTransition {
  if (base.stage !== "bidding") {
    return fail(base, "The auction is not active.");
  }

  if (increment !== BID_INCREMENT && increment !== BIG_BID_INCREMENT) {
    return fail(base, "Bid increment must be 1 or 3 CR.");
  }

  if (base.turn !== player) {
    return fail(base, "It is not that player's turn.");
  }

  if (base.phase === "zero-budget-choice") {
    return fail(
      base,
      "One player has no CR left. The player with CR must TAKE or PASS this character."
    );
  }

  if (base.phase === "skip-response") {
    return fail(
      base,
      "This character is a free skip offer. Accept it or decline instead of bidding."
    );
  }

  const requiredBid = getRequiredBid(base, increment);
  if (requiredBid === null) {
    return fail(base, "Bidding is not available right now.");
  }

  const actor = base.players[player];

  if (actor.filled >= actor.slots) {
    return fail(
      base,
      `${getAuctionPlayerName(player)}'s team is full and cannot bid.`
    );
  }

  if (requiredBid > actor.remainingBudget) {
    return fail(
      base,
      `${getAuctionPlayerName(player)} needs ${requiredBid} CR but only has ${
        actor.remainingBudget
      } CR left.`
    );
  }

  const state = cloneState(base);
  state.highestBidder = player;
  state.currentBid = requiredBid;

  // A bid after the opponent passed claims the character at the starting bid.
  if (base.phase === "pass-response") {
    return finalizeCurrent(state, player, requiredBid, "bid");
  }

  state.phase = "open";
  state.turn = otherPlayer(player);
  return succeed(state);
}

export function passInAuction(
  base: AuctionState,
  player: AuctionPlayer
): AuctionTransition {
  if (base.stage !== "bidding") {
    return fail(base, "The auction is not active.");
  }

  if (base.turn !== player) {
    return fail(base, "It is not that player's turn.");
  }

  if (isOpeningBidMandatory(base, player)) {
    return fail(
      base,
      `${getAuctionPlayerName(player)} must place the opening bid before passing.`
    );
  }

  if (base.phase === "zero-budget-choice") {
    // The player with CR passes the card directly to the opponent who has
    // 0 CR. It is a free gift only while that opponent still has an open slot.
    const receiverPlayer = otherPlayer(player);
    if (base.players[receiverPlayer].filled < base.players[receiverPlayer].slots) {
      return finalizeCurrent(base, receiverPlayer, 0, "gift");
    }

    return finalizeCurrent(base, "unsold", 0, null);
  }

  if (base.phase === "open") {
    // An existing valid bid wins immediately when the opponent passes.
    if (base.highestBidder !== null) {
      if (base.highestBidder === player) {
        return fail(base, "The highest bidder cannot pass on their own bid.");
      }

      return finalizeCurrent(
        base,
        base.highestBidder,
        base.currentBid,
        "bid"
      );
    }

    // Nobody has bid yet: the opponent still gets a chance to claim the
    // character at the starting bid or decline. This is not auto-unsold.
    const state = cloneState(base);
    state.phase = "pass-response";
    state.turn = otherPlayer(player);
    return succeed(state);
  }

  // In a pass response this is the second decline; in a skip response this
  // declines the free offer. Either way the character is unsold.
  return finalizeCurrent(base, "unsold", 0, null);
}

export function skipInAuction(
  base: AuctionState,
  player: AuctionPlayer
): AuctionTransition {
  if (base.stage !== "bidding") {
    return fail(base, "The auction is not active.");
  }

  if (base.phase === "zero-budget-choice") {
    return fail(
      base,
      "Skip is unavailable while the player with CR chooses TAKE or PASS for the remaining cards."
    );
  }

  if (base.turn !== player) {
    return fail(base, "It is not that player's turn.");
  }

  const actor = base.players[player];

  if (actor.skipUsed) {
    return fail(
      base,
      `${getAuctionPlayerName(player)} has already used their one skip.`
    );
  }

  if (actor.filled >= actor.slots) {
    return fail(
      base,
      `${getAuctionPlayerName(player)}'s team is full and cannot act.`
    );
  }

  const state = cloneState(base);
  state.players[player].skipUsed = true;

  if (base.phase === "open") {
    // The opponent may accept the character for free, or decline. Any
    // previous bid is cancelled because this becomes a free skip offer.
    state.phase = "skip-response";
    state.turn = otherPlayer(player);
    state.currentBid = 0;
    state.highestBidder = null;
    return succeed(state);
  }

  // In a pass response the opponent already declined; in a skip response the
  // opponent also skipped. Both have declined, so the character is unsold.
  return finalizeCurrent(state, "unsold", 0, null);
}

export function takeInAuction(
  base: AuctionState,
  player: AuctionPlayer
): AuctionTransition {
  if (base.stage !== "bidding") {
    return fail(base, "The auction is not active.");
  }

  if (base.phase !== "zero-budget-choice") {
    return fail(
      base,
      "TAKE is only available when the other player has no CR left."
    );
  }

  if (base.turn !== player) {
    return fail(base, "It is not that player's turn to choose.");
  }

  const actor = base.players[player];

  if (actor.filled >= actor.slots) {
    return fail(
      base,
      `${getAuctionPlayerName(player)} has no open team slots left.`
    );
  }

  if (actor.remainingBudget < STARTING_BID) {
    return fail(
      base,
      `${getAuctionPlayerName(player)} needs ${STARTING_BID} CR to take this character.`
    );
  }

  return finalizeCurrent(base, player, STARTING_BID, "take");
}

export function acceptInAuction(
  base: AuctionState,
  player: AuctionPlayer
): AuctionTransition {
  if (base.stage !== "bidding") {
    return fail(base, "The auction is not active.");
  }

  if (base.phase !== "skip-response") {
    return fail(base, "There is no free skip offer to accept.");
  }

  if (base.turn !== player) {
    return fail(base, "It is not that player's turn to respond.");
  }

  const actor = base.players[player];

  if (actor.filled >= actor.slots) {
    return fail(
      base,
      `${getAuctionPlayerName(player)} has no open team slots left.`
    );
  }

  return finalizeCurrent(base, player, 0, "free-skip");
}

/** Returns invariant violations; an empty array means the state is sound. */
export function getAuctionInvariantErrors(state: AuctionState): string[] {
  const errors: string[] = [];
  const players: AuctionPlayer[] = ["player1", "player2"];

  for (const player of players) {
    const entry = state.players[player];
    if (!entry) {
      errors.push(`${player} is missing`);
      continue;
    }
    if (!Number.isInteger(entry.budget) || entry.budget < 0) {
      errors.push(`${player} has an invalid budget`);
    }
    if (
      !Number.isInteger(entry.remainingBudget) ||
      entry.remainingBudget < 0 ||
      entry.remainingBudget > entry.budget
    ) {
      errors.push(`${player} has an invalid remaining budget`);
    }
    if (!Number.isInteger(entry.slots) || entry.slots < 0) {
      errors.push(`${player} has invalid slots`);
    }
    if (
      !Number.isInteger(entry.filled) ||
      entry.filled < 0 ||
      entry.filled > entry.slots
    ) {
      errors.push(`${player} has an invalid filled slot count`);
    }
    if (typeof entry.skipUsed !== "boolean") {
      errors.push(`${player} has an invalid skip flag`);
    }
  }

  if (state.stage === "setup") {
    if (state.order.length !== 0 || Object.keys(state.results).length !== 0) {
      errors.push("setup state should not contain a roster or results");
    }
    return errors;
  }

  if (
    state.order.length < 2 ||
    state.order.length % 2 !== 0 ||
    new Set(state.order).size !== state.order.length
  ) {
    errors.push("roster must contain unique characters and an even count");
  }

  const resultKeys = Object.keys(state.results);
  const orderSet = new Set(state.order);
  for (const key of resultKeys) {
    if (!orderSet.has(key)) errors.push(`result for unknown character ${key}`);
  }

  if (state.stage === "bidding") {
    if (
      state.currentIndex < 0 ||
      state.currentIndex >= state.order.length
    ) {
      errors.push("current character index is out of range");
    }

    for (let index = 0; index < state.order.length; index += 1) {
      const hasResult = Boolean(state.results[state.order[index]]);
      if (index < state.currentIndex && !hasResult) {
        errors.push(`processed character ${index} has no result`);
      }
      if (index >= state.currentIndex && hasResult) {
        errors.push(`unprocessed character ${index} already has a result`);
      }
    }

    if (state.phase === "open") {
      if (state.highestBidder === null && state.currentBid !== 0) {
        errors.push("open bidding without a bidder must have no current bid");
      }
      if (
        state.highestBidder !== null &&
        (state.currentBid < STARTING_BID || state.turn === state.highestBidder)
      ) {
        errors.push("highest bidder state is inconsistent");
      }
    } else {
      if (state.highestBidder !== null || state.currentBid !== 0) {
        errors.push("response states must not carry an active bid");
      }
      if (
        state.phase === "skip-response" &&
        !state.players[otherPlayer(state.turn)].skipUsed
      ) {
        errors.push("skip response must follow a used skip");
      }
      if (state.phase === "zero-budget-choice") {
        const chooser = state.players[state.turn];
        const other = state.players[otherPlayer(state.turn)];
        if (chooser.remainingBudget <= 0 || other.remainingBudget !== 0) {
          errors.push(
            "zero-budget choice must belong to the player with CR while the other has none"
          );
        }
        if (chooser.filled >= chooser.slots && other.filled >= other.slots) {
          errors.push(
            "zero-budget choice must not remain when both teams are full"
          );
        }
      }
    }
  }

  if (state.stage === "complete") {
    if (resultKeys.length !== state.order.length) {
      errors.push("every roster character must have exactly one final result");
    }

    const counts: Record<AuctionPlayer, number> = { player1: 0, player2: 0 };
    let unsoldCount = 0;

    for (const id of state.order) {
      const result = state.results[id];
      if (!result) {
        errors.push(`missing final result for ${id}`);
        continue;
      }
      if (result.characterId !== id) {
        errors.push(`result id mismatch for ${id}`);
      }
      if (result.status === "player1" || result.status === "player2") {
        counts[result.status] += 1;
        if (result.price < 0) errors.push(`negative price for ${id}`);
      } else if (result.status === "unsold") {
        unsoldCount += 1;
        if (result.price !== 0) errors.push(`unsold ${id} must cost 0`);
      } else {
        errors.push(`invalid status for ${id}`);
      }
    }

    for (const player of players) {
      const entry = state.players[player];
      if (entry.filled !== counts[player]) {
        errors.push(`${player} filled count does not match results`);
      }
      if (counts[player] > entry.slots) {
        errors.push(`${player} exceeds the team slot limit`);
      }
    }

    if (counts.player1 + counts.player2 + unsoldCount !== state.order.length) {
      errors.push("results do not account for every character");
    }
  }

  return errors;
}
