import "dotenv/config";
import cors from "cors";
import express from "express";
import { connectDatabase, getStorageMode } from "./config/db.js";
import projectsRouter from "./routes/projects.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "clipora-server",
    storage: getStorageMode(),
  });
});

app.use("/api/projects", projectsRouter);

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
