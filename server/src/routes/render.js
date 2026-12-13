import { Router } from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { findProject, modifyProject } from "../storage/projectRepository.js";
import { RENDERED_DIR } from "../storage/projectFiles.js";
import { attachmentUrl, isCloudUrl } from "../storage/mediaStore.js";
import { renderProjectMp4 } from "../services/videoRenderer.js";
import { getJob, isRunning, startJob } from "../services/jobs.js";

// Mounted behind requireAuth: a user can only render and poll their own projects.
const router = Router();

async function setStatus(id, status, extra = {}) {
  try {
    await modifyProject(id, project => ({ ...project, status, ...extra }));
  } catch (error) {
    console.warn(`[render] Could not save status "${status}" for ${id}: ${error.message}`);
  }
}

// POST /api/render/:projectId — starts a background render; poll the status route for the result.
router.post("/:projectId", async (req, res, next) => {
  const { projectId } = req.params;
  try {
    const project = await findProject(req.user.id, projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    const key = "render:" + projectId;
    if (isRunning(key)) return res.status(409).json({ error: "This project is already rendering." });

    await setStatus(projectId, "rendering");
    startJob(key, async () => {
      try {
        const fileUrl = await renderProjectMp4(project);
        const renderedAt = new Date().toISOString();
        if (isCloudUrl(fileUrl)) {
          // Cloudinary URLs already carry a version, so the browser never shows an old render.
          await setStatus(projectId, "completed", { renderedAt, videoUrl: fileUrl });
          return { videoUrl: fileUrl, downloadUrl: attachmentUrl(fileUrl, project.title), renderedAt };
        }
        // The file name stays the same between renders, so add a version to bypass the browser cache.
        const videoUrl = fileUrl + "?v=" + Date.parse(renderedAt);
        await setStatus(projectId, "completed", { renderedAt });
        return { videoUrl, downloadUrl: videoUrl, renderedAt };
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
    const project = await findProject(req.user.id, projectId);
    // Unknown or someone else's project: report nothing rather than confirming it exists.
    if (!project) return res.json({ status: "idle", videoUrl: "", error: "" });
    const job = getJob("render:" + projectId);
    if (job) {
      const status = job.status === "running" ? "rendering" : job.status;
      return res.json({
        status, videoUrl: job.result?.videoUrl || "", downloadUrl: job.result?.downloadUrl || "", renderedAt: job.result?.renderedAt || "", error: job.error,
      });
    }
    // No job in memory: the last finished render stored in Cloudinary.
    if (project.status === "completed" && isCloudUrl(project.videoUrl)) {
      return res.json({ status: "completed", videoUrl: project.videoUrl, downloadUrl: attachmentUrl(project.videoUrl, project.title), renderedAt: project.renderedAt || "", error: "" });
    }
    // No job in memory (for example after a restart): report the last finished render if its file exists.
    const file = path.join(RENDERED_DIR, projectId + ".mp4");
    if (project.status === "completed" && /^[a-zA-Z0-9_-]+$/.test(projectId) && existsSync(file)) {
      const version = Date.parse(project.renderedAt || "") || "";
      const videoUrl = `/rendered/${projectId}.mp4${version ? "?v=" + version : ""}`;
      return res.json({ status: "completed", videoUrl, downloadUrl: videoUrl, renderedAt: project.renderedAt || "", error: "" });
    }
    return res.json({ status: "idle", videoUrl: "", error: "" });
  } catch (err) {
    return next(err);
  }
});

export default router;
