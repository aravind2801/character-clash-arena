import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useGame } from "../store";
import type { AuctionActionOutcome } from "../store/gameStore";
import { Navbar } from "../components/Navbar";
import type { Character } from "../store/gameStore";
import {
  BID_INCREMENT,
  BIG_BID_INCREMENT,
  STARTING_BID,
  canPlayerAcceptFree,
  canPlayerBid,
  canPlayerPass,
  canPlayerSkip,
  getAuctionPlayerName,
  getCurrentCharacterId,
  getRequiredBid,
  otherPlayer,
  type AuctionPlayer,
  type AuctionResult,
  type AuctionState,
  type BidIncrement,
} from "../auction/auctionEngine";

const ACTION_DEBOUNCE_MS = 300;

interface PlayerPanelProps {
  player: AuctionPlayer;
  auction: AuctionState;
  onBid: (increment: BidIncrement) => void;
  onPass: () => void;
  onSkip: () => void;
  onAccept: () => void;
}

function getPlayerActionHint(
  auction: AuctionState,
  player: AuctionPlayer
): string {
  if (auction.stage !== "bidding") return "";

  if (auction.turn !== player) {
    return `Waiting for ${getAuctionPlayerName(auction.turn)}.`;
  }

  if (auction.phase === "skip-response") {
    return "Accept this character for 0 CR, or pass to leave it unsold.";
  }

  const entry = auction.players[player];

  if (entry.filled >= entry.slots) {
    return "Team slots are full.";
  }

  const requiredBid = getRequiredBid(auction, BID_INCREMENT);
  const requiredBigBid = getRequiredBid(auction, BIG_BID_INCREMENT);

  if (requiredBid !== null && requiredBid > entry.remainingBudget) {
    return `Not enough budget — ${requiredBid} CR is needed to bid.`;
  }

  if (auction.phase === "pass-response") {
    return `Opponent passed. BID +1 takes this character for ${requiredBid} CR; BID +3 takes it for ${requiredBigBid} CR.`;
  }

  if (auction.highestBidder) {
    return `Next bid: ${requiredBid} CR with BID +1, or ${requiredBigBid} CR with BID +3.`;
  }

  return `Opening bid required: BID +1 for ${requiredBid} CR, or BID +3 for ${requiredBigBid} CR. Skip is available now; pass unlocks after the first bid.`;
}

function PlayerPanel({
  player,
  auction,
  onBid,
  onPass,
  onSkip,
  onAccept,
}: PlayerPanelProps) {
  const entry = auction.players[player];
  const isActive = auction.turn === player;
  const isSkipOffer = auction.phase === "skip-response";
  const number = player === "player1" ? "1" : "2";
  const teamNumber = player === "player1" ? "1" : "2";
  const toneClass = player === "player2" ? " arena-btn--violet" : "";

  const turnLabel = !isActive
    ? "WAITING"
    : auction.phase === "open"
      ? "YOUR TURN"
      : "RESPOND";

  return (
    <section
      className={`arena-panel auction-player auction-player--${
        player === "player1" ? "one" : "two"
      }${isActive ? " is-active" : ""}`}
      aria-label={`Player ${number} controls`}
    >
      <header className="auction-player__heading">
        <div>
          <h2 className="auction-player__name">PLAYER {number}</h2>
          <p className="auction-player__side">TEAM {teamNumber}</p>
        </div>
        <span className={`auction-player__turn${isActive ? " is-active" : ""}`}>
          {turnLabel}
        </span>
      </header>

      <dl className="auction-stats">
        <div className="auction-stat">
          <dt>Remaining budget</dt>
          <dd>
            {entry.remainingBudget} / {entry.budget} CR
          </dd>
        </div>
        <div className="auction-stat">
          <dt>Filled team slots</dt>
          <dd>
            {entry.filled} / {entry.slots}
          </dd>
        </div>
        <div className="auction-stat">
          <dt>Skip</dt>
          <dd className={entry.skipUsed ? "is-used" : undefined}>
            {entry.skipUsed ? "USED" : "1 LEFT"}
          </dd>
        </div>
      </dl>

      <div className="auction-actions">
        {isSkipOffer ? (
          <button
            type="button"
            className={`arena-btn auction-action${toneClass}`}
            onClick={onAccept}
            disabled={!canPlayerAcceptFree(auction, player)}
          >
            ACCEPT · FREE
          </button>
        ) : (
          <div className="auction-bid-row">
            <button
              type="button"
              className={`arena-btn auction-action${toneClass}`}
              onClick={() => onBid(BID_INCREMENT)}
              disabled={!canPlayerBid(auction, player, BID_INCREMENT)}
            >
              BID +{BID_INCREMENT}
            </button>

            <button
              type="button"
              className="arena-btn arena-btn--ghost auction-action auction-action--raise"
              onClick={() => onBid(BIG_BID_INCREMENT)}
              disabled={!canPlayerBid(auction, player, BIG_BID_INCREMENT)}
            >
              BID +{BIG_BID_INCREMENT}
            </button>
          </div>
        )}

        <button
          type="button"
          className="arena-btn arena-btn--ghost auction-action"
          onClick={onPass}
          disabled={!canPlayerPass(auction, player)}
        >
          PASS
        </button>

        <button
          type="button"
          className="arena-btn arena-btn--ghost auction-action"
          onClick={onSkip}
          disabled={!canPlayerSkip(auction, player)}
        >
          SKIP
        </button>

        <p className="auction-action-note">
          {getPlayerActionHint(auction, player)}
        </p>
      </div>
    </section>
  );
}

