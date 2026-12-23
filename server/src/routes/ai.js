import { raw, Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { findProject, modifyProject } from "../storage/projectRepository.js";
import { deleteAssetUrl } from "../storage/projectFiles.js";
import { MAX_TARGET_SECONDS, MIN_TARGET_SECONDS, planScenesFromTopic, writeScript, expandScenePrompt, needsImageDescription } from "../services/scriptPlanner.js";
import { compileSceneImageRequest, findCastReference, generateProjectImages, generateSceneImage, storeUploadedSceneImage } from "../services/imageGenerator.js";
import { sanitizeScene } from "../validation/project.js";
import { generateProjectVoiceovers, generateVoicePreview, VOICE_PRESETS, DEFAULT_VOICE } from "../services/voiceoverGenerator.js";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isCloudUrl } from "../storage/mediaStore.js";
import { getJob, isRunning, jobState, startJob } from "../services/jobs.js";
import {
  alignSceneStarts, cutRecording, localRecording, removeOldVoiceDirs, storeRecordingInCloud, transcribeRecording, uploadRecording,
} from "../services/recordedVoice.js";

const router = Router();
export const MAX_SCRIPT_CHARS = 10000;
// Plan jobs are keyed by user, so one user cannot read another user's script by guessing a job id.
const planKey = (req, jobId) => "plan:" + req.user.id + ":" + jobId;
const projectJobState = async (req, prefix) => {
  const project = await findProject(req.user.id, req.params.projectId);
  return project ? jobState(getJob(prefix + project.id)) : { status: "idle" };
};
const MEDIA_FIELDS = ["imageUrl", "imageSource", "imageError", "audioUrl", "audioDuration", "duration", "voiceError", "voiceSource", "voiceId"];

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

// Public: GET /api/ai/voices — narrator voices (used on the create page before media exists)
router.get("/voices", (_req, res) => {
  res.json({ voices: VOICE_PRESETS, defaultVoice: DEFAULT_VOICE });
});

