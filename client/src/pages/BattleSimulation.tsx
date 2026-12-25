import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useGame } from "../store";
import { Navbar } from "../components/Navbar";
import {
  simulateBattleLocal,
  simulateBattleRemote,
} from "../services/characterService";
import type { Character } from "../types";

interface TeamPreviewProps {
  label: string;
  members: Character[];
  tone: "one" | "two";
}

function TeamPreview({ label, members, tone }: TeamPreviewProps) {
  return (
    <div className={`arena-panel battle-team battle-team--${tone}`}>
      <h3 className="arena-panel__title">{label}</h3>

      {members.length > 0 ? (
        <ul className="battle-team__list">
          {members.map((character) => (
            <li key={character.id}>
              <img
                src={character.imageUrl}
                alt={character.name}
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = "/placeholder-character.svg";
                }}
              />
              <span>{character.name}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="arena-hint">No characters assigned.</p>
      )}
    </div>
  );
}

export const BattleSimulation = () => {
  const { topic, teams, auction, battleResult, setBattleResult, setStatus, newGame } =
    useGame();
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const navigate = useNavigate();

  const auctionInProgress = auction.stage === "bidding";
  const auctionLocked =
    auction.stage === "bidding" || auction.stage === "complete";
  const canBattle =
    !auctionInProgress &&
    teams.team1.length > 0 &&
    teams.team2.length > 0;

  const runBattle = async () => {
    if (!canBattle || loading) return;

    setLoading(true);
    setNotice(null);

    const team1 = teams.team1.map(({ name, universe, extract }) => ({
      name,
      universe,
      extract: extract ?? "",
    }));
    const team2 = teams.team2.map(({ name, universe, extract }) => ({
      name,
      universe,
      extract: extract ?? "",
    }));

    try {
      const result = await simulateBattleRemote(team1, team2);
      setBattleResult({ ...result, completed: true });
    } catch {
      const result = simulateBattleLocal(
        teams.team1.map((character) => character.name),
        teams.team2.map((character) => character.name)
      );
      setBattleResult({ ...result, completed: true });
      setNotice("Backend unavailable — this battle was simulated locally.");
    } finally {
      setStatus("complete");
      setLoading(false);
    }
  };

  const handleReplay = () => {
    setBattleResult({ winner: null, explanation: "", completed: false });
    setStatus("battle");
    setNotice(null);
  };

  const handleEditTeams = () => {
    if (auction.stage === "complete") {
      setStatus("auction");
      navigate("/auction");
      return;
    }
    navigate("/");
  };

  const handleNewGame = () => {
    newGame();
    navigate("/");
  };

  const headline =
    battleResult.winner === "tie"
      ? "IT'S A TIE!"
      : battleResult.winner === "team1"
        ? "TEAM 1 WINS!"
        : battleResult.winner === "team2"
          ? "TEAM 2 WINS!"
          : "BATTLE COMPLETE";

  if (!canBattle && !battleResult.completed) {
    return (
      <div className="arena-page">
        <Navbar />
        <main className="arena-shell">
          <div className="arena-panel empty-state">
            <h1 className="arena-title">
              {auctionInProgress ? "AUCTION IN PROGRESS" : "TEAMS NOT READY"}
            </h1>
            <p className="arena-subtitle">
              {auctionInProgress
                ? "Finish assigning characters in the auction before entering the Battle Arena."
                : "Both teams need at least one character before the battle can begin."}
            </p>
            <Link
              className="arena-btn"
              to={auctionLocked ? "/auction" : "/"}
            >
              {auctionLocked ? "BACK TO AUCTION" : "BACK TO SELECTION"}
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="arena-page">
      <Navbar />

      <main className="arena-shell">
        <header className="arena-hero">
          <h1 className="arena-title">{topic}</h1>
        </header>

        {battleResult.completed ? (
          <section className="arena-panel battle-result">
            <p className="battle-result__headline">{headline}</p>
            <p className="battle-result__explanation">
              {battleResult.explanation ||
                "The arena has spoken, but no explanation was recorded."}
            </p>

            <div className="battle-result__teams">
              <TeamPreview label="TEAM 1 — ME" members={teams.team1} tone="one" />
              <TeamPreview
                label="TEAM 2 — FRIEND"
                members={teams.team2}
                tone="two"
              />
            </div>

            <div className="battle-result__actions">
              <button className="arena-btn" type="button" onClick={handleReplay}>
                REPLAY
              </button>
              <button
                className="arena-btn arena-btn--ghost"
                type="button"
                onClick={handleEditTeams}
              >
                {auctionLocked ? "AUCTION SUMMARY" : "EDIT TEAMS"}
              </button>
              <button
                className="arena-btn arena-btn--violet"
                type="button"
                onClick={handleNewGame}
              >
                NEW GAME
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="battle-arena">
              <TeamPreview label="TEAM 1 — ME" members={teams.team1} tone="one" />

              <div className="battle-arena__versus">
                <span>VS</span>
              </div>

              <TeamPreview
                label="TEAM 2 — FRIEND"
                members={teams.team2}
                tone="two"
              />
            </section>

            <div className="battle-arena__actions">
              <button
                className="arena-btn arena-btn--violet battle-arena__fight"
                type="button"
                onClick={runBattle}
                disabled={loading}
              >
                {loading ? "SIMULATING BATTLE..." : "WHO WINS?"}
              </button>
              <button
                className="arena-btn arena-btn--ghost"
                type="button"
                onClick={handleEditTeams}
                disabled={loading}
              >
                {auctionLocked ? "AUCTION SUMMARY" : "BACK TO TEAMS"}
              </button>
            </div>

            {notice && <p className="arena-hint">{notice}</p>}
          </>
        )}
      </main>
    </div>
  );
};
