import { apiFetch } from "./http";

const postJson = (path, json, timeoutMs, auth = true) => apiFetch(path, { method: "POST", json, timeoutMs, auth });
const getJson = path => apiFetch(path, { cache: "no-store" });

// Planning runs as a server job; `onProgress` receives { step, done, total }.
export async function planScenesApi({ topic, script, recentOpenings, style, aspectRatio = "9:16", targetSeconds, onProgress, scriptOnly, previousScript }) {
  const { jobId } = await postJson("/api/ai/plan", { topic, script, recentOpenings, style, aspectRatio, targetSeconds, scriptOnly, previousScript }, 30000);
  return pollJob(`/api/ai/plan/${encodeURIComponent(jobId)}`, "running", onProgress);
}

// Media generation runs as a server job; `onProgress` receives { images, voices, total }.
export async function generateProjectAssetsApi(projectId, force = false, onProgress) {
  await postJson(`/api/ai/generate-assets/${encodeURIComponent(projectId)}`, { force });
  return pollJob(`/api/ai/generate-assets/${encodeURIComponent(projectId)}/status`, "running", onProgress);
}

export function regenerateSceneImageApi({ projectId, scene, style, aspectRatio = "9:16" }) {
  return postJson("/api/ai/regenerate-image", { projectId, scene, style, aspectRatio });
}

export function previewImagePromptApi(projectId, scene) {
  return postJson("/api/ai/image-prompt", { projectId, scene });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Long jobs run in the background on the server; poll until they finish.
async function pollJob(statusPath, runningStatus, onProgress) {
  for (;;) {
    await wait(2000);
    const state = await getJson(statusPath);
    if (state.status === runningStatus) {
      if (state.progress) onProgress?.(state.progress);
      continue;
    }
    if (state.status === "failed") throw new Error(state.error || "The job failed.");
    if (state.status === "completed") return state;
    throw new Error("The job was interrupted, for example by a server restart. Try again.");
  }
}

export async function renderProjectMp4Api(projectId) {
  await postJson(`/api/render/${encodeURIComponent(projectId)}`, {});
  return pollJob(`/api/render/status/${encodeURIComponent(projectId)}`, "rendering");
}

export async function uploadRecordingApi(projectId, file) {
  await apiFetch("/api/ai/recording/" + encodeURIComponent(projectId), { method: "POST", body: file });
  return pollJob("/api/ai/recording/" + encodeURIComponent(projectId) + "/status", "running");
}

// The recording needs the login token, so it is fetched and played from a local blob URL.
export async function fetchRecordingUrl(projectId) {
  const blob = await apiFetch("/api/ai/recording/" + encodeURIComponent(projectId), { as: "blob", cache: "no-store" });
  return URL.createObjectURL(blob);
}

export function saveRecordingTimingApi(projectId, starts) {
  return apiFetch("/api/ai/recording/" + encodeURIComponent(projectId) + "/timing", { method: "PUT", json: { starts } });
}

export function uploadSceneImageApi(projectId, sceneId, file) {
  return apiFetch("/api/ai/scene-image/" + encodeURIComponent(projectId) + "/" + encodeURIComponent(sceneId), { method: "PUT", body: file });
}

// Public: works on the create page and before login.
export function previewVoiceApi(voice) {
  return postJson("/api/ai/voice-preview", { voice }, 30000, false);
}

export function expandImagePromptApi({ scene, style, aspectRatio, topic }) {
  return postJson("/api/ai/expand-image-prompt", { scene, style, aspectRatio, topic }, 190000);
}
