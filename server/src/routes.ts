import express, { type Request, type Response } from "express";
import { discoverWithMeta } from "./services/characterDiscovery";
import { getGameHistory, recordCompletedGame } from "./services/rosterHistory";
import {
  APPEARANCE_OPTIONS,
  normalizeAppearancePreference,
} from "./services/appearanceOptions";
import { understandTopic } from "./services/topicUnderstanding";
import { runEngineChecks } from "./services/characterEngineTests";
import { getImage } from "./services/imageService";
import { simulateBattle } from "./services/battleService";

const router = express.Router();

// Community wiki images reject browser/hotlink requests, so they are streamed
// through this endpoint with a plain non-browser user agent.  Only these hosts
// are proxyable; everything else is returned unchanged.
const PROXYABLE_IMAGE_HOSTS = new Set(["static.wikia.nocookie.net"]);
const MAX_PROXIED_IMAGE_BYTES = 6 * 1024 * 1024;

function parseProxyableImageUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);

    if (
      parsed.protocol !== "https:" ||
      !PROXYABLE_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function publicApiBase(req: Request): string {
  const forwardedProto = String(req.headers["x-forwarded-proto"] ?? "")
    .split(",")[0]
    .trim();
  const forwardedHost = String(req.headers["x-forwarded-host"] ?? "")
    .split(",")[0]
    .trim();
  const protocol = forwardedProto || req.protocol || "https";
  const host = forwardedHost || req.get("host") || "localhost:5000";

  return `${protocol}://${host}/api`;
}

function toPublicImageUrl(req: Request, imageUrl: string): string {
  if (!parseProxyableImageUrl(imageUrl)) {
    return imageUrl;
  }

  return `${publicApiBase(req)}/image?url=${encodeURIComponent(imageUrl)}`;
}

router.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "character-clash-arena-api",
    uptime: Math.round(process.uptime()),
  });
});

// Streams hotlink-protected wiki images from the server.
router.get("/image", async (req: Request, res: Response) => {
  const raw = typeof req.query.url === "string" ? req.query.url : "";
  const target = parseProxyableImageUrl(raw);

  if (!target) {
    res.status(400).json({ error: "Unsupported image URL" });
    return;
  }

  try {
    const upstream = await fetch(target.toString(), {
      headers: {
        // Fandom rejects browser-like and custom agent strings with 403.
        "User-Agent": "curl/8.0",
        Accept: "*/*",
      },
      redirect: "follow",
    });
    const finalHost = new URL(upstream.url).hostname.toLowerCase();

    if (
      !upstream.ok ||
      !PROXYABLE_IMAGE_HOSTS.has(finalHost) ||
      !(upstream.headers.get("content-type") ?? "").toLowerCase().startsWith("image/")
    ) {
      res.status(502).json({ error: "Image source unavailable" });
      return;
    }

    const declaredLength = Number(upstream.headers.get("content-length") ?? 0);

    if (declaredLength > MAX_PROXIED_IMAGE_BYTES) {
      res.status(413).json({ error: "Image too large" });
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());

    if (buffer.byteLength > MAX_PROXIED_IMAGE_BYTES) {
      res.status(413).json({ error: "Image too large" });
      return;
    }

    res.set({
      "Content-Type": upstream.headers.get("content-type") ?? "image/webp",
      "Content-Length": String(buffer.byteLength),
      "Cache-Control": "public, max-age=86400, s-maxage=604800, immutable",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(buffer);
  } catch (error: unknown) {
    console.error("Image proxy error:", error);
    res.status(502).json({ error: "Failed to fetch image" });
  }
});

// Balance engine self-checks used by the Testing tab. These run in-process and
// only return pass/fail summaries; internal tiers are never exposed.
router.post("/testing/engine", (_req: Request, res: Response) => {
  try {
    const checks = runEngineChecks();
    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    });
    res.json({
      checks,
      passed: checks.every((entry) => entry.passed),
      ranAt: new Date().toISOString(),
    });
  } catch (error: unknown) {
    console.error("Engine check error:", error);
    res.status(500).json({
      error:
        error instanceof Error ? error.message : "Failed to run engine checks",
    });
  }
});

// AI-assisted topic understanding. Identifies the universe, asks one
// clarification question when ambiguous, explains the pick, and returns a few
// verified preview images from the existing discovery sources.
router.post("/understand-topic", async (req: Request, res: Response) => {
  try {
    const { topic, clarification } = req.body ?? {};

    if (typeof topic !== "string" || topic.trim().length === 0) {
      res.status(400).json({ error: "Topic is required" });
      return;
    }

    const understanding = await understandTopic(topic, clarification);

    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    });

    res.json({
      ...understanding,
      previews: understanding.previews.map((preview) => ({
        ...preview,
        imageUrl: toPublicImageUrl(req, preview.imageUrl),
      })),
      meta: {
        topic: topic.trim(),
        appearanceOptions: APPEARANCE_OPTIONS.map((option) => option.id),
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error: unknown) {
    console.error("Topic understanding error:", error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Failed to understand topic",
    });
  }
});

