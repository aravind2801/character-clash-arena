import type {
  AnimeCombatDetails,
  AnimeRole,
  CombatProfile,
} from "../types";
import type { StrengthTier } from "./characterBalance";

/**
 * Canonical anime battle profiles.
 *
 * Peak tier (1.0–10.0) is the anchor of the anime battle engine; forms,
 * combat styles, elements and signature moves provide identity and only small
 * tie-breaking synergy. Characters that are not in this catalogue fall back to
 * a deterministic profile derived from their discovery tier and description.
 */

interface CanonicalAnimeProfile {
  name: string;
  aliases?: string[];
  universe: string;
  peakForm: string;
  shortForm: string;
  peakTier: number;
  baseForm: string;
  baseTier: number;
  role: AnimeRole;
  elements: string[];
  speedStat: number;
  iqStat: number;
  baseSpeedStat: number;
  baseIqStat: number;
  styles: string[];
  signatureMove: string;
}

const CANONICAL_PROFILES: CanonicalAnimeProfile[] = [
  /* ------------------------------- Naruto ------------------------------- */
  {
    name: "Might Guy",
    aliases: ["Maito Gai", "Guy", "Might Guy [Eight Gates]"],
    universe: "Naruto",
    peakForm: "Eighth Gate of Death",
    shortForm: "Eighth Gate",
    peakTier: 10.0,
    baseForm: "Base Might Guy",
    baseTier: 6.0,
    role: "Striker",
    elements: [],
    speedStat: 100,
    iqStat: 84,
    baseSpeedStat: 86,
    baseIqStat: 80,
    styles: ["Eight Inner Gates", "Taijutsu Master"],
    signatureMove: "Night Guy",
  },
  {
    name: "Rock Lee",
    aliases: ["Rock Lee [Seventh Gate]", "Rock Lee [7th Gate]"],
    universe: "Naruto",
    peakForm: "Seventh Gate of Wonder",
    shortForm: "Seventh Gate",
    peakTier: 8.4,
    baseForm: "Base Rock Lee",
    baseTier: 5.2,
    role: "Striker",
    elements: [],
    speedStat: 97,
    iqStat: 62,
    baseSpeedStat: 82,
    baseIqStat: 58,
    styles: ["Eight Inner Gates", "Taijutsu Master"],
    signatureMove: "Hidden Lotus",
  },
  {
    name: "Sakura Haruno",
    aliases: ["Sakura", "Sakura Uchiha"],
    universe: "Naruto",
    peakForm: "Hundred Healings: Strength of a Hundred Seal",
    shortForm: "Hundred Healings",
    peakTier: 7.6,
    baseForm: "Base Sakura Haruno",
    baseTier: 4.6,
    role: "Healer",
    elements: ["Earth", "Medical"],
    speedStat: 82,
    iqStat: 90,
    baseSpeedStat: 68,
    baseIqStat: 88,
    styles: ["Hundred Healings", "Chakra Enhanced Strength", "Medical Ninjutsu"],
    signatureMove: "Cherry Blossom Impact",
  },
  {
    name: "Naruto Uzumaki",
    aliases: ["Naruto", "Naruto Uzumaki [Baryon Mode]"],
    universe: "Naruto",
    peakForm: "Baryon Mode",
    shortForm: "Baryon Mode",
    peakTier: 9.5,
    baseForm: "Base Naruto Uzumaki",
    baseTier: 5.4,
    role: "Striker",
    elements: ["Wind", "Yang"],
    speedStat: 96,
    iqStat: 84,
    baseSpeedStat: 76,
    baseIqStat: 78,
    styles: ["Six Paths Sage Mode", "Kurama Chakra Mode", "Shadow Clones"],
    signatureMove: "Baryon Rasengan",
  },
  {
    name: "Sasuke Uchiha",
    aliases: ["Sasuke"],
    universe: "Naruto",
    peakForm: "Rinnegan (Six Paths Power)",
    shortForm: "Rinnegan",
    peakTier: 9.4,
    baseForm: "Base Sasuke Uchiha",
    baseTier: 5.6,
    role: "Hax",
    elements: ["Fire", "Lightning", "Yin", "Yang"],
    speedStat: 96,
    iqStat: 92,
    baseSpeedStat: 82,
    baseIqStat: 88,
    styles: ["Rinnegan", "Sharingan", "Chidori"],
    signatureMove: "Indra's Arrow",
  },
  {
    name: "Kakashi Hatake",
    aliases: ["Kakashi"],
    universe: "Naruto",
    peakForm: "Double Mangekyo Sharingan (Sixth Hokage)",
    shortForm: "Double Mangekyo",
    peakTier: 8.5,
    baseForm: "Base Kakashi Hatake",
    baseTier: 5.8,
    role: "Strategist",
    elements: ["Lightning", "Earth", "Water"],
    speedStat: 90,
    iqStat: 96,
    baseSpeedStat: 84,
    baseIqStat: 94,
    styles: ["Sharingan", "Lightning Release", "Kamui"],
    signatureMove: "Kamui Raikiri",
  },
  {
    name: "Gaara",
    aliases: ["Gaara of the Desert", "Gaara [Kazekage]"],
    universe: "Naruto",
    peakForm: "Kazekage (Shukaku's Power)",
    shortForm: "Kazekage",
    peakTier: 8.3,
    baseForm: "Base Gaara",
    baseTier: 5.0,
    role: "Tank",
    elements: ["Earth", "Wind", "Sand"],
    speedStat: 72,
    iqStat: 88,
    baseSpeedStat: 58,
    baseIqStat: 82,
    styles: ["Sand Manipulation", "Absolute Defense", "Magnet Release"],
    signatureMove: "Sand Burial",
  },
  {
    name: "Boruto Uzumaki",
    aliases: ["Boruto", "Boruto [Two Blue Vortex]", "Boruto Uzumaki [Two Blue Vortex]"],
    universe: "Naruto",
    peakForm: "Two Blue Vortex (Karma)",
    shortForm: "Karma",
    peakTier: 9.2,
    baseForm: "Base Boruto Uzumaki",
    baseTier: 5.0,
    role: "Striker",
    elements: ["Lightning", "Wind", "Water", "Yin", "Yang"],
    speedStat: 95,
    iqStat: 86,
    baseSpeedStat: 80,
    baseIqStat: 80,
    styles: ["Karma", "Jougan", "Rasengan"],
    signatureMove: "Vanishing Rasengan",
  },
  {
    name: "Shikamaru Nara",
    aliases: ["Shikamaru"],
    universe: "Naruto",
    peakForm: "Prime Shikamaru Nara (Shadow Possession Mastery)",
    shortForm: "Shadow Mastery",
    peakTier: 5.8,
    baseForm: "Base Shikamaru Nara",
    baseTier: 4.6,
    role: "Strategist",
    elements: ["Shadow", "Earth"],
    speedStat: 62,
    iqStat: 99,
    baseSpeedStat: 56,
    baseIqStat: 98,
    styles: ["Shadow Possession", "Tactical Genius"],
    signatureMove: "Shadow Possession Jutsu",
  },
  {
    name: "Hinata Hyuga",
    aliases: ["Hinata", "Hinata Hyuuga"],
    universe: "Naruto",
    peakForm: "Twin Lion Fists (Hamura's Chakra)",
    shortForm: "Twin Lion Fists",
    peakTier: 6.4,
    baseForm: "Base Hinata Hyuga",
    baseTier: 4.3,
    role: "Striker",
    elements: ["Gentle Fist"],
    speedStat: 84,
    iqStat: 78,
    baseSpeedStat: 70,
    baseIqStat: 74,
    styles: ["Gentle Fist", "Byakugan"],
    signatureMove: "Twin Lion Fists",
  },
  {
    name: "Kiba Inuzuka",
    aliases: ["Kiba"],
    universe: "Naruto",
    peakForm: "Two-Headed Wolf (Fang Passing Fang)",
    shortForm: "Two-Headed Wolf",
    peakTier: 5.3,
    baseForm: "Base Kiba Inuzuka",
    baseTier: 4.0,
    role: "Striker",
    elements: ["Wind", "Beast"],
    speedStat: 86,
    iqStat: 56,
    baseSpeedStat: 76,
    baseIqStat: 52,
    styles: ["Beast Mimicry", "Taijutsu Master"],
    signatureMove: "Fang Passing Fang",
  },
  {
    name: "Itachi Uchiha",
    aliases: ["Itachi"],
    universe: "Naruto",
    peakForm: "Edo Tensei Itachi (Totsuka Blade)",
    shortForm: "Edo Tensei",
    peakTier: 8.6,
    baseForm: "Base Itachi Uchiha",
    baseTier: 6.4,
    role: "Hax",
    elements: ["Fire", "Yin"],
    speedStat: 90,
    iqStat: 98,
    baseSpeedStat: 82,
    baseIqStat: 96,
    styles: ["Mangekyo Sharingan", "Tsukuyomi", "Susanoo"],
    signatureMove: "Totsuka Blade",
  },
  {
    name: "Madara Uchiha",
    aliases: ["Madara"],
    universe: "Naruto",
    peakForm: "Six Paths Madara (Infinite Tsukuyomi)",
    shortForm: "Six Paths",
    peakTier: 9.8,
    baseForm: "Base Madara Uchiha",
    baseTier: 7.2,
    role: "Hax",
    elements: ["Fire", "Wind", "Yin", "Yang", "Wood"],
    speedStat: 94,
    iqStat: 96,
    baseSpeedStat: 84,
    baseIqStat: 92,
    styles: ["Rinnegan", "Susanoo", "Wood Release"],
    signatureMove: "Perfect Susanoo",
  },
  {
    name: "Hashirama Senju",
    aliases: ["Hashirama"],
    universe: "Naruto",
    peakForm: "Sage Mode Hashirama (Wood Golem)",
    shortForm: "Sage Mode",
    peakTier: 9.3,
    baseForm: "Base Hashirama Senju",
    baseTier: 7.0,
    role: "Tank",
    elements: ["Wood", "Earth", "Water"],
    speedStat: 86,
    iqStat: 92,
    baseSpeedStat: 78,
    baseIqStat: 88,
    styles: ["Wood Release", "Sage Mode", "Medical Ninjutsu"],
    signatureMove: "Wood Style: True Several Thousand Hands",
  },
  {
    name: "Obito Uchiha",
    aliases: ["Obito", "Tobi"],
    universe: "Naruto",
    peakForm: "Ten-Tails Jinchuriki Obito",
    shortForm: "Ten-Tails Jinchuriki",
    peakTier: 9.5,
    baseForm: "Base Obito Uchiha",
    baseTier: 6.2,
    role: "Hax",
    elements: ["Fire", "Yin", "Yang"],
    speedStat: 90,
    iqStat: 88,
    baseSpeedStat: 78,
    baseIqStat: 84,
    styles: ["Kamui", "Six Paths Power", "Sharingan"],
    signatureMove: "Kamui",
  },
  {
    name: "Nagato",
    aliases: ["Pain", "Pain (Nagato)"],
    universe: "Naruto",
    peakForm: "Edo Tensei Nagato (Rinnegan)",
    shortForm: "Rinnegan",
    peakTier: 9.0,
    baseForm: "Base Nagato",
    baseTier: 6.0,
    role: "Hax",
    elements: ["Yin", "Yang"],
    speedStat: 84,
    iqStat: 92,
    baseSpeedStat: 72,
    baseIqStat: 88,
    styles: ["Rinnegan", "Six Paths of Pain", "Almighty Push"],
    signatureMove: "Almighty Push",
  },
  {
    name: "Tsunade",
    aliases: ["Tsunade Senju"],
    universe: "Naruto",
    peakForm: "Hundred Healings (Byakugou)",
    shortForm: "Hundred Healings",
    peakTier: 7.8,
    baseForm: "Base Tsunade",
    baseTier: 5.5,
    role: "Healer",
    elements: ["Earth", "Medical"],
    speedStat: 82,
    iqStat: 90,
    baseSpeedStat: 72,
    baseIqStat: 88,
    styles: ["Hundred Healings", "Chakra Enhanced Strength", "Medical Ninjutsu"],
    signatureMove: "Heavenly Foot of Pain",
  },
  {
    name: "Jiraiya",
    aliases: ["Jiraiya the Gallant"],
    universe: "Naruto",
    peakForm: "Sage Mode Jiraiya",
    shortForm: "Sage Mode",
    peakTier: 8.0,
    baseForm: "Base Jiraiya",
    baseTier: 6.0,
    role: "Strategist",
    elements: ["Fire", "Earth", "Sage"],
    speedStat: 82,
    iqStat: 90,
    baseSpeedStat: 78,
    baseIqStat: 86,
    styles: ["Sage Mode", "Rasengan", "Toad Summoning"],
    signatureMove: "Rasengan",
  },
  {
    name: "Minato Namikaze",
    aliases: ["Minato", "Fourth Hokage"],
    universe: "Naruto",
    peakForm: "Edo Tensei Minato (Nine-Tails Chakra Mode)",
    shortForm: "KCM Minato",
    peakTier: 9.0,
    baseForm: "Base Minato Namikaze",
    baseTier: 6.6,
    role: "Striker",
    elements: ["Wind", "Lightning", "Yang"],
    speedStat: 100,
    iqStat: 94,
    baseSpeedStat: 92,
    baseIqStat: 90,
    styles: ["Flying Raijin", "Rasengan", "Nine-Tails Chakra"],
    signatureMove: "Flying Raijin: Rasengan",
  },
  {
    name: "Orochimaru",
    universe: "Naruto",
    peakForm: "Prime Orochimaru (Eight-Headed Serpent)",
    shortForm: "Eight-Headed Serpent",
    peakTier: 8.2,
    baseForm: "Base Orochimaru",
    baseTier: 6.2,
    role: "Hax",
    elements: ["Fire", "Wind", "Yin", "Snake"],
    speedStat: 84,
    iqStat: 96,
    baseSpeedStat: 76,
    baseIqStat: 94,
    styles: ["Snake Sage", "Edo Tensei", "Immortality"],
    signatureMove: "Eight-Headed Serpent",
  },
  {
    name: "Kabuto Yakushi",
    aliases: ["Kabuto", "Kabuto [Dragon Sage]"],
    universe: "Naruto",
    peakForm: "Dragon Sage Mode Kabuto",
    shortForm: "Dragon Sage",
    peakTier: 8.4,
    baseForm: "Base Kabuto Yakushi",
    baseTier: 5.0,
    role: "Healer",
    elements: ["Water", "Earth", "Yin", "Yang"],
    speedStat: 84,
    iqStat: 94,
    baseSpeedStat: 68,
    baseIqStat: 88,
    styles: ["Dragon Sage Mode", "Medical Ninjutsu", "Snake Summoning"],
    signatureMove: "Sage Art: White Rage Technique",
  },
  {
    name: "Yamato",
    aliases: ["Tenzou", "Yamato [Zetsu]"],
    universe: "Naruto",
    peakForm: "Zetsu-Enhanced Yamato (Wood Style)",
    shortForm: "Wood Style",
    peakTier: 7.0,
    baseForm: "Base Yamato",
    baseTier: 5.2,
    role: "Tank",
    elements: ["Wood", "Earth", "Water"],
    speedStat: 68,
    iqStat: 84,
    baseSpeedStat: 62,
    baseIqStat: 80,
    styles: ["Wood Release", "Tactical Support"],
    signatureMove: "Wood Style: Four Pillars House",
  },
  {
    name: "Haku",
    aliases: ["Haku (Naruto)"],
    universe: "Naruto",
    peakForm: "Demonic Mirroring Ice Crystals",
    shortForm: "Ice Crystals",
    peakTier: 6.2,
    baseForm: "Base Haku",
    baseTier: 4.6,
    role: "Striker",
    elements: ["Water", "Wind", "Ice"],
    speedStat: 94,
    iqStat: 80,
    baseSpeedStat: 82,
    baseIqStat: 76,
    styles: ["Ice Release", "Demonic Mirroring Ice Crystals"],
    signatureMove: "Thousand Flying Water Needles",
  },
  {
    name: "Anko Mitarashi",
    aliases: ["Anko"],
    universe: "Naruto",
    peakForm: "Prime Anko Mitarashi (Curse Mark of Heaven)",
    shortForm: "Curse Mark",
    peakTier: 5.2,
    baseForm: "Base Anko Mitarashi",
    baseTier: 4.2,
    role: "Hax",
    elements: ["Fire", "Earth", "Yin"],
    speedStat: 70,
    iqStat: 74,
    baseSpeedStat: 64,
    baseIqStat: 70,
    styles: ["Curse Mark", "Snake Summoning"],
    signatureMove: "Hidden Shadow Snake Hands",
  },
  {
    name: "Sarada Uchiha",
    aliases: ["Sarada", "Sarada [Mangekyo]"],
    universe: "Naruto",
    peakForm: "Mangekyo Sharingan Sarada (Two Blue Vortex)",
    shortForm: "Mangekyo",
    peakTier: 8.0,
    baseForm: "Base Sarada Uchiha",
    baseTier: 4.8,
    role: "Hax",
    elements: ["Fire", "Lightning", "Yin"],
    speedStat: 86,
    iqStat: 86,
    baseSpeedStat: 74,
    baseIqStat: 82,
    styles: ["Mangekyo Sharingan", "Chakra Enhanced Strength", "Chidori"],
    signatureMove: "Chidori",
  },
  {
    name: "Mitsuki",
    universe: "Naruto",
    peakForm: "Sage Mode Mitsuki",
    shortForm: "Sage Mode",
    peakTier: 7.4,
    baseForm: "Base Mitsuki",
    baseTier: 4.6,
    role: "Striker",
    elements: ["Lightning", "Wind", "Sage"],
    speedStat: 88,
    iqStat: 80,
    baseSpeedStat: 76,
    baseIqStat: 76,
    styles: ["Sage Transformation", "Snake", "Lightning Release"],
    signatureMove: "Sage Art: Lightning",
  },
  {
    name: "Kawaki",
    universe: "Naruto",
    peakForm: "Karma Kawaki (Kara Vessel)",
    shortForm: "Karma",
    peakTier: 9.0,
    baseForm: "Base Kawaki",
    baseTier: 4.8,
    role: "Striker",
    elements: ["Fire", "Yin", "Yang"],
    speedStat: 88,
    iqStat: 78,
    baseSpeedStat: 72,
    baseIqStat: 74,
    styles: ["Karma", "Body Modification"],
    signatureMove: "Destruction",
  },
  {
    name: "Neji Hyuga",
    aliases: ["Neji", "Neji Hyuuga"],
    universe: "Naruto",
    peakForm: "Great Ninja War Neji (Eight Trigrams)",
    shortForm: "Eight Trigrams",
    peakTier: 6.8,
    baseForm: "Base Neji Hyuga",
    baseTier: 4.6,
    role: "Striker",
    elements: ["Gentle Fist"],
    speedStat: 84,
    iqStat: 84,
    baseSpeedStat: 72,
    baseIqStat: 80,
    styles: ["Gentle Fist", "Byakugan", "Eight Trigrams"],
    signatureMove: "Eight Trigrams Sixty-Four Palms",
  },
  {
    name: "Choji Akimichi",
    aliases: ["Choji"],
    universe: "Naruto",
    peakForm: "Butterfly Mode Choji (Expansion Jutsu)",
    shortForm: "Butterfly Mode",
    peakTier: 6.6,
    baseForm: "Base Choji Akimichi",
    baseTier: 4.2,
    role: "Tank",
    elements: ["Earth", "Yang"],
    speedStat: 62,
    iqStat: 62,
    baseSpeedStat: 54,
    baseIqStat: 58,
    styles: ["Akimichi Expansion", "Taijutsu Master"],
    signatureMove: "Butterfly Bomb",
  },
  {
    name: "Ino Yamanaka",
    aliases: ["Ino"],
    universe: "Naruto",
    peakForm: "Ino Yamanaka (Mind Transfer Mastery)",
    shortForm: "Mind Transfer",
    peakTier: 6.0,
    baseForm: "Base Ino Yamanaka",
    baseTier: 4.0,
    role: "Strategist",
    elements: ["Yin", "Earth"],
    speedStat: 68,
    iqStat: 84,
    baseSpeedStat: 60,
    baseIqStat: 80,
    styles: ["Mind Transfer", "Medical Ninjutsu"],
    signatureMove: "Mind Body Switch Jutsu",
  },
  {
    name: "Shino Aburame",
    aliases: ["Shino"],
    universe: "Naruto",
    peakForm: "Shino Aburame (Kikaichu Swarm)",
    shortForm: "Kikaichu",
    peakTier: 5.8,
    baseForm: "Base Shino Aburame",
    baseTier: 4.0,
    role: "Strategist",
    elements: ["Earth", "Insect"],
    speedStat: 64,
    iqStat: 88,
    baseSpeedStat: 58,
    baseIqStat: 84,
    styles: ["Kikaichu", "Tactical Genius"],
    signatureMove: "Insect Sphere",
  },
  {
    name: "Tenten",
    universe: "Naruto",
    peakForm: "Tenten (Sage Tools Mastery)",
    shortForm: "Sage Tools",
    peakTier: 5.6,
    baseForm: "Base Tenten",
    baseTier: 3.8,
    role: "Striker",
    elements: ["Wind", "Weapons"],
    speedStat: 78,
    iqStat: 72,
    baseSpeedStat: 68,
    baseIqStat: 68,
    styles: ["Weapon Mastery", "Sage Tools"],
    signatureMove: "Rising Twin Dragons",
  },
  {
    name: "Temari",
    universe: "Naruto",
    peakForm: "Temari (Wind Scythe Mastery)",
    shortForm: "Wind Scythe",
    peakTier: 6.4,
    baseForm: "Base Temari",
    baseTier: 4.6,
    role: "Striker",
    elements: ["Wind"],
    speedStat: 76,
    iqStat: 86,
    baseSpeedStat: 66,
    baseIqStat: 82,
    styles: ["Wind Release", "Giant Fan"],
    signatureMove: "Wind Style: Great Sickle Weasel",
  },
  {
    name: "Kankuro",
    universe: "Naruto",
    peakForm: "Kankuro (Puppet Mastery)",
    shortForm: "Puppet Mastery",
    peakTier: 6.0,
    baseForm: "Base Kankuro",
    baseTier: 4.4,
    role: "Hax",
    elements: ["Puppets", "Poison"],
    speedStat: 68,
    iqStat: 84,
    baseSpeedStat: 60,
    baseIqStat: 80,
    styles: ["Puppet Mastery", "Poison"],
    signatureMove: "Crow Puppet",
  },
  {
    name: "Zabuza Momochi",
    aliases: ["Zabuza"],
    universe: "Naruto",
    peakForm: "Zabuza Momochi (Executioner's Blade)",
    shortForm: "Demon of the Mist",
    peakTier: 6.6,
    baseForm: "Base Zabuza",
    baseTier: 4.8,
    role: "Striker",
    elements: ["Water"],
    speedStat: 80,
    iqStat: 82,
    baseSpeedStat: 70,
    baseIqStat: 78,
    styles: ["Silent Killing", "Water Release", "Weapon Mastery"],
    signatureMove: "Water Dragon Jutsu",
  },
  {
    name: "Might Duy",
    aliases: ["Might Dai"],
    universe: "Naruto",
    peakForm: "Eighth Gate of Death (Might Duy)",
    shortForm: "Eighth Gate",
    peakTier: 9.0,
    baseForm: "Base Might Duy",
    baseTier: 4.8,
    role: "Striker",
    elements: [],
    speedStat: 95,
    iqStat: 70,
    baseSpeedStat: 68,
    baseIqStat: 64,
    styles: ["Eight Inner Gates", "Taijutsu Master"],
    signatureMove: "Night Guy",
  },
  {
    name: "Kisame Hoshigaki",
    aliases: ["Kisame"],
    universe: "Naruto",
    peakForm: "Kisame Hoshigaki (Samehada Fusion)",
    shortForm: "Samehada Fusion",
    peakTier: 8.2,
    baseForm: "Base Kisame Hoshigaki",
    baseTier: 6.0,
    role: "Tank",
    elements: ["Water"],
    speedStat: 84,
    iqStat: 82,
    baseSpeedStat: 76,
    baseIqStat: 78,
    styles: ["Seven Ninja Swordsmen", "Water Release", "Samehada"],
    signatureMove: "Great Exploding Water Colliding Wave",
  },
  {
    name: "Deidara",
    universe: "Naruto",
    peakForm: "Deidara (C0 Clay Explosion)",
    shortForm: "C0",
    peakTier: 7.6,
    baseForm: "Base Deidara",
    baseTier: 5.6,
    role: "Hax",
    elements: ["Earth", "Explosion"],
    speedStat: 82,
    iqStat: 78,
    baseSpeedStat: 74,
    baseIqStat: 74,
    styles: ["Explosion Release", "Clay"],
    signatureMove: "C0",
  },
  {
    name: "Sasori",
    universe: "Naruto",
    peakForm: "Sasori (Hundred Puppet Army)",
    shortForm: "Hundred Puppets",
    peakTier: 7.8,
    baseForm: "Base Sasori",
    baseTier: 5.8,
    role: "Hax",
    elements: ["Earth", "Puppets", "Poison"],
    speedStat: 76,
    iqStat: 90,
    baseSpeedStat: 68,
    baseIqStat: 86,
    styles: ["Puppet Mastery", "Poison"],
    signatureMove: "Red Secret Technique: Performance of a Hundred Puppets",
  },
  {
    name: "Konan",
    universe: "Naruto",
    peakForm: "Konan (600 Billion Paper Bombs)",
    shortForm: "Paper Ocean",
    peakTier: 8.0,
    baseForm: "Base Konan",
    baseTier: 5.4,
    role: "Hax",
    elements: ["Paper", "Water"],
    speedStat: 84,
    iqStat: 86,
    baseSpeedStat: 74,
    baseIqStat: 82,
    styles: ["Paper Ninjutsu", "Tactical Genius"],
    signatureMove: "Paper Person of God Technique",
  },

  /* ----------------------------- Dragon Ball ---------------------------- */
  {
    name: "Goku",
    aliases: ["Son Goku", "Kakarot"],
    universe: "Dragon Ball",
    peakForm: "Mastered Ultra Instinct",
    shortForm: "Ultra Instinct",
    peakTier: 10.0,
    baseForm: "Base Goku",
    baseTier: 6.2,
    role: "Striker",
    elements: ["Ki"],
    speedStat: 100,
    iqStat: 88,
    baseSpeedStat: 80,
    baseIqStat: 76,
    styles: ["Ultra Instinct", "Super Saiyan", "Kamehameha"],
    signatureMove: "Kamehameha",
  },
  {
    name: "Vegeta",
    aliases: ["Prince Vegeta"],
    universe: "Dragon Ball",
    peakForm: "Ultra Ego",
    shortForm: "Ultra Ego",
    peakTier: 9.9,
    baseForm: "Base Vegeta",
    baseTier: 6.1,
    role: "Striker",
    elements: ["Ki"],
    speedStat: 98,
    iqStat: 92,
    baseSpeedStat: 78,
    baseIqStat: 86,
    styles: ["Ultra Ego", "Super Saiyan", "Final Flash"],
    signatureMove: "Final Flash",
  },
  {
    name: "Gohan",
    universe: "Dragon Ball",
    peakForm: "Beast Gohan",
    shortForm: "Beast",
    peakTier: 9.7,
    baseForm: "Base Gohan",
    baseTier: 5.4,
    role: "Striker",
    elements: ["Ki"],
    speedStat: 96,
    iqStat: 86,
    baseSpeedStat: 74,
    baseIqStat: 82,
    styles: ["Beast", "Super Saiyan", "Kamehameha"],
    signatureMove: "Special Beam Cannon",
  },
  {
    name: "Frieza",
    universe: "Dragon Ball",
    peakForm: "Black Frieza",
    shortForm: "Black Frieza",
    peakTier: 9.8,
    baseForm: "Base Frieza",
    baseTier: 6.0,
    role: "Hax",
    elements: ["Ki"],
    speedStat: 96,
    iqStat: 92,
    baseSpeedStat: 78,
    baseIqStat: 88,
    styles: ["Black Frieza", "Golden Frieza", "Death Beam"],
    signatureMove: "Death Ball",
  },
  {
    name: "Piccolo",
    universe: "Dragon Ball",
    peakForm: "Orange Piccolo",
    shortForm: "Orange",
    peakTier: 9.2,
    baseForm: "Base Piccolo",
    baseTier: 5.6,
    role: "Strategist",
    elements: ["Ki"],
    speedStat: 88,
    iqStat: 92,
    baseSpeedStat: 72,
    baseIqStat: 88,
    styles: ["Namekian Fusion", "Special Beam Cannon"],
    signatureMove: "Special Beam Cannon",
  },
  {
    name: "Beerus",
    universe: "Dragon Ball",
    peakForm: "God of Destruction (Hakai)",
    shortForm: "Hakai",
    peakTier: 10.0,
    baseForm: "Base Beerus",
    baseTier: 7.0,
    role: "Hax",
    elements: ["Ki", "Divine"],
    speedStat: 98,
    iqStat: 90,
    baseSpeedStat: 86,
    baseIqStat: 86,
    styles: ["Hakai", "Ultra Instinct", "God Ki"],
    signatureMove: "Hakai",
  },

  /* ------------------------------ One Piece ----------------------------- */
  {
    name: "Monkey D. Luffy",
    aliases: ["Luffy"],
    universe: "One Piece",
    peakForm: "Gear 5 (Sun God Nika)",
    shortForm: "Gear 5",
    peakTier: 9.9,
    baseForm: "Base Luffy",
    baseTier: 5.6,
    role: "Striker",
    elements: ["Rubber", "Haki"],
    speedStat: 96,
    iqStat: 82,
    baseSpeedStat: 78,
    baseIqStat: 74,
    styles: ["Gear 5", "Conqueror's Haki", "Armament Haki"],
    signatureMove: "Bajrang Gun",
  },
  {
    name: "Roronoa Zoro",
    aliases: ["Zoro"],
    universe: "One Piece",
    peakForm: "King of Hell (Three Sword Style)",
    shortForm: "King of Hell",
    peakTier: 9.3,
    baseForm: "Base Zoro",
    baseTier: 5.4,
    role: "Striker",
    elements: ["Haki", "Weapons"],
    speedStat: 92,
    iqStat: 80,
    baseSpeedStat: 76,
    baseIqStat: 74,
    styles: ["Three Sword Style", "Armament Haki", "Conqueror's Haki"],
    signatureMove: "Asura: Nine Sword Style",
  },
  {
    name: "Sanji",
    universe: "One Piece",
    peakForm: "Ifrit Jambe (Exoskeleton)",
    shortForm: "Ifrit Jambe",
    peakTier: 9.0,
    baseForm: "Base Sanji",
    baseTier: 5.2,
    role: "Striker",
    elements: ["Fire", "Haki"],
    speedStat: 95,
    iqStat: 86,
    baseSpeedStat: 82,
    baseIqStat: 82,
    styles: ["Black Leg Style", "Armament Haki", "Exoskeleton"],
    signatureMove: "Diable Jambe: Ifrit Jambe",
  },
  {
    name: "Kaido",
    universe: "One Piece",
    peakForm: "Hybrid Form (Flame Clouds)",
    shortForm: "Hybrid Kaido",
    peakTier: 9.8,
    baseForm: "Base Kaido",
    baseTier: 6.8,
    role: "Tank",
    elements: ["Fire", "Thunder", "Haki"],
    speedStat: 92,
    iqStat: 82,
    baseSpeedStat: 78,
    baseIqStat: 78,
    styles: ["Uo Uo no Mi", "Conqueror's Haki", "Thunder Bagua"],
    signatureMove: "Thunder Bagua",
  },
  {
    name: "Edward Newgate",
    aliases: ["Whitebeard"],
    universe: "One Piece",
    peakForm: "Prime Whitebeard (Gura Gura no Mi)",
    shortForm: "Prime Whitebeard",
    peakTier: 9.8,
    baseForm: "Base Whitebeard",
    baseTier: 6.8,
    role: "Tank",
    elements: ["Quake", "Haki"],
    speedStat: 88,
    iqStat: 86,
    baseSpeedStat: 72,
    baseIqStat: 82,
    styles: ["Gura Gura no Mi", "Conqueror's Haki", "Bisento"],
    signatureMove: "Quake Punch",
  },
  {
    name: "Shanks",
    universe: "One Piece",
    peakForm: "Red-Haired Emperor (Divine Departure)",
    shortForm: "Divine Departure",
    peakTier: 9.7,
    baseForm: "Base Shanks",
    baseTier: 6.6,
    role: "Striker",
    elements: ["Haki"],
    speedStat: 94,
    iqStat: 92,
    baseSpeedStat: 82,
    baseIqStat: 88,
    styles: ["Conqueror's Haki", "Observation Haki", "Divine Departure"],
    signatureMove: "Divine Departure",
  },
  {
    name: "Marshall D. Teach",
    aliases: ["Blackbeard"],
    universe: "One Piece",
    peakForm: "Yami Yami no Mi (Black Vortex)",
    shortForm: "Black Vortex",
    peakTier: 9.2,
    baseForm: "Base Blackbeard",
    baseTier: 6.0,
    role: "Hax",
    elements: ["Darkness", "Quake"],
    speedStat: 82,
    iqStat: 88,
    baseSpeedStat: 72,
    baseIqStat: 84,
    styles: ["Yami Yami no Mi", "Gura Gura no Mi", "Haki"],
    signatureMove: "Black Vortex",
  },
  {
    name: "Trafalgar Law",
    aliases: ["Law"],
    universe: "One Piece",
    peakForm: "Awakened Ope Ope no Mi (K-ROOM)",
    shortForm: "Awakening",
    peakTier: 8.8,
    baseForm: "Base Trafalgar Law",
    baseTier: 5.4,
    role: "Hax",
    elements: ["Room", "Haki"],
    speedStat: 88,
    iqStat: 94,
    baseSpeedStat: 78,
    baseIqStat: 90,
    styles: ["Ope Ope no Mi", "Awakening", "Haki"],
    signatureMove: "K-ROOM: Shock Knife",
  },

  /* ----------------------------- Demon Slayer ---------------------------- */
  {
    name: "Tanjiro Kamado",
    aliases: ["Tanjiro"],
    universe: "Demon Slayer",
    peakForm: "Sun Breathing (Hinokami Kagura)",
    shortForm: "Sun Breathing",
    peakTier: 7.6,
    baseForm: "Base Tanjiro Kamado",
    baseTier: 4.8,
    role: "Striker",
    elements: ["Fire", "Water", "Sun"],
    speedStat: 88,
    iqStat: 84,
    baseSpeedStat: 74,
    baseIqStat: 78,
    styles: ["Sun Breathing", "Water Breathing", "Demon Slayer Mark"],
    signatureMove: "Hinokami Kagura: Sunflower Thrust",
  },
  {
    name: "Yoriichi Tsugikuni",
    aliases: ["Yoriichi"],
    universe: "Demon Slayer",
    peakForm: "Sun Breathing (Transparent World)",
    shortForm: "Sun Breathing",
    peakTier: 9.9,
    baseForm: "Base Yoriichi Tsugikuni",
    baseTier: 7.4,
    role: "Striker",
    elements: ["Sun"],
    speedStat: 99,
    iqStat: 94,
    baseSpeedStat: 86,
    baseIqStat: 90,
    styles: ["Sun Breathing", "Transparent World", "Demon Slayer Mark"],
    signatureMove: "Sun Breathing: Thirteenth Form",
  },
  {
    name: "Muzan Kibutsuji",
    aliases: ["Muzan"],
    universe: "Demon Slayer",
    peakForm: "Demon King (Battle Form)",
    shortForm: "Demon King",
    peakTier: 9.8,
    baseForm: "Base Muzan Kibutsuji",
    baseTier: 7.0,
    role: "Hax",
    elements: ["Blood Demon Art"],
    speedStat: 96,
    iqStat: 92,
    baseSpeedStat: 84,
    baseIqStat: 88,
    styles: ["Blood Demon Art", "Demon King", "Regeneration"],
    signatureMove: "Biokenesis Whirlwind",
  },
  {
    name: "Kyojuro Rengoku",
    aliases: ["Rengoku"],
    universe: "Demon Slayer",
    peakForm: "Flame Breathing (Ninth Form)",
    shortForm: "Flame Breathing",
    peakTier: 7.8,
    baseForm: "Base Kyojuro Rengoku",
    baseTier: 5.2,
    role: "Striker",
    elements: ["Fire"],
    speedStat: 88,
    iqStat: 82,
    baseSpeedStat: 76,
    baseIqStat: 78,
    styles: ["Flame Breathing", "Total Concentration"],
    signatureMove: "Flame Breathing: Rengoku",
  },
  {
    name: "Giyu Tomioka",
    aliases: ["Giyu"],
    universe: "Demon Slayer",
    peakForm: "Water Breathing (Dead Calm)",
    shortForm: "Water Breathing",
    peakTier: 7.8,
    baseForm: "Base Giyu Tomioka",
    baseTier: 5.0,
    role: "Striker",
    elements: ["Water"],
    speedStat: 90,
    iqStat: 84,
    baseSpeedStat: 78,
    baseIqStat: 80,
    styles: ["Water Breathing", "Dead Calm", "Total Concentration"],
    signatureMove: "Water Breathing: Dead Calm",
  },
  {
    name: "Shinobu Kocho",
    aliases: ["Shinobu"],
    universe: "Demon Slayer",
    peakForm: "Insect Breathing (Wisteria Poison)",
    shortForm: "Insect Breathing",
    peakTier: 7.2,
    baseForm: "Base Shinobu Kocho",
    baseTier: 4.6,
    role: "Healer",
    elements: ["Poison", "Insect"],
    speedStat: 92,
    iqStat: 92,
    baseSpeedStat: 80,
    baseIqStat: 88,
    styles: ["Insect Breathing", "Wisteria Poison", "Medical Knowledge"],
    signatureMove: "Insect Breathing: Butterfly Dance",
  },
  {
    name: "Kokushibo",
    aliases: ["Upper Moon One", "Michikatsu Tsugikuni"],
    universe: "Demon Slayer",
    peakForm: "Moon Breathing (Demon Slayer Mark)",
    shortForm: "Moon Breathing",
    peakTier: 9.5,
    baseForm: "Base Kokushibo",
    baseTier: 7.2,
    role: "Striker",
    elements: ["Moon", "Blood Demon Art"],
    speedStat: 96,
    iqStat: 90,
    baseSpeedStat: 84,
    baseIqStat: 86,
    styles: ["Moon Breathing", "Demon Slayer Mark", "Transparent World"],
    signatureMove: "Moon Breathing: Sixteenth Form",
  },

  /* ------------------------------- Bleach ------------------------------- */
  {
    name: "Ichigo Kurosaki",
    aliases: ["Ichigo"],
    universe: "Bleach",
    peakForm: "True Bankai (Horn of Salvation)",
    shortForm: "True Bankai",
    peakTier: 9.9,
    baseForm: "Base Ichigo Kurosaki",
    baseTier: 5.2,
    role: "Striker",
    elements: ["Spirit", "Hollow", "Quincy"],
    speedStat: 98,
    iqStat: 82,
    baseSpeedStat: 82,
    baseIqStat: 76,
    styles: ["Bankai", "Hollowfication", "Quincy Powers"],
    signatureMove: "Getsuga Tensho",
  },
  {
    name: "Sosuke Aizen",
    aliases: ["Aizen"],
    universe: "Bleach",
    peakForm: "Hogyoku Fusion (Muken)",
    shortForm: "Hogyoku Fusion",
    peakTier: 9.9,
    baseForm: "Base Sosuke Aizen",
    baseTier: 6.4,
    role: "Hax",
    elements: ["Spirit", "Illusion"],
    speedStat: 94,
    iqStat: 100,
    baseSpeedStat: 84,
    baseIqStat: 99,
    styles: ["Kyoka Suigetsu", "Hogyoku", "Kido"],
    signatureMove: "Kyoka Suigetsu",
  },
  {
    name: "Genryusai Shigekuni Yamamoto",
    aliases: ["Yamamoto"],
    universe: "Bleach",
    peakForm: "Bankai: Zanka no Tachi",
    shortForm: "Zanka no Tachi",
    peakTier: 9.8,
    baseForm: "Base Yamamoto",
    baseTier: 6.8,
    role: "Tank",
    elements: ["Fire", "Spirit"],
    speedStat: 88,
    iqStat: 94,
    baseSpeedStat: 74,
    baseIqStat: 90,
    styles: ["Bankai", "Fire Release", "Shinigami Arts"],
    signatureMove: "Zanka no Tachi: East",
  },
  {
    name: "Kenpachi Zaraki",
    aliases: ["Kenpachi"],
    universe: "Bleach",
    peakForm: "Shikai: Nozarashi (Bankai)",
    shortForm: "Bankai",
    peakTier: 9.6,
    baseForm: "Base Kenpachi Zaraki",
    baseTier: 6.6,
    role: "Striker",
    elements: ["Spirit"],
    speedStat: 92,
    iqStat: 64,
    baseSpeedStat: 80,
    baseIqStat: 60,
    styles: ["Bankai", "Shinigami Arts", "Zanjutsu"],
    signatureMove: "Nozarashi: Bankai Slash",
  },
  {
    name: "Byakuya Kuchiki",
    aliases: ["Byakuya"],
    universe: "Bleach",
    peakForm: "Bankai: Senbonzakura Kageyoshi",
    shortForm: "Bankai",
    peakTier: 9.0,
    baseForm: "Base Byakuya Kuchiki",
    baseTier: 6.0,
    role: "Strategist",
    elements: ["Spirit"],
    speedStat: 92,
    iqStat: 92,
    baseSpeedStat: 82,
    baseIqStat: 88,
    styles: ["Bankai", "Shunpo", "Kido"],
    signatureMove: "Senbonzakura Kageyoshi",
  },

  /* ---------------------------- Jujutsu Kaisen -------------------------- */
  {
    name: "Satoru Gojo",
    aliases: ["Gojo", "Satoru Gojo"],
    universe: "Jujutsu Kaisen",
    peakForm: "Limitless (Unlimited Void)",
    shortForm: "Limitless",
    peakTier: 10.0,
    baseForm: "Base Satoru Gojo",
    baseTier: 7.0,
    role: "Hax",
    elements: ["Cursed Energy", "Infinity"],
    speedStat: 98,
    iqStat: 96,
    baseSpeedStat: 86,
    baseIqStat: 92,
    styles: ["Limitless", "Six Eyes", "Domain Expansion"],
    signatureMove: "Hollow Purple",
  },
  {
    name: "Ryomen Sukuna",
    aliases: ["Sukuna"],
    universe: "Jujutsu Kaisen",
    peakForm: "Heian Era Form (Malevolent Shrine)",
    shortForm: "Heian Form",
    peakTier: 10.0,
    baseForm: "Base Ryomen Sukuna",
    baseTier: 7.0,
    role: "Hax",
    elements: ["Cursed Energy", "Fire"],
    speedStat: 98,
    iqStat: 96,
    baseSpeedStat: 86,
    baseIqStat: 92,
    styles: ["Dismantle", "Cleave", "Domain Expansion"],
    signatureMove: "Malevolent Shrine",
  },
  {
    name: "Yuta Okkotsu",
    aliases: ["Yuta"],
    universe: "Jujutsu Kaisen",
    peakForm: "Copy (Rika Fully Manifested)",
    shortForm: "Rika",
    peakTier: 9.6,
    baseForm: "Base Yuta Okkotsu",
    baseTier: 5.8,
    role: "Hax",
    elements: ["Cursed Energy"],
    speedStat: 92,
    iqStat: 88,
    baseSpeedStat: 78,
    baseIqStat: 84,
    styles: ["Copy", "Reverse Cursed Technique", "Domain Expansion"],
    signatureMove: "Pure Love Beam",
  },
  {
    name: "Yuji Itadori",
    aliases: ["Yuji"],
    universe: "Jujutsu Kaisen",
    peakForm: "Sukuna's Vessel (Black Flash)",
    shortForm: "Black Flash",
    peakTier: 8.8,
    baseForm: "Base Yuji Itadori",
    baseTier: 4.8,
    role: "Striker",
    elements: ["Cursed Energy"],
    speedStat: 90,
    iqStat: 78,
    baseSpeedStat: 76,
    baseIqStat: 72,
    styles: ["Divergent Fist", "Black Flash", "Reverse Cursed Technique"],
    signatureMove: "Black Flash",
  },
  {
    name: "Megumi Fushiguro",
    aliases: ["Megumi"],
    universe: "Jujutsu Kaisen",
    peakForm: "Ten Shadows (Mahoraga)",
    shortForm: "Mahoraga",
    peakTier: 9.0,
    baseForm: "Base Megumi Fushiguro",
    baseTier: 4.8,
    role: "Strategist",
    elements: ["Shadow", "Cursed Energy"],
    speedStat: 84,
    iqStat: 90,
    baseSpeedStat: 72,
    baseIqStat: 86,
    styles: ["Ten Shadows Technique", "Domain Expansion"],
    signatureMove: "Eight-Handled Sword Divergent Sila Divine General Mahoraga",
  },
  {
    name: "Maki Zenin",
    aliases: ["Maki"],
    universe: "Jujutsu Kaisen",
    peakForm: "Heavenly Restriction (Split Soul Katana)",
    shortForm: "Heavenly Restriction",
    peakTier: 9.2,
    baseForm: "Base Maki Zenin",
    baseTier: 4.6,
    role: "Striker",
    elements: ["Cursed Tools"],
    speedStat: 96,
    iqStat: 82,
    baseSpeedStat: 80,
    baseIqStat: 78,
    styles: ["Heavenly Restriction", "Weapon Mastery", "Taijutsu Master"],
    signatureMove: "Split Soul Katana",
  },

  /* --------------------------- My Hero Academia ------------------------- */
  {
    name: "Izuku Midoriya",
    aliases: ["Deku"],
    universe: "My Hero Academia",
    peakForm: "One For All: Full Cowl 100% (Gearshift)",
    shortForm: "Full Cowl 100%",
    peakTier: 9.4,
    baseForm: "Base Izuku Midoriya",
    baseTier: 4.6,
    role: "Striker",
    elements: ["Quirk", "Kinetic"],
    speedStat: 96,
    iqStat: 90,
    baseSpeedStat: 78,
    baseIqStat: 86,
    styles: ["One For All", "Full Cowl", "Gearshift"],
    signatureMove: "United States of Smash",
  },
  {
    name: "All Might",
    aliases: ["Toshinori Yagi"],
    universe: "My Hero Academia",
    peakForm: "Prime All Might (One For All)",
    shortForm: "Prime All Might",
    peakTier: 9.6,
    baseForm: "Base All Might",
    baseTier: 5.8,
    role: "Striker",
    elements: ["Quirk"],
    speedStat: 98,
    iqStat: 88,
    baseSpeedStat: 80,
    baseIqStat: 84,
    styles: ["One For All", "Smash", "Symbol of Peace"],
    signatureMove: "United States of Smash",
  },
  {
    name: "Tomura Shigaraki",
    aliases: ["Shigaraki"],
    universe: "My Hero Academia",
    peakForm: "All For One (Complete Body)",
    shortForm: "Complete Body",
    peakTier: 9.7,
    baseForm: "Base Tomura Shigaraki",
    baseTier: 5.4,
    role: "Hax",
    elements: ["Quirk", "Decay"],
    speedStat: 94,
    iqStat: 88,
    baseSpeedStat: 76,
    baseIqStat: 84,
    styles: ["All For One", "Decay", "Regeneration"],
    signatureMove: "Decay",
  },
  {
    name: "Katsuki Bakugo",
    aliases: ["Bakugo"],
    universe: "My Hero Academia",
    peakForm: "Cluster (Explosion Awakening)",
    shortForm: "Cluster",
    peakTier: 8.8,
    baseForm: "Base Katsuki Bakugo",
    baseTier: 5.0,
    role: "Striker",
    elements: ["Explosion"],
    speedStat: 92,
    iqStat: 88,
    baseSpeedStat: 80,
    baseIqStat: 84,
    styles: ["Explosion", "Cluster", "Tactical Genius"],
    signatureMove: "Howitzer Impact: Cluster",
  },

  /* ---------------------------- Attack on Titan ------------------------- */
  {
    name: "Eren Yeager",
    aliases: ["Eren", "Eren Jaeger"],
    universe: "Attack on Titan",
    peakForm: "Founding Titan (Path's Power)",
    shortForm: "Founding Titan",
    peakTier: 9.2,
    baseForm: "Base Eren Yeager",
    baseTier: 4.4,
    role: "Tank",
    elements: ["Titan"],
    speedStat: 76,
    iqStat: 82,
    baseSpeedStat: 66,
    baseIqStat: 78,
    styles: ["Attack Titan", "Founding Titan", "Hardening"],
    signatureMove: "Rumbling",
  },
  {
    name: "Levi Ackerman",
    aliases: ["Levi"],
    universe: "Attack on Titan",
    peakForm: "Ackerman Awakening (Omni-Directional Mobility)",
    shortForm: "Ackerman",
    peakTier: 8.4,
    baseForm: "Base Levi Ackerman",
    baseTier: 5.2,
    role: "Striker",
    elements: ["Weapons"],
    speedStat: 98,
    iqStat: 94,
    baseSpeedStat: 86,
    baseIqStat: 90,
    styles: ["Ackerman Awakening", "Weapon Mastery", "Tactical Genius"],
    signatureMove: "Spinning Slash",
  },
  {
    name: "Mikasa Ackerman",
    aliases: ["Mikasa"],
    universe: "Attack on Titan",
    peakForm: "Ackerman Awakening (Thunder Spears)",
    shortForm: "Ackerman",
    peakTier: 8.0,
    baseForm: "Base Mikasa Ackerman",
    baseTier: 4.8,
    role: "Striker",
    elements: ["Weapons"],
    speedStat: 94,
    iqStat: 82,
    baseSpeedStat: 82,
    baseIqStat: 78,
    styles: ["Ackerman Awakening", "Weapon Mastery"],
    signatureMove: "Thunder Spear Strike",
  },

  /* ---------------------------- Chainsaw Man ---------------------------- */
  {
    name: "Denji",
    universe: "Chainsaw Man",
    peakForm: "Chainsaw Devil (Hero of Hell)",
    shortForm: "Hero of Hell",
    peakTier: 9.2,
    baseForm: "Base Denji",
    baseTier: 4.6,
    role: "Striker",
    elements: ["Blood", "Chainsaw"],
    speedStat: 92,
    iqStat: 58,
    baseSpeedStat: 76,
    baseIqStat: 54,
    styles: ["Chainsaw Devil", "Regeneration"],
    signatureMove: "Chainsaw Rush",
  },
  {
    name: "Makima",
    universe: "Chainsaw Man",
    peakForm: "Control Devil (Conquest)",
    shortForm: "Control Devil",
    peakTier: 9.8,
    baseForm: "Base Makima",
    baseTier: 5.6,
    role: "Hax",
    elements: ["Control"],
    speedStat: 84,
    iqStat: 98,
    baseSpeedStat: 72,
    baseIqStat: 94,
    styles: ["Control Devil", "Contract", "Bang"],
    signatureMove: "Bang",
  },
  {
    name: "Power",
    universe: "Chainsaw Man",
    peakForm: "Blood Fiend (Full Power)",
    shortForm: "Blood Fiend",
    peakTier: 7.6,
    baseForm: "Base Power",
    baseTier: 4.6,
    role: "Striker",
    elements: ["Blood"],
    speedStat: 86,
    iqStat: 62,
    baseSpeedStat: 74,
    baseIqStat: 58,
    styles: ["Blood Fiend", "Blood Manipulation"],
    signatureMove: "Blood Hammer",
  },

  /* ------------------------------ Black Clover -------------------------- */
  {
    name: "Asta",
    universe: "Black Clover",
    peakForm: "Devil Union (Black Asta)",
    shortForm: "Devil Union",
    peakTier: 9.2,
    baseForm: "Base Asta",
    baseTier: 4.4,
    role: "Striker",
    elements: ["Anti-Magic", "Sword"],
    speedStat: 94,
    iqStat: 72,
    baseSpeedStat: 78,
    baseIqStat: 66,
    styles: ["Anti-Magic", "Devil Union", "Weapon Mastery"],
    signatureMove: "Black Divider",
  },
  {
    name: "Yami Sukehiro",
    universe: "Black Clover",
    peakForm: "Dark Magic (Mana Zone)",
    shortForm: "Mana Zone",
    peakTier: 9.2,
    baseForm: "Base Yami Sukehiro",
    baseTier: 6.0,
    role: "Striker",
    elements: ["Darkness"],
    speedStat: 88,
    iqStat: 86,
    baseSpeedStat: 78,
    baseIqStat: 82,
    styles: ["Dark Magic", "Mana Zone", "Weapon Mastery"],
    signatureMove: "Black Hole",
  },
  {
    name: "Yuno",
    universe: "Black Clover",
    peakForm: "Star Magic (Spirit Dive)",
    shortForm: "Star Magic",
    peakTier: 9.0,
    baseForm: "Base Yuno",
    baseTier: 5.2,
    role: "Striker",
    elements: ["Wind", "Star"],
    speedStat: 90,
    iqStat: 88,
    baseSpeedStat: 78,
    baseIqStat: 84,
    styles: ["Wind Magic", "Star Magic", "Spirit Dive"],
    signatureMove: "Spirit of Zephyr",
  },
  {
    name: "Licht",
    aliases: ["Patry"],
    universe: "Black Clover",
    peakForm: "Demon Light (Perfect Form)",
    shortForm: "Demon Light",
    peakTier: 9.0,
    baseForm: "Base Licht",
    baseTier: 5.8,
    role: "Hax",
    elements: ["Light", "Sword"],
    speedStat: 94,
    iqStat: 86,
    baseSpeedStat: 82,
    baseIqStat: 82,
    styles: ["Light Magic", "Demon Form", "Weapon Mastery"],
    signatureMove: "Demon Light: Spear",
  },
];

