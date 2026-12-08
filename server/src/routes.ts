import express, { type Request, type Response } from "express";
import { discover } from "./services/characterDiscovery";
import { getImage } from "./services/imageService";
import { simulateBattle } from "./services/battleService";

const router = express.Router();

router.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "character-clash-arena-api",
    uptime: Math.round(process.uptime()),
  });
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
      characters,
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

    res.json({ imageUrl });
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
