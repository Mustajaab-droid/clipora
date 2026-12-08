import { raw, Router } from "express";
import { findProject, modifyProject } from "../storage/projectRepository.js";
import { deleteAssetUrl } from "../storage/projectFiles.js";
import { MAX_TARGET_SECONDS, MIN_TARGET_SECONDS, planScenesFromTopic } from "../services/scriptPlanner.js";
import { generateProjectImages, generateSceneImage, storeUploadedSceneImage } from "../services/imageGenerator.js";
import { generateProjectVoiceovers } from "../services/voiceoverGenerator.js";
import crypto from "node:crypto";
import { getJob, isRunning, jobState, startJob } from "../services/jobs.js";
import {
  alignSceneStarts, cutRecording, recordingPath, removeOldVoiceDirs, transcribeRecording, uploadRecording,
} from "../services/recordedVoice.js";

const router = Router();
export const MAX_SCRIPT_CHARS = 10000;
const MEDIA_FIELDS = ["imageUrl", "imageSource", "imageError", "audioUrl", "audioDuration", "duration", "voiceError", "voiceSource"];

// Copies only generated media fields onto the latest stored scenes, so edits saved
// while generation was running are kept.
function mergeMedia(currentScenes, generatedScenes, originalScenes) {
  const generated = new Map(generatedScenes.map(scene => [scene.id, scene]));
  const original = new Map(originalScenes.map(scene => [scene.id, scene]));
  return currentScenes.map(scene => {
    const fresh = generated.get(scene.id);
    const before = original.get(scene.id);
    if (!fresh || !before) return scene;
    const patch = {};
    for (const field of MEDIA_FIELDS) {
      if (fresh[field] !== before[field]) patch[field] = fresh[field];
    }
    // Narration edited during generation: the new voiceover no longer matches it.
    if (scene.narration !== before.narration) {
      delete patch.audioUrl; delete patch.audioDuration; delete patch.duration; delete patch.voiceError; delete patch.voiceSource;
    }
    // Image prompt edited during generation: keep the new image but leave the edit in place.
    return { ...scene, ...patch };
  });
}

async function saveSceneImage(projectId, sceneId, imageUrl, imageSource) {
  let previous = "";
  const saved = await modifyProject(projectId, project => {
    const scene = project.scenes.find(item => item.id === sceneId);
    if (!scene) return null;
    previous = scene.imageUrl;
    return {
      ...project,
      scenes: project.scenes.map(item => item.id === sceneId ? { ...item, imageUrl, imageSource, imageError: "" } : item),
    };
  });
  if (!saved?.scenes.some(scene => scene.id === sceneId && scene.imageUrl === imageUrl)) {
    await deleteAssetUrl(imageUrl, projectId);
    return false;
  }
  const base = url => url.split("?")[0];
  const stillUsed = saved.scenes.some(scene => scene.imageUrl && base(scene.imageUrl) === base(previous || ""));
  if (previous && !stillUsed) await deleteAssetUrl(previous, projectId);
  return true;
}

// POST /api/ai/plan — Topic or script + style + ratio + target duration -> scenes.
// Planning a long video takes several AI calls, so it runs as a job: poll GET /api/ai/plan/:jobId.
router.post("/plan", async (req, res, next) => {
  try {
    const { topic, script, style, aspectRatio, recentOpenings, targetSeconds } = req.body || {};
    if ((!topic || typeof topic !== "string" || !topic.trim()) && (!script || typeof script !== "string" || !script.trim())) {
      return res.status(400).json({ error: "Topic or script is required" });
    }
    if (topic != null && (typeof topic !== "string" || topic.length > 500)) return res.status(400).json({ error: "Topic must be at most 500 characters" });
    if (script != null && (typeof script !== "string" || script.length > MAX_SCRIPT_CHARS)) {
      return res.status(400).json({ error: `Script must be at most ${MAX_SCRIPT_CHARS.toLocaleString("en-US")} characters` });
    }
    const seconds = Number(targetSeconds ?? 60);
    if (!Number.isFinite(seconds) || seconds < MIN_TARGET_SECONDS || seconds > MAX_TARGET_SECONDS) {
      return res.status(400).json({ error: `Video length must be between ${MIN_TARGET_SECONDS} seconds and ${MAX_TARGET_SECONDS / 60} minutes` });
    }
    const jobId = crypto.randomUUID();
    startJob("plan:" + jobId, setProgress => planScenesFromTopic({
      topic, script: script?.trim(), style, aspectRatio, recentOpenings, targetSeconds: seconds, onProgress: setProgress,
    }));
    return res.status(202).json({ jobId });
  } catch (err) {
    return next(err);
  }
});

