import assert from "node:assert/strict";
import {
  AUTO_ASSIGN_COST,
  BIG_BID_INCREMENT,
  MAX_BUDGET,
  STARTING_BID,
  acceptInAuction,
  bidInAuction,
  canPlayerAcceptFree,
  canPlayerBid,
  canPlayerPass,
  canPlayerSkip,
  canPlayerTake,
  createIdleAuctionState,
  getAuctionInvariantErrors,
  getRequiredBid,
  passInAuction,
  skipInAuction,
  startAuctionEngine,
  takeInAuction,
  type AuctionState,
  type AuctionTransition,
} from "../client/src/auction/auctionEngine";

let passed = 0;

function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

function roster(count = 10): string[] {
  return Array.from({ length: count }, (_, index) => `char-${index + 1}`);
}

function start(budget = 20, order = roster()): AuctionState {
  const result = startAuctionEngine(createIdleAuctionState(), order, budget);
  if (!result.ok) {
    throw new Error(`Could not start auction: ${result.error}`);
  }
  assert.deepEqual(getAuctionInvariantErrors(result.state), []);
  return result.state;
}

function ok(result: AuctionTransition, label = "transition"): AuctionState {
  if (!result.ok) {
    throw new Error(`${label} failed: ${result.error}`);
  }
  assert.deepEqual(
    getAuctionInvariantErrors(result.state),
    [],
    `${label} broke an invariant`
  );
  return result.state;
}

function denied(result: AuctionTransition, label = "transition"): AuctionState {
  assert.equal(result.ok, false, `${label} should have been rejected`);
  assert.deepEqual(getAuctionInvariantErrors(result.state), []);
  return result.state;
}

function rejected(result: AuctionTransition, label = "transition"): void {
  assert.equal(result.ok, false, `${label} should have been rejected`);
  assert.deepEqual(getAuctionInvariantErrors(result.state), []);
}

function snapshot(state: AuctionState): string {
  return JSON.stringify(state);
}

function assertUnchanged(
  before: AuctionState,
  after: AuctionState,
  message?: string
): void {
  assert.equal(snapshot(after), snapshot(before), message);
}

test("setup validates budget and even roster, then creates equal independent budgets and slots", () => {
  const idle = createIdleAuctionState();
  const invalidCases: Array<{ order: string[]; budget: number }> = [
    { order: roster(), budget: 0 },
    { order: roster(), budget: -5 },
    { order: roster(), budget: 1.5 },
    { order: roster(), budget: Number.NaN },
    { order: roster(), budget: MAX_BUDGET + 1 },
    { order: roster(9), budget: 20 },
    { order: roster(1), budget: 20 },
    { order: [], budget: 20 },
    { order: ["char-1", "char-1"], budget: 20 },
  ];

  for (const { order, budget } of invalidCases) {
    const result = startAuctionEngine(idle, order, budget);
    assert.equal(result.ok, false);
    assert.equal(result.state.stage, "setup");
    assertUnchanged(idle, result.state);
  }

  const state = start(20);
  assert.equal(state.stage, "bidding");
  assert.equal(state.budget, 20);
  assert.equal(state.players.player1.budget, 20);
  assert.equal(state.players.player2.budget, 20);
  assert.equal(state.players.player1.remainingBudget, 20);
  assert.equal(state.players.player2.remainingBudget, 20);
  assert.equal(state.players.player1.slots, 5);
  assert.equal(state.players.player2.slots, 5);
  assert.equal(state.players.player1.filled, 0);
  assert.equal(state.players.player2.filled, 0);
  assert.equal(state.players.player1.skipUsed, false);
  assert.equal(state.players.player2.skipUsed, false);
  assert.equal(state.starter, "player1");
  assert.equal(state.turn, "player1");
  assert.equal(state.phase, "open");
  assert.equal(state.currentBid, 0);
  assert.equal(state.highestBidder, null);
  assert.equal(getRequiredBid(state), STARTING_BID);
  assert.equal(getRequiredBid(state, BIG_BID_INCREMENT), BIG_BID_INCREMENT);
  assert.equal(canPlayerBid(state, "player1"), true);
  assert.equal(canPlayerBid(state, "player1", BIG_BID_INCREMENT), true);
  assert.equal(canPlayerBid(state, "player2"), false);
  assert.equal(canPlayerPass(state, "player1"), false);
  assert.equal(canPlayerSkip(state, "player1"), true);
  assert.equal(canPlayerAcceptFree(state, "player1"), false);

  const four = start(20, roster(4));
  assert.equal(four.players.player1.slots, 2);
  assert.equal(four.players.player2.slots, 2);

  const restart = startAuctionEngine(state, roster(), 25);
  assert.equal(restart.ok, false);
  assertUnchanged(state, restart.state, "starting again must not reset an active auction");
});

test("bids add exactly 1 CR, turns alternate, and passing after a bid awards the highest bidder", () => {
  let state = start(20);

  const outOfTurn = denied(bidInAuction(state, "player2"), "out-of-turn bid");
  assertUnchanged(state, outOfTurn);
  rejected(bidInAuction(state, "player2"), "out-of-turn bid again");

  state = ok(bidInAuction(state, "player1"), "opening bid");
  assert.equal(state.currentBid, 1);
  assert.equal(state.highestBidder, "player1");
  assert.equal(state.turn, "player2");
  assert.equal(getRequiredBid(state), 2);
  assert.equal(canPlayerBid(state, "player1"), false);
  assert.equal(canPlayerBid(state, "player2"), true);

  // A stale double-click from Player 1 is rejected after the turn switches.
  const duplicate = denied(bidInAuction(state, "player1"), "double-click bid");
  assertUnchanged(state, duplicate);

  state = ok(bidInAuction(state, "player2"), "raise to 2");
  assert.equal(state.currentBid, 2);
  assert.equal(state.highestBidder, "player2");
  assert.equal(state.turn, "player1");
  assert.equal(getRequiredBid(state), 3);

  state = ok(bidInAuction(state, "player1"), "raise to 3");
  assert.equal(state.currentBid, 3);
  assert.equal(state.highestBidder, "player1");
  assert.equal(state.turn, "player2");

  // The bid is only deducted when the character is won.
  assert.equal(state.players.player1.remainingBudget, 20);

  state = ok(passInAuction(state, "player2"), "pass after opponent bid");
  const first = state.results["char-1"];
  assert.equal(first.status, "player1");
  assert.equal(first.price, 3);
  assert.equal(first.acquisition, "bid");
  assert.equal(state.players.player1.remainingBudget, 17);
  assert.equal(state.players.player1.filled, 1);
  assert.equal(state.players.player2.remainingBudget, 20);
  assert.equal(state.players.player2.filled, 0);
  assert.equal(state.currentIndex, 1);
  assert.equal(state.currentBid, 0);
  assert.equal(state.highestBidder, null);

  // Character 2 alternates to Player 2 as starter.
  assert.equal(state.starter, "player2");
  assert.equal(state.turn, "player2");
  assert.equal(canPlayerBid(state, "player2"), true);
  assert.equal(canPlayerBid(state, "player1"), false);

  state = ok(bidInAuction(state, "player2"), "P2 opening bid");
  assert.equal(state.currentBid, 1);
  state = ok(passInAuction(state, "player1"), "P1 passes");
  assert.equal(state.results["char-2"].status, "player2");
  assert.equal(state.results["char-2"].price, 1);
  assert.equal(state.players.player2.remainingBudget, 19);
  assert.equal(state.players.player2.filled, 1);
  assert.equal(state.starter, "player1");
  assert.equal(state.turn, "player1");
});

