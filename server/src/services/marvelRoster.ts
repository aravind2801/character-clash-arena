import type { StrengthTier } from "./characterBalance";

export interface MarvelMcuEntry {
  /** Exact page title on marvelcinematicuniverse.fandom.com. */
  page: string;
  /** Display name shown on the character card. */
  name: string;
  tier: StrengthTier;
  /** Internal battle description; never rendered on cards. */
  description: string;
}

/**
 * Marvel (MCU) roster.
 *
 * Every entry is a character from the Avengers films (The Avengers, Age of
 * Ultron, Infinity War, Endgame and Doomsday) or a headline hero/villain from
 * the wider MCU film slate that leads into them. Comic-only characters and
 * unrelated Marvel Comics entries are deliberately absent.
 *
 * Page titles follow the Marvel Cinematic Universe Wiki. Some MCU wiki pages
 * use a character's current identity rather than their classic film name
 * ("Nomad" now holds Steve Rogers; "Captain America" holds Sam Wilson;
 * "Black Panther" holds Shuri), so the card name is mapped explicitly here.
 */
export const MARVEL_MCU_ENTRIES: ReadonlyArray<MarvelMcuEntry> = [
  /* ------------------------------ Legendary ------------------------------ */
  {
    page: "Thanos",
    name: "Thanos",
    tier: "legendary",
    description:
      "Mad Titan who wields the Infinity Stones with cosmic power, superhuman strength, energy blasts and reality warping.",
  },
  {
    page: "Scarlet Witch",
    name: "Scarlet Witch",
    tier: "legendary",
    description:
      "Chaos magic wielder with telekinesis, reality warping, psychic power, energy blasts and flight.",
  },
  {
    page: "Doctor Strange",
    name: "Doctor Strange",
    tier: "legendary",
    description:
      "Master of the Mystic Arts with magic, sorcery, time manipulation, dimensional portals, astral projection and flight.",
  },
  {
    page: "Captain Marvel",
    name: "Captain Marvel",
    tier: "legendary",
    description:
      "Cosmic-powered hero with flight, superhuman strength, energy blast projection and incredible durability.",
  },

  /* ------------------------------ Rare elite ----------------------------- */
  {
    page: "Thor",
    name: "Thor",
    tier: "rare_elite",
    description:
      "Asgardian god of thunder with superhuman strength, lightning, storm control, flight, energy blasts and near-immortality.",
  },
  {
    page: "Hulk",
    name: "Hulk",
    tier: "rare_elite",
    description:
      "Gamma-powered rage monster with immense super strength, regeneration, thunderclap shockwaves and durability.",
  },
  {
    page: "Iron Man",
    name: "Iron Man",
    tier: "rare_elite",
    description:
      "Genius billionaire in powered armor with repulsor energy blasts, flight, superhuman durability and advanced weapons.",
  },
  {
    page: "Vision",
    name: "Vision",
    tier: "rare_elite",
    description:
      "Synthezoid Avenger with density manipulation, energy blast projection, flight and superhuman strength.",
  },
  {
    page: "Ultron",
    name: "Ultron",
    tier: "rare_elite",
    description:
      "Artificial intelligence in a vibranium robot body with superhuman strength, energy blasts, flight and a drone army.",
  },
  {
    page: "Nomad",
    name: "Captain America",
    tier: "rare_elite",
    description:
      "Steve Rogers, a super-soldier with enhanced strength, martial arts mastery, a vibranium shield and tactical leadership.",
  },
  {
    page: "T'Challa",
    name: "Black Panther (T'Challa)",
    tier: "rare_elite",
    description:
      "Wakandan king with a vibranium suit, enhanced strength, super speed, agility and kinetic energy blasts.",
  },
  {
    page: "Spider-Man",
    name: "Spider-Man",
    tier: "rare_elite",
    description:
      "Enhanced hero with superhuman strength, super speed, agility, spider-sense, web-shooters and wall-crawling.",
  },
  {
    page: "Loki",
    name: "Loki",
    tier: "rare_elite",
    description:
      "Frost giant sorcerer with illusion magic, shape-shifting, telekinesis, daggers and cunning tricks.",
  },
  {
    page: "Ancient One",
    name: "Ancient One",
    tier: "rare_elite",
    description:
      "Sorcerer Supreme with magic, dimensional energy, time manipulation, psychic power and martial arts.",
  },
  {
    page: "Odin",
    name: "Odin",
    tier: "rare_elite",
    description:
      "Allfather of Asgard with god-like power, cosmic energy, spear combat, superhuman strength and immortality.",
  },
  {
    page: "Doctor Doom",
    name: "Doctor Doom",
    tier: "rare_elite",
    description:
      "Armored monarch and master sorcerer with magic, genius intellect, energy blasts and an army of Doombots.",
  },
  {
    page: "Sentry",
    name: "Sentry",
    tier: "rare_elite",
    description:
      "Unstable superhuman with immense strength, flight, energy projection, psychic power and molecular manipulation.",
  },
  {
    page: "Mighty Thor",
    name: "Mighty Thor",
    tier: "rare_elite",
    description:
      "Jane Foster wielding Mjolnir with superhuman strength, lightning, flight, energy blasts and healing.",
  },
  {
    page: "Wolverine",
    name: "Wolverine",
    tier: "rare_elite",
    description:
      "Mutant with adamantium claws, regeneration, superhuman senses, rage and berserker combat skill.",
  },
  {
    page: "Magneto",
    name: "Magneto",
    tier: "rare_elite",
    description:
      "Omega-level mutant with magnetism, metal manipulation, flight, force fields and energy blasts.",
  },
  {
    page: "Professor X/Earth-10005",
    name: "Professor X",
    tier: "rare_elite",
    description:
      "Powerful telepath with psychic power, telekinesis, mind control and genius leadership.",
  },
  {
    page: "Namor",
    name: "Namor",
    tier: "rare_elite",
    description:
      "Atlantean king with superhuman strength, flight, water control, longevity and a vibranium spear.",
  },

  /* ----------------------------- Very strong ----------------------------- */
  {
    page: "War Machine",
    name: "War Machine",
    tier: "very_strong",
    description:
      "Armored Avenger with repulsor blasts, flight, superhuman strength, durability and heavy weapons.",
  },
  {
    page: "Winter Soldier",
    name: "Winter Soldier",
    tier: "very_strong",
    description:
      "Super-soldier with a bionic arm, enhanced strength, marksmanship, martial arts and tactical skill.",
  },
  {
    page: "Captain America",
    name: "Falcon",
    tier: "very_strong",
    description:
      "Sam Wilson, the high-flying Falcon and later Captain America, with flight, superhuman agility and shield combat.",
  },
  {
    page: "Quicksilver",
    name: "Quicksilver",
    tier: "very_strong",
    description:
      "Speedster with super speed, enhanced reflexes, superhuman strength and durability.",
  },
  {
    page: "Natasha Romanoff",
    name: "Black Widow",
    tier: "very_strong",
    description:
      "Master spy and assassin with martial arts, acrobatics, marksmanship and espionage gadgets.",
  },
  {
    page: "Black Widow",
    name: "Yelena Belova",
    tier: "very_strong",
    description:
      "Master assassin and spy with martial arts, acrobatics, marksmanship and espionage gadgets.",
  },
  {
    page: "Hawkeye",
    name: "Hawkeye",
    tier: "very_strong",
    description:
      "Master archer and marksman with trick arrows, martial arts, acrobatics and tactical skill.",
  },
  {
    page: "Star-Lord",
    name: "Star-Lord",
    tier: "very_strong",
    description:
      "Half-Celestial outlaw with energy blaster guns, flight, superhuman agility and leadership.",
  },
  {
    page: "Gamora",
    name: "Gamora",
    tier: "very_strong",
    description:
      "Deadliest woman in the galaxy with superhuman strength, super speed, martial arts and sword mastery.",
  },
  {
    page: "Drax the Destroyer",
    name: "Drax",
    tier: "very_strong",
    description:
      "Intergalactic warrior with superhuman strength, durability, martial arts and dual knives.",
  },
  {
    page: "Rocket Raccoon",
    name: "Rocket Raccoon",
    tier: "very_strong",
    description:
      "Genius raccoon weapons expert with heavy blasters, bombs, gadgets and tactical cunning.",
  },
  {
    page: "Groot",
    name: "Groot",
    tier: "very_strong",
    description:
      "Flora colossus with superhuman strength, a regenerative wood body, extending branches and durability.",
  },
  {
    page: "Mantis",
    name: "Mantis",
    tier: "very_strong",
    description:
      "Empath with psychic power, emotion control, sleep inducement and martial arts.",
  },
  {
    page: "Nebula",
    name: "Nebula",
    tier: "very_strong",
    description:
      "Cyborg assassin with superhuman strength, energy weapons, martial arts and tactical cunning.",
  },
  {
    page: "Ant-Man",
    name: "Ant-Man",
    tier: "very_strong",
    description:
      "Size-shifting hero with shrinking, growing, superhuman strength, ant communication and Pym particle gadgets.",
  },
  {
    page: "Wasp",
    name: "Wasp",
    tier: "very_strong",
    description:
      "Size-shifting hero with shrinking, growing, flight, energy blasts and superhuman agility.",
  },
  {
    page: "Wong",
    name: "Wong",
    tier: "very_strong",
    description:
      "Master of the Mystic Arts with magic, sorcery, portals, martial arts and mystical protection.",
  },
  {
    page: "Okoye",
    name: "Okoye",
    tier: "very_strong",
    description:
      "Wakandan general with a vibranium spear, superhuman agility, martial arts and tactical skill.",
  },
  {
    page: "Black Panther",
    name: "Black Panther",
    tier: "very_strong",
    description:
      "Shuri, Wakandan queen and inventor in a vibranium suit with enhanced strength, kinetic blasts and genius gadgets.",
  },
  {
    page: "Valkyrie",
    name: "Valkyrie",
    tier: "very_strong",
    description:
      "Asgardian warrior with superhuman strength, Dragonfang sword, flight and battle skill.",
  },
  {
    page: "Korg",
    name: "Korg",
    tier: "very_strong",
    description:
      "Kronan warrior with superhuman strength, durability, a rock body and revolution leadership.",
  },
  {
    page: "Heimdall",
    name: "Heimdall",
    tier: "very_strong",
    description:
      "Asgardian gatekeeper with superhuman senses, strength, foresight and the sword Hofund.",
  },
  {
    page: "Frigga",
    name: "Frigga",
    tier: "very_strong",
    description:
      "Asgardian queen with magic, illusions, psychic power, sword combat and protection spells.",
  },
  {
    page: "Janet van Dyne",
    name: "Janet van Dyne",
    tier: "very_strong",
    description:
      "Original Wasp with shrinking, growing, flight, energy blasts, superhuman agility and martial arts.",
  },
  {
    page: "M'Baku",
    name: "M'Baku",
    tier: "very_strong",
    description:
      "Jabari warrior-king with superhuman strength, martial arts and fierce combat skill.",
  },
  {
    page: "Red Skull",
    name: "Red Skull",
    tier: "very_strong",
    description:
      "Hydra supervillain with super-soldier strength, tactical genius and cosmic Tesseract weapons.",
  },
  {
    page: "Ebony Maw",
    name: "Ebony Maw",
    tier: "very_strong",
    description:
      "Black Order sorcerer with telekinesis, psychic power, teleportation and energy manipulation.",
  },
  {
    page: "Cull Obsidian",
    name: "Cull Obsidian",
    tier: "very_strong",
    description:
      "Black Order brute with superhuman strength, durability and a giant chain-hammer.",
  },
  {
    page: "Proxima Midnight",
    name: "Proxima Midnight",
    tier: "very_strong",
    description:
      "Black Order warrior with superhuman strength, super speed, spear mastery and combat skill.",
  },
  {
    page: "Corvus Glaive",
    name: "Corvus Glaive",
    tier: "very_strong",
    description:
      "Black Order commander with superhuman strength, regeneration and a deadly glaive weapon.",
  },
  {
    page: "Red Guardian",
    name: "Red Guardian",
    tier: "very_strong",
    description:
      "Russian super-soldier with enhanced strength, durability, martial arts and shield combat.",
  },
  {
    page: "Ghost",
    name: "Ghost",
    tier: "very_strong",
    description:
      "Phasing thief with intangibility, invisibility, superhuman agility and a high-tech suit.",
  },
  {
    page: "U.S. Agent",
    name: "U.S. Agent",
    tier: "very_strong",
    description:
      "Super-soldier with enhanced strength, agility, shield combat, martial arts and tactical skill.",
  },
  {
    page: "Shang-Chi",
    name: "Shang-Chi",
    tier: "very_strong",
    description:
      "Master martial artist with the Ten Rings, superhuman strength, energy blasts and agility.",
  },
  {
    page: "Ms. Marvel",
    name: "Ms. Marvel",
    tier: "very_strong",
    description:
      "Cosmic-energy hero with hard-light constructs, superhuman strength, stretching and agility.",
  },
  {
    page: "Monica Rambeau",
    name: "Monica Rambeau",
    tier: "very_strong",
    description:
      "Energy-based hero with light manipulation, flight, energy blasts, intangibility and super speed.",
  },
  {
    page: "America Chavez",
    name: "America Chavez",
    tier: "very_strong",
    description:
      "Multiverse-jumping hero with superhuman strength, flight, super speed and star-shaped portals.",
  },
  {
    page: "Clea",
    name: "Clea",
    tier: "very_strong",
    description:
      "Master of the Mystic Arts with magic, dimensional portals, sword combat and powerful sorcery.",
  },
  {
    page: "Deadpool",
    name: "Deadpool",
    tier: "very_strong",
    description:
      "Unkillable mercenary with regeneration, swordsmanship, marksmanship, martial arts and chaotic tactics.",
  },
  {
    page: "Mister Fantastic",
    name: "Mister Fantastic",
    tier: "very_strong",
    description:
      "Stretching genius scientist with an elastic body, superhuman intellect and advanced gadgets.",
  },
  {
    page: "Invisible Woman",
    name: "Invisible Woman",
    tier: "very_strong",
    description:
      "Force-field hero with invisibility, psychic force fields, energy blasts and flight.",
  },
  {
    page: "Human Torch",
    name: "Human Torch",
    tier: "very_strong",
    description:
      "Pyrokinetic hero with fire manipulation, flame blasts, flight and super speed.",
  },
  {
    page: "Thing",
    name: "Thing",
    tier: "very_strong",
    description:
      "Rock-skinned strongman with immense superhuman strength, durability and brawling skill.",
  },
  {
    page: "Beast",
    name: "Beast",
    tier: "very_strong",
    description:
      "Mutant genius with superhuman strength, agility, beast-like senses and acrobatics.",
  },
  {
    page: "Mystique",
    name: "Mystique",
    tier: "very_strong",
    description:
      "Shape-shifting mutant with martial arts, marksmanship, infiltration and superhuman agility.",
  },
  {
    page: "Nightcrawler",
    name: "Nightcrawler",
    tier: "very_strong",
    description:
      "Teleporting mutant with super speed, agility, sword mastery, acrobatics and wall-crawling.",
  },
  {
    page: "Gambit",
    name: "Gambit",
    tier: "very_strong",
    description:
      "Mutant thief with kinetic energy card explosions, staff combat, acrobatics and charm.",
  },
  {
    page: "Cyclops/Earth-10005",
    name: "Cyclops",
    tier: "very_strong",
    description:
      "Mutant leader with optic energy blasts, tactical genius and martial arts.",
  },
  {
    page: "Thena",
    name: "Thena",
    tier: "very_strong",
    description:
      "Eternal warrior with cosmic energy weapons, superhuman strength, speed, flight and combat skill.",
  },
  {
    page: "Kingo",
    name: "Kingo",
    tier: "very_strong",
    description:
      "Eternal swordsman with cosmic energy blasts, superhuman strength, agility and martial arts.",
  },
  {
    page: "Sersi",
    name: "Sersi",
    tier: "very_strong",
    description:
      "Eternal with matter transmutation, cosmic energy blasts, superhuman strength and immortality.",
  },
  {
    page: "Ikaris",
    name: "Ikaris",
    tier: "very_strong",
    description:
      "Eternal with cosmic energy beams, flight, superhuman strength, speed and durability.",
  },
  {
    page: "Erik Killmonger",
    name: "Killmonger",
    tier: "very_strong",
    description:
      "Wakandan exile and elite soldier with enhanced strength, martial arts, tactical genius and vibranium armor.",
  },

  /* ------------------------------- Strong -------------------------------- */
  {
    page: "Nick Fury",
    name: "Nick Fury",
    tier: "strong",
    description:
      "Spymaster and former S.H.I.E.L.D. director with tactical genius, marksmanship and espionage skill.",
  },
  {
    page: "Maria Hill",
    name: "Maria Hill",
    tier: "strong",
    description:
      "Elite S.H.I.E.L.D. agent with marksmanship, martial arts, espionage and tactical skill.",
  },
  {
    page: "Phil Coulson",
    name: "Phil Coulson",
    tier: "strong",
    description:
      "Veteran S.H.I.E.L.D. agent with marksmanship, tactical genius, espionage and leadership.",
  },
  {
    page: "Pepper Potts",
    name: "Pepper Potts",
    tier: "strong",
    description:
      "Stark Industries CEO who fights in the Rescue armor with flight, repulsor blasts and superhuman durability.",
  },
  {
    page: "Hank Pym",
    name: "Hank Pym",
    tier: "strong",
    description:
      "Genius scientist and original Ant-Man with Pym particle gadgets, shrinking and superhuman intellect.",
  },
  {
    page: "Peggy Carter",
    name: "Peggy Carter",
    tier: "strong",
    description:
      "Founder of S.H.I.E.L.D. with marksmanship, martial arts, espionage and tactical leadership.",
  },
  {
    page: "Eitri",
    name: "Eitri",
    tier: "strong",
    description:
      "King of the Dwarves and master forge-smith with superhuman strength and Stormbreaker creation.",
  },
  {
    page: "Kraglin Obfonteri",
    name: "Kraglin",
    tier: "strong",
    description:
      "Ravager first mate with Yaka arrow control, marksmanship and space combat skill.",
  },
  {
    page: "Collector",
    name: "Collector",
    tier: "strong",
    description:
      "Elder of the Universe with cosmic power, energy manipulation and rare cosmic artifacts.",
  },
  {
    page: "Nakia",
    name: "Nakia",
    tier: "strong",
    description:
      "Wakandan spy and warrior with martial arts, marksmanship, espionage and tactical skill.",
  },
  {
    page: "Ramonda",
    name: "Ramonda",
    tier: "strong",
    description:
      "Queen Mother of Wakanda with tactical leadership, diplomacy and spear combat skill.",
  },
  {
    page: "Ayo",
    name: "Ayo",
    tier: "strong",
    description:
      "General of the Dora Milaje with a vibranium spear, martial arts and tactical skill.",
  },
  {
    page: "Kate Bishop",
    name: "Kate Bishop",
    tier: "strong",
    description:
      "Skilled archer with trick arrows, marksmanship, martial arts and acrobatic combat.",
  },

  /* ------------------------------- Average ------------------------------- */
  {
    page: "Happy Hogan",
    name: "Happy Hogan",
    tier: "average",
    description:
      "Stark Industries security chief with boxing skill, driving and loyal tactical support.",
  },
  {
    page: "May Parker",
    name: "Aunt May",
    tier: "average",
    description:
      "Peter Parker's courageous aunt and guide with quick thinking and improvised combat support.",
  },
  {
    page: "Ned Leeds",
    name: "Ned Leeds",
    tier: "average",
    description:
      "Peter Parker's best friend and gifted hacker with technological support and quick thinking.",
  },
  {
    page: "Michelle Jones",
    name: "MJ",
    tier: "average",
    description:
      "Quick-witted strategist with sharp observation, research skill and improvised combat support.",
  },
  {
    page: "Erik Selvig",
    name: "Erik Selvig",
    tier: "average",
    description:
      "Brilliant astrophysicist with scientific genius, dimensional knowledge and improvised gadgets.",
  },
  {
    page: "Helen Cho",
    name: "Helen Cho",
    tier: "average",
    description:
      "World-class geneticist and surgeon with medical genius, regeneration technology and tactical support.",
  },
  {
    page: "Laura Barton",
    name: "Laura Barton",
    tier: "average",
    description:
      "Former S.H.I.E.L.D. agent with marksmanship, espionage training and calm tactical support.",
  },
  {
    page: "Howard the Duck",
    name: "Howard the Duck",
    tier: "average",
    description:
      "Irreverent Duckworldian with streetwise cunning, cigars, improvised gadgets and survivor's luck.",
  },
  {
    page: "Miek",
    name: "Miek",
    tier: "average",
    description:
      "Sakaaran insectoid warrior with hive loyalty, blades and scrappy close combat.",
  },
  {
    page: "Howard Stark",
    name: "Howard Stark",
    tier: "average",
    description:
      "Genius inventor and founder of Stark Industries with scientific genius, charm and advanced technology.",
  },
  {
    page: "Harley Keener",
    name: "Harley Keener",
    tier: "average",
    description:
      "Resourceful young inventor and mechanic with technological genius and improvised gadgets.",
  },
  {
    page: "Cassie Lang",
    name: "Cassie Lang",
    tier: "average",
    description:
      "Young Pym particle prodigy with scientific genius, shrinking technology and quick thinking.",
  },
  {
    page: "Alexander Pierce",
    name: "Alexander Pierce",
    tier: "average",
    description:
      "Hydra leader inside S.H.I.E.L.D. with espionage, tactical genius and political manipulation.",
  },
  {
    page: "Jasper Sitwell",
    name: "Jasper Sitwell",
    tier: "average",
    description:
      "Hydra mole inside S.H.I.E.L.D. with espionage, infiltration and tactical cunning.",
  },
];