router.get("/plan/:jobId", (req, res) => res.json(jobState(getJob("plan:" + req.params.jobId))));

// POST /api/ai/generate-assets/:projectId — scene images + Edge-TTS voiceovers, as a job.
// Poll GET /api/ai/generate-assets/:projectId/status.
router.post("/generate-assets/:projectId", async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { force = false } = req.body || {};
    const project = await findProject(projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    const key = "assets:" + projectId;
    if (isRunning(key)) return res.status(409).json({ error: "Media is already being generated for this project." });

    startJob(key, async setProgress => {
      const scenes = project.scenes || [];
      const report = (images, voices) => setProgress({ images, voices, total: scenes.length });
      let imageProgress = { done: 0, total: 0 };
      let voiceProgress = { done: 0, total: project.recording?.id ? 0 : scenes.length };
      report(imageProgress, voiceProgress);

      // Images and voiceovers are independent, so they are generated at the same time.
      const [imageResult, voiceScenes] = await Promise.all([
        generateProjectImages({
          projectId, scenes, style: project.style, aspectRatio: project.aspectRatio || "9:16", force,
          onProgress: (done, total) => { imageProgress = { done, total }; report(imageProgress, voiceProgress); },
        }),
        project.recording?.id ? Promise.resolve(scenes) : generateProjectVoiceovers({
          projectId, scenes, force,
          onProgress: (done, total) => { voiceProgress = { done, total }; report(imageProgress, voiceProgress); },
        }),
      ]);
      const voiceById = new Map(voiceScenes.map(scene => [scene.id, scene]));
      const generated = imageResult.scenes.map(scene => {
        const voice = voiceById.get(scene.id) || {};
        return { ...scene, audioUrl: voice.audioUrl, audioDuration: voice.audioDuration, duration: voice.duration ?? scene.duration, voiceError: voice.voiceError, voiceSource: voice.voiceSource };
      });

      let replacedImages = [];
      const updated = await modifyProject(projectId, current => {
        const merged = mergeMedia(current.scenes || [], generated, scenes);
        replacedImages = (current.scenes || [])
          .map(scene => scene.imageUrl)
          .filter(url => url && !merged.some(scene => scene.imageUrl === url));
        return { ...current, scenes: merged };
      });
      if (!updated) throw new Error("Project no longer exists");
      await Promise.all(replacedImages.map(url => deleteAssetUrl(url, projectId)));

      return {
        project: updated,
        summary: {
          totalScenes: updated.scenes.length,
          imagesReady: updated.scenes.filter(s => Boolean(s.imageUrl)).length,
          ttsReady: updated.scenes.filter(s => Boolean(s.audioUrl)).length,
          imageError: imageResult.lastError,
        },
      };
    });
    return res.status(202).json({ status: "running" });
  } catch (err) {
    return next(err);
  }
});

router.get("/generate-assets/:projectId/status", (req, res) => res.json(jobState(getJob("assets:" + req.params.projectId))));

// POST /api/ai/regenerate-image — Regenerate a single scene background image
router.post("/regenerate-image", async (req, res, next) => {
  try {
    const { projectId, scene } = req.body || {};
    if (!projectId || !scene?.id) {
      return res.status(400).json({ error: "projectId and scene are required" });
    }
    const project = await findProject(projectId);
    const savedScene = project?.scenes.find(item => item.id === scene.id);
    if (!savedScene) return res.status(404).json({ error: "Scene not found" });
    const imageUrl = await generateSceneImage({ projectId, scene: savedScene, style: project.style, aspectRatio: project.aspectRatio });
    if (!(await saveSceneImage(projectId, scene.id, imageUrl, "generated"))) {
      return res.status(404).json({ error: "Scene no longer exists" });
    }
    return res.json({ imageUrl });
  } catch (err) {
    return next(err);
  }
});

