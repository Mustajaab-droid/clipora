async function postJson(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `AI request failed (${res.status})`);
  }
  return res.json();
}

export async function planScenesApi({ topic, style, sceneCount }) {
  return postJson("/api/ai/plan", { topic, style, sceneCount });
}

export async function generateProjectAssetsApi(projectId, force = false) {
  return postJson(`/api/ai/generate-assets/${encodeURIComponent(projectId)}`, { force });
}

export async function regenerateSceneImageApi({ projectId, scene, style }) {
  return postJson("/api/ai/regenerate-image", { projectId, scene, style });
}

export async function renderProjectMp4Api(projectId) {
  return postJson(`/api/render/${encodeURIComponent(projectId)}`, {});
}
