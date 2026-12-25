import "dotenv/config";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import cors from "cors";
import helmet from "helmet";
import router from "./routes";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

const isProduction = process.env.NODE_ENV === "production";
const configuredOrigins = (process.env.FRONTEND_URL ?? "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const localOrigins = isProduction
  ? []
  : [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ];

const allowedOrigins = new Set([...localOrigins, ...configuredOrigins]);
const localOriginPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
// Vercel preview deployments get a fresh subdomain per commit. Allow this
// project's previews (and nothing else) so pull requests are testable.
const previewOriginPattern =
  /^https:\/\/character-clash-arena(?:-[a-z0-9-]+)?\.vercel\.app$/i;

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        allowedOrigins.has(origin) ||
        (isProduction && previewOriginPattern.test(origin)) ||
        (!isProduction && localOriginPattern.test(origin))
      ) {
        callback(null, true);
        return;
      }

      callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
  })
);

app.use(express.json({ limit: "10mb" }));

app.get("/", (_req: Request, res: Response) => {
  res.json({
    name: "Character Clash Arena API",
    status: "ok",
    health: "/api/health",
    endpoints: [
      "GET /api/health",
      "GET /api/image?url=...",
      "POST /api/understand-topic",
      "POST /api/discover-characters",
      "POST /api/get-character-image",
      "POST /api/simulate-battle",
    ],
  });
});

app.use("/api", router);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Not found" });
});

app.use(
  (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Unhandled API error:", err);

    const message =
      err instanceof Error ? err.message : "Internal server error";
    const status = /not allowed by CORS/i.test(message) ? 403 : 500;

    res.status(status).json({ error: message });
  }
);

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;
