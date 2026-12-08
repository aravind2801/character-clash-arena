import { Link, useNavigate } from "react-router-dom";
import { useGame } from "../store";
import { Navbar } from "../components/Navbar";

export const Gallery = () => {
  const {
    characters,
    revealed,
    teams,
    setStatus,
    assignCharacterToTeam1,
    assignCharacterToTeam2,
    unassignCharacter,
  } = useGame();
  const navigate = useNavigate();

  const revealedSet = new Set(revealed);
  const revealedCharacters = characters.filter((character) =>
    revealedSet.has(character.id)
  );

  const canBattle = teams.team1.length > 0 && teams.team2.length > 0;

  const handleContinue = () => {
    if (!canBattle) return;
    setStatus("battle");
    navigate("/battle");
  };

  if (revealedCharacters.length === 0) {
    return (
      <div className="arena-page">
        <Navbar />
        <main className="arena-shell">
          <div className="arena-panel empty-state">
            <h1 className="arena-title">GALLERY IS EMPTY</h1>
            <p className="arena-subtitle">
              Reveal characters before building your teams.
            </p>
            <Link className="arena-btn" to="/">
              BACK TO SELECTION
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
          <p className="arena-kicker">STEP 3 OF 4</p>
          <h1 className="arena-title">CHARACTER GALLERY</h1>
          <p className="arena-subtitle">
            Assign each revealed character to Team 1 or Team 2. Every card shows
            only the character's image and name.
          </p>
        </header>

        <section className="gallery-grid">
          {revealedCharacters.map((character) => {
            const inTeam1 = teams.team1.some((member) => member.id === character.id);
            const inTeam2 = teams.team2.some((member) => member.id === character.id);

            return (
              <article
                className={`character-card${inTeam1 ? " is-team1" : ""}${
                  inTeam2 ? " is-team2" : ""
                }`}
                key={character.id}
              >
                <div className="character-card__media">
                  <img
                    src={character.imageUrl}
                    alt={character.name}
                    loading="lazy"
                    onError={(event) => {
                      event.currentTarget.onerror = null;
                      event.currentTarget.src = "/placeholder-character.svg";
                    }}
                  />
                </div>

                <h3 className="character-card__name">{character.name}</h3>

                <div className="character-card__actions">
                  <button
                    type="button"
                    className={`team-pick team-pick--one${inTeam1 ? " is-active" : ""}`}
                    onClick={() =>
                      inTeam1
                        ? unassignCharacter(character)
                        : assignCharacterToTeam1(character)
                    }
                  >
                    {inTeam1 ? "REMOVE" : "TEAM 1"}
                  </button>
                  <button
                    type="button"
                    className={`team-pick team-pick--two${inTeam2 ? " is-active" : ""}`}
                    onClick={() =>
                      inTeam2
                        ? unassignCharacter(character)
                        : assignCharacterToTeam2(character)
                    }
                  >
                    {inTeam2 ? "REMOVE" : "TEAM 2"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        <section className="teams-row">
          <div className="arena-panel team-panel team-panel--one">
            <header className="team-panel__header">
              <h2 className="arena-panel__title">TEAM 1 — ME</h2>
              <span>{teams.team1.length} characters</span>
            </header>

            {teams.team1.length > 0 ? (
              <ul className="team-list">
                {teams.team1.map((character) => (
                  <li key={character.id}>
                    <span>{character.name}</span>
                    <button
                      type="button"
                      className="team-list__remove"
                      onClick={() => unassignCharacter(character)}
                    >
                      REMOVE
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="arena-hint">Assign at least one character to Team 1.</p>
            )}
          </div>

          <div className="arena-panel team-panel team-panel--two">
            <header className="team-panel__header">
              <h2 className="arena-panel__title">TEAM 2 — FRIEND</h2>
              <span>{teams.team2.length} characters</span>
            </header>

            {teams.team2.length > 0 ? (
              <ul className="team-list">
                {teams.team2.map((character) => (
                  <li key={character.id}>
                    <span>{character.name}</span>
                    <button
                      type="button"
                      className="team-list__remove"
                      onClick={() => unassignCharacter(character)}
                    >
                      REMOVE
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="arena-hint">Assign at least one character to Team 2.</p>
            )}
          </div>
        </section>

        <div className="gallery-footer">
          <button
            className="arena-btn arena-btn--violet"
            type="button"
            onClick={handleContinue}
            disabled={!canBattle}
          >
            CONTINUE TO BATTLE
          </button>
          {!canBattle && (
            <p className="arena-hint">
              Both teams need at least one character before the battle can begin.
            </p>
          )}
        </div>
      </main>
    </div>
  );
};
