import "dotenv/config";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDatabase, getStorageMode } from "./config/db.js";
import projectsRouter from "./routes/projects.js";
import aiRouter from "./routes/ai.js";
import renderRouter from "./routes/render.js";
import authRouter from "./routes/auth.js";
import { requireAuth } from "./middleware/auth.js";
import { plannerProviders } from "./services/scriptPlanner.js";
import { imageProvider } from "./services/imageGenerator.js";
import { voiceProvider } from "./services/voiceoverGenerator.js";
import { ASSETS_DIR, RENDERED_DIR } from "./storage/projectFiles.js";
import { resetInterruptedStatuses } from "./storage/startup.js";
import { cloudEnabled } from "./storage/mediaStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, process.env.CLIENT_DIST || "../../dist");
const PORT = Number(process.env.PORT) || 5000;

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || 1);

  // Only the configured frontend origins may call the API from a browser.
  // In production the frontend is served by this server, so no CORS is needed.
  const origins = (process.env.CLIENT_URL || "").split(",").map(item => item.trim()).filter(Boolean);
  app.use(cors({ origin: origins.length ? origins : false }));
  app.use(express.json({ limit: "2mb" }));

  const limiter = (windowMinutes, limit) => rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many requests. Please wait and try again." },
  });
  app.use("/api", limiter(15, Number(process.env.RATE_LIMIT_API) || 600));
  // Stricter limits on the routes that spend AI provider quota or CPU time.
  const aiLimiter = limiter(15, Number(process.env.RATE_LIMIT_AI) || 60);
  const renderLimiter = limiter(15, Number(process.env.RATE_LIMIT_RENDER) || 10);
  // Login and signup attempts per IP, to slow down password guessing.
  const authLimiter = limiter(15, Number(process.env.RATE_LIMIT_AUTH) || 30);
  app.use("/api/auth", (req, res, next) => (req.method === "GET" ? next() : authLimiter(req, res, next)));
  app.use("/api/ai", (req, res, next) => (req.method === "GET" ? next() : aiLimiter(req, res, next)));
  app.use("/api/render", (req, res, next) => (req.method === "GET" ? next() : renderLimiter(req, res, next)));

  app.use("/assets", express.static(ASSETS_DIR));
  app.use("/rendered", express.static(RENDERED_DIR));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "clipora-server",
      storage: getStorageMode(),
      planner: [...plannerProviders(), "Built-in"],
      images: imageProvider(),
      voice: voiceProvider() === "fish" ? "Fish Audio" : "Edge TTS",
      media: cloudEnabled() ? "Cloudinary" : "Local disk",
    });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/projects", requireAuth, projectsRouter);
  // /api/ai keeps GET /voices and POST /voice-preview public; the router requires a login for the rest.
  app.use("/api/ai", aiRouter);
  app.use("/api/render", requireAuth, renderRouter);
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  // Production: serve the built React app from the same origin as the API.
  if (existsSync(path.join(DIST_DIR, "index.html"))) {
    app.use(express.static(DIST_DIR, { index: false }));
    app.get(/^\/(?!api\/|assets\/|rendered\/).*/, (_req, res) => res.sendFile(path.join(DIST_DIR, "index.html")));
  }

  app.use((err, _req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error("[server error]", err);
    res.status(status).json({ error: err.message || "Internal server error" });
  });
  return app;
}

async function start() {
  await connectDatabase();
  await resetInterruptedStatuses();
  createApp().listen(PORT, () => {
    console.log(`[clipora-server] Listening on http://localhost:${PORT} (storage: ${getStorageMode()})`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  start().catch(error => {
    console.error("[clipora-server] Failed to start", error);
    process.exit(1);
  });
}