function getAuctionPrompt(auction: AuctionState): string {
  const turnName = getAuctionPlayerName(auction.turn);
  const opponentName = getAuctionPlayerName(otherPlayer(auction.turn));

  if (auction.phase === "pass-response") {
    return `${opponentName} passed. ${turnName} may take this character for ${getRequiredBid(
      auction,
      BID_INCREMENT
    )} CR with BID +1 or ${getRequiredBid(
      auction,
      BIG_BID_INCREMENT
    )} CR with BID +3, or PASS to leave it unsold.`;
  }

  if (auction.phase === "skip-response") {
    return `${opponentName} skipped. ${turnName} may accept this character for free or decline it — declining makes it UNSOLD.`;
  }

  if (auction.highestBidder) {
    const bidder = getAuctionPlayerName(auction.highestBidder);
    return `${turnName}'s turn. ${bidder} leads at ${auction.currentBid} CR. Bid ${getRequiredBid(
      auction,
      BID_INCREMENT
    )} CR with BID +1 or ${getRequiredBid(
      auction,
      BIG_BID_INCREMENT
    )} CR with BID +3, pass, or use a skip.`;
  }

  if (auction.players[auction.turn].remainingBudget < STARTING_BID) {
    return `${turnName} has no CR for the opening bid. Pass or use a skip to continue.`;
  }

  return `${turnName} must place the opening bid: ${getRequiredBid(
    auction,
    BID_INCREMENT
  )} CR with BID +1 or ${getRequiredBid(
    auction,
    BIG_BID_INCREMENT
  )} CR with BID +3. Skip is available now; pass unlocks after the first bid.`;
}

function getBidCaption(auction: AuctionState): string {
  if (auction.phase === "skip-response") {
    return "SKIP OFFER · ACCEPT FOR 0 CR";
  }

  if (auction.highestBidder) {
    return `HIGHEST: ${getAuctionPlayerName(auction.highestBidder).toUpperCase()}`;
  }

  if (auction.phase === "pass-response") {
    return `STARTING BID · OFFERED TO ${getAuctionPlayerName(auction.turn).toUpperCase()}`;
  }

  return "STARTING BID";
}

function getPriceLabel(result: AuctionResult): string {
  if (result.acquisition === "auto") {
    return `AUTO · ${result.price} CR`;
  }

  if (result.acquisition === "free-skip") {
    return "SKIP · FREE";
  }

  return `BID · ${result.price} CR`;
}

