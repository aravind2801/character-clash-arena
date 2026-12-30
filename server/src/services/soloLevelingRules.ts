/**
 * Solo Leveling roster rules.
 *
 * AniList's cast list mixes low-rank hunters, ordinary civilians, side
 * characters from the sequel and reversed romaji names/spellings. Only the
 * curated A-Rank and higher-power roster in soloLevelingRoster.ts may enter a
 * Solo Leveling game, and each character is shown under a clear canonical
 * name. Pinned artwork is applied separately once the wiki images resolve.
 */
import { SOLO_LEVELING_ROSTER_ENTRIES } from "./soloLevelingRoster";

export interface SoloLevelingCharacterLike {
  id?: string;
  name: string;
  imageUrl?: string;
  classificationText?: string;
  extract?: string;
  sourceAliases?: string[];
  sourcePopularity?: number;
  sourceRole?: string;
}

function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const SOLO_LEVELING_TOPIC_KEYS = new Set([
  "solo leveling",
  "solo levelling",
  "only i level up",
  "na honjaman level up",
]);

export function isSoloLevelingTopic(topic: string): boolean {
  return SOLO_LEVELING_TOPIC_KEYS.has(normalizeName(topic));
}

const SOLO_LEVELING_ENTRY_BY_ID = new Map(
  SOLO_LEVELING_ROSTER_ENTRIES.map((entry) => [entry.anilistId, entry])
);

const SOLO_LEVELING_ENTRY_BY_NAME = new Map(
  SOLO_LEVELING_ROSTER_ENTRIES.map((entry) => [
    normalizeName(entry.name),
    entry,
  ])
);

export function applySoloLevelingRosterRules<
  T extends SoloLevelingCharacterLike
>(characters: T[]): T[] {
  const kept: T[] = [];
  const byName = new Map<string, T>();

  for (const character of characters) {
    const entry =
      (character.id ? SOLO_LEVELING_ENTRY_BY_ID.get(character.id) : undefined) ??
      SOLO_LEVELING_ENTRY_BY_NAME.get(normalizeName(character.name));

    // Only curated A-Rank+ combatants are allowed; everything else (low-rank
    // hunters, civilians, sequel-only characters) is dropped.
    if (!entry) {
      continue;
    }

    const aliases = character.sourceAliases ?? [];
    const originalName = character.name;
    const candidate: T =
      entry.name === character.name
        ? character
        : {
            ...character,
            name: entry.name,
            sourceAliases: Array.from(
              new Set([originalName, ...aliases]) as Set<string>
            ),
          };

    const canonicalKey = normalizeName(candidate.name);
    const existing = byName.get(canonicalKey);

    if (existing) {
      // Merge duplicate spellings/ids of the same canonical character.
      const existingScore =
        (existing.sourcePopularity ?? 0) +
        ((existing.sourceRole ?? "").toUpperCase() === "MAIN" ? 1e6 : 0);
      const candidateScore =
        (candidate.sourcePopularity ?? 0) +
        ((candidate.sourceRole ?? "").toUpperCase() === "MAIN" ? 1e6 : 0);

      const winner = candidateScore > existingScore ? candidate : existing;
      const loser = winner === candidate ? existing : candidate;

      winner.sourcePopularity = Math.max(
        winner.sourcePopularity ?? 0,
        loser.sourcePopularity ?? 0
      );
      if (!winner.imageUrl && loser.imageUrl) {
        winner.imageUrl = loser.imageUrl;
      }
      if (!winner.classificationText && loser.classificationText) {
        winner.classificationText = loser.classificationText;
      }
      if (!winner.extract && loser.extract) {
        winner.extract = loser.extract;
      }
      winner.sourceAliases = Array.from(
        new Set([
          ...(winner.sourceAliases ?? []),
          ...(loser.sourceAliases ?? []),
          loser.name,
        ])
      );
      if (
        (loser.sourceRole ?? "").toUpperCase() === "MAIN" ||
        !winner.sourceRole
      ) {
        winner.sourceRole = loser.sourceRole ?? winner.sourceRole;
      }

      if (winner !== existing) {
        const index = kept.indexOf(existing);
        if (index >= 0) kept[index] = winner;
        byName.set(canonicalKey, winner);
      }
      continue;
    }

    byName.set(canonicalKey, candidate);
    kept.push(candidate);
  }

  return kept;
}
