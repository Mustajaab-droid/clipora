import { Router } from "express";
import { getStorageMode } from "../config/db.js";
import { ProjectModel } from "../models/Project.js";
import { readAllFromFile, writeAllToFile } from "../storage/fileStore.js";
import { planScenesFromTopic } from "../services/scriptPlanner.js";
import { generateProjectImages, generateSceneImage } from "../services/imageGenerator.js";
import { generateProjectVoiceovers } from "../services/voiceoverGenerator.js";

const router = Router();

async function findProjectById(id) {
  if (getStorageMode() === "mongodb") {
    return ProjectModel.findOne({ id }).lean();
  }
  const list = await readAllFromFile();
  return list.find((p) => p.id === id) || null;
}

async function saveProjectById(id, updatedProject) {
  if (getStorageMode() === "mongodb") {
    return ProjectModel.findOneAndUpdate(
      { id },
      { $set: updatedProject },
      { new: true }
    ).lean();
  }
  const list = await readAllFromFile();
  const nextList = list.map((p) => (p.id === id ? updatedProject : p));
  await writeAllToFile(nextList);
  return updatedProject;
}

// POST /api/ai/plan — Topic + Style -> structured scenes JSON
router.post("/plan", async (req, res, next) => {
  try {
    const { topic, style, sceneCount } = req.body || {};
    if (!topic || !String(topic).trim()) {
      return res.status(400).json({ error: "Topic is required" });
    }
    const result = await planScenesFromTopic({ topic, style, sceneCount });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

// POST /api/ai/generate-assets/:projectId — Pollinations images + Edge-TTS voiceovers
router.post("/generate-assets/:projectId", async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { force = false } = req.body || {};
    const project = await findProjectById(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const withImages = await generateProjectImages({
      projectId,
      scenes: project.scenes || [],
      style: project.style,
      force,
    });

    const withVoice = await generateProjectVoiceovers({
      projectId,
      scenes: withImages,
      force,
    });

    const updated = {
      ...project,
      scenes: withVoice,
      updatedAt: new Date().toISOString(),
    };

    await saveProjectById(projectId, updated);
    return res.json({ project: updated });
  } catch (err) {
    return next(err);
  }
});

// POST /api/ai/regenerate-image — Regenerate a single scene background image
router.post("/regenerate-image", async (req, res, next) => {
  try {
    const { projectId, scene, style } = req.body || {};
    if (!projectId || !scene?.id) {
      return res.status(400).json({ error: "projectId and scene are required" });
    }
    const imageUrl = await generateSceneImage({ projectId, scene, style });
    return res.json({ imageUrl });
  } catch (err) {
    return next(err);
  }
});

export default router;
