import express, { type Request, type Response } from "express";
import { discover } from "./services/characterDiscovery";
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

// Character discovery endpoint
router.post("/discover-characters", async (req: Request, res: Response) => {
  try {
    const { topic, characterCount } = req.body ?? {};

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
    const characters = await discover(topic.trim(), safeCount);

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
    const { team1, team2 } = req.body ?? {};

    if (!Array.isArray(team1) || !Array.isArray(team2)) {
      res.status(400).json({ error: "team1 and team2 must be arrays" });
      return;
    }

    const result = await simulateBattle(team1, team2);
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
