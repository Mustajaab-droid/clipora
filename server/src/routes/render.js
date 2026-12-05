import { Router } from "express";
import { getStorageMode } from "../config/db.js";
import { ProjectModel } from "../models/Project.js";
import { readAllFromFile, writeAllToFile } from "../storage/fileStore.js";
import { renderProjectMp4 } from "../services/videoRenderer.js";

const router = Router();
const jobStates = new Map();

async function findProject(id) {
  if (getStorageMode() === "mongodb") {
    return ProjectModel.findOne({ id }).lean();
  }
  const list = await readAllFromFile();
  return list.find((p) => p.id === id) || null;
}

async function updateProjectStatus(id, patch) {
  if (getStorageMode() === "mongodb") {
    return ProjectModel.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean();
  }
  const list = await readAllFromFile();
  const next = list.map((p) => (p.id === id ? { ...p, ...patch } : p));
  await writeAllToFile(next);
  return next.find((p) => p.id === id);
}

// POST /api/render/:projectId — Render 9:16 MP4 synchronously or return job result
router.post("/:projectId", async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = await findProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    jobStates.set(projectId, { status: "rendering", videoUrl: "", error: "" });
    await updateProjectStatus(projectId, { status: "rendering" });

    const videoUrl = await renderProjectMp4(project);

    jobStates.set(projectId, { status: "completed", videoUrl, error: "" });
    await updateProjectStatus(projectId, { status: "completed" });

    return res.json({ status: "completed", videoUrl });
  } catch (err) {
    jobStates.set(projectId, { status: "failed", videoUrl: "", error: err.message });
    await updateProjectStatus(projectId, { status: "failed" }).catch(() => {});
    return next(err);
  }
});

// GET /api/render/status/:projectId
router.get("/status/:projectId", (req, res) => {
  const state = jobStates.get(req.params.projectId) || { status: "idle", videoUrl: "", error: "" };
  res.json(state);
});

export default router;