test("bids never exceed remaining budget and budgets never go negative", () => {
  let state = start(2);

  state = ok(bidInAuction(state, "player1"), "bid 1");
  state = ok(bidInAuction(state, "player2"), "bid 2");
  assert.equal(getRequiredBid(state), 3);
  assert.equal(canPlayerBid(state, "player1"), false);

  const beforeOverbid = state;
  const overbid = denied(bidInAuction(state, "player1"), "over-budget bid");
  assertUnchanged(beforeOverbid, overbid);

  state = ok(passInAuction(state, "player1"), "P1 cannot raise and passes");
  assert.equal(state.results["char-1"].status, "player2");
  assert.equal(state.results["char-1"].price, 2);
  assert.equal(state.players.player2.remainingBudget, 0);

  // Player 2 is out of CR, so Player 1 (still with 2 CR) chooses the
  // remaining cards: TAKE costs 1 CR, PASS sends the card to Player 2.
  assert.equal(state.phase, "zero-budget-choice");
  assert.equal(state.turn, "player1");
  assert.equal(canPlayerBid(state, "player2"), false);
  assert.equal(canPlayerBid(state, "player1"), false);
  assert.equal(canPlayerTake(state, "player1"), true);
  assert.equal(canPlayerPass(state, "player1"), true);
  assert.equal(canPlayerSkip(state, "player1"), false);
  assert.equal(canPlayerTake(state, "player2"), false);
  assert.equal(canPlayerPass(state, "player2"), false);
  rejected(bidInAuction(state, "player2"), "bid with no budget");
  rejected(bidInAuction(state, "player1"), "bid during zero-budget choice");
  rejected(takeInAuction(state, "player2"), "broke player cannot take");
  rejected(skipInAuction(state, "player1"), "skip during zero-budget choice");

  state = ok(takeInAuction(state, "player1"), "P1 takes char 2");
  assert.equal(state.results["char-2"].status, "player1");
  assert.equal(state.results["char-2"].price, 1);
  assert.equal(state.results["char-2"].acquisition, "take");
  assert.equal(state.players.player1.remainingBudget, 1);
  assert.equal(state.phase, "zero-budget-choice");
  assert.equal(state.turn, "player1");

  state = ok(takeInAuction(state, "player1"), "P1 spends last credit");
  assert.equal(state.results["char-3"].status, "player1");
  assert.equal(state.results["char-3"].price, 1);
  assert.equal(state.players.player1.remainingBudget, 0);
  assert.equal(state.players.player2.remainingBudget, 0);
  assert.equal(state.players.player1.filled, 2);
  assert.equal(state.players.player2.filled, 1);

  // Both players now have 0 CR, so the rest cannot be taken and is UNSOLD.
  assert.equal(state.stage, "complete");
  assert.ok(state.players.player1.remainingBudget >= 0);
  assert.ok(state.players.player2.remainingBudget >= 0);
  assert.equal(state.results["char-4"].status, "unsold");
  assert.equal(state.results["char-10"].status, "unsold");
  for (const id of ["char-4", "char-5", "char-6", "char-7", "char-8", "char-9", "char-10"]) {
    assert.equal(state.results[id].price, 0);
  }

  // Bidding exactly the remaining budget is allowed.
  let exact = start(3);
  exact = ok(bidInAuction(exact, "player1"));
  exact = ok(bidInAuction(exact, "player2"));
  exact = ok(bidInAuction(exact, "player1"));
  assert.equal(exact.currentBid, 3);
  exact = ok(passInAuction(exact, "player2"));
  assert.equal(exact.results["char-1"].price, 3);
  assert.equal(exact.players.player1.remainingBudget, 0);
});

