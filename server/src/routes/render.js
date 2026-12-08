import { Router } from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { findProject, modifyProject } from "../storage/projectRepository.js";
import { RENDERED_DIR } from "../storage/projectFiles.js";
import { renderProjectMp4 } from "../services/videoRenderer.js";
import { getJob, isRunning, startJob } from "../services/jobs.js";

const router = Router();
const setStatus = (id, status) => modifyProject(id, project => ({ ...project, status })).catch(() => {});

// POST /api/render/:projectId — starts a background render; poll the status route for the result.
router.post("/:projectId", async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = await findProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    const key = "render:" + projectId;
    if (isRunning(key)) return res.status(409).json({ error: "This project is already rendering." });

    await setStatus(projectId, "rendering");
    startJob(key, async () => {
      try {
        const videoUrl = await renderProjectMp4(project);
        await setStatus(projectId, "completed");
        return { videoUrl };
      } catch (error) {
        await setStatus(projectId, "failed");
        throw error;
      }
    });
    return res.status(202).json({ status: "rendering" });
  } catch (err) {
    return next(err);
  }
});

// GET /api/render/status/:projectId
router.get("/status/:projectId", async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const job = getJob("render:" + projectId);
    if (job) {
      const status = job.status === "running" ? "rendering" : job.status;
      return res.json({ status, videoUrl: job.result?.videoUrl || "", error: job.error });
    }
    // No job in memory (for example after a restart): report the last finished render if its file exists.
    const project = await findProject(projectId);
    const file = path.join(RENDERED_DIR, projectId + ".mp4");
    if (project?.status === "completed" && /^[a-zA-Z0-9_-]+$/.test(projectId) && existsSync(file)) {
      return res.json({ status: "completed", videoUrl: `/rendered/${projectId}.mp4`, error: "" });
    }
    return res.json({ status: "idle", videoUrl: "", error: "" });
  } catch (err) {
    return next(err);
  }
});

export default router;