// Character discovery endpoint
router.post("/discover-characters", async (req: Request, res: Response) => {
  try {
    const {
      topic,
      characterCount,
      appearancePreference,
      searchTitle: rawSearchTitle,
      gameId: rawGameId,
      clientHistory,
    } = req.body ?? {};

    if (typeof topic !== "string" || topic.trim().length === 0) {
      res.status(400).json({ error: "Topic is required" });
      return;
    }

    const count = Number(characterCount);

    if (!Number.isFinite(count) || count < 1) {
      res.status(400).json({ error: "Character count must be a positive number" });
      return;
    }

    const safeCount = Math.min(Math.trunc(count), 30);
    const safeSearchTitle =
      typeof rawSearchTitle === "string" && rawSearchTitle.trim().length > 0
        ? rawSearchTitle.trim().slice(0, 200)
        : undefined;
    const safeGameId =
      typeof rawGameId === "string" && rawGameId.trim().length > 0
        ? rawGameId.trim().slice(0, 120)
        : undefined;
    const discovery = await discoverWithMeta(topic.trim(), safeCount, {
      appearancePreference: normalizeAppearancePreference(appearancePreference),
      searchTitle: safeSearchTitle,
      gameId: safeGameId,
      clientHistory,
    });
    const characters = discovery.characters;

    // Every discovery request must produce a fresh roster. Disable caching at
    // the HTTP layer so no browser, proxy, or CDN can replay an older lineup.
    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    });

    res.json({
      characters: characters.map((character) => ({
        ...character,
        imageUrl: toPublicImageUrl(req, character.imageUrl),
      })),
      meta: {
        topic: topic.trim(),
        universe: discovery.meta.universe,
        universeKey: discovery.meta.universeKey,
        historyId: discovery.meta.historyId,
        repeatedCharacterIds: discovery.meta.repeatedCharacterIds,
        sourcesExpanded: discovery.meta.sourcesExpanded,
        requested: safeCount,
        returned: characters.length,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error: unknown) {
    console.error("Character discovery error:", error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Failed to discover characters",
    });
  }
});

// Persistent per-universe roster history, used by rotation checks and tests.
router.get("/game-history", async (req: Request, res: Response) => {
  try {
    const universe =
      typeof req.query.universe === "string" && req.query.universe.trim()
        ? req.query.universe.trim()
        : undefined;
    const rawLimit = Number(req.query.limit);
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(Math.trunc(rawLimit), 200)
        : undefined;
    const history = await getGameHistory(universe, limit);

    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    });
    res.json(history);
  } catch (error: unknown) {
    console.error("Game history read error:", error);
    res.status(500).json({
      error:
        error instanceof Error ? error.message : "Failed to read game history",
    });
  }
});

// Marks a generated roster as a completed game. Called once a battle result is
// recorded; idempotent for repeated completion notifications.
router.post("/record-completed-game", async (req: Request, res: Response) => {
  try {
    const {
      universe,
      topic,
      lineupId: rawLineupId,
      gameId: rawGameId,
      characterIds: rawCharacterIds,
    } = req.body ?? {};
    const lineupId =
      typeof rawLineupId === "string" && rawLineupId.trim()
        ? rawLineupId.trim().slice(0, 120)
        : undefined;
    const gameId =
      typeof rawGameId === "string" && rawGameId.trim()
        ? rawGameId.trim().slice(0, 120)
        : undefined;
    const characterIds = Array.isArray(rawCharacterIds)
      ? rawCharacterIds
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.trim())
          .filter(Boolean)
          .slice(0, 40)
      : [];

    if (!lineupId && characterIds.length === 0) {
      res.status(400).json({
        error: "lineupId or characterIds is required to record a completed game",
      });
      return;
    }

    const recorded = await recordCompletedGame({
      universe:
        typeof universe === "string" && universe.trim() ? universe.trim() : undefined,
      topic:
        typeof topic === "string" && topic.trim() ? topic.trim() : undefined,
      lineupId,
      gameId,
      characterIds,
    });

    res.set({
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0",
    });
    res.json({
      recorded: true,
      universeKey: recorded.universeKey,
      entry: recorded.entry,
    });
  } catch (error: unknown) {
    console.error("Record completed game error:", error);
    res.status(500).json({
      error:
        error instanceof Error ? error.message : "Failed to record completed game",
    });
  }
});

// Image service endpoint
router.post("/get-character-image", async (req: Request, res: Response) => {
  try {
    const { characterName, universe } = req.body ?? {};

    if (typeof characterName !== "string" || characterName.trim().length === 0) {
      res.status(400).json({ error: "Character name is required" });
      return;
    }

    const imageUrl = await getImage(
      characterName.trim(),
      typeof universe === "string" ? universe : ""
    );

    res.json({ imageUrl: toPublicImageUrl(req, imageUrl) });
  } catch (error: unknown) {
    console.error("Image service error:", error);
    res.status(500).json({
      error:
        error instanceof Error ? error.message : "Failed to get character image",
    });
  }
});

// Battle simulation endpoint
router.post("/simulate-battle", async (req: Request, res: Response) => {
  try {
    const { team1, team2, mode } = req.body ?? {};

    if (!Array.isArray(team1) || !Array.isArray(team2)) {
      res.status(400).json({ error: "team1 and team2 must be arrays" });
      return;
    }

    const result = await simulateBattle(team1, team2, {
      mode: mode === "base" ? "base" : "peak",
    });
    res.json({ result });
  } catch (error: unknown) {
    console.error("Battle simulation error:", error);
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Failed to simulate battle",
    });
  }
});

export default router;