test("the opening player must bid before passing, while skip is usable immediately and zero-budget take choices finish cleanly", () => {
  let state = start(20);
  const before = snapshot(state);

  assert.equal(canPlayerPass(state, "player1"), false);
  assert.equal(canPlayerSkip(state, "player1"), true);
  const openingPass = denied(passInAuction(state, "player1"), "opening pass");
  assertUnchanged(state, openingPass);
  const outOfTurn = denied(passInAuction(state, "player2"), "out-of-turn opening pass");
  assertUnchanged(state, outOfTurn);
  assert.equal(snapshot(state), before);

  // The starting player may use their one skip before any bid exists; the
  // opponent can accept the free character or decline it to mark it UNSOLD.
  const skipped = ok(skipInAuction(state, "player1"), "P1 opening skip");
  assert.equal(skipped.phase, "skip-response");
  assert.equal(skipped.turn, "player2");
  assert.equal(skipped.highestBidder, null);
  assert.equal(skipped.currentBid, 0);
  assert.equal(skipped.players.player1.skipUsed, true);
  assert.equal(canPlayerAcceptFree(skipped, "player2"), true);
  assert.equal(snapshot(state), before);
  const acceptedSkip = ok(acceptInAuction(skipped, "player2"), "P2 accepts opening skip");
  assert.equal(acceptedSkip.results["char-1"].status, "player2");
  assert.equal(acceptedSkip.results["char-1"].price, 0);
  assert.equal(acceptedSkip.results["char-1"].acquisition, "free-skip");
  assert.equal(acceptedSkip.players.player2.filled, 1);
  assert.equal(acceptedSkip.players.player2.remainingBudget, 20);
  assert.equal(acceptedSkip.starter, "player2");

  let declined = start(20);
  declined = ok(skipInAuction(declined, "player1"), "P1 opening skip again");
  declined = ok(passInAuction(declined, "player2"), "P2 declines opening skip");
  assert.equal(declined.results["char-1"].status, "unsold");
  assert.equal(declined.results["char-1"].price, 0);
  assert.equal(declined.results["char-1"].acquisition, null);
  assert.equal(declined.players.player1.skipUsed, true);
  assert.equal(declined.starter, "player2");

  state = ok(bidInAuction(state, "player1"), "P1 opening bid");
  state = ok(passInAuction(state, "player2"), "P2 passes after bid");
  assert.equal(state.results["char-1"].status, "player1");
  assert.equal(state.results["char-1"].price, 1);
  assert.equal(state.starter, "player2");
  assert.equal(state.turn, "player2");
  assert.equal(canPlayerPass(state, "player2"), false);
  assert.equal(canPlayerSkip(state, "player2"), true);
  rejected(passInAuction(state, "player2"), "P2 opening pass char 2");

  state = ok(bidInAuction(state, "player2"), "P2 opening bid char 2");
  state = ok(passInAuction(state, "player1"), "P1 passes char 2");
  assert.equal(state.results["char-2"].status, "player2");
  assert.equal(state.results["char-2"].price, 1);
  assert.equal(state.starter, "player1");
  assert.equal(state.turn, "player1");

  // Once Player 1 spends their last CR, Player 2 (still holding 1 CR) chooses
  // the remaining cards. Taking the next card uses Player 2's final CR and
  // leaves both players with 0 CR, so the rest are UNSOLD.
  let broke = start(1);
  broke = ok(bidInAuction(broke, "player1"), "P1 bids last CR");
  broke = ok(passInAuction(broke, "player2"), "P2 passes");
  assert.equal(broke.results["char-1"].status, "player1");
  assert.equal(broke.players.player1.remainingBudget, 0);
  assert.equal(broke.players.player2.remainingBudget, 1);
  assert.equal(broke.phase, "zero-budget-choice");
  assert.equal(broke.starter, "player2");
  assert.equal(broke.turn, "player2");
  assert.equal(canPlayerBid(broke, "player2"), false);
  assert.equal(canPlayerTake(broke, "player2"), true);
  assert.equal(canPlayerPass(broke, "player2"), true);
  assert.equal(canPlayerSkip(broke, "player2"), false);
  assert.equal(canPlayerBid(broke, "player1"), false);
  assert.equal(canPlayerTake(broke, "player1"), false);
  broke = ok(takeInAuction(broke, "player2"), "P2 takes char 2");
  assert.equal(broke.results["char-2"].status, "player2");
  assert.equal(broke.results["char-2"].price, 1);
  assert.equal(broke.results["char-2"].acquisition, "take");
  assert.equal(broke.players.player2.remainingBudget, 0);
  assert.equal(broke.stage, "complete");
  assert.equal(broke.results["char-3"].status, "unsold");
  assert.equal(broke.results["char-3"].price, 0);
});

