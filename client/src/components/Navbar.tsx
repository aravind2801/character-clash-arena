import { Link, useNavigate } from "react-router-dom";
import { useGame } from "../store";

export const Navbar = () => {
  const { characters, teams, auction, status, newGame } = useGame();
  const navigate = useNavigate();

  const hasAuction = characters.length > 0 && auction.stage !== "setup";
  const auctionInProgress = auction.stage === "bidding";
  const canBattle =
    !auctionInProgress &&
    teams.team1.length > 0 &&
    teams.team2.length > 0;

  const links = [
    {
      to: "/",
      label: "Selection",
      visible: true,
      active: status === "selecting",
    },
    {
      to: "/auction",
      label: "Auction",
      visible: hasAuction,
      active: status === "auction",
    },
    {
      to: "/battle",
      label: "Battle",
      visible: canBattle,
      active: status === "battle" || status === "complete",
    },
  ];

  const handleNewGame = () => {
    newGame();
    navigate("/");
  };

  return (
    <nav className="arena-nav">
      <div className="arena-nav__inner">
        <Link to="/" className="arena-logo">
          CHARACTER <span>CLASH</span> ARENA
        </Link>

        <div className="arena-nav__links">
          {links
            .filter((link) => link.visible)
            .map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className={`arena-nav__link${link.active ? " is-active" : ""}`}
              >
                {link.label}
              </Link>
            ))}

          <button type="button" className="arena-nav__new" onClick={handleNewGame}>
            NEW GAME
          </button>
        </div>
      </div>
    </nav>
  );
};
