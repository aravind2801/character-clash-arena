import type { StrengthTier } from "./characterBalance";
import type { CombatProfile } from "../types";

/**
 * Base strength for each internal tier. Non-Pokémon characters add extracted
 * power bonuses on top of this; Pokémon use their verified base-stat total.
 */
const TIER_BASE_STRENGTH: Record<StrengthTier, number> = {
  average: 30,
  strong: 50,
  very_strong: 70,
  rare_elite: 95,
  legendary: 130,
};

interface PowerSignal {
  label: string;
  pattern: RegExp;
  bonus: number;
}

/**
 * Ability / power vocabulary used to turn character descriptions and wiki
 * categories into a hidden combat profile. Only descriptive source text is
 * scanned — names are never part of the battle calculation.
 */
const POWER_SIGNALS: PowerSignal[] = [
  {
    label: "Reality Warping",
    pattern:
      /\b(?:reality warping|space[- ]?time|time manipulation|time travel|dimensional|multiverse|omnipoten\w*|omniscien\w*|god[- ]?like|cosmic)\b/,
    bonus: 14,
  },
  {
    label: "Immortality",
    pattern:
      /\b(?:immortal\w*|regeneration|resurrect\w*|cannot be killed|eternal)\b/,
    bonus: 8,
  },
  {
    label: "Six Paths Power",
    pattern: /\bsix paths?\b/,
    bonus: 12,
  },
  {
    label: "Rinnegan",
    pattern: /\brinnegan\b/,
    bonus: 10,
  },
  {
    label: "Tailed Beast",
    pattern: /\b(?:tailed beasts?|jinch(?:u|uu)riki|bijuu?)\b/,
    bonus: 9,
  },
  {
    label: "Sharingan",
    pattern: /\b(?:sharingan|mangekyo|susanoo?)\b/,
    bonus: 7,
  },
  {
    label: "Sage Mode",
    pattern: /\bsage mode\b/,
    bonus: 6,
  },
  {
    label: "Byakugan",
    pattern: /\bbyakugan\b/,
    bonus: 5,
  },
  {
    label: "Eight Inner Gates",
    pattern:
      /\b(?:eight inner gates|eight gates?|eighth gate|night guy|evening elephant|daytime tiger|gate of death)\b/,
    bonus: 6,
  },
  {
    label: "Taijutsu Master",
    pattern:
      /\b(?:taijutsu|hand[- ]to[- ]hand|hidden lotus|leaf (?:whirlwind|hurricane|strong)|no ninjutsu|pure physical)\b/,
    bonus: 4,
  },
  {
    label: "Hundred Healings",
    pattern:
      /\b(?:hundred healings?|byakugou|strength of a hundred|creation rebirth)\b/,
    bonus: 2,
  },
  {
    label: "Chakra Control",
    pattern:
      /\b(?:chakra|ninjutsu|taijutsu|genjutsu|eight gates|shadow clone)\b/,
    bonus: 4,
  },
  {
    label: "Super Saiyan",
    pattern:
      /\b(?:super saiyan|saiyan|god ki|ultra instinct|kamehameha)\b/,
    bonus: 10,
  },
  {
    label: "Ki Control",
    pattern:
      /\b(?:ki blast|ki manipulation|spirit bomb|energy blast|energy projection|ki\b)/,
    bonus: 5,
  },
  {
    label: "Devil Fruit",
    pattern: /\b(?:devil fruit|akuma no mi)\b/,
    bonus: 8,
  },
  {
    label: "Haki",
    pattern: /\b(?:haki|conqueror'?s|armament|observation)\b/,
    bonus: 7,
  },
  {
    label: "Soul Reaper",
    pattern:
      /\b(?:soul reaper|shinigami|zanpakuto|bankai|shikai|hollow|quincy|espada)\b/,
    bonus: 8,
  },
  {
    label: "Breathing Style",
    pattern:
      /\b(?:breathing|breath style|total concentration|hashira|kizuki)\b/,
    bonus: 5,
  },
  {
    label: "Magic",
    pattern:
      /\b(?:magic|spells?|sorcery|mana|grimoire|wizard|witch|mage)\b/,
    bonus: 4,
  },
  {
    label: "Demon Power",
    pattern: /\b(?:demon|devil|curse|oni)\b/,
    bonus: 4,
  },
  {
    label: "Elemental Control",
    pattern:
      /\b(?:fire|flame|ice|lightning|electric|wind|earth|water|storm|thunder|magma|wood|metal|shadow|light)\b/,
    bonus: 3,
  },
  {
    label: "Psychic Power",
    pattern:
      /\b(?:psychic|telepath\w*|telekin\w*|mind control|illusion|precognition)\b/,
    bonus: 5,
  },
  {
    label: "Superhuman Strength",
    pattern:
      /\b(?:superhuman|super strength|enhanced strength|immense (?:power|strength)|brute strength)\b/,
    bonus: 5,
  },
  {
    label: "Super Speed",
    pattern: /\b(?:super speed|supersonic|teleport\w*|instant transmission)\b/,
    bonus: 4,
  },
  {
    label: "Flight",
    pattern: /\b(?:flight|flying|wings)\b/,
    bonus: 2,
  },
  {
    label: "Transformation",
    pattern:
      /\b(?:transformation|transform\w*|awaken\w*|power(?:ed)? up|final form|true form|ultimate form)\b/,
    bonus: 4,
  },
  {
    label: "Weapon Mastery",
    pattern:
      /\b(?:swordsm(?:an|en|anship)|marksman\w*|archery|spearmanship|weapon master)\b/,
    bonus: 3,
  },
  {
    label: "Martial Arts",
    pattern:
      /\b(?:martial arts?|hand[- ]to[- ]hand|fighting style|combat style)\b/,
    bonus: 3,
  },
];

const MAX_TEXT_POWER_BONUS = 40;
const MAX_POWERS_PER_CHARACTER = 8;

function cleanPowerText(value: string): string {
  return value
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function titleCase(value: string): string {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export interface CombatProfileInput {
  tier?: StrengthTier;
  /** Descriptive source text only; character names must not be included. */
  text?: string;
  /** Peak-form base-stat total for Pokémon. */
  baseStatTotal?: number;
  types?: readonly string[];
  abilities?: readonly string[];
  peakSpeed?: number;
  peakOffense?: number;
  peakFormName?: string;
  isLegendary?: boolean;
  isMythical?: boolean;
}

/**
 * Builds the hidden strength/powers profile used by battle simulation.
 * Cards never render this data.
 */
export function buildCombatProfile(input: CombatProfileInput): CombatProfile {
  if (typeof input.baseStatTotal === "number" && input.baseStatTotal > 0) {
    const cleanTypes = (input.types ?? [])
      .filter((type) => typeof type === "string" && type.trim().length > 0)
      .map((type) => type.trim());
    const powers = cleanTypes.map((type) => `${titleCase(type)} Type`);

    if (input.isMythical) {
      powers.push("Mythical Power");
    } else if (input.isLegendary) {
      powers.push("Legendary Power");
    }

    const abilities = (input.abilities ?? [])
      .filter((ability) => typeof ability === "string" && ability.trim().length > 0)
      .map((ability) => ability.trim().toLowerCase());

    return {
      strength: Math.max(1, Math.round(input.baseStatTotal / 5)),
      powers: powers.slice(0, MAX_POWERS_PER_CHARACTER),
      pokemon: {
        ...(input.peakFormName ? { peakFormName: input.peakFormName } : {}),
        peakBaseStatTotal: input.baseStatTotal,
        types: cleanTypes,
        abilities,
        ...(typeof input.peakSpeed === "number" && Number.isFinite(input.peakSpeed)
          ? { peakSpeed: input.peakSpeed }
          : {}),
        ...(typeof input.peakOffense === "number" &&
        Number.isFinite(input.peakOffense)
          ? { peakOffense: input.peakOffense }
          : {}),
        ...(typeof input.isLegendary === "boolean"
          ? { isLegendary: input.isLegendary }
          : {}),
        ...(typeof input.isMythical === "boolean"
          ? { isMythical: input.isMythical }
          : {}),
      },
    };
  }

  const tier = input.tier ?? "average";
  const text = cleanPowerText(input.text ?? "");
  const powers: string[] = [];
  const seen = new Set<string>();
  let powerBonus = 0;

  if (text) {
    for (const signal of POWER_SIGNALS) {
      if (seen.has(signal.label) || !signal.pattern.test(text)) {
        continue;
      }

      seen.add(signal.label);
      powers.push(signal.label);
      powerBonus += signal.bonus;

      if (powers.length >= MAX_POWERS_PER_CHARACTER) {
        break;
      }
    }
  }

  return {
    strength:
      (TIER_BASE_STRENGTH[tier] ?? TIER_BASE_STRENGTH.average) +
      Math.min(MAX_TEXT_POWER_BONUS, powerBonus),
    powers,
  };
}
