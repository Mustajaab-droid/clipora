import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const server = fileURLToPath(new URL("../../", import.meta.url));
export const PUBLIC_DIR = path.join(server, "public");
export const ASSETS_DIR = path.join(PUBLIC_DIR, "assets");
export const RENDERED_DIR = path.join(PUBLIC_DIR, "rendered");
export const RECORDINGS_DIR = path.join(process.env.CLIPORA_DATA_DIR ? path.resolve(process.env.CLIPORA_DATA_DIR) : path.join(server, "data"), "recordings");

const validId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);

// Removes every generated asset, recording and rendered video of a project.
export async function deleteProjectFiles(projectId) {
  if (!validId(projectId)) return;
  await Promise.all([
    fs.rm(path.join(ASSETS_DIR, projectId), { recursive: true, force: true }),
    fs.rm(path.join(RECORDINGS_DIR, projectId), { recursive: true, force: true }),
    fs.rm(path.join(RENDERED_DIR, projectId + ".mp4"), { force: true }),
  ]).catch(error => console.warn(`[files] Cleanup for ${projectId} failed: ${error.message}`));
}

// A duplicated project still points at the original project's files. Copy those files
// into the new project's folder so deleting the original does not break the copy.
export async function adoptForeignAssets(project) {
  if (!validId(project.id)) return project;
  const ownDir = path.join(ASSETS_DIR, project.id);
  const copyFile = async url => {
    if (!url) return url;
    const [clean, query] = url.split("?");
    const full = path.resolve(PUBLIC_DIR, clean.replace(/^\/+/, ""));
    if (!full.startsWith(ASSETS_DIR + path.sep) || full.startsWith(ownDir + path.sep)) return url;
    const relative = path.relative(ASSETS_DIR, full).split(path.sep).slice(1).join("/");
    const target = path.join(ownDir, relative);
    try {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(full, target);
      return "/assets/" + project.id + "/" + relative + (query ? "?" + query : "");
    } catch {
      return "";
    }
  };
  const scenes = [];
  for (const scene of project.scenes) {
    scenes.push({ ...scene, imageUrl: await copyFile(scene.imageUrl), audioUrl: await copyFile(scene.audioUrl) });
  }
  return { ...project, scenes };
}

// Deletes a previously stored asset file once a newer one replaces it.
export async function deleteAssetUrl(url, projectId) {
  if (typeof url !== "string" || !validId(projectId)) return;
  const full = path.resolve(PUBLIC_DIR, url.split("?")[0].replace(/^\/+/, ""));
  const projectDir = path.join(ASSETS_DIR, projectId) + path.sep;
  if (full.startsWith(projectDir)) await fs.rm(full, { force: true }).catch(() => {});
}
