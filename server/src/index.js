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
import accountRouter from "./routes/account.js";
import contactRouter from "./routes/contact.js";
import assistantRouter from "./routes/assistant.js";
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
  // Needed when the frontend is on another site (for example Vercel). When this server serves the built
  // frontend itself (Docker on one address), leave CLIENT_URL empty.
  // Example: CLIENT_URL=https://clipora.vercel.app,http://localhost:5173 (a trailing / is ignored).
  const origins = (process.env.CLIENT_URL || "").split(",").map(item => item.trim().replace(/\/+$/, "")).filter(Boolean);
  // Login uses a bearer token header, not cookies, so no credentials mode is needed across sites.
  app.use(cors({
    origin: origins.length ? origins : false,
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  }));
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
  app.use("/api/account", authLimiter);
  app.use("/api/ai", (req, res, next) => (req.method === "GET" ? next() : aiLimiter(req, res, next)));
  app.use("/api/render", (req, res, next) => (req.method === "GET" ? next() : renderLimiter(req, res, next)));
  // Contact form messages per IP, against spam.
  app.use("/api/contact", limiter(15, Number(process.env.RATE_LIMIT_CONTACT) || 5));
  // Assistant chat messages per IP (it is open to logged-out visitors and spends Gemini quota).
  app.use("/api/assistant", rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: Number(process.env.RATE_LIMIT_ASSISTANT) || 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "You’ve sent a lot of messages. Please wait a few minutes, or press “Talk to a human”.", useHuman: true },
  }));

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
  app.use("/api/contact", contactRouter);
  app.use("/api/assistant", assistantRouter);
  app.use("/api/account", requireAuth, accountRouter);
  app.use("/api/projects", requireAuth, projectsRouter);
  // /api/ai keeps GET /voices and POST /voice-preview public; the router requires a login for the rest.
  app.use("/api/ai", aiRouter);
  app.use("/api/render", requireAuth, renderRouter);
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));

  // Production: serve the built React app from the same origin as the API.
  if (existsSync(path.join(DIST_DIR, "index.html"))) {
    app.use(express.static(DIST_DIR, { index: false, redirect: false }));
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
  // Hosts such as Render's free plan wipe local files on every restart: warn when data would only live there.
  if (process.env.NODE_ENV === "production") {
    if (getStorageMode() !== "mongodb") console.warn("[deploy] MongoDB is not connected: projects and accounts are saved to local files that a restart can erase. Set MONGODB_URI (and MONGODB_REQUIRED=true).");
    if (!cloudEnabled()) console.warn("[deploy] Cloudinary is not configured: images, voices and videos are saved to local disk that a restart can erase.");
    if (!process.env.JWT_SECRET?.trim()) console.warn("[deploy] JWT_SECRET is not set: everyone is logged out whenever the local data folder is erased.");
  }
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