router.put("/scene-image/:projectId/:sceneId", raw({ type: "application/octet-stream", limit: "12mb" }), async (req, res, next) => {
  try {
    const { projectId, sceneId } = req.params;
    const project = await findProject(projectId);
    if (!project?.scenes.some(scene => scene.id === sceneId)) {
      return res.status(404).json({ error: "Scene not found" });
    }
    if (!Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({ error: "Choose a JPG, PNG, or WebP image." });
    }
    let imageUrl;
    try {
      imageUrl = await storeUploadedSceneImage(projectId, sceneId, req.body, project.aspectRatio);
    } catch (error) {
      if (!error.invalidImage) throw error;
      return res.status(400).json({ error: error.message });
    }
    if (!(await saveSceneImage(projectId, sceneId, imageUrl, "upload"))) {
      return res.status(404).json({ error: "Scene no longer exists" });
    }
    return res.json({ imageUrl });
  } catch (error) {
    return next(error);
  }
});

// POST /api/ai/recording/:projectId — upload, then align in the background.
// Poll GET /api/ai/recording/:projectId/status for the result.
router.post("/recording/:projectId", raw({ type: "application/octet-stream", limit: "60mb" }), async (req, res, next) => {
  try {
    const projectId = req.params.projectId;
    const project = await findProject(projectId);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (!project.scenes?.length || !Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({ error: "Choose an audio file for a project with at least one scene." });
    }
    const key = "recording:" + projectId;
    if (isRunning(key)) return res.status(409).json({ error: "A recording is already being processed for this project." });

    const recording = await uploadRecording(project.id, req.body);
    startJob(key, async () => {
      let scenes = project.scenes.map(scene => ({
        ...scene, audioUrl: "", audioStart: null, audioDuration: null, voiceError: "",
      }));
      let warning = "";
      try {
        const words = await transcribeRecording(project.id, recording);
        const { starts, coverage } = alignSceneStarts(scenes, words, recording.duration);
        scenes = await cutRecording({ ...project, recording, scenes }, starts);
        recording.coverage = coverage;
      } catch (error) {
        warning = error.code === "ENOENT" || error.stderr
          ? "Automatic speech alignment is unavailable. Enter the scene start times manually."
          : error.message;
      }
      const updated = await modifyProject(project.id, current => ({
        ...current, recording, scenes, status: "draft",
      }));
      await removeOldVoiceDirs(project.id, updated?.scenes || [], recording.id);
      return { project: updated, warning };
    });
    return res.status(202).json({ status: "running" });
  } catch (error) {
    return next(error);
  }
});

router.get("/recording/:projectId/status", (req, res) => res.json(jobState(getJob("recording:" + req.params.projectId))));

router.get("/recording/:projectId", async (req, res, next) => {
  try {
    const project = await findProject(req.params.projectId);
    if (!project?.recording?.id) return res.status(404).json({ error: "Recording not found" });
    res.set("Cache-Control", "no-store");
    return res.sendFile(recordingPath(project.id, project.recording.id), error => {
      if (error) next(error);
    });
  } catch (error) {
    return next(error);
  }
});

router.put("/recording/:projectId/timing", async (req, res, next) => {
  try {
    const project = await findProject(req.params.projectId);
    if (!project?.recording?.id) return res.status(404).json({ error: "Upload a recording first." });
    if (isRunning("recording:" + project.id)) return res.status(409).json({ error: "The recording is still being processed." });
    const scenes = await cutRecording(project, req.body?.starts);
    const recording = { id: project.recording.id, duration: project.recording.duration };
    const updated = await modifyProject(project.id, current => ({
      ...current, scenes, recording, status: "draft",
    }));
    await removeOldVoiceDirs(project.id, updated?.scenes || [], recording.id);
    return res.json({ project: updated });
  } catch (error) {
    return next(error);
  }
});

export default router;
