import { Router } from "express";
import { normalizeProject } from "../validation/project.js";
import { createProject, deleteProject, findProject, listProjects, upsertProject } from "../storage/projectRepository.js";
import { adoptForeignAssets, deleteProjectFiles } from "../storage/projectFiles.js";

const router = Router();

// GET /api/projects
router.get("/", async (_req, res, next) => {
  try {
    return res.json(await listProjects());
  } catch (err) {
    return next(err);
  }
});

// GET /api/projects/:id
router.get("/:id", async (req, res, next) => {
  try {
    const found = await findProject(req.params.id);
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
    return res.status(201).json(await createProject(await adoptForeignAssets(project)));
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
    return res.json(await upsertProject(req.params.id, project));
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/projects/:id
router.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    await deleteProject(id);
    await deleteProjectFiles(id);
    return res.json({ deleted: true, id });
  } catch (err) {
    return next(err);
  }
});

export default router;
