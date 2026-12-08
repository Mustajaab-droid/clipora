async function postJson(path, body, timeoutMs) {
  let res;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
    });
  } catch (error) {
    if (error.name === "TimeoutError") throw new Error("The request took too long. Try again.");
    throw error;
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `AI request failed (${res.status})`);
  }
  return res.json();
}

// Planning runs as a server job; `onProgress` receives { step, done, total }.
export async function planScenesApi({ topic, script, recentOpenings, style, aspectRatio = "9:16", targetSeconds, onProgress }) {
  const { jobId } = await postJson("/api/ai/plan", { topic, script, recentOpenings, style, aspectRatio, targetSeconds }, 30000);
  return pollJob(`/api/ai/plan/${encodeURIComponent(jobId)}`, "running", onProgress);
}

// Media generation runs as a server job; `onProgress` receives { images, voices, total }.
export async function generateProjectAssetsApi(projectId, force = false, onProgress) {
  await postJson(`/api/ai/generate-assets/${encodeURIComponent(projectId)}`, { force });
  return pollJob(`/api/ai/generate-assets/${encodeURIComponent(projectId)}/status`, "running", onProgress);
}

export async function regenerateSceneImageApi({ projectId, scene, style, aspectRatio = "9:16" }) {
  return postJson("/api/ai/regenerate-image", { projectId, scene, style, aspectRatio });
}

async function getJson(path) {
  const res = await fetch(path, { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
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
    throw new Error("The job was interrupted. Try again.");
  }
}

export async function renderProjectMp4Api(projectId) {
  await postJson(`/api/render/${encodeURIComponent(projectId)}`, {});
  return pollJob(`/api/render/status/${encodeURIComponent(projectId)}`, "rendering");
}

export async function uploadRecordingApi(projectId, file) {
  const response = await fetch("/api/ai/recording/" + encodeURIComponent(projectId), {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Recording upload failed (" + response.status + ")");
  return pollJob("/api/ai/recording/" + encodeURIComponent(projectId) + "/status", "running");
}

export async function saveRecordingTimingApi(projectId, starts) {
  const response = await fetch("/api/ai/recording/" + encodeURIComponent(projectId) + "/timing", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ starts }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Could not set recording timing.");
  return data;
}

export async function uploadSceneImageApi(projectId, sceneId, file) {
  const response = await fetch("/api/ai/scene-image/" + encodeURIComponent(projectId) + "/" + encodeURIComponent(sceneId), {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Image replacement failed (" + response.status + ")");
  return data;
}