/* -------------------------------------------------------------------------
 * Normalisation and lookup
 * ----------------------------------------------------------------------- */

function normalizeNameKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const PROFILE_BY_NAME = new Map<string, CanonicalAnimeProfile>();

for (const profile of CANONICAL_PROFILES) {
  for (const key of [profile.name, ...(profile.aliases ?? [])]) {
    const normalized = normalizeNameKey(key);
    if (normalized && !PROFILE_BY_NAME.has(normalized)) {
      PROFILE_BY_NAME.set(normalized, profile);
    }
  }
}

const ANIME_UNIVERSE_KEYS = new Set(
  [
    "Naruto",
    "Boruto",
    "Boruto Naruto Next Generations",
    "Dragon Ball",
    "Dragon Ball Z",
    "Dragon Ball Super",
    "Dragon Ball GT",
    "Demon Slayer",
    "Demon Slayer Kimetsu no Yaiba",
    "Kimetsu no Yaiba",
    "Black Clover",
    "One Piece",
    "Bleach",
    "Jujutsu Kaisen",
    "My Hero Academia",
    "Boku no Hero Academia",
    "Attack on Titan",
    "Shingeki no Kyojin",
    "Fullmetal Alchemist",
    "Hunter x Hunter",
    "Death Note",
    "Chainsaw Man",
    "Tokyo Ghoul",
    "One Punch Man",
    "Fairy Tail",
    "Sword Art Online",
    "Spy x Family",
    "Doraemon",
    "Shinchan",
    "Crayon Shin-chan",
    "Ninja Hattori",
    "Perman",
    "Beyblade",
  ].map(normalizeNameKey)
);

