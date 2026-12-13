import crypto from "node:crypto";
import { isCloudUrl } from "../storage/mediaStore.js";

export const STATUSES = ["draft", "pending", "generating", "rendering", "completed", "failed"];
const SAFE_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const ACTIONS = ["idle", "nod", "wave", "point", "walk", "think", "excited", "react"];
const EXPRESSIONS = ["neutral", "happy", "surprised", "focused"];
const BG_PRESETS = ["mars", "city", "studio", "meadow", "space", "paper"];
// Camera motion per scene. push = slow zoom in, pull = slow zoom out, slide = sideways drift,
// zoom-in = very slow zoom for long shots, none = still (long still shots still get a slight zoom on export).
export const BG_MOTIONS = ["push", "pull", "slide-left", "slide-right", "zoom-in", "hold", "none"];
const LEGACY_MOTIONS = { "pan-left": "slide-left", "pan-right": "slide-right", "zoom-out": "pull" };
export const MOMENT_KINDS = ["none", "headline", "stat", "quote"];

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

const str = (value, max, fallback = "") => (typeof value === "string" ? value.slice(0, max) : fallback);
const num = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const optNum = (value, min, max) => {
  const n = Number(value);
  return value != null && value !== "" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null;
};
const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
export const normalizeMotion = value => pick(LEGACY_MOTIONS[value] || value, BG_MOTIONS, "none");

// Optional motion-graphic card shown over a scene: a headline, a big number or a quote.
export function sanitizeMoment(moment) {
  const kind = pick(moment?.kind, MOMENT_KINDS, "none");
  const value = str(moment?.value, 60).trim();
  const label = str(moment?.label, 80).trim();
  if (kind === "none" || !value) return { kind: "none", label: "", value: "" };
  return { kind, label, value };
}

// Only our own media is accepted: same-server /assets/ paths (the renderer re-checks them against the
// assets folder) or https://res.cloudinary.com/<our cloud name>/ URLs in the clipora/ folder.
function mediaUrl(value) {
  if (typeof value !== "string" || !value) return "";
  if (isCloudUrl(value)) return value;
  if (value.length > 300 || !value.startsWith("/assets/") || value.includes("..") || value.includes("\\")) return "";
  return value;
}

export function sanitizeScene(scene, index) {
  if (!scene || typeof scene !== "object") throw new ValidationError(`Scene ${index + 1} is invalid.`);
  const id = SAFE_ID.test(scene.id) ? scene.id : crypto.randomUUID();
  const character = scene.character && typeof scene.character === "object" ? scene.character : {};
  const visual = scene.visual && typeof scene.visual === "object" ? scene.visual : {};
  return {
    id,
    title: str(scene.title, 80, "Untitled scene"),
    visual: {
      camera: str(visual.camera, 600),
      palette: str(visual.palette, 600),
      characters: str(visual.characters, 2000),
    },
    imageError: str(scene.imageError, 500),
    imageInstructions: str(scene.imageInstructions, 600),
    ...(scene.imageSource === "generated" || scene.imageSource === "upload" ? { imageSource: scene.imageSource } : {}),
    voiceError: str(scene.voiceError, 500),
    ...(scene.voiceSource === "fish" || scene.voiceSource === "edge" ? { voiceSource: scene.voiceSource } : {}),
    ...(typeof scene.voiceId === "string" && /^[a-zA-Z0-9_-]{1,60}$/.test(scene.voiceId) ? { voiceId: scene.voiceId } : {}),
    audioDuration: optNum(scene.audioDuration, 0, 660),
    audioStart: optNum(scene.audioStart, 0, 660),
    duration: num(scene.duration, 0.1, 660, 4),
    caption: str(scene.caption, 120),
    narration: str(scene.narration, 1500),
    imagePrompt: str(scene.imagePrompt, 1200),
    bgPreset: pick(scene.bgPreset, BG_PRESETS, "mars"),
    bgMotion: normalizeMotion(scene.bgMotion),
    moment: sanitizeMoment(scene.moment),
    imageUrl: mediaUrl(scene.imageUrl),
    audioUrl: mediaUrl(scene.audioUrl),
    character: {
      x: num(character.x, 0, 100, 50),
      y: num(character.y, 0, 100, 79),
      scale: num(character.scale, 40, 160, 100),
      action: pick(character.action, ACTIONS, "idle"),
      expression: pick(character.expression, EXPRESSIONS, "neutral"),
      walkToX: num(character.walkToX, 0, 100, 72),
    },
  };
}

export function normalizeProject(payload, existingId) {
  if (!payload || typeof payload !== "object") throw new ValidationError("Project data is required.");
  const id = existingId || payload.id || crypto.randomUUID();
  if (!SAFE_ID.test(id)) throw new ValidationError("Invalid project id.");
  if (payload.scenes != null && !Array.isArray(payload.scenes)) throw new ValidationError("Scenes must be a list.");
  if ((payload.scenes || []).length > 400) throw new ValidationError("A project can have at most 400 scenes.");
  const recording = payload.recording;
  return {
    id,
    title: String(payload.title || "Untitled Project").trim().slice(0, 80),
    topic: String(payload.topic || "").trim().slice(0, 500),
    style: pick(payload.style, ["stickman-animation", "dark-cartoon", "ancient-rome", "ancient-human"], "stickman-animation"),
    aspectRatio: payload.aspectRatio === "16:9" ? "16:9" : "9:16",
    voice: typeof payload.voice === "string" && /^[a-zA-Z0-9_-]{1,60}$/.test(payload.voice) ? payload.voice : "en-US-AndrewNeural",
    referenceSceneId: typeof payload.referenceSceneId === "string" && SAFE_ID.test(payload.referenceSceneId) ? payload.referenceSceneId : "",
    recording: recording?.id && SAFE_ID.test(recording.id)
      ? { id: recording.id, duration: num(recording.duration, 0, 660, 0), ...(Number.isFinite(recording.coverage) ? { coverage: num(recording.coverage, 0, 1, 0) } : {}) }
      : null,
    sourceScript: str(payload.sourceScript, 10000),
    targetSeconds: optNum(payload.targetSeconds, 15, 600),
    plannerProvider: str(payload.plannerProvider, 40),
    status: pick(payload.status, STATUSES, "draft"),
    autoMotion: payload.autoMotion === true,
    captionsEnabled: payload.captionsEnabled !== false,
    renderedAt: typeof payload.renderedAt === "string" && !Number.isNaN(Date.parse(payload.renderedAt)) ? payload.renderedAt.slice(0, 40) : "",
    scenes: (payload.scenes || []).map(sanitizeScene),
    updatedAt: new Date().toISOString(),
  };
}

// Upgrades a project read from storage: old camera motion names and scenes without a moment.
export function upgradeStoredProject(project) {
  if (!project || !Array.isArray(project.scenes)) return project;
  return {
    ...project,
    autoMotion: project.autoMotion === true,
    captionsEnabled: project.captionsEnabled !== false,
    scenes: project.scenes.map(scene => ({
      ...scene,
      bgMotion: normalizeMotion(scene.bgMotion),
      moment: sanitizeMoment(scene.moment),
    })),
  };
}
