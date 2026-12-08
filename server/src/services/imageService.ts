import dotenv from "dotenv";
dotenv.config();

const WIKIPEDIA_API = "https://en.wikipedia.org/w/api.php";
const WIKIPEDIA_REST = "https://en.wikipedia.org/api/rest_v1/page/summary";
const REQUEST_HEADERS = {
  "User-Agent": "CharacterClashArena/1.0 (local game; contact: local)",
};

interface PageSummary {
  title?: string;
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
}

interface SearchResult {
  pageid: number;
  title: string;
}

interface SearchResponse {
  query?: { search?: SearchResult[] };
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: REQUEST_HEADERS });

  if (!response.ok) {
    throw new Error(`Wikipedia request failed with status ${response.status}`);
  }

  return (await response.json()) as T;
}

async function getSummary(title: string): Promise<PageSummary | null> {
  try {
    return await fetchJson<PageSummary>(
      `${WIKIPEDIA_REST}/${encodeURIComponent(title.replace(/\s+/g, "_"))}`
    );
  } catch {
    return null;
  }
}

/**
 * Fetches a character image from Wikipedia based on name and universe.
 * Returns a direct image URL or a fallback placeholder.
 */
export async function getImage(
  characterName: string,
  universe: string
): Promise<string> {
  if (!characterName) {
    return getFallbackImage();
  }

  const directSummary = await getSummary(characterName);
  const directImage =
    directSummary?.thumbnail?.source || directSummary?.originalimage?.source;

  if (directImage) {
    return directImage;
  }

  try {
    const searchUrl = `${WIKIPEDIA_API}?action=query&list=search&srsearch=${encodeURIComponent(
      `${characterName} ${universe}`.trim()
    )}&srlimit=1&format=json&origin=*`;

    const searchData = await fetchJson<SearchResponse>(searchUrl);
    const firstResult = searchData.query?.search?.[0];

    if (firstResult) {
      const summary = await getSummary(firstResult.title);
      const image =
        summary?.thumbnail?.source || summary?.originalimage?.source;

      if (image) {
        return image;
      }

      return `https://en.wikipedia.org/wiki/Special:FilePath/${encodeURIComponent(
        firstResult.title
      )}?width=500`;
    }
  } catch (error) {
    console.error("Wikipedia image search error:", error);
  }

  return getFallbackImage();
}

/**
 * Returns a dark-theme placeholder as an inline SVG data URI.
 */
function getFallbackImage(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="#101A1A"/><circle cx="200" cy="158" r="62" fill="none" stroke="#00F0FF" stroke-width="4" opacity="0.7"/><path d="M92 352c0-66 48-118 108-118s108 52 108 118" fill="none" stroke="#9B5CFF" stroke-width="4" opacity="0.7"/><text x="200" y="386" text-anchor="middle" fill="#00F0FF" font-family="monospace" font-size="15">NO IMAGE</text></svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