export function isAnimeUniverse(universe: string | undefined): boolean {
  if (!universe) return false;
  const key = normalizeNameKey(universe);
  if (!key) return false;
  if (ANIME_UNIVERSE_KEYS.has(key)) return true;

  // Match season/part variants such as "Naruto Shippuden" or
  // "Dragon Ball Super: Broly" against the known franchise names.
  for (const universeKey of ANIME_UNIVERSE_KEYS) {
    if (universeKey.length < 4) continue;
    if (key.startsWith(`${universeKey} `) || universeKey.startsWith(`${key} `)) {
      return true;
    }
  }
  return false;
}

export function findCanonicalAnimeProfile(
  name: string
): CanonicalAnimeProfile | null {
  const key = normalizeNameKey(name);
  if (!key) return null;
  return PROFILE_BY_NAME.get(key) ?? null;
}

export function isCanonicalAnimeCharacter(name: string): boolean {
  return findCanonicalAnimeProfile(name) !== null;
}

/* -------------------------------------------------------------------------
 * Fallback signal extraction (for characters outside the canonical catalogue)
 * ----------------------------------------------------------------------- */

const TIER_PEAK_BASE: Record<StrengthTier, number> = {
  average: 3.0,
  strong: 4.4,
  very_strong: 5.9,
  rare_elite: 7.6,
  legendary: 9.0,
};

