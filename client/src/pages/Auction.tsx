import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from "react";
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
  canPlayerTake,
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
const CARD_FLIGHT_DURATION_MS = 950;

interface TeamEntry {
  character: Character;
  result: AuctionResult;
}

interface Flight {
  id: string;
  character: Character;
  player: AuctionPlayer;
  from: { left: number; top: number; width: number; height: number };
  delay: number;
}

interface TeamRosterProps {
  player: AuctionPlayer;
  entries: TeamEntry[];
  arrivingIds?: Record<string, true>;
  showPrice?: boolean;
}

function handleImageError(event: SyntheticEvent<HTMLImageElement>): void {
  event.currentTarget.onerror = null;
  event.currentTarget.src = "/placeholder-character.svg";
}

/**
 * Visual team roster: only owned characters appear as mini cards (image +
 * name) in the buyer's panel. Cards currently flying in from the auction
 * stage stay hidden until the flight lands.
 */
function TeamRoster({
  player,
  entries,
  arrivingIds,
  showPrice = false,
}: TeamRosterProps) {
  return (
    <div
      className={`team-roster team-roster--${
        player === "player1" ? "one" : "two"
      }`}
    >
      {entries.map(({ character, result }) => {
        const isArriving = Boolean(arrivingIds?.[character.id]);

        return (
          <div
            className={`team-slot team-slot--filled${
              isArriving ? " is-arriving" : ""
            }`}
            key={character.id}
          >
            <div className="team-slot__media" data-award-media={character.id}>
              <img
                src={character.imageUrl}
                alt={character.name}
                onError={handleImageError}
              />
            </div>
            <span className="team-slot__name" title={character.name}>
              {character.name}
            </span>
            {showPrice && (
              <span className="team-slot__price">{getPriceLabel(result)}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function findAwardMedia(characterId: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>("[data-award-media]");

  for (const node of nodes) {
    if (node.dataset.awardMedia === characterId) {
      return node;
    }
  }

  return null;
}

interface FlyingCardProps {
  flight: Flight;
  onDone: (flightId: string, characterId: string) => void;
}

function FlyingCard({ flight, onDone }: FlyingCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = cardRef.current;
    if (!element) return;

    let animation: Animation | null = null;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;

      if (
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ) {
        onDone(flight.id, flight.character.id);
        return;
      }

      const target = findAwardMedia(flight.character.id);
      const targetRect = target?.getBoundingClientRect();

      if (!targetRect || targetRect.width <= 0 || targetRect.height <= 0) {
        onDone(flight.id, flight.character.id);
        return;
      }

      const { from } = flight;
      const dx = targetRect.left - from.left;
      const dy = targetRect.top - from.top;
      const scaleX = targetRect.width / Math.max(1, from.width);
      const scaleY = targetRect.height / Math.max(1, from.height);
      const midX = dx * 0.5;
      const midY = dy * 0.5 - 24;
      const midScaleX = (1 + scaleX) / 2;
      const midScaleY = (1 + scaleY) / 2;

      animation = element.animate(
        [
          {
            transform: "translate3d(0px, 0px, 0) scale(1, 1)",
            offset: 0,
          },
          {
            transform: `translate3d(${midX}px, ${midY}px, 0) scale(${midScaleX}, ${midScaleY})`,
            offset: 0.55,
          },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scaleX}, ${scaleY})`,
            offset: 1,
          },
        ],
        {
          duration: CARD_FLIGHT_DURATION_MS,
          easing: "cubic-bezier(0.22, 0.61, 0.36, 1)",
          fill: "forwards",
        }
      );

      animation.onfinish = () => {
        if (!cancelled) {
          onDone(flight.id, flight.character.id);
        }
      };
    }, flight.delay);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      animation?.cancel();
    };
  }, [flight, onDone]);

  return (
    <div
      ref={cardRef}
      className={`flying-card flying-card--${
        flight.player === "player1" ? "one" : "two"
      }`}
      style={{
        left: `${flight.from.left}px`,
        top: `${flight.from.top}px`,
        width: `${flight.from.width}px`,
        height: `${flight.from.height}px`,
      }}
      aria-hidden="true"
    >
      <img
        src={flight.character.imageUrl}
        alt=""
        onError={handleImageError}
      />
    </div>
  );
}

interface PlayerPanelProps {
  player: AuctionPlayer;
  auction: AuctionState;
  characters: Character[];
  arrivingIds: Record<string, true>;
  onBid: (increment: BidIncrement) => void;
  onPass: () => void;
  onSkip: () => void;
  onAccept: () => void;
  onTake: () => void;
}

function getPlayerActionHint(
  auction: AuctionState,
  player: AuctionPlayer
): string {
  if (auction.stage !== "bidding") return "";

  if (auction.phase === "zero-budget-choice") {
    const opponentName = getAuctionPlayerName(otherPlayer(player));

    if (auction.turn !== player) {
      return `${getAuctionPlayerName(
        auction.turn
      )} has CR and chooses this card. If they PASS, it comes to you for free while you have an open slot; otherwise it is UNSOLD.`;
    }

    if (auction.players[player].filled >= auction.players[player].slots) {
      return `Your team slots are full. PASS sends this card to ${opponentName} for free if they have an open slot; otherwise it is UNSOLD.`;
    }

    return `${opponentName} has 0 CR. TAKE this card for ${STARTING_BID} CR, or PASS to send it directly to ${opponentName} for free if they have an open slot — otherwise it is UNSOLD.`;
  }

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
  characters,
  arrivingIds,
  onBid,
  onPass,
  onSkip,
  onAccept,
  onTake,
}: PlayerPanelProps) {
  const entry = auction.players[player];
  const entries = getAssignedEntries(characters, auction, player);
  const isActive = auction.turn === player;
  const isSkipOffer = auction.phase === "skip-response";
  const isZeroBudgetChoice = auction.phase === "zero-budget-choice";
  const number = player === "player1" ? "1" : "2";
  const teamNumber = player === "player1" ? "1" : "2";
  const toneClass = player === "player2" ? " arena-btn--violet" : "";

  const turnLabel = !isActive
    ? "WAITING"
    : isZeroBudgetChoice
      ? "CHOOSER"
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
        <div className="auction-stat auction-stat--budget">
          <dt>Remaining budget</dt>
          <dd className="auction-stat__budget">{entry.remainingBudget} CR</dd>
        </div>
        <div className="auction-stat">
          <dt>Skip</dt>
          <dd className={entry.skipUsed ? "is-used" : undefined}>
            {entry.skipUsed ? "USED" : "1 LEFT"}
          </dd>
        </div>
      </dl>

      <div className="auction-team">
        <p className="auction-team__label">TEAM {teamNumber} ROSTER</p>
        <TeamRoster
          player={player}
          entries={entries}
          arrivingIds={arrivingIds}
        />
      </div>

      <div className="auction-actions">
        {isZeroBudgetChoice ? (
          <div className="auction-bid-row auction-bid-row--single">
            <button
              type="button"
              className={`arena-btn auction-action${toneClass}`}
              onClick={onTake}
              disabled={!canPlayerTake(auction, player)}
            >
              TAKE · {STARTING_BID} CR
            </button>
          </div>
        ) : isSkipOffer ? (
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

        {!isZeroBudgetChoice && (
          <button
            type="button"
            className="arena-btn arena-btn--ghost auction-action"
            onClick={onSkip}
            disabled={!canPlayerSkip(auction, player)}
          >
            SKIP
          </button>
        )}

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

  if (auction.phase === "zero-budget-choice") {
    return `${opponentName} has 0 CR. ${turnName} chooses: TAKE this character for ${STARTING_BID} CR, or PASS to send it directly to ${opponentName} for free if their slots are open — otherwise it is UNSOLD.`;
  }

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
  if (auction.phase === "zero-budget-choice") {
    return `CHOOSER · ${getAuctionPlayerName(auction.turn).toUpperCase()}`;
  }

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

function getPokemonTypeLabel(character: Character): string | null {
  const types = character.combat?.pokemon?.types ?? [];
  const names = types
    .map((type) => type.trim())
    .filter(Boolean)
    .map((type) => type.charAt(0).toUpperCase() + type.slice(1).toLowerCase());

  if (names.length === 0) {
    return null;
  }

  return `${names.join(" and ")} type`;
}

function getPriceLabel(result: AuctionResult): string {
  if (result.acquisition === "auto") {
    return `AUTO · ${result.price} CR`;
  }

  if (result.acquisition === "take") {
    return `TAKE · ${result.price} CR`;
  }

  if (result.acquisition === "gift") {
    return "PASS · FREE";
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
    takeAuctionCharacter,
    newGame,
  } = useGame();
  const navigate = useNavigate();
  const [actionError, setActionError] = useState<string | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [arrivingIds, setArrivingIds] = useState<Record<string, true>>({});
  const lastActionAt = useRef(0);
  const centerMediaRef = useRef<HTMLDivElement>(null);
  const sourceRectRef = useRef<Flight["from"] | null>(null);
  const previousResultsRef = useRef(auction.results);
  const flightCounterRef = useRef(0);

  useEffect(() => {
    if (
      characters.length > 0 &&
      auction.stage !== "setup" &&
      status !== "auction"
    ) {
      setStatus("auction");
    }
  }, [characters.length, auction.stage, status, setStatus]);

  const handleFlightDone = useCallback(
    (flightId: string, characterId: string) => {
      setFlights((previous) =>
        previous.filter((flight) => flight.id !== flightId)
      );
      setArrivingIds((previous) => {
        if (!previous[characterId]) return previous;
        const next = { ...previous };
        delete next[characterId];
        return next;
      });
    },
    []
  );

  // Detect characters awarded by the latest action and launch their cards
  // from the auction stage into the buyer's roster.
  useEffect(() => {
    const previousResults = previousResultsRef.current;
    previousResultsRef.current = auction.results;

    if (previousResults === auction.results) {
      return;
    }

    const acquired: Array<{ character: Character; player: AuctionPlayer }> = [];

    for (const character of characters) {
      if (previousResults[character.id]) continue;
      const result = auction.results[character.id];
      if (result?.status === "player1" || result?.status === "player2") {
        acquired.push({ character, player: result.status });
      }
    }

    const source = sourceRectRef.current;
    sourceRectRef.current = null;

    if (
      acquired.length === 0 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const fallbackWidth = Math.min(220, Math.max(120, window.innerWidth * 0.18));
    const from = source ?? {
      left: window.innerWidth / 2 - fallbackWidth / 2,
      top: window.innerHeight / 2 - fallbackWidth * 0.66,
      width: fallbackWidth,
      height: fallbackWidth * 1.33,
    };

    const nextFlights: Flight[] = acquired.map((entry, index) => ({
      id: `flight-${++flightCounterRef.current}`,
      character: entry.character,
      player: entry.player,
      from,
      delay: index * 150,
    }));

    setArrivingIds((previous) => {
      const next = { ...previous };
      for (const entry of acquired) {
        next[entry.character.id] = true;
      }
      return next;
    });
    setFlights((previous) => [...previous, ...nextFlights]);
  }, [auction.results, characters]);

  const runAction = (action: () => AuctionActionOutcome) => {
    // A single click can finalize a character and advance to the next one.
    // Without a short debounce, a double-click could land on the new
    // character's control and perform an unintended second action.
    const now = Date.now();
    if (now - lastActionAt.current < ACTION_DEBOUNCE_MS) {
      return;
    }

    const mediaRect = centerMediaRef.current?.getBoundingClientRect();
    sourceRectRef.current =
      mediaRect && mediaRect.width > 0 && mediaRect.height > 0
        ? {
            left: mediaRect.left,
            top: mediaRect.top,
            width: mediaRect.width,
            height: mediaRect.height,
          }
        : null;

    const result = action();

    if (result.ok) {
      lastActionAt.current = now;
    } else {
      sourceRectRef.current = null;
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
      entries: TeamEntry[]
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
            <h2 className="arena-panel__title">PLAYER {playerNumber}</h2>
            <span className="team-panel__budget">
              {playerState.remainingBudget} CR LEFT
            </span>
          </header>

          <TeamRoster
            player={player}
            entries={entries}
            arrivingIds={arrivingIds}
            showPrice
          />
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

        {flights.map((flight) => (
          <FlyingCard
            key={flight.id}
            flight={flight}
            onDone={handleFlightDone}
          />
        ))}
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
  const pokemonTypeLabel = getPokemonTypeLabel(currentCharacter);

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
            characters={characters}
            arrivingIds={arrivingIds}
            onBid={(increment) =>
              runAction(() => placeAuctionBid("player1", increment))
            }
            onPass={() => runAction(() => passAuctionCharacter("player1"))}
            onSkip={() => runAction(() => useAuctionSkip("player1"))}
            onAccept={() => runAction(() => acceptAuctionOffer("player1"))}
            onTake={() => runAction(() => takeAuctionCharacter("player1"))}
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

            <div className="auction-character__media" ref={centerMediaRef}>
              <img
                src={currentCharacter.imageUrl}
                alt={currentCharacter.name}
                onError={handleImageError}
              />
            </div>

            <h2 className="auction-character__name">
              {currentCharacter.name}
            </h2>

            <div className="auction-center__bid">
              <span>
                {auction.phase === "zero-budget-choice"
                  ? "TAKE PRICE"
                  : "CURRENT BID"}
              </span>
              <strong>{displayBid === 0 ? "FREE" : `${displayBid} CR`}</strong>
              <small>{getBidCaption(auction)}</small>
            </div>

            {pokemonTypeLabel ? (
              <p className="auction-character__type">{pokemonTypeLabel}</p>
            ) : (
              <p className="auction-center__status" aria-live="polite">
                {getAuctionPrompt(auction)}
              </p>
            )}
          </section>

          <PlayerPanel
            player="player2"
            auction={auction}
            characters={characters}
            arrivingIds={arrivingIds}
            onBid={(increment) =>
              runAction(() => placeAuctionBid("player2", increment))
            }
            onPass={() => runAction(() => passAuctionCharacter("player2"))}
            onSkip={() => runAction(() => useAuctionSkip("player2"))}
            onAccept={() => runAction(() => acceptAuctionOffer("player2"))}
            onTake={() => runAction(() => takeAuctionCharacter("player2"))}
          />
        </section>

        {actionError && (
          <p className="arena-error" role="alert">
            {actionError}
          </p>
        )}
      </main>

      {flights.map((flight) => (
        <FlyingCard
          key={flight.id}
          flight={flight}
          onDone={handleFlightDone}
        />
      ))}
    </div>
  );
};