test("when one player has no CR, the other chooses TAKE or PASS for every remaining card", () => {
  // Budget 8 each. P2 wins char 1 for all 8 CR, leaving P1 with 8 CR and P2
  // with 0 CR — the exact scenario from the rule: P1 now chooses each card.
  let state = start(8);
  state = ok(bidInAuction(state, "player1"), "open 1 CR");
  state = ok(bidInAuction(state, "player2", BIG_BID_INCREMENT), "P2 raises to 4 CR");
  state = ok(bidInAuction(state, "player1", BIG_BID_INCREMENT), "P1 raises to 7 CR");
  state = ok(bidInAuction(state, "player2"), "P2 bids all 8 CR");
  state = ok(passInAuction(state, "player1"), "P1 passes");

  assert.equal(state.results["char-1"].status, "player2");
  assert.equal(state.results["char-1"].price, 8);
  assert.equal(state.players.player1.remainingBudget, 8);
  assert.equal(state.players.player2.remainingBudget, 0);
  assert.equal(state.players.player2.filled, 1);
  assert.equal(state.phase, "zero-budget-choice");
  assert.equal(state.turn, "player1");
  assert.equal(state.currentIndex, 1);
  assert.equal(getRequiredBid(state), null);
  assert.equal(canPlayerBid(state, "player1"), false);
  assert.equal(canPlayerSkip(state, "player1"), false);
  assert.equal(canPlayerTake(state, "player1"), true);
  assert.equal(canPlayerPass(state, "player1"), true);

  // Rejected actions leave the chooser state untouched.
  rejected(acceptInAuction(state, "player1"), "no skip offer to accept");
  rejected(takeInAuction(state, "player2"), "player with 0 CR cannot take");
  rejected(passInAuction(state, "player2"), "player with 0 CR cannot pass");
  rejected(bidInAuction(state, "player1"), "no bidding in zero-budget choice");
  rejected(skipInAuction(state, "player1"), "no skip in zero-budget choice");
  state = ok(takeInAuction(state, "player1"), "P1 takes char 2");

  // TAKE: card goes to Player 1 for the 1 CR starting bid.
  assert.equal(state.results["char-2"].status, "player1");
  assert.equal(state.results["char-2"].price, 1);
  assert.equal(state.results["char-2"].acquisition, "take");
  assert.equal(state.players.player1.remainingBudget, 7);
  assert.equal(state.players.player1.filled, 1);
  assert.equal(state.phase, "zero-budget-choice");
  assert.equal(state.turn, "player1");

  // PASS: card goes directly to Player 2 for free while their slot is open.
  state = ok(passInAuction(state, "player1"), "P1 passes char 3");
  assert.equal(state.results["char-3"].status, "player2");
  assert.equal(state.results["char-3"].price, 0);
  assert.equal(state.results["char-3"].acquisition, "gift");
  assert.equal(state.players.player2.remainingBudget, 0);
  assert.equal(state.players.player2.filled, 2);
  assert.equal(state.players.player1.remainingBudget, 7);
  assert.equal(state.phase, "zero-budget-choice");
  assert.equal(state.turn, "player1");

  // Continue choosing in card order: TAKE chars 4, 6, 8; PASS chars 5, 7, 9
  // so P1 stays at 8 CR minus 4 takes = 4 CR, while P2 fills slots 3–5 free.
  const choices: Array<["char-4" | "char-5" | "char-6" | "char-7" | "char-8" | "char-9", "take" | "pass"]> = [
    ["char-4", "take"],
    ["char-5", "pass"],
    ["char-6", "take"],
    ["char-7", "pass"],
    ["char-8", "take"],
    ["char-9", "pass"],
  ];

  for (const [id, choice] of choices) {
    assert.equal(state.phase, "zero-budget-choice");
    assert.equal(state.turn, "player1");
    if (choice === "take") {
      state = ok(takeInAuction(state, "player1"), `P1 takes ${id}`);
      assert.equal(state.results[id].status, "player1");
      assert.equal(state.results[id].price, 1);
      assert.equal(state.results[id].acquisition, "take");
    } else {
      state = ok(passInAuction(state, "player1"), `P1 passes ${id}`);
      assert.equal(state.results[id].status, "player2");
      assert.equal(state.results[id].price, 0);
      assert.equal(state.results[id].acquisition, "gift");
    }
  }

  // Player 2's slots are now full (char 1 + four gifts). Player 1's PASS on
  // the final card must mark it UNSOLD instead of overfilling Player 2.
  assert.equal(state.players.player2.filled, 5);
  assert.equal(state.players.player1.filled, 4);
  assert.equal(state.players.player1.remainingBudget, 4);
  assert.equal(state.phase, "zero-budget-choice");
  assert.equal(state.turn, "player1");
  state = ok(passInAuction(state, "player1"), "P1 passes char 10 with P2 full");
  assert.equal(state.results["char-10"].status, "unsold");
  assert.equal(state.results["char-10"].price, 0);
  assert.equal(state.results["char-10"].acquisition, null);
  assert.equal(state.players.player2.filled, 5);
  assert.equal(state.players.player1.filled, 4);
  assert.equal(state.players.player1.remainingBudget, 4);
  assert.equal(state.stage, "complete");
  assert.equal(Object.keys(state.results).length, 10);
});

test("the zero-budget chooser cannot TAKE when their own team is full, but PASS can still gift to an open opponent", () => {
  let state = start(8, roster(6));

  state = ok(bidInAuction(state, "player1"), "open 1 CR");
  state = ok(bidInAuction(state, "player2", BIG_BID_INCREMENT), "P2 raises to 4 CR");
  state = ok(bidInAuction(state, "player1", BIG_BID_INCREMENT), "P1 raises to 7 CR");
  state = ok(bidInAuction(state, "player2"), "P2 bids all 8 CR");
  state = ok(passInAuction(state, "player1"), "P1 passes");
  assert.equal(state.players.player1.remainingBudget, 8);
  assert.equal(state.players.player2.remainingBudget, 0);

  // Player 1 takes chars 2, 3 and 4, filling all three of their slots.
  for (const id of ["char-2", "char-3", "char-4"]) {
    state = ok(takeInAuction(state, "player1"), `P1 takes ${id}`);
    assert.equal(state.results[id].status, "player1");
    assert.equal(state.results[id].acquisition, "take");
  }
  assert.equal(state.players.player1.filled, 3);
  assert.equal(state.players.player1.remainingBudget, 5);
  assert.equal(state.players.player2.remainingBudget, 0);
  assert.equal(state.phase, "zero-budget-choice");
  assert.equal(state.turn, "player1");
  assert.equal(state.starter, "player1");
  assert.equal(canPlayerTake(state, "player1"), false);
  assert.equal(canPlayerPass(state, "player1"), true);
  rejected(takeInAuction(state, "player1"), "full chooser cannot take");

  // PASS still gifts the remaining cards to Player 2 while their slots are
  // open, filling the rest of Player 2's roster for free.
  state = ok(passInAuction(state, "player1"), "P1 passes char 5");
  assert.equal(state.results["char-5"].status, "player2");
  assert.equal(state.results["char-5"].acquisition, "gift");
  assert.equal(state.players.player2.filled, 2);
  assert.equal(state.phase, "zero-budget-choice");
  state = ok(passInAuction(state, "player1"), "P1 passes char 6");
  assert.equal(state.results["char-6"].status, "player2");
  assert.equal(state.results["char-6"].acquisition, "gift");
  assert.equal(state.players.player2.filled, 3);
  assert.equal(state.stage, "complete");
  assert.equal(state.players.player1.filled, 3);
  assert.equal(state.players.player2.filled, 3);
});

test("a zero-budget-choice state survives JSON persistence and resumes identically", () => {
  let state = start(8, roster(4));
  state = ok(bidInAuction(state, "player1"), "open 1 CR");
  state = ok(bidInAuction(state, "player2", BIG_BID_INCREMENT), "P2 raises to 4 CR");
  state = ok(bidInAuction(state, "player1", BIG_BID_INCREMENT), "P1 raises to 7 CR");
  state = ok(bidInAuction(state, "player2"), "P2 bids all 8 CR");
  state = ok(passInAuction(state, "player1"), "P1 passes");

  assert.equal(state.phase, "zero-budget-choice");
  const restored = JSON.parse(JSON.stringify(state)) as AuctionState;
  assert.deepEqual(restored, state);
  assert.deepEqual(getAuctionInvariantErrors(restored), []);

  let resumed = restored;
  resumed = ok(takeInAuction(resumed, "player1"), "P1 resumes with TAKE");
  assert.equal(resumed.results["char-2"].status, "player1");
  assert.equal(resumed.results["char-2"].acquisition, "take");
  resumed = ok(passInAuction(resumed, "player1"), "P1 resumes with PASS");
  assert.equal(resumed.results["char-3"].status, "player2");
  assert.equal(resumed.results["char-3"].acquisition, "gift");
  assert.equal(resumed.phase, "zero-budget-choice");
  assert.deepEqual(getAuctionInvariantErrors(resumed), []);
});

