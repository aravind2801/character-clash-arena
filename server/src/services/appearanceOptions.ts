/**
 * Appearance choices offered by the AI topic-understanding flow. They bias how
 * the existing discovery pool is ranked; they never invent characters or
 * change the default discovery mix when omitted.
 */
export const APPEARANCE_OPTIONS = [
  {
    id: "iconic",
    label: "Iconic appearances",
    description: "Signature, recognisable looks from the franchise.",
  },
  {
    id: "popular-costumes",
    label: "Most popular costumes",
    description: "Favour the most prominent and fan-favourite characters.",
  },
  {
    id: "strongest-transformations",
    label: "Strongest transformations",
    description: "Favour powered-up forms and final evolutions.",
  },
  {
    id: "mixed-iconic",
    label: "Mixed iconic appearances",
    description: "A varied spread of notable characters and looks.",
  },
] as const;

export type AppearancePreference = (typeof APPEARANCE_OPTIONS)[number]["id"];

export const DEFAULT_APPEARANCE_PREFERENCE: AppearancePreference =
  "mixed-iconic";

export function normalizeAppearancePreference(
  value: unknown
): AppearancePreference {
  if (typeof value === "string") {
    const match = APPEARANCE_OPTIONS.find((option) => option.id === value.trim());
    if (match) {
      return match.id;
    }
  }

  return DEFAULT_APPEARANCE_PREFERENCE;
}
