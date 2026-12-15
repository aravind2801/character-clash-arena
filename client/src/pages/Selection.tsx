import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useGame } from "../store";
import { fetchCharacters } from "../services/characterService";
import { Navbar } from "../components/Navbar";

const COUNT_OPTIONS = [5, 6, 8, 10, 12, 15, 16, 20];

export const Selection = () => {
  const { topic, characterCount, setTopic, setCharacterCount, initializeCharacters } =
    useGame();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();

  const handleGenerate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const cleanTopic = topic.trim();

    if (!cleanTopic) {
      setError("Enter a topic to discover characters.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const result = await fetchCharacters(cleanTopic, characterCount);
      const characters = result.characters;

      if (characters.length === 0) {
        setError(`No characters found for "${cleanTopic}". Try another topic.`);
        return;
      }

      const notice =
        characters.length < result.requested
          ? `Only ${characters.length} of ${result.requested} characters were found for "${cleanTopic}". You can still build teams and battle with this roster.`
          : "";

      setTopic(cleanTopic);
      initializeCharacters(characters, notice);
      navigate("/reveal");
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
          <p className="arena-kicker">DRAFT. REVEAL. BATTLE.</p>
          <h1 className="arena-title">CHARACTER CLASH ARENA</h1>
          <p className="arena-subtitle">
            Pick any universe. We discover its characters, you build two teams,
            and the arena decides who wins.
          </p>
        </header>

        <form className="arena-panel selection-panel" onSubmit={handleGenerate}>
          <h2 className="arena-panel__title">CONFIGURE YOUR BATTLE</h2>

          <label className="arena-label" htmlFor="topic">
            Topic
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

          <button className="arena-btn" type="submit" disabled={submitting}>
            {submitting ? "DISCOVERING CHARACTERS..." : "GENERATE CHARACTERS"}
          </button>

          {error && (
            <p className="arena-error" role="alert">
              {error}
            </p>
          )}

          <p className="arena-hint">
            Pokémon topics use PokéAPI; other topics use verified character
            sources. Every new game pulls a fresh random roster. No API key
            required.
          </p>
        </form>
      </main>
    </div>
  );
};