test("BID +3 opens at 3 CR and raises the current bid by 3 CR while respecting budget", () => {
  let state = start(20);
  assert.equal(getRequiredBid(state), 1);
  assert.equal(getRequiredBid(state, BIG_BID_INCREMENT), 3);

  const small = start(2);
  assert.equal(canPlayerBid(small, "player1"), true);
  assert.equal(canPlayerBid(small, "player1", BIG_BID_INCREMENT), false);
  const overBig = denied(
    bidInAuction(small, "player1", BIG_BID_INCREMENT),
    "over-budget BID +3"
  );
  assertUnchanged(small, overBig);

  state = ok(bidInAuction(state, "player1", BIG_BID_INCREMENT), "opening BID +3");
  assert.equal(state.currentBid, 3);
  assert.equal(state.highestBidder, "player1");
  assert.equal(state.turn, "player2");
  assert.equal(state.players.player1.remainingBudget, 20);
  assert.equal(getRequiredBid(state), 4);
  assert.equal(getRequiredBid(state, BIG_BID_INCREMENT), 6);
  assert.equal(canPlayerBid(state, "player2"), true);
  assert.equal(canPlayerBid(state, "player2", BIG_BID_INCREMENT), true);

  state = ok(bidInAuction(state, "player2", BIG_BID_INCREMENT), "raise BID +3");
  assert.equal(state.currentBid, 6);
  assert.equal(state.highestBidder, "player2");
  assert.equal(state.turn, "player1");
  assert.equal(getRequiredBid(state), 7);
  assert.equal(getRequiredBid(state, BIG_BID_INCREMENT), 9);

  state = ok(bidInAuction(state, "player1"), "raise BID +1");
  assert.equal(state.currentBid, 7);
  assert.equal(state.turn, "player2");

  state = ok(passInAuction(state, "player2"), "P2 passes");
  assert.equal(state.results["char-1"].status, "player1");
  assert.equal(state.results["char-1"].price, 7);
  assert.equal(state.players.player1.remainingBudget, 13);
  assert.equal(state.players.player2.remainingBudget, 20);

  // A +3 bid can claim the character using exactly the remaining budget.
  let exact = start(4);
  exact = ok(bidInAuction(exact, "player1"), "opening 1");
  exact = ok(bidInAuction(exact, "player2", BIG_BID_INCREMENT), "raise +3 to 4");
  assert.equal(exact.currentBid, 4);
  exact = ok(passInAuction(exact, "player1"));
  assert.equal(exact.results["char-1"].status, "player2");
  assert.equal(exact.results["char-1"].price, 4);
  assert.equal(exact.players.player2.remainingBudget, 0);
});

test("skip after a bid gives a free character, declines make it unsold, and each skip is single-use", () => {
  let state = start(20);

  state = ok(bidInAuction(state, "player1"), "P1 opens char 1");
  state = ok(skipInAuction(state, "player2"), "P2 skips after P1 bid");
  assert.equal(state.phase, "skip-response");
  assert.equal(state.turn, "player1");
  assert.equal(state.highestBidder, null);
  assert.equal(state.currentBid, 0);
  assert.equal(state.players.player2.skipUsed, true);
  assert.equal(state.players.player1.skipUsed, false);
  assert.equal(getRequiredBid(state), null);
  assert.equal(canPlayerBid(state, "player1"), false);
  assert.equal(canPlayerAcceptFree(state, "player1"), true);
  assert.equal(canPlayerAcceptFree(state, "player2"), false);
  assert.equal(canPlayerPass(state, "player1"), true);
  rejected(skipInAuction(state, "player2"), "out-of-turn skip");
  state = ok(acceptInAuction(state, "player1"), "P1 accepts free char 1");
  assert.equal(state.results["char-1"].status, "player1");
  assert.equal(state.results["char-1"].price, 0);
  assert.equal(state.results["char-1"].acquisition, "free-skip");
  assert.equal(state.players.player1.filled, 1);
  assert.equal(state.players.player1.remainingBudget, 20);
  assert.equal(state.players.player2.filled, 0);
  assert.equal(state.starter, "player2");
  assert.equal(state.turn, "player2");

  // P1 skips after P2 opens char 2; P2 declines so char 2 is UNSOLD.
  state = ok(bidInAuction(state, "player2"), "P2 opens char 2");
  assert.equal(canPlayerSkip(state, "player1"), true);
  state = ok(skipInAuction(state, "player1"), "P1 skips after P2 bid");
  assert.equal(state.phase, "skip-response");
  assert.equal(state.turn, "player2");
  assert.equal(state.highestBidder, null);
  assert.equal(state.currentBid, 0);
  assert.equal(state.players.player1.skipUsed, true);
  assert.equal(state.players.player2.skipUsed, true);
  assert.equal(canPlayerAcceptFree(state, "player2"), true);
  const reused = denied(skipInAuction(state, "player2"), "P2 skip already used");
  assertUnchanged(state, reused);
  state = ok(passInAuction(state, "player2"), "P2 declines P1 skip");
  assert.equal(state.results["char-2"].status, "unsold");
  assert.equal(state.results["char-2"].price, 0);
  assert.equal(state.results["char-2"].acquisition, null);
  assert.equal(state.players.player1.filled, 1);
  assert.equal(state.players.player2.filled, 0);
  assert.equal(state.starter, "player1");
  assert.equal(state.turn, "player1");
  assert.equal(canPlayerSkip(state, "player1"), false);
  state = ok(bidInAuction(state, "player1"), "P1 opens char 3");
  state = ok(passInAuction(state, "player2"), "P2 passes char 3");
  assert.equal(state.results["char-3"].status, "player1");
  assert.equal(state.results["char-3"].price, 1);
  assert.equal(state.players.player1.filled, 2);
  assert.equal(state.players.player1.remainingBudget, 19);

  // Both players skipping the same character also marks it UNSOLD.
  let bothSkip = start(20);
  bothSkip = ok(bidInAuction(bothSkip, "player1"), "P1 opens char 1");
  bothSkip = ok(skipInAuction(bothSkip, "player2"), "P2 skip");
  assert.equal(canPlayerSkip(bothSkip, "player1"), true);
  bothSkip = ok(skipInAuction(bothSkip, "player1"), "P1 skip in response");
  assert.equal(bothSkip.results["char-1"].status, "unsold");
  assert.equal(bothSkip.results["char-1"].price, 0);
  assert.equal(bothSkip.players.player1.skipUsed, true);
  assert.equal(bothSkip.players.player2.skipUsed, true);
  assert.equal(bothSkip.starter, "player2");

  // P1 skips after P2 raises, and P2 accepts the free character.
  let p1Skip = start(20);
  p1Skip = ok(bidInAuction(p1Skip, "player1"), "P1 opens 1 CR");
  p1Skip = ok(bidInAuction(p1Skip, "player2"), "P2 raises to 2 CR");
  p1Skip = ok(skipInAuction(p1Skip, "player1"), "P1 skips");
  assert.equal(p1Skip.phase, "skip-response");
  assert.equal(p1Skip.turn, "player2");
  assert.equal(p1Skip.highestBidder, null);
  assert.equal(p1Skip.currentBid, 0);
  assert.equal(p1Skip.players.player1.skipUsed, true);
  p1Skip = ok(acceptInAuction(p1Skip, "player2"), "P2 accepts free");
  assert.equal(p1Skip.results["char-1"].status, "player2");
  assert.equal(p1Skip.results["char-1"].price, 0);
  assert.equal(p1Skip.results["char-1"].acquisition, "free-skip");
  assert.equal(p1Skip.players.player2.filled, 1);
  assert.equal(p1Skip.players.player2.remainingBudget, 20);
  assert.equal(p1Skip.players.player1.filled, 0);
  assert.equal(p1Skip.players.player1.remainingBudget, 20);
});

