import { Link, useNavigate } from "react-router-dom";
import { useGame } from "../store";
import { Navbar } from "../components/Navbar";

export const Reveal = () => {
  const { characters, revealed, revealCharacter, setStatus, discoveryNotice } =
    useGame();
  const navigate = useNavigate();

  const goToGallery = () => {
    setStatus("gallery");
    navigate("/gallery");
  };

  if (characters.length === 0) {
    return (
      <div className="arena-page">
        <Navbar />
        <main className="arena-shell">
          <div className="arena-panel empty-state">
            <h1 className="arena-title">NO LINEUP YET</h1>
            <p className="arena-subtitle">
              Generate a roster before revealing characters.
            </p>
            <Link className="arena-btn" to="/">
              BACK TO SELECTION
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const revealedSet = new Set(revealed);
  const revealedCharacters = characters.filter((character) =>
    revealedSet.has(character.id)
  );
  const nextCharacter = characters.find(
    (character) => !revealedSet.has(character.id)
  );
  const spotlight = revealedCharacters[revealedCharacters.length - 1];
  const remaining = characters.length - revealedCharacters.length;
  const progress = Math.round(
    (revealedCharacters.length / characters.length) * 100
  );

  const handleReveal = () => {
    if (nextCharacter) {
      revealCharacter(nextCharacter.id);
      return;
    }

    goToGallery();
  };

  return (
    <div className="arena-page">
      <Navbar />

      <main className="arena-shell">
        <header className="arena-hero">
          <p className="arena-kicker">STEP 2 OF 4</p>
          <h1 className="arena-title">CHARACTER REVEAL</h1>
          <p className="arena-subtitle">
            Uncover one fighter at a time. The full roster is revealed before
            team building begins.
          </p>
        </header>

        {discoveryNotice && (
          <p className="arena-notice" role="status">
            {discoveryNotice}
          </p>
        )}

        <section className="arena-panel reveal-progress">
          <div className="reveal-progress__meta">
            <span>
              REVEALED {revealedCharacters.length} / {characters.length}
            </span>
            <span>{progress}%</span>
          </div>
          <div
            className="arena-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={characters.length}
            aria-valuenow={revealedCharacters.length}
          >
            <div className="arena-progress__bar" style={{ width: `${progress}%` }} />
          </div>
        </section>

        <section className="reveal-stage">
          {spotlight ? (
            <article className="reveal-card" key={spotlight.id}>
              <div className="reveal-card__media">
                <img
                  src={spotlight.imageUrl}
                  alt={spotlight.name}
                  onError={(event) => {
                    event.currentTarget.onerror = null;
                    event.currentTarget.src = "/placeholder-character.svg";
                  }}
                />
              </div>
              <h2 className="reveal-card__name">{spotlight.name}</h2>
            </article>
          ) : (
            <article className="reveal-card reveal-card--hidden">
              <div className="reveal-card__media reveal-card__media--back">
                <span className="reveal-card__question">?</span>
              </div>
              <h2 className="reveal-card__name">AWAITING REVEAL</h2>
              <p className="reveal-card__universe">
                Press the button below to begin
              </p>
            </article>
          )}
        </section>

        {revealedCharacters.length > 0 && (
          <section className="reveal-thumbs" aria-label="Revealed characters">
            {revealedCharacters.map((character) => (
              <div className="reveal-thumb" key={character.id} title={character.name}>
                <img
                  src={character.imageUrl}
                  alt={character.name}
                  onError={(event) => {
                    event.currentTarget.onerror = null;
                    event.currentTarget.src = "/placeholder-character.svg";
                  }}
                />
              </div>
            ))}
          </section>
        )}

        <div className="reveal-actions">
          <button className="arena-btn" type="button" onClick={handleReveal}>
            {remaining > 0
              ? `REVEAL NEXT (${revealedCharacters.length + 1}/${characters.length})`
              : "VIEW GALLERY"}
          </button>

          {remaining === 0 && (
            <button
              className="arena-btn arena-btn--violet"
              type="button"
              onClick={goToGallery}
            >
              BUILD TEAMS
            </button>
          )}
        </div>
      </main>
    </div>
  );
};
