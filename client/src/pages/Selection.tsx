import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useGame } from "../store";
import { fetchCharacters } from "../services/characterService";
import { Navbar } from "../components/Navbar";
import { MAX_BUDGET, MIN_BUDGET } from "../auction/auctionEngine";

const COUNT_OPTIONS = [4, 6, 8, 10, 12, 14, 16, 20];

export const Selection = () => {
  const {
    topic,
    characterCount,
    budgetPerPlayer,
    setTopic,
    setCharacterCount,
    startGame,
  } = useGame();
  const [budgetInput, setBudgetInput] = useState(String(budgetPerPlayer));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  const handleGenerate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (submitting) {
      return;
    }

    const cleanTopic = topic.trim();

    if (!cleanTopic) {
      setError("Enter a topic or universe to discover characters.");
      return;
    }

    const trimmedBudget = budgetInput.trim();
    const parsedBudget =
      trimmedBudget === "" ? Number.NaN : Number(trimmedBudget);

    if (
      !Number.isInteger(parsedBudget) ||
      parsedBudget < MIN_BUDGET ||
      parsedBudget > MAX_BUDGET
    ) {
      setError(
        `Enter a whole-number budget between ${MIN_BUDGET} and ${MAX_BUDGET} CR per player.`
      );
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      // Discover and validate the complete roster before the auction starts.
      // No intermediate reveal or gallery page is shown.
      const result = await fetchCharacters(cleanTopic, characterCount);
      const discovered = result.characters;
      const characters =
        discovered.length % 2 === 0
          ? discovered
          : discovered.slice(0, -1);

      if (characters.length < 2) {
        setError(
          `At least 2 characters are needed to split equal team slots for "${cleanTopic}". Try another topic or count.`
        );
        return;
      }

      const notice =
        characters.length < result.requested
          ? `Only ${characters.length} of ${result.requested} characters were found for "${cleanTopic}". The auction will use this roster.`
          : "";

      const startResult = startGame({
        topic: cleanTopic,
        characters,
        budget: parsedBudget,
        characterCount,
        discoveryNotice: notice,
      });

      if (!startResult.ok) {
        setError(startResult.error ?? "Could not initialize the auction.");
        return;
      }

      setTopic(cleanTopic);
      navigate("/auction");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to generate characters.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="arena-page">
      <Navbar />

      <main className="arena-shell">
        <header className="arena-hero">
          <p className="arena-kicker">DRAFT. BID. BATTLE.</p>
          <h1 className="arena-title">CHARACTER CLASH ARENA</h1>
          <p className="arena-subtitle">
            Pick any universe. We discover its characters, run a two-player
            auction, and the arena decides who wins.
          </p>
        </header>

        <form className="arena-panel selection-panel" onSubmit={handleGenerate}>
          <h2 className="arena-panel__title">CONFIGURE YOUR BATTLE</h2>

          <label className="arena-label" htmlFor="topic">
            Topic / Universe
          </label>
          <input
            id="topic"
            className="arena-input"
            type="text"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            placeholder="e.g. Pokemon, Naruto, Marvel"
            autoComplete="off"
            disabled={submitting}
            required
          />

          <label className="arena-label" htmlFor="character-count">
            Number of characters
          </label>
          <select
            id="character-count"
            className="arena-input"
            value={characterCount}
            onChange={(event) => setCharacterCount(Number(event.target.value))}
            disabled={submitting}
          >
            {COUNT_OPTIONS.map((count) => (
              <option key={count} value={count}>
                {count} characters{count === 10 ? " (default)" : ""}
              </option>
            ))}
          </select>

          <label className="arena-label" htmlFor="budget-per-player">
            Total budget per player (CR)
          </label>
          <input
            id="budget-per-player"
            className="arena-input"
            type="number"
            min={MIN_BUDGET}
            max={MAX_BUDGET}
            step={1}
            value={budgetInput}
            onChange={(event) => {
              setBudgetInput(event.target.value);
              if (error) setError(null);
            }}
            placeholder="e.g. 20"
            autoComplete="off"
            disabled={submitting}
            required
          />

          <button className="arena-btn" type="submit" disabled={submitting}>
            {submitting ? "PREPARING AUCTION..." : "START GAME"}
          </button>

          {error && (
            <p className="arena-error" role="alert">
              {error}
            </p>
          )}

          <p className="arena-hint">
            Characters are discovered and validated when you start. Both players
            receive the same budget for the auction, which opens directly after
            the roster is ready. No API key required.
          </p>
        </form>
      </main>
    </div>
  );
};