test("when Player 1 fills all slots, remaining characters auto-assign to Player 2 at the 1 CR starting bid", () => {
  let state = start(20);

  for (let index = 0; index < 5; index += 1) {
    if (index % 2 === 0) {
      state = ok(bidInAuction(state, "player1"), `P1 opens char ${index + 1}`);
      state = ok(passInAuction(state, "player2"), `P2 passes char ${index + 1}`);
    } else {
      state = ok(bidInAuction(state, "player2"), `P2 opens char ${index + 1}`);
      state = ok(bidInAuction(state, "player1"), `P1 raises char ${index + 1}`);
      state = ok(passInAuction(state, "player2"), `P2 passes char ${index + 1}`);
    }
    const result = state.results[`char-${index + 1}`];
    assert.equal(result.status, "player1");
    assert.equal(result.price, index % 2 === 0 ? 1 : 2);
  }

  assert.equal(state.stage, "complete");
  assert.equal(state.currentIndex, 10);
  assert.equal(state.players.player1.filled, 5);
  assert.equal(state.players.player1.remainingBudget, 13);
  assert.equal(state.players.player2.filled, 5);
  assert.equal(state.players.player2.remainingBudget, 15);

  for (let index = 5; index < 10; index += 1) {
    const result = state.results[`char-${index + 1}`];
    assert.equal(result.status, "player2");
    assert.equal(result.acquisition, "auto");
    assert.equal(result.price, AUTO_ASSIGN_COST);
  }

  const before = snapshot(state);
  rejected(bidInAuction(state, "player1"), "completed bid");
  rejected(passInAuction(state, "player2"), "completed pass");
  rejected(skipInAuction(state, "player1"), "completed skip");
  rejected(acceptInAuction(state, "player2"), "completed accept");
  assert.equal(snapshot(state), before);
  assert.equal(Object.keys(state.results).length, 10);
});

test("when Player 2 fills all slots, remaining characters auto-assign to Player 1", () => {
  let state = start(20);

  for (let index = 0; index < 5; index += 1) {
    if (index % 2 === 0) {
      state = ok(bidInAuction(state, "player1"), `P1 opens char ${index + 1}`);
      state = ok(bidInAuction(state, "player2"), `P2 raises char ${index + 1}`);
      state = ok(passInAuction(state, "player1"), `P1 passes char ${index + 1}`);
    } else {
      state = ok(bidInAuction(state, "player2"), `P2 opens char ${index + 1}`);
      state = ok(passInAuction(state, "player1"), `P1 passes char ${index + 1}`);
    }
    assert.equal(state.results[`char-${index + 1}`].status, "player2");
    assert.equal(state.results[`char-${index + 1}`].price, index % 2 === 0 ? 2 : 1);
  }

  assert.equal(state.stage, "complete");
  assert.equal(state.players.player2.filled, 5);
  assert.equal(state.players.player2.remainingBudget, 12);
  assert.equal(state.players.player1.filled, 5);
  assert.equal(state.players.player1.remainingBudget, 15);

  for (let index = 5; index < 10; index += 1) {
    const result = state.results[`char-${index + 1}`];
    assert.equal(result.status, "player1");
    assert.equal(result.acquisition, "auto");
    assert.equal(result.price, AUTO_ASSIGN_COST);
  }
});

