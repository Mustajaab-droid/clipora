import { Router } from "express";
import crypto from "node:crypto";
import { getStorageMode } from "../config/db.js";
import { ProjectModel } from "../models/Project.js";
import { readAllFromFile, writeAllToFile } from "../storage/fileStore.js";

const router = Router();

function normalizeProject(payload, existingId) {
  const now = new Date().toISOString();
  return {
    id: existingId || payload.id || crypto.randomUUID(),
    title: String(payload.title || "Untitled Project").trim().slice(0, 80),
    topic: String(payload.topic || "").trim().slice(0, 500),
    style: payload.style === "dark-cartoon" ? "dark-cartoon" : "stickman-animation",
    status: payload.status || "draft",
    scenes: Array.isArray(payload.scenes) ? payload.scenes : [],
    updatedAt: now,
  };
}

// GET /api/projects
router.get("/", async (_req, res, next) => {
  try {
    if (getStorageMode() === "mongodb") {
      const docs = await ProjectModel.find().sort({ updatedAt: -1 }).lean();
      return res.json(docs);
    }
    const list = await readAllFromFile();
    return res.json(list);
  } catch (err) {
    return next(err);
  }
});

// GET /api/projects/:id
router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (getStorageMode() === "mongodb") {
      const doc = await ProjectModel.findOne({ id }).lean();
      if (!doc) return res.status(404).json({ error: "Project not found" });
      return res.json(doc);
    }
    const list = await readAllFromFile();
    const found = list.find((p) => p.id === id);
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

    if (getStorageMode() === "mongodb") {
      const created = await ProjectModel.create(project);
      return res.status(201).json(created.toObject());
    }

    const list = await readAllFromFile();
    const filtered = list.filter((p) => p.id !== project.id);
    await writeAllToFile([project, ...filtered]);
    return res.status(201).json(project);
  } catch (err) {
    return next(err);
  }
});

// PUT /api/projects/:id
router.put("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    const project = normalizeProject(req.body, id);

    if (getStorageMode() === "mongodb") {
      const updated = await ProjectModel.findOneAndUpdate(
        { id },
        { $set: project },
        { new: true, upsert: true }
      ).lean();
      return res.json(updated);
    }

    const list = await readAllFromFile();
    const exists = list.some((p) => p.id === id);
    const nextList = exists
      ? list.map((p) => (p.id === id ? project : p))
      : [project, ...list];
    await writeAllToFile(nextList);
    return res.json(project);
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/projects/:id
router.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (getStorageMode() === "mongodb") {
      await ProjectModel.deleteOne({ id });
      return res.json({ deleted: true, id });
    }
    const list = await readAllFromFile();
    await writeAllToFile(list.filter((p) => p.id !== id));
    return res.json({ deleted: true, id });
  } catch (err) {
    return next(err);
  }
});

export default router;
