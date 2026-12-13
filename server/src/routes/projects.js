import { Router } from "express";
import { normalizeProject } from "../validation/project.js";
import { createProject, deleteProject, findProject, listProjects, upsertProject } from "../storage/projectRepository.js";
import { adoptForeignAssets, deleteProjectFiles, mediaFolder } from "../storage/projectFiles.js";

// Mounted behind requireAuth: every route only sees the logged-in user's projects.
const router = Router();

// GET /api/projects
router.get("/", async (req, res, next) => {
  try {
    return res.json(await listProjects(req.user.id));
  } catch (err) {
    return next(err);
  }
});

// GET /api/projects/:id
router.get("/:id", async (req, res, next) => {
  try {
    const found = await findProject(req.user.id, req.params.id);
    if (!found) return res.status(404).json({ error: "Project not found" });
    return res.json(found);
  } catch (err) {
    return next(err);
  }
});

// POST /api/projects
router.post("/", async (req, res, next) => {
  try {
    const project = normalizeProject(req.body);
    if (!project.title || !project.topic) {
      return res.status(400).json({ error: "Title and topic are required" });
    }
    const owned = await ownedAssetsOnly(req.user.id, project);
    return res.status(201).json(await createProject(req.user.id, await adoptForeignAssets(owned)));
  } catch (err) {
    return next(err);
  }
});

// PUT /api/projects/:id
router.put("/:id", async (req, res, next) => {
  try {
    const project = normalizeProject(req.body, req.params.id);
    if (!project.title || !project.topic) {
      return res.status(400).json({ error: "Title and topic are required" });
    }
    const owned = await ownedAssetsOnly(req.user.id, project);
    // The rendered video URL is set by the server only; keep it when the editor saves.
    const existing = await findProject(req.user.id, req.params.id);
    return res.json(await upsertProject(req.user.id, req.params.id, { ...owned, videoUrl: existing?.videoUrl || "" }));
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/projects/:id
router.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!(await deleteProject(req.user.id, id))) return res.status(404).json({ error: "Project not found" });
    await deleteProjectFiles(id);
    return res.json({ deleted: true, id });
  } catch (err) {
    return next(err);
  }
});

// Media URLs look like /assets/<projectId>/<file> or Cloudinary .../clipora/<projectId>/<file>. A user may only
// reference media from their own projects (a duplicated project points at the original's files until the server copies them).
async function ownedAssetsOnly(userId, project) {
  const folders = new Set();
  for (const scene of project.scenes) {
    for (const url of [scene.imageUrl, scene.audioUrl]) {
      const folder = mediaFolder(url);
      if (folder && folder !== project.id) folders.add(folder);
    }
  }
  const allowed = new Set();
  for (const folder of folders) {
    if (await findProject(userId, folder)) allowed.add(folder);
  }
  const keep = url => {
    const folder = mediaFolder(url);
    return !folder || folder === project.id || allowed.has(folder) ? url : "";
  };
  return { ...project, scenes: project.scenes.map(scene => ({ ...scene, imageUrl: keep(scene.imageUrl), audioUrl: keep(scene.audioUrl) })) };
}

export default router;