interface FormSignal {
  pattern: RegExp;
  peakForm: string;
  shortForm: string;
  tierFloor?: number;
}

const FORM_SIGNALS: FormSignal[] = [
  {
    pattern:
      /\b(?:eight inner gates?|eighth gate of death|eighth gate|eight gates?|8 gates?|gate of death|night guy)\b/i,
    peakForm: "Eighth Gate of Death",
    shortForm: "Eighth Gate",
    tierFloor: 9.8,
  },
  {
    pattern: /\b(?:seventh gate|gate of wonder)\b/i,
    peakForm: "Seventh Gate of Wonder",
    shortForm: "Seventh Gate",
    tierFloor: 8.4,
  },
  {
    pattern: /\b(?:sixth gate|gate of view)\b/i,
    peakForm: "Sixth Gate of View",
    shortForm: "Sixth Gate",
    tierFloor: 7.6,
  },
  {
    pattern:
      /\b(?:baryon mode|six paths sage mode|six paths|rinnegan|ten[- ]tails)\b/i,
    peakForm: "Six Paths Power",
    shortForm: "Six Paths",
    tierFloor: 8.8,
  },
  {
    pattern: /\b(?:ultra instinct|ultra ego|beast form)\b/i,
    peakForm: "Awakened Power",
    shortForm: "Awakening",
    tierFloor: 9.2,
  },
  {
    pattern: /\b(?:gear 5|sun god nika)\b/i,
    peakForm: "Gear 5 (Sun God Nika)",
    shortForm: "Gear 5",
    tierFloor: 9.2,
  },
  {
    pattern: /\b(?:bankai|hogyoku|true shikai)\b/i,
    peakForm: "Bankai",
    shortForm: "Bankai",
    tierFloor: 8.6,
  },
  {
    pattern: /\b(?:domain expansion|limitless|malevolent shrine)\b/i,
    peakForm: "Domain Expansion",
    shortForm: "Domain",
    tierFloor: 9.0,
  },
  {
    pattern: /\b(?:hundred healings?|byakugou|strength of a hundred)\b/i,
    peakForm: "Hundred Healings",
    shortForm: "Hundred Healings",
    tierFloor: 7.4,
  },
  {
    pattern: /\b(?:sage mode|dragon sage|snake sage)\b/i,
    peakForm: "Sage Mode",
    shortForm: "Sage Mode",
    tierFloor: 7.4,
  },
  {
    pattern: /\b(?:mangekyo sharingan|susanoo|totsuka)\b/i,
    peakForm: "Mangekyo Sharingan",
    shortForm: "Mangekyo",
    tierFloor: 7.4,
  },
  {
    pattern: /\b(?:karma|jougan)\b/i,
    peakForm: "Karma Awakening",
    shortForm: "Karma",
    tierFloor: 8.2,
  },
  {
    pattern: /\b(?:tailed beast|jinch(?:u|uu)riki|bijuu)\b/i,
    peakForm: "Tailed Beast Chakra Mode",
    shortForm: "Tailed Beast",
    tierFloor: 7.2,
  },
  {
    pattern: /\b(?:super saiyan|god ki|kaioken)\b/i,
    peakForm: "Super Saiyan",
    shortForm: "Super Saiyan",
    tierFloor: 7.0,
  },
  {
    pattern: /\b(?:hollowfication|quincy|vollstandig)\b/i,
    peakForm: "Hollow Awakening",
    shortForm: "Awakening",
    tierFloor: 7.2,
  },
  {
    pattern: /\b(?:devil fruit|awakening|conqueror'?s haki)\b/i,
    peakForm: "Devil Fruit Awakening",
    shortForm: "Awakening",
    tierFloor: 7.4,
  },
];

const STYLE_SIGNALS: Array<{ label: string; pattern: RegExp }> = [
  {
    label: "Eight Inner Gates",
    pattern:
      /\b(?:eight inner gates|eight gates?|eighth gate|7th gate|seventh gate|night guy|evening elephant|daytime tiger|hidden lotus)\b/i,
  },
  {
    label: "Taijutsu Master",
    pattern:
      /\b(?:taijutsu|hand[- ]to[- ]hand|martial arts?|hidden lotus|leaf (?:whirlwind|hurricane|strong)|gentle fist)\b/i,
  },
  {
    label: "Hundred Healings",
    pattern:
      /\b(?:hundred healings?|byakugou|strength of a hundred|creation rebirth)\b/i,
  },
  {
    label: "Medical Ninjutsu",
    pattern: /\b(?:medical ninjutsu|iryo ninjutsu|healing)\b/i,
  },
  { label: "Sharingan", pattern: /\b(?:sharingan|mangekyo sharingan)\b/i },
  { label: "Rinnegan", pattern: /\brinnegan\b/i },
  { label: "Byakugan", pattern: /\bbyakugan\b/i },
  { label: "Sage Mode", pattern: /\b(?:sage mode|dragon sage|snake sage)\b/i },
  {
    label: "Wood Release",
    pattern: /\b(?:wood (?:release|style)|mokuton)\b/i,
  },
  {
    label: "Shadow Possession",
    pattern: /\bshadow possession\b/i,
  },
  {
    label: "Sand Manipulation",
    pattern: /\b(?:sand (?:manipulation|burial|defense|coffin)|absolute defense)\b/i,
  },
  {
    label: "Tailed Beast",
    pattern: /\b(?:tailed beast|jinch(?:u|uu)riki|bijuu)\b/i,
  },
  { label: "Karma", pattern: /\bkarma\b/i },
  { label: "Jougan", pattern: /\bjougan\b/i },
  {
    label: "Super Saiyan",
    pattern: /\b(?:super saiyan|saiyan|god ki)\b/i,
  },
  { label: "Ultra Instinct", pattern: /\bultra instinct\b/i },
  { label: "Ki Control", pattern: /\b(?:ki blast|ki manipulation|ki\b)/i },
  { label: "Haki", pattern: /\b(?:haki|conqueror'?s|armament|observation)\b/i },
  { label: "Devil Fruit", pattern: /\b(?:devil fruit|akuma no mi)\b/i },
  { label: "Bankai", pattern: /\b(?:bankai|shikai|zanpakuto|shinigami|soul reaper)\b/i },
  { label: "Hollow", pattern: /\b(?:hollow|quincy|espada|arrancar)\b/i },
  {
    label: "Breathing Style",
    pattern: /\b(?:breathing|breath style|total concentration|hashira|kizuki)\b/i,
  },
  {
    label: "Cursed Energy",
    pattern: /\b(?:cursed energy|domain expansion|black flash|reverse cursed)\b/i,
  },
  { label: "Quirk", pattern: /\b(?:quirk|one for all|all for one)\b/i },
  {
    label: "Anti-Magic",
    pattern: /\b(?:anti[- ]magic|black asta|devil union)\b/i,
  },
  {
    label: "Weapon Mastery",
    pattern: /\b(?:swordsm(?:an|en|anship)|marksman\w*|archery|spearmanship|weapon master|blade master)\b/i,
  },
  {
    label: "Tactical Genius",
    pattern: /\b(?:strateg(?:y|ist|ic)|tactician|genius|mastermind|brilliant)\b/i,
  },
  {
    label: "Regeneration",
    pattern: /\b(?:regeneration|immortal\w*|resurrect\w*|cannot be killed)\b/i,
  },
  {
    label: "Reality Warping",
    pattern: /\b(?:reality warping|time manipulation|space[- ]?time|dimensional|cosmic)\b/i,
  },
];

const ELEMENT_SIGNALS: Array<{ label: string; pattern: RegExp }> = [
  { label: "Fire", pattern: /\b(?:fire|flame|blaze|sun breathing|flame breathing)\b/i },
  { label: "Water", pattern: /\b(?:water|ice|aqua)\b/i },
  { label: "Wind", pattern: /\b(?:wind|air|storm|thunder)\b/i },
  { label: "Lightning", pattern: /\b(?:lightning|electric|thunder|chidori|raikiri)\b/i },
  { label: "Earth", pattern: /\b(?:earth|stone|rock|sand|wood)\b/i },
  { label: "Shadow", pattern: /\b(?:shadow|dark(?:ness)?|yami)\b/i },
  { label: "Light", pattern: /\b(?:light|holy|sun)\b/i },
  { label: "Ice", pattern: /\b(?:ice|frost|snow)\b/i },
  { label: "Poison", pattern: /\b(?:poison|venom|toxin)\b/i },
  { label: "Ki", pattern: /\b(?:ki\b|energy blast|spirit bomb)\b/i },
  { label: "Cursed Energy", pattern: /\b(?:cursed energy|curse)\b/i },
  { label: "Magic", pattern: /\b(?:magic|spells?|sorcery|mana|grimoire)\b/i },
  { label: "Soul", pattern: /\b(?:soul|spirit|reiatsu|shinigami)\b/i },
  { label: "Blood", pattern: /\b(?:blood|vampire)\b/i },
];

const MOVE_SIGNALS: string[] = [
  "Rasengan",
  "Chidori",
  "Kamehameha",
  "Getsuga Tensho",
  "Hollow Purple",
  "Malevolent Shrine",
  "Black Flash",
  "United States of Smash",
  "Thunder Bagua",
  "Bajrang Gun",
  "Hinokami Kagura",
  "Rengoku",
  "Black Flash",
  "Divine Departure",
];

const ROLE_FALLBACK_MOVES: Record<AnimeRole, string> = {
  Striker: "Finishing Strike",
  Tank: "Iron Wall",
  Healer: "Restorative Aura",
  Strategist: "Tactical Overdrive",
  Hax: "Reality Breaker",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function titleCase(value: string): string {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function inferRole(text: string, peakTier: number): AnimeRole {
  if (
    /\b(?:healer|healing|medical|hundred healings?|byakugou|creation rebirth|restor\w*)\b/i.test(
      text
    )
  ) {
    return "Healer";
  }
  if (
    /\b(?:strategist|tactician|genius|mastermind|shadow possession|commander|kage)\b/i.test(
      text
    )
  ) {
    return "Strategist";
  }
  if (
    /\b(?:immortal\w*|reality warping|curse|domain expansion|karma|rinnegan|hax|mind control|time manipulation)\b/i.test(
      text
    )
  ) {
    return "Hax";
  }
  if (
    /\b(?:tank|armor|giant|defen[cs]e|absolute defense|sand shield|senju|wood golem)\b/i.test(
      text
    )
  ) {
    return "Tank";
  }
  if (peakTier >= 8.5) return "Striker";
  return "Striker";
}

function inferPeakForm(
  name: string,
  baseTier: number,
  text: string
): { peakForm: string; shortForm: string; peakTier: number } {
  let bestSignal: FormSignal | null = null;
  for (const signal of FORM_SIGNALS) {
    if (signal.pattern.test(text)) {
      bestSignal = signal;
      break;
    }
  }

  let peakTier = baseTier;
  for (const signal of FORM_SIGNALS) {
    if (signal.pattern.test(text) && signal.tierFloor) {
      peakTier = Math.max(peakTier, signal.tierFloor);
    }
  }

  if (bestSignal) {
    return {
      peakForm: bestSignal.peakForm,
      shortForm: bestSignal.shortForm,
      peakTier: clamp(peakTier, 1, 10),
    };
  }

  return {
    peakForm: `Awakened ${name}`,
    shortForm: "Awakening",
    peakTier: clamp(peakTier, 1, 10),
  };
}

function extractStyles(text: string, role: AnimeRole): string[] {
  const styles: string[] = [];
  const seen = new Set<string>();

  for (const signal of STYLE_SIGNALS) {
    if (!seen.has(signal.label) && signal.pattern.test(text)) {
      seen.add(signal.label);
      styles.push(signal.label);
    }
  }

  const looksLikeTaijutsu =
    /\b(?:taijutsu|hand[- ]to[- ]hand|martial arts?|eight gates?|taijutsu master|no ninjutsu|pure physical|unarmed)\b/i.test(
      text
    );

  if (looksLikeTaijutsu && !seen.has("Taijutsu Master")) {
    seen.add("Taijutsu Master");
    styles.unshift("Taijutsu Master");
  }

  if (styles.length === 0) {
    styles.push(
      role === "Striker"
        ? "Taijutsu Master"
        : role === "Healer"
          ? "Medical Ninjutsu"
          : role === "Strategist"
            ? "Tactical Genius"
            : role === "Tank"
              ? "Absolute Defense"
              : "Combat Style"
    );
  }

  return styles.slice(0, 5);
}

function extractElements(text: string): string[] {
  const elements: string[] = [];
  for (const signal of ELEMENT_SIGNALS) {
    if (signal.pattern.test(text) && !elements.includes(signal.label)) {
      elements.push(signal.label);
    }
  }
  return elements.slice(0, 5);
}

function extractSignatureMove(text: string, styles: string[], role: AnimeRole): string {
  for (const move of MOVE_SIGNALS) {
    if (new RegExp(`\\b${move.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) {
      return move;
    }
  }
  if (styles.includes("Eight Inner Gates")) return "Night Guy";
  if (styles.includes("Hundred Healings")) return "Cherry Blossom Impact";
  if (styles.includes("Rasengan")) return "Rasengan";
  if (styles.includes("Bankai")) return "Bankai Slash";
  return ROLE_FALLBACK_MOVES[role];
}

function toCombatDetails(profile: CanonicalAnimeProfile): AnimeCombatDetails {
  return {
    peakTier: profile.peakTier,
    peakForm: profile.peakForm,
    shortForm: profile.shortForm,
    baseForm: profile.baseForm,
    baseTier: profile.baseTier,
    role: profile.role,
    elements: [...profile.elements],
    styles: [...profile.styles],
    signatureMove: profile.signatureMove,
    speedStat: profile.speedStat,
    iqStat: profile.iqStat,
    baseSpeedStat: profile.baseSpeedStat,
    baseIqStat: profile.baseIqStat,
    universe: profile.universe,
  };
}

export interface AnimeProfileInput {
  name: string;
  universe?: string;
  tier?: StrengthTier;
  text?: string;
}

/**
 * Builds a complete anime combat profile for a discovered character. Canonical
 * characters use their curated profile; everyone else receives a deterministic
 * profile derived from their discovery tier and description.
 */
export function buildAnimeCombatDetails(
  input: AnimeProfileInput
): AnimeCombatDetails {
  const canonical = findCanonicalAnimeProfile(input.name);
  if (canonical) {
    return toCombatDetails(canonical);
  }

  const text = `${input.universe ?? ""} ${input.text ?? ""}`;
  const tier = input.tier ?? "average";
  const baseTier = clamp(TIER_PEAK_BASE[tier] ?? TIER_PEAK_BASE.average, 1, 10);
  const { peakForm, shortForm, peakTier } = inferPeakForm(
    input.name,
    baseTier,
    text
  );
  const role = inferRole(text, peakTier);
  const styles = extractStyles(text, role);
  const elements = extractElements(text);
  const speedStat = clamp(
    Math.round(
      52 + peakTier * 4 + (/\b(?:speed|swift|fast|flash|sonido|shunpo)\b/i.test(text) ? 6 : 0)
    ),
    30,
    99
  );
  const iqStat = clamp(
    Math.round(
      56 +
        peakTier * 3.5 +
        (/\b(?:genius|strategist|tactician|mastermind|analysis)\b/i.test(text)
          ? 8
          : 0)
    ),
    30,
    99
  );

  return {
    peakTier: Math.round(peakTier * 10) / 10,
    peakForm,
    shortForm,
    baseForm: `Base ${input.name}`,
    baseTier: Math.round(clamp(peakTier - 2.2, 1, 8.6) * 10) / 10,
    role,
    elements,
    styles,
    signatureMove: extractSignatureMove(text, styles, role),
    speedStat,
    iqStat,
    baseSpeedStat: clamp(Math.round(speedStat * 0.78), 20, 99),
    baseIqStat: clamp(Math.round(iqStat * 0.94), 20, 99),
    universe: input.universe,
  };
}

/**
 * Builds a complete hidden combat profile for an anime character, including
 * combat-style tags and signature move in `powers` so no anime fighter is
 * ever described as having "no signature powers".
 */
export function buildAnimeCombatProfile(input: AnimeProfileInput): CombatProfile {
  const anime = buildAnimeCombatDetails(input);
  const powers: string[] = [];
  for (const tag of [...anime.styles, anime.signatureMove]) {
    const clean = tag.trim();
    if (clean && !powers.includes(clean)) powers.push(clean);
    if (powers.length >= 8) break;
  }

  const strength =
    Math.round(Math.pow(1.6, anime.peakTier) * 20) + Math.min(40, powers.length * 4);

  return {
    strength,
    powers,
    anime,
  };
}

export function isAnimeCharacterInfo(input: {
  name: string;
  universe?: string;
  sourceAnime?: boolean;
}): boolean {
  return Boolean(
    input.sourceAnime ||
      isAnimeUniverse(input.universe) ||
      isCanonicalAnimeCharacter(input.name)
  );
}

export function describeAnimeStyleLabel(label: string): string {
  return titleCase(label);
}