test("auto-assignment respects the other player's slots and budget, including partial budget", () => {
  // Budget 5 each. Player 2 fills all five slots on character 7 with exactly
  // 5 CR spent (including one free skip accept), leaving Player 1 with 2
  // filled slots and 3 CR. The last three characters are chosen by Player 1
  // under the zero-budget rule and taken for 1 CR each.
  let state = start(5);

  state = ok(bidInAuction(state, "player1")); // char 1: P1 wins 1 CR
  state = ok(passInAuction(state, "player2"));
  assert.equal(state.results["char-1"].status, "player1");

  state = ok(bidInAuction(state, "player2")); // char 2: P2 wins 1 CR
  state = ok(passInAuction(state, "player1"));
  assert.equal(state.results["char-2"].status, "player2");
  assert.equal(state.results["char-2"].price, 1);

  state = ok(bidInAuction(state, "player1")); // char 3: P1 wins 1 CR
  state = ok(passInAuction(state, "player2"));
  assert.equal(state.results["char-3"].status, "player1");

  state = ok(bidInAuction(state, "player2")); // char 4: P2 wins 1 CR
  state = ok(passInAuction(state, "player1"));
  assert.equal(state.results["char-4"].status, "player2");
  assert.equal(state.results["char-4"].price, 1);

  state = ok(bidInAuction(state, "player1")); // char 5: P2 free via P1 skip
  state = ok(bidInAuction(state, "player2"));
  state = ok(skipInAuction(state, "player1"));
  state = ok(acceptInAuction(state, "player2"));
  assert.equal(state.results["char-5"].status, "player2");
  assert.equal(state.results["char-5"].price, 0);
  assert.equal(state.results["char-5"].acquisition, "free-skip");

  state = ok(bidInAuction(state, "player2")); // char 6: P2 wins 1 CR
  state = ok(passInAuction(state, "player1"));
  assert.equal(state.results["char-6"].status, "player2");
  assert.equal(state.results["char-6"].price, 1);
  assert.equal(state.players.player2.filled, 4);
  assert.equal(state.players.player2.remainingBudget, 2);

  state = ok(bidInAuction(state, "player1")); // char 7: P2 wins 2 CR, fills 5th slot
  state = ok(bidInAuction(state, "player2"));
  state = ok(passInAuction(state, "player1"));
  assert.equal(state.results["char-7"].status, "player2");
  assert.equal(state.results["char-7"].price, 2);
  assert.equal(state.players.player2.filled, 5);
  assert.equal(state.players.player2.remainingBudget, 0);
  assert.equal(state.players.player1.filled, 2);
  assert.equal(state.players.player1.remainingBudget, 3);

  // P2 has filled all slots and has 0 CR; P1 still has 3 CR and chooses the
  // last three cards, taking each for 1 CR.
  assert.equal(state.phase, "zero-budget-choice");
  assert.equal(state.turn, "player1");
  for (const id of ["char-8", "char-9", "char-10"]) {
    assert.equal(state.stage, "bidding");
    assert.equal(state.phase, "zero-budget-choice");
    assert.equal(state.turn, "player1");
    state = ok(takeInAuction(state, "player1"), `P1 takes ${id}`);
    assert.equal(state.results[id].status, "player1");
    assert.equal(state.results[id].acquisition, "take");
    assert.equal(state.results[id].price, 1);
  }

  assert.equal(state.stage, "complete");
  assert.equal(state.players.player1.filled, 5);
  assert.equal(state.players.player1.remainingBudget, 0);
  assert.equal(state.players.player2.filled, 5);
  assert.equal(state.players.player2.remainingBudget, 0);

  // Budget 9 each. Player 2 wins char 1 for 8 CR (1 CR left), then Player 1
  // fills all five slots by char 6 with 1 CR left. Of the four remaining
  // characters, only one can be auto-assigned to Player 2 for 1 CR; the other
  // three are explicitly UNSOLD.
  let partial = start(9);
  partial = ok(bidInAuction(partial, "player1")); // 1
  partial = ok(bidInAuction(partial, "player2")); // 2
  partial = ok(bidInAuction(partial, "player1")); // 3
  partial = ok(bidInAuction(partial, "player2")); // 4
  partial = ok(bidInAuction(partial, "player1")); // 5
  partial = ok(bidInAuction(partial, "player2")); // 6
  partial = ok(bidInAuction(partial, "player1")); // 7
  partial = ok(bidInAuction(partial, "player2")); // 8
  partial = ok(passInAuction(partial, "player1"));
  assert.equal(partial.results["char-1"].status, "player2");
  assert.equal(partial.results["char-1"].price, 8);
  assert.equal(partial.players.player2.remainingBudget, 1);

  partial = ok(bidInAuction(partial, "player2")); // char 2 opener (1 CR left)
  partial = ok(bidInAuction(partial, "player1")); // P1 raises to 2 CR
  partial = ok(passInAuction(partial, "player2"));
  assert.equal(partial.results["char-2"].status, "player1");
  assert.equal(partial.results["char-2"].price, 2);

  partial = ok(bidInAuction(partial, "player1")); // char 3
  partial = ok(passInAuction(partial, "player2"));
  assert.equal(partial.results["char-3"].status, "player1");

  partial = ok(bidInAuction(partial, "player2")); // char 4 opener
  partial = ok(bidInAuction(partial, "player1")); // P1 raises to 2 CR
  partial = ok(passInAuction(partial, "player2"));
  assert.equal(partial.results["char-4"].status, "player1");

  partial = ok(bidInAuction(partial, "player1")); // char 5
  partial = ok(passInAuction(partial, "player2"));
  assert.equal(partial.results["char-5"].status, "player1");

  partial = ok(bidInAuction(partial, "player2")); // char 6 opener
  partial = ok(bidInAuction(partial, "player1")); // P1 raises to 2 CR, fills 5th slot
  partial = ok(passInAuction(partial, "player2"));

  assert.equal(partial.stage, "complete");
  assert.equal(partial.players.player1.filled, 5);
  assert.equal(partial.players.player1.remainingBudget, 1);
  assert.equal(partial.players.player2.filled, 2);
  assert.equal(partial.players.player2.remainingBudget, 0);
  assert.equal(partial.results["char-7"].status, "player2");
  assert.equal(partial.results["char-7"].acquisition, "auto");
  assert.equal(partial.results["char-7"].price, 1);
  for (const id of ["char-8", "char-9", "char-10"]) {
    assert.equal(partial.results[id].status, "unsold");
    assert.equal(partial.results[id].price, 0);
  }
  assert.equal(partial.players.player2.filled <= partial.players.player2.slots, true);
});