function getAssignedEntries(
  characters: Character[],
  auction: AuctionState,
  player: AuctionPlayer
): Array<{ character: Character; result: AuctionResult }> {
  const entries: Array<{ character: Character; result: AuctionResult }> = [];

  for (const character of characters) {
    const result = auction.results[character.id];
    if (result?.status === player) {
      entries.push({ character, result });
    }
  }

  return entries;
}

export const Auction = () => {
  const {
    topic,
    characters,
    auction,
    status,
    setStatus,
    placeAuctionBid,
    passAuctionCharacter,
    useAuctionSkip,
    acceptAuctionOffer,
    newGame,
  } = useGame();
  const navigate = useNavigate();
  const [actionError, setActionError] = useState<string | null>(null);
  const lastActionAt = useRef(0);

  useEffect(() => {
    if (
      characters.length > 0 &&
      auction.stage !== "setup" &&
      status !== "auction"
    ) {
      setStatus("auction");
    }
  }, [characters.length, auction.stage, status, setStatus]);

  const runAction = (action: () => AuctionActionOutcome) => {
    // A single click can finalize a character and advance to the next one.
    // Without a short debounce, a double-click could land on the new
    // character's control and perform an unintended second action.
    const now = Date.now();
    if (now - lastActionAt.current < ACTION_DEBOUNCE_MS) {
      return;
    }

    const result = action();

    if (result.ok) {
      lastActionAt.current = now;
    }

    setActionError(
      result.ok ? null : result.error ?? "That auction action could not be completed."
    );
  };

  const handleNewGame = () => {
    newGame();
    navigate("/");
  };

  if (characters.length === 0 || auction.stage === "setup") {
    return (
      <div className="arena-page">
        <Navbar />
        <main className="arena-shell">
          <div className="arena-panel empty-state">
            <h1 className="arena-title">
              {characters.length === 0 ? "NO LINEUP YET" : "AUCTION NOT READY"}
            </h1>
            <p className="arena-subtitle">
              Choose a universe, roster size, and budget on the Selection page,
              then start the game to begin the auction.
            </p>
            <Link className="arena-btn" to="/">
              BACK TO SELECTION
            </Link>
          </div>
        </main>
      </div>
    );
  }

  if (auction.stage === "complete") {
    const player1Entries = getAssignedEntries(characters, auction, "player1");
    const player2Entries = getAssignedEntries(characters, auction, "player2");
    const unsoldCharacters = characters.filter(
      (character) => auction.results[character.id]?.status === "unsold"
    );
    const canBattle =
      player1Entries.length > 0 && player2Entries.length > 0;

    const handleContinueToBattle = () => {
      if (!canBattle) return;
      setStatus("battle");
      navigate("/battle");
    };

    const renderTeamPanel = (
      player: AuctionPlayer,
      entries: Array<{ character: Character; result: AuctionResult }>
    ) => {
      const playerNumber = player === "player1" ? "1" : "2";
      const playerState = auction.players[player];

      return (
        <div
          className={`arena-panel team-panel team-panel--${
            player === "player1" ? "one" : "two"
          }`}
        >
          <header className="team-panel__header">
            <h2 className="arena-panel__title">
              PLAYER {playerNumber} — {entries.length} / {playerState.slots}{" "}
              SLOTS
            </h2>
            <span>
              {playerState.remainingBudget} / {playerState.budget} CR LEFT
            </span>
          </header>

          {entries.length > 0 ? (
            <ul className="team-list">
              {entries.map(({ character, result }) => (
                <li key={character.id}>
                  <span>{character.name}</span>
                  <span className="auction-summary__price">
                    {getPriceLabel(result)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="arena-hint">No characters assigned to this player.</p>
          )}
        </div>
      );
    };

    return (
      <div className="arena-page">
        <Navbar />

        <main className="arena-shell">
          <header className="arena-hero">
            <h1 className="arena-title">{topic}</h1>
          </header>

          <section className="auction-summary">
            <div className="teams-row">
              {renderTeamPanel("player1", player1Entries)}
              {renderTeamPanel("player2", player2Entries)}
            </div>

            <div className="arena-panel auction-unsold">
              <header className="team-panel__header">
                <h2 className="arena-panel__title">
                  UNSOLD — {unsoldCharacters.length} CHARACTER
                  {unsoldCharacters.length === 1 ? "" : "S"}
                </h2>
                <span>Excluded from both teams</span>
              </header>

              {unsoldCharacters.length > 0 ? (
                <ul className="auction-unsold__list">
                  {unsoldCharacters.map((character) => (
                    <li className="auction-unsold__item" key={character.id}>
                      {character.name}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="arena-hint">No character went unsold.</p>
              )}
            </div>

            <div className="auction-summary__footer">
              <button
                className="arena-btn arena-btn--violet"
                type="button"
                onClick={handleContinueToBattle}
                disabled={!canBattle}
              >
                CONTINUE TO BATTLE
              </button>

              {!canBattle && (
                <p className="arena-hint">
                  Both players need at least one assigned character before the
                  battle can begin.
                </p>
              )}
            </div>
          </section>
        </main>
      </div>
    );
  }

  const currentCharacterId = getCurrentCharacterId(auction);
  const currentCharacter = characters.find(
    (character) => character.id === currentCharacterId
  );

  if (!currentCharacter) {
    return (
      <div className="arena-page">
        <Navbar />

        <main className="arena-shell">
          <div className="arena-panel empty-state">
            <h1 className="arena-title">AUCTION STATE UNAVAILABLE</h1>
            <p className="arena-subtitle">
              The saved auction could not find the current character. Start a
              new game to begin a fresh auction.
            </p>
            <button
              className="arena-btn"
              type="button"
              onClick={handleNewGame}
            >
              NEW GAME
            </button>
          </div>
        </main>
      </div>
    );
  }

  const displayBid =
    auction.phase === "skip-response"
      ? 0
      : auction.highestBidder
        ? auction.currentBid
        : STARTING_BID;

  return (
    <div className="arena-page">
      <Navbar />

      <main className="arena-shell">
        <header className="arena-hero">
          <h1 className="arena-title">{topic}</h1>
        </header>

        <section className="auction-stage" aria-label="Character auction">
          <PlayerPanel
            player="player1"
            auction={auction}
            onBid={(increment) =>
              runAction(() => placeAuctionBid("player1", increment))
            }
            onPass={() => runAction(() => passAuctionCharacter("player1"))}
            onSkip={() => runAction(() => useAuctionSkip("player1"))}
            onAccept={() => runAction(() => acceptAuctionOffer("player1"))}
          />

          <section
            className="arena-panel auction-center"
            aria-label="Character up for auction"
          >
            <div className="auction-center__progress">
              <span>CHARACTER</span>
              <strong>
                {auction.currentIndex + 1} / {auction.order.length}
              </strong>
            </div>

            <div className="auction-character__media">
              <img
                src={currentCharacter.imageUrl}
                alt={currentCharacter.name}
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = "/placeholder-character.svg";
                }}
              />
            </div>

            <h2 className="auction-character__name">
              {currentCharacter.name}
            </h2>

            <div className="auction-center__bid">
              <span>CURRENT BID</span>
              <strong>{displayBid === 0 ? "FREE" : `${displayBid} CR`}</strong>
              <small>{getBidCaption(auction)}</small>
            </div>

            <p className="auction-center__status" aria-live="polite">
              {getAuctionPrompt(auction)}
            </p>
          </section>

          <PlayerPanel
            player="player2"
            auction={auction}
            onBid={(increment) =>
              runAction(() => placeAuctionBid("player2", increment))
            }
            onPass={() => runAction(() => passAuctionCharacter("player2"))}
            onSkip={() => runAction(() => useAuctionSkip("player2"))}
            onAccept={() => runAction(() => acceptAuctionOffer("player2"))}
          />
        </section>

        {actionError && (
          <p className="arena-error" role="alert">
            {actionError}
          </p>
        )}
      </main>
    </div>
  );
};
