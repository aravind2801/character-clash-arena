/**
 * Ben 10 roster: alien transformations only.
 *
 * Exact page titles on ben10.fandom.com. Human characters (Ben Tennyson,
 * Gwen, Kevin, Julie, ...) and non-transformation aliens (Vilgax, Azmuth, ...)
 * are deliberately absent. Only pages that the wiki itself files under its
 * transformation / alien categories and that pass the Fandom identity checks
 * are accepted at runtime.
 *
 * Each alien also pins the exact artwork to use. The Ben 10 wiki mixes
 * Classic/Omniverse official renders with Reboot, Dynamite comic, game-only
 * "shadow" and alternate-counterpart images in the same page, and its
 * pageimages thumbnail often returns one of those alternatives (or even a
 * different character's frame). Pinning the main Classic/Omniverse artwork
 * keeps every card consistent and on-model.
 */
export interface Ben10AlienEntry {
  /** Exact page title on ben10.fandom.com. */
  page: string;
  /** Preferred official artwork filename on the wiki. */
  image: string;
}

export const BEN10_ALIEN_ENTRIES: ReadonlyArray<Ben10AlienEntry> = [
  // Original series
  { page: "Heatblast", image: "Heatblast omniverse official.png" },
  { page: "Four Arms", image: "Four Arms OV Model.png" },
  { page: "XLR8", image: "XLR8 OV2.png" },
  { page: "Diamondhead", image: "Diamondhead OV.png" },
  { page: "Upgrade", image: "OV Upgrade.png" },
  { page: "Grey Matter", image: "OmniverseGreyMatter.png" },
  { page: "Stinkfly", image: "Stinkfly OV.png" },
  { page: "Ripjaws", image: "Ripjaws ov official.png" },
  { page: "Ghostfreak", image: "Ghostfreak ov official.png" },
  { page: "Wildmutt", image: "Wildmutt OV.png" },
  { page: "Cannonbolt", image: "Cannonbolt true colors.png" },
  { page: "Wildvine", image: "OmniverseWildvine.png" },
  { page: "Blitzwolfer", image: "20298.png" },
  { page: "Snare-Oh", image: "Ben-10-omniverse-ben-snare-oh.png" },
  { page: "Frankenstrike", image: "OmniverseFrankenstrike.png" },
  { page: "Upchuck", image: "Murk Upchuck Stand.png" },
  { page: "Ditto", image: "Ditto 16 year old.png" },
  { page: "Eye Guy", image: "OmniverseEyeGuy.png" },
  { page: "Way Big", image: "Way Big OV Artwork.PNG" },
  { page: "Buzzshock", image: "Buzzshock official.png" },
  { page: "Arctiguana", image: "OV_Teen_Arctiguana.png" },
  { page: "Spitter", image: "Spitter Model.png" },
  // Alien Force / Ultimate Alien
  { page: "Swampfire", image: "Swampfire ov2.png" },
  { page: "Echo Echo", image: "FullEchoEchoArt1.png" },
  { page: "Humungousaur", image: "Humungousaur omniverse official.png" },
  { page: "Jetray", image: "JetrayProfilePicture.png" },
  { page: "Big Chill", image: "OV BigChill.png" },
  { page: "Chromastone", image: "OV ChromastoneNoSkurd.png" },
  { page: "Brainstorm", image: "56724.png" },
  { page: "Spidermonkey", image: "Spidermonkey omniverse profile.png" },
  { page: "Alien X", image: "OV AlienX.png" },
  { page: "Goop", image: "Goop art.png" },
  { page: "Lodestar", image: "Lodestar OV Stand.png" },
  { page: "Rath", image: "Rath luchador official.png" },
  { page: "Waterhazard", image: "Water hazard ov crop.png" },
  { page: "Terraspin", image: "OV Terraspin Stand.PNG" },
  { page: "NRG", image: "NRG OV Stand.png" },
  { page: "Armodrillo", image: "OV Armodrillo Stand.png" },
  { page: "Ampfibian", image: "OV AmpFibian.png" },
  { page: "Clockwork", image: "Clockwork.png" },
  { page: "Juryrigg", image: "Jury rigg ov official.png" },
  { page: "Fasttrack", image: "FasttrackUAOfficial.png" },
  { page: "Chamalien", image: "UltimateAlienChamAlien.png" },
  { page: "Eatle", image: "Eatle omniverse official.png" },
  { page: "Shocksquatch", image: "Shocksquatch omniverse official.png" },
  // Omniverse
  { page: "Crashhopper", image: "OV_Crashhopper.png" },
  { page: "Feedback", image: "Teen Feedback Stand.png" },
  { page: "Bloxx", image: "Bloxx.png" },
  { page: "Gravattack", image: "Gravattack Pose.png" },
  { page: "Ball Weevil", image: "Ball weevil omniverse official.png" },
  { page: "Kickin' Hawk", image: "Kicken Hawk Omniverse official.png" },
  { page: "Astrodactyl", image: "Astrodactyl Wings.png" },
  { page: "Bullfrag", image: "Bullfrag OV 4.png" },
  { page: "Pesky Dust", image: "Pesky Dust 2.png" },
  { page: "Mole-Stache", image: "Mole-Stache official.png" },
  { page: "The Worst", image: "OmniverseTheWorst.png" },
  { page: "Walkatrout", image: "20211.png" },
  { page: "Toepick", image: "Toepick art.png" },
  { page: "Gutrot", image: "Gutrot official.png" },
  { page: "Whampire", image: "Whampire facebook profileT.png" },
  { page: "Atomix", image: "OmniverseAtomix.png" },
  { page: "Overflow", image: "Standing Overflow.png" },
  // Ultimate forms
  { page: "Ultimate Big Chill", image: "Ultimate Big Chill Uncloaked Shaded.png" },
  { page: "Ultimate Cannonbolt", image: "Ultimate Cannonbolt Model.png" },
  { page: "Ultimate Echo Echo", image: "Ultimate Echo Echo omniverse official.png" },
  { page: "Ultimate Humungousaur", image: "UHUA.png" },
  { page: "Ultimate Spidermonkey", image: "UA_UltimateSpidermonkey.png" },
  { page: "Ultimate Wildmutt", image: "UltimateWildmuttOfficial.png" },
  { page: "Ultimate Way Big", image: "Ultimate way big.png" },
];

export const BEN10_ALIEN_PAGE_TITLES: ReadonlyArray<string> =
  BEN10_ALIEN_ENTRIES.map((entry) => entry.page);
