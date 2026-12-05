import "dotenv/config";
import cors from "cors";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDatabase, getStorageMode } from "./config/db.js";
import projectsRouter from "./routes/projects.js";
import aiRouter from "./routes/ai.js";
import renderRouter from "./routes/render.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use("/assets", express.static(path.resolve(__dirname, "../public/assets")));
app.use("/videos", express.static(path.resolve(__dirname, "../public/videos")));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "clipora-server",
    storage: getStorageMode(),
  });
});

app.use("/api/projects", projectsRouter);
app.use("/api/ai", aiRouter);
app.use("/api/render", renderRouter);

app.use((err, _req, res, _next) => {
  console.error("[server error]", err);
  res.status(500).json({ error: err.message || "Internal server error" });
});

async function start() {
  await connectDatabase();
  app.listen(PORT, () => {
    console.log(`[clipora-server] Listening on http://localhost:${PORT} (storage: ${getStorageMode()})`);
  });
}

start();
