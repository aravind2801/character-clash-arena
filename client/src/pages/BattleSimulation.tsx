import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useGame } from "../store";
import { Navbar } from "../components/Navbar";
import {
  simulateBattleLocal,
  simulateBattleRemote,
} from "../services/characterService";
import type {
  BattleBreakdown,
  BattleMode,
  Character,
} from "../types";

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function getFormLabel(character: Character, mode: BattleMode): string | null {
  const anime = character.combat?.anime;
  if (anime) {
    if (mode === "base") {
      const baseName =
        anime.baseForm.replace(/^Base\s+/i, "").trim() || anime.baseForm.trim();
      return `Base Form: ${baseName}`;
    }
    return `Peak Form: ${anime.peakForm}`;
  }

  const pokemonForm = character.combat?.pokemon?.peakFormName?.trim();
  if (pokemonForm) {
    return mode === "base"
      ? `Base Form: ${character.name}`
      : `Peak Form: ${pokemonForm}`;
  }

  return null;
}

interface TeamPreviewProps {
  label: string;
  members: Character[];
  tone: "one" | "two";
  mode: BattleMode;
}

function TeamPreview({ label, members, tone, mode }: TeamPreviewProps) {
  return (
    <div className={`arena-panel battle-team battle-team--${tone}`}>
      <h3 className="arena-panel__title">{label}</h3>

      {members.length > 0 ? (
        <ul className="battle-team__list">
          {members.map((character) => {
            const formLabel = getFormLabel(character, mode);
            return (
              <li key={character.id}>
                <img
                  src={character.imageUrl}
                  alt={character.name}
                  onError={(event) => {
                    event.currentTarget.onerror = null;
                    event.currentTarget.src = "/placeholder-character.svg";
                  }}
                />
                <div className="battle-team__identity">
                  <span className="battle-team__name">{character.name}</span>
                  {formLabel && (
                    <span className="battle-team__form">{formLabel}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="arena-hint">No characters assigned.</p>
      )}
    </div>
  );
}

interface BreakdownRow {
  label: string;
  display: string;
  bar: number;
}

interface BreakdownCardProps {
  label: string;
  tone: "one" | "two";
  breakdown: BattleBreakdown;
}

function BreakdownCard({ label, tone, breakdown }: BreakdownCardProps) {
  const rows: BreakdownRow[] = [
    {
      label: "Raw Power",
      display: `${breakdown.rawPower}`,
      bar: breakdown.rawPower,
    },
    {
      label: "Speed",
      display: `${breakdown.speed}`,
      bar: breakdown.speed,
    },
    {
      label: "IQ / Strategy",
      display: `${breakdown.iqStrategy}`,
      bar: breakdown.iqStrategy,
    },
    {
      label: "Synergy Bonus",
      display: `+${breakdown.synergyBonus}%`,
      bar: (breakdown.synergyBonus / 15) * 100,
    },
  ];

  return (
    <div className={`battle-breakdown__card battle-breakdown__card--${tone}`}>
      <h3 className="battle-breakdown__team">{label}</h3>
      <div className="battle-breakdown__rows">
        {rows.map((row) => (
          <div className="battle-breakdown__row" key={row.label}>
            <div className="battle-breakdown__row-head">
              <span className="battle-breakdown__label">{row.label}</span>
              <span className="battle-breakdown__value">{row.display}</span>
            </div>
            <div
              className="battle-breakdown__bar"
              role="img"
              aria-label={`${row.label}: ${row.display}`}
            >
              <span
                className="battle-breakdown__bar-fill"
                style={{ width: `${clampPercent(row.bar)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export const BattleSimulation = () => {
  const {
    topic,
    teams,
    auction,
    battleResult,
    setBattleResult,
    setStatus,
    newGame,
  } = useGame();
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<BattleMode>(
    battleResult.mode === "base" ? "base" : "peak"
  );
  const navigate = useNavigate();

  const auctionInProgress = auction.stage === "bidding";
  const auctionLocked =
    auction.stage === "bidding" || auction.stage === "complete";
  const canBattle =
    !auctionInProgress &&
    teams.team1.length > 0 &&
    teams.team2.length > 0;

  const runBattle = async (targetMode: BattleMode = mode) => {
    if (!canBattle || loading) return;

    setLoading(true);

    const team1 = teams.team1.map(({ name, universe, extract, combat }) => ({
      name,
      universe,
      extract: extract ?? "",
      combat,
    }));
    const team2 = teams.team2.map(({ name, universe, extract, combat }) => ({
      name,
      universe,
      extract: extract ?? "",
      combat,
    }));

    try {
      const result = await simulateBattleRemote(team1, team2, targetMode);
      setBattleResult({ ...result, completed: true });
    } catch {
      const result = simulateBattleLocal(team1, team2, targetMode);
      setBattleResult({ ...result, completed: true });
    } finally {
      setStatus("complete");
      setLoading(false);
    }
  };

  const handleModeChange = (nextMode: BattleMode) => {
    if (nextMode === mode || loading) return;
    setMode(nextMode);
    if (battleResult.completed && canBattle) {
      void runBattle(nextMode);
    }
  };

  const handleReplay = () => {
    setBattleResult({
      winner: null,
      explanation: "",
      completed: false,
      mode,
      closeMatch: false,
    });
    setStatus("battle");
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

  const closeCaption =
    battleResult.winner === "team1"
      ? "TEAM 1 EDGES IT OUT"
      : battleResult.winner === "team2"
        ? "TEAM 2 EDGES IT OUT"
        : battleResult.winner === "tie"
          ? "DEAD EVEN"
          : null;

  return (
    <div className="arena-page">
      <Navbar />

      <main className="arena-shell">
        <header className="arena-hero">
          <h1 className="arena-title">{topic}</h1>
        </header>

        <div className="battle-mode" role="group" aria-label="Battle form mode">
          <button
            type="button"
            className={`battle-mode__option${
              mode === "base" ? " is-active" : ""
            }`}
            aria-pressed={mode === "base"}
            onClick={() => handleModeChange("base")}
            disabled={loading}
          >
            Base/Portrait Form
          </button>
          <button
            type="button"
            className={`battle-mode__option${
              mode === "peak" ? " is-active" : ""
            }`}
            aria-pressed={mode === "peak"}
            onClick={() => handleModeChange("peak")}
            disabled={loading}
          >
            100% Peak Form
          </button>
        </div>

        {!canBattle && !battleResult.completed ? (
          <div className="arena-panel empty-state">
            <h2 className="arena-panel__title">
              {auctionInProgress ? "AUCTION IN PROGRESS" : "TEAMS NOT READY"}
            </h2>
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
        ) : battleResult.completed ? (
          <section
            className={`arena-panel battle-result${
              loading ? " is-updating" : ""
            }`}
          >
            {loading && (
              <p className="battle-result__updating" role="status">
                Simulating{" "}
                {mode === "peak" ? "100% Peak Form" : "Base/Portrait Form"}…
              </p>
            )}

            {battleResult.closeMatch ? (
              <div className="battle-result__closematch" role="status">
                <span className="battle-result__closematch-badge">
                  EXTREME DIFF / CLOSE MATCH
                </span>
                {closeCaption && (
                  <span className="battle-result__closematch-caption">
                    {closeCaption}
                  </span>
                )}
              </div>
            ) : (
              <p className="battle-result__headline">{headline}</p>
            )}

            {battleResult.mvp && (
              <div className="battle-result__mvp">
                <span className="battle-result__mvp-label">MVP</span>
                <span className="battle-result__mvp-name">
                  {battleResult.mvp.name}
                </span>
                <span className="battle-result__mvp-form">
                  {battleResult.mvp.peakForm}
                </span>
                {battleResult.mvp.signatureMove && (
                  <span className="battle-result__mvp-move">
                    Signature Move: {battleResult.mvp.signatureMove}
                  </span>
                )}
              </div>
            )}

            <p className="battle-result__explanation">
              {battleResult.explanation ||
                "The arena has spoken, but no explanation was recorded."}
            </p>

            <div className="battle-result__teams">
              <TeamPreview
                label="TEAM 1 — ME"
                members={teams.team1}
                tone="one"
                mode={mode}
              />
              <TeamPreview
                label="TEAM 2 — FRIEND"
                members={teams.team2}
                tone="two"
                mode={mode}
              />
            </div>

            {battleResult.breakdown && (
              <div className="battle-breakdown">
                <h2 className="arena-panel__title battle-breakdown__title">
                  POWER BREAKDOWN
                </h2>
                <div className="battle-breakdown__grid">
                  <BreakdownCard
                    label="TEAM 1 — ME"
                    tone="one"
                    breakdown={battleResult.breakdown.team1}
                  />
                  <BreakdownCard
                    label="TEAM 2 — FRIEND"
                    tone="two"
                    breakdown={battleResult.breakdown.team2}
                  />
                </div>
              </div>
            )}

            <div className="battle-result__actions">
              <button
                className="arena-btn"
                type="button"
                onClick={handleReplay}
                disabled={loading}
              >
                REPLAY
              </button>
              {!auctionLocked && (
                <button
                  className="arena-btn arena-btn--ghost"
                  type="button"
                  onClick={handleEditTeams}
                  disabled={loading}
                >
                  EDIT TEAMS
                </button>
              )}
              <button
                className="arena-btn arena-btn--violet"
                type="button"
                onClick={handleNewGame}
                disabled={loading}
              >
                NEW GAME
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="battle-arena">
              <TeamPreview
                label="TEAM 1 — ME"
                members={teams.team1}
                tone="one"
                mode={mode}
              />

              <div className="battle-arena__versus">
                <span>VS</span>
              </div>

              <TeamPreview
                label="TEAM 2 — FRIEND"
                members={teams.team2}
                tone="two"
                mode={mode}
              />
            </section>

            <div className="battle-arena__actions">
              <button
                className="arena-btn arena-btn--violet battle-arena__fight"
                type="button"
                onClick={() => void runBattle(mode)}
                disabled={loading}
              >
                {loading ? "SIMULATING BATTLE..." : "WHO WINS?"}
              </button>
              {!auctionLocked && (
                <button
                  className="arena-btn arena-btn--ghost"
                  type="button"
                  onClick={handleEditTeams}
                  disabled={loading}
                >
                  BACK TO TEAMS
                </button>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
};
