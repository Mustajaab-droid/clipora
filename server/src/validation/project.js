import crypto from "node:crypto";

export const STATUSES = ["draft", "pending", "generating", "rendering", "completed", "failed"];
const SAFE_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const ACTIONS = ["idle", "nod", "wave", "point", "walk", "think", "excited", "react"];
const EXPRESSIONS = ["neutral", "happy", "surprised", "focused"];
const BG_PRESETS = ["mars", "city", "studio", "meadow", "space", "paper"];
const BG_MOTIONS = ["none", "pan-left", "pan-right", "zoom-in"];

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

// Only same-server media paths are accepted; the renderer re-checks them against the assets folder.
function mediaUrl(value) {
  if (typeof value !== "string" || !value) return "";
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
    audioDuration: optNum(scene.audioDuration, 0, 660),
    audioStart: optNum(scene.audioStart, 0, 660),
    duration: num(scene.duration, 0.1, 660, 4),
    caption: str(scene.caption, 120),
    narration: str(scene.narration, 1500),
    imagePrompt: str(scene.imagePrompt, 1200),
    bgPreset: pick(scene.bgPreset, BG_PRESETS, "mars"),
    bgMotion: pick(scene.bgMotion, BG_MOTIONS, "none"),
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
  if ((payload.scenes || []).length > 150) throw new ValidationError("A project can have at most 150 scenes.");
  const recording = payload.recording;
  return {
    id,
    title: String(payload.title || "Untitled Project").trim().slice(0, 80),
    topic: String(payload.topic || "").trim().slice(0, 500),
    style: payload.style === "dark-cartoon" ? "dark-cartoon" : "stickman-animation",
    aspectRatio: payload.aspectRatio === "16:9" ? "16:9" : "9:16",
    recording: recording?.id && SAFE_ID.test(recording.id)
      ? { id: recording.id, duration: num(recording.duration, 0, 660, 0), ...(Number.isFinite(recording.coverage) ? { coverage: num(recording.coverage, 0, 1, 0) } : {}) }
      : null,
    sourceScript: str(payload.sourceScript, 10000),
    targetSeconds: optNum(payload.targetSeconds, 15, 600),
    plannerProvider: str(payload.plannerProvider, 40),
    status: pick(payload.status, STATUSES, "draft"),
    scenes: (payload.scenes || []).map(sanitizeScene),
    updatedAt: new Date().toISOString(),
  };
}