// Public: POST /api/ai/voice-preview — cached sample clip for a voice
router.post("/voice-preview", async (req, res, next) => {
  try {
    const { voice } = req.body || {};
    const result = await generateVoicePreview(voice);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

// Everything below needs a logged-in user and only touches that user's projects.
router.use(requireAuth);

// POST /api/ai/plan — Topic or script + style + ratio + target duration -> scenes.
// Planning a long video takes several AI calls, so it runs as a job: poll GET /api/ai/plan/:jobId.
router.post("/plan", async (req, res, next) => {
  try {
    const { topic, script, style, aspectRatio, recentOpenings, targetSeconds, scriptOnly, previousScript } = req.body || {};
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
    if (scriptOnly && (typeof topic !== "string" || !topic.trim())) return res.status(400).json({ error: "Topic is required to write a script." });
    const jobId = crypto.randomUUID();
    startJob(planKey(req, jobId), setProgress => scriptOnly
      ? writeScript({ topic, style, targetSeconds: seconds, recentOpenings, previousScript: typeof previousScript === "string" ? previousScript.slice(0, MAX_SCRIPT_CHARS) : "" })
      : planScenesFromTopic({
      topic, script: script?.trim(), style, aspectRatio, recentOpenings, targetSeconds: seconds, onProgress: setProgress,
    }));
    return res.status(202).json({ jobId });
  } catch (err) {
    return next(err);
  }
});

router.post("/expand-image-prompt", async (req, res, next) => {
  try {
    const { scene, style, aspectRatio, topic } = req.body || {};
    if (!scene || typeof scene !== "object" || Array.isArray(scene)) {
      return res.status(400).json({ error: "Select a scene first." });
    }
    const visual = scene.visual || {};
    const clean = (value, max) => typeof value === "string" ? value.slice(0, max) : "";
    const result = await expandScenePrompt({
      imagePrompt: clean(scene.imagePrompt, 1200),
      imageInstructions: clean(scene.imageInstructions, 600),
      narration: clean(scene.narration, 1500),
      title: clean(scene.title, 80),
      visual: { camera: clean(visual.camera, 600), palette: clean(visual.palette, 600), characters: clean(visual.characters, 2000) },
    }, style, aspectRatio, clean(topic, 500));
    return res.json(result);
  } catch (error) {
    return next(error);
  }
});

router.get("/plan/:jobId", (req, res) => res.json(jobState(getJob(planKey(req, req.params.jobId)))));

// POST /api/ai/generate-assets/:projectId — scene images + Edge-TTS voiceovers, as a job.
// Poll GET /api/ai/generate-assets/:projectId/status.
router.post("/generate-assets/:projectId", async (req, res, next) => {
  try {
    const { projectId } = req.params;
    const { force = false } = req.body || {};
    const project = await findProject(req.user.id, projectId);
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    const key = "assets:" + projectId;
    if (isRunning(key)) return res.status(409).json({ error: "Media is already being generated for this project." });

    startJob(key, async setProgress => {
      const scenes = project.scenes || [];
      const report = (images, voices) => setProgress({ images, voices, total: scenes.length });
      // done = created successfully, failed = could not be created, total = scenes being worked on.
      let imageProgress = { done: 0, failed: 0, total: 0 };
      let voiceProgress = { done: 0, failed: 0, total: project.recording?.id ? 0 : scenes.length };
      report(imageProgress, voiceProgress);

      // Images and voiceovers are independent, so they are generated at the same time.
      const [imageResult, voiceScenes] = await Promise.all([
        generateProjectImages({
          projectId, scenes, style: project.style, topic: project.topic || project.title, aspectRatio: project.aspectRatio || "9:16", force, referenceSceneId: project.referenceSceneId,
          onProgress: (done, total, failed = 0) => { imageProgress = { done, failed, total }; report(imageProgress, voiceProgress); },
        }),
        project.recording?.id ? Promise.resolve(scenes) : generateProjectVoiceovers({
          projectId, scenes, voice: project.voice || DEFAULT_VOICE, force,
          onProgress: (done, total, failed = 0) => { voiceProgress = { done, failed, total }; report(imageProgress, voiceProgress); },
        }),
      ]);
      const voiceById = new Map(voiceScenes.map(scene => [scene.id, scene]));
      const generated = imageResult.scenes.map(scene => {
        const voice = voiceById.get(scene.id) || {};
        return { ...scene, audioUrl: voice.audioUrl, audioDuration: voice.audioDuration, duration: voice.duration ?? scene.duration, voiceError: voice.voiceError, voiceSource: voice.voiceSource, voiceId: voice.voiceId };
      });

      let replacedImages = [];
      let replacedVoices = [];
      const updated = await modifyProject(projectId, current => {
        const merged = mergeMedia(current.scenes || [], generated, scenes);
        replacedImages = (current.scenes || [])
          .map(scene => scene.imageUrl)
          .filter(url => url && !merged.some(scene => scene.imageUrl === url));
        // Local voiceovers keep one file name per scene; Cloudinary takes get new names, so old ones are deleted.
        replacedVoices = (current.scenes || [])
          .map(scene => scene.audioUrl)
          .filter(url => isCloudUrl(url) && !merged.some(scene => scene.audioUrl === url));
        return { ...current, scenes: merged };
      });
      if (!updated) throw new Error("Project no longer exists");
      await Promise.all([...replacedImages, ...replacedVoices].map(url => deleteAssetUrl(url, projectId)));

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

router.get("/generate-assets/:projectId/status", async (req, res, next) => {
  try {
    return res.json(await projectJobState(req, "assets:"));
  } catch (error) {
    return next(error);
  }
});

function sceneReferenceUrl(project, scene) {
  const reference = project.scenes.find(item => item.id === project.referenceSceneId);
  if (reference?.id === scene.id) return undefined;
  return reference?.imageUrl || (project.style === "ancient-rome" ? findCastReference(scene, project.scenes) : undefined);
}

router.post("/image-prompt", async (req, res, next) => {
  try {
    const { projectId, scene } = req.body || {};
    if (!projectId || !scene?.id) return res.status(400).json({ error: "Select a scene first." });
    const project = await findProject(req.user.id, projectId);
    if (!project?.scenes.some(item => item.id === scene?.id)) return res.status(404).json({ error: "Scene not found." });
    const draft = sanitizeScene(scene, 0);
    if (needsImageDescription(draft)) return res.status(400).json({ error: "Add a scene description or use Rewrite description before viewing the full prompt." });
    return res.json(compileSceneImageRequest({
      scene: draft, style: project.style, aspectRatio: project.aspectRatio, topic: project.topic || project.title,
      referenceUrl: sceneReferenceUrl(project, draft),
    }));
  } catch (error) {
    return next(error);
  }
});

// POST /api/ai/regenerate-image — Regenerate a single scene background image
router.post("/regenerate-image", async (req, res, next) => {
  try {
    const { projectId, scene } = req.body || {};
    if (!projectId || !scene?.id) {
      return res.status(400).json({ error: "projectId and scene are required" });
    }
    const project = await findProject(req.user.id, projectId);
    const savedScene = project?.scenes.find(item => item.id === scene.id);
    if (!savedScene) return res.status(404).json({ error: "Scene not found" });
    const referenceUrl = sceneReferenceUrl(project, savedScene);
    const imageUrl = await generateSceneImage({ projectId, scene: savedScene, style: project.style, topic: project.topic || project.title, aspectRatio: project.aspectRatio, referenceUrl });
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
    const project = await findProject(req.user.id, projectId);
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
    const project = await findProject(req.user.id, projectId);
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
      let previous = {};
      const updated = await modifyProject(project.id, current => {
        previous = { scenes: current.scenes || [], recordingId: current.recording?.id };
        return { ...current, recording, scenes, status: "draft" };
      });
      await storeRecordingInCloud(project.id, recording.id);
      await removeOldVoiceDirs(project.id, updated?.scenes || [], recording.id, previous);
      return { project: updated, warning };
    });
    return res.status(202).json({ status: "running" });
  } catch (error) {
    return next(error);
  }
});

router.get("/recording/:projectId/status", async (req, res, next) => {
  try {
    return res.json(await projectJobState(req, "recording:"));
  } catch (error) {
    return next(error);
  }
});

router.get("/recording/:projectId", async (req, res, next) => {
  try {
    const project = await findProject(req.user.id, req.params.projectId);
    if (!project?.recording?.id) return res.status(404).json({ error: "Recording not found" });
    res.set("Cache-Control", "no-store");
    // With Cloudinary the private recording is downloaded for this request and deleted afterwards.
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-rec-"));
    const file = await localRecording(project.id, project.recording.id, tempDir).catch(async error => {
      await fs.rm(tempDir, { recursive: true, force: true });
      throw error;
    });
    return res.sendFile(file, error => {
      fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
      if (error) next(error);
    });
  } catch (error) {
    return next(error);
  }
});

router.put("/recording/:projectId/timing", async (req, res, next) => {
  try {
    const project = await findProject(req.user.id, req.params.projectId);
    if (!project?.recording?.id) return res.status(404).json({ error: "Upload a recording first." });
    if (isRunning("recording:" + project.id)) return res.status(409).json({ error: "The recording is still being processed." });
    const scenes = await cutRecording(project, req.body?.starts);
    const recording = { id: project.recording.id, duration: project.recording.duration };
    let previous = {};
    const updated = await modifyProject(project.id, current => {
      previous = { scenes: current.scenes || [] };
      return { ...current, scenes, recording, status: "draft" };
    });
    await removeOldVoiceDirs(project.id, updated?.scenes || [], recording.id, previous);
    return res.json({ project: updated });
  } catch (error) {
    return next(error);
  }
});

export default router;