test("unsold characters reduce remaining auto-assignments and never enter a team", () => {
  let state = start(20);

  // Character 1 is UNSOLD: P1 opens, P2 skips, P1 declines the free offer.
  state = ok(bidInAuction(state, "player1"), "P1 opens char 1");
  state = ok(skipInAuction(state, "player2"), "P2 skips char 1");
  state = ok(passInAuction(state, "player1"), "P1 declines skip");
  assert.equal(state.results["char-1"].status, "unsold");
  assert.equal(state.players.player2.skipUsed, true);

  // P1 wins characters 2-6, filling all five slots on character 6.
  for (let index = 1; index <= 5; index += 1) {
    if (index % 2 === 0) {
      state = ok(bidInAuction(state, "player1"), `P1 opens char ${index + 1}`);
      state = ok(passInAuction(state, "player2"), `P2 passes char ${index + 1}`);
    } else {
      state = ok(bidInAuction(state, "player2"), `P2 opens char ${index + 1}`);
      state = ok(bidInAuction(state, "player1"), `P1 raises char ${index + 1}`);
      state = ok(passInAuction(state, "player2"), `P2 passes char ${index + 1}`);
    }
    const result = state.results[`char-${index + 1}`];
    assert.equal(result.status, "player1");
    assert.equal(result.price, index % 2 === 0 ? 1 : 2);
  }

  assert.equal(state.stage, "complete");
  assert.equal(state.players.player1.filled, 5);
  assert.equal(state.players.player1.remainingBudget, 12);
  assert.equal(state.players.player2.filled, 4);
  assert.equal(state.players.player2.remainingBudget, 16);

  for (let index = 6; index < 10; index += 1) {
    const result = state.results[`char-${index + 1}`];
    assert.equal(result.status, "player2");
    assert.equal(result.acquisition, "auto");
    assert.equal(result.price, 1);
  }

  const team1 = Object.values(state.results).filter(
    (result) => result.status === "player1"
  );
  const team2 = Object.values(state.results).filter(
    (result) => result.status === "player2"
  );
  const unsold = Object.values(state.results).filter(
    (result) => result.status === "unsold"
  );
  assert.equal(team1.length, 5);
  assert.equal(team2.length, 4);
  assert.equal(unsold.length, 1);
  assert.equal(unsold[0].characterId, "char-1");
  assert.equal(team1.some((entry) => entry.characterId === "char-1"), false);
  assert.equal(team2.some((entry) => entry.characterId === "char-1"), false);
});

test("starters alternate every character and the opening player must bid before passing", () => {
  let state = start(20);
  const starters: string[] = [];

  for (let index = 0; index < 9; index += 1) {
    const expectedStarter = index % 2 === 0 ? "player1" : "player2";
    assert.equal(state.stage, "bidding");
    assert.equal(state.starter, expectedStarter);
    assert.equal(state.turn, expectedStarter);
    assert.equal(canPlayerPass(state, expectedStarter), false);
    assert.equal(canPlayerSkip(state, expectedStarter), true);
    rejected(passInAuction(state, expectedStarter), `opening pass char ${index + 1}`);
    starters.push(state.starter);

    state = ok(bidInAuction(state, expectedStarter), `opening bid char ${index + 1}`);
    assert.equal(state.currentBid, 1);
    assert.equal(state.highestBidder, expectedStarter);
    state = ok(passInAuction(state, state.turn), `pass char ${index + 1}`);
    const result = state.results[`char-${index + 1}`];
    assert.equal(result.status, expectedStarter);
    assert.equal(result.price, 1);
  }

  assert.deepEqual(starters, [
    "player1",
    "player2",
    "player1",
    "player2",
    "player1",
    "player2",
    "player1",
    "player2",
    "player1",
  ]);
  // Player 1 filled all five slots on char 9; char 10 auto-assigns to Player 2.
  assert.equal(state.stage, "complete");
  assert.equal(state.currentIndex, 10);
  assert.equal(state.results["char-10"].status, "player2");
  assert.equal(state.results["char-10"].acquisition, "auto");
  assert.equal(state.results["char-10"].price, 1);
  assert.equal(state.players.player1.filled, 5);
  assert.equal(state.players.player1.remainingBudget, 15);
  assert.equal(state.players.player2.filled, 5);
  assert.equal(state.players.player2.remainingBudget, 15);
  assert.equal(Object.keys(state.results).length, 10);

  const finalSnapshot = snapshot(state);
  rejected(bidInAuction(state, "player1"), "final bid");
  rejected(passInAuction(state, "player1"), "final pass");
  rejected(skipInAuction(state, "player1"), "final skip");
  rejected(acceptInAuction(state, "player1"), "final accept");
  assert.equal(snapshot(state), finalSnapshot);
});

test("a mid-auction state survives JSON persistence and resumes identically", () => {
  let state = start(20);
  state = ok(bidInAuction(state, "player1"), "P1 opens char 1");
  state = ok(skipInAuction(state, "player2"), "P2 skip -> free offer");

  const restored = JSON.parse(JSON.stringify(state)) as AuctionState;
  assert.deepEqual(restored, state);
  assert.deepEqual(getAuctionInvariantErrors(restored), []);
  assert.equal(restored.players.player2.skipUsed, true);
  assert.equal(restored.phase, "skip-response");

  let resumed = restored;
  resumed = ok(acceptInAuction(resumed, "player1"), "P1 accepts after restore");
  assert.equal(resumed.results["char-1"].status, "player1");
  assert.equal(resumed.results["char-1"].price, 0);
  assert.equal(resumed.results["char-1"].acquisition, "free-skip");
  assert.equal(resumed.players.player1.remainingBudget, 20);
  assert.equal(resumed.starter, "player2");

  while (resumed.stage === "bidding") {
    const opener = resumed.turn;
    assert.equal(opener, resumed.starter);
    assert.equal(canPlayerPass(resumed, opener), false);
    resumed = ok(bidInAuction(resumed, opener), "resumed opening bid");
    if (resumed.stage === "bidding") {
      resumed = ok(passInAuction(resumed, resumed.turn), "resumed pass");
    }
  }

  assert.equal(resumed.stage, "complete");
  assert.equal(resumed.results["char-1"].status, "player1");
  assert.equal(resumed.players.player1.filled, 5);
  assert.equal(resumed.players.player1.remainingBudget, 16);
  assert.equal(resumed.players.player2.filled, 5);
  assert.equal(resumed.players.player2.remainingBudget, 15);
  assert.equal(resumed.players.player2.skipUsed, true);
  assert.equal(Object.keys(resumed.results).length, 10);
  assert.deepEqual(getAuctionInvariantErrors(resumed), []);
});

console.log(`\nALL ${passed} AUCTION TESTS PASSED`);
