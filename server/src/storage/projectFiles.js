import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import {
  cloudExtension, cloudFolder, copyToProject, deleteCloudProject, deleteCloudUrl, downloadCloudFile, isCloudUrl, publishMedia,
} from "./mediaStore.js";

const server = fileURLToPath(new URL("../../", import.meta.url));
export const PUBLIC_DIR = path.join(server, "public");
export const ASSETS_DIR = path.join(PUBLIC_DIR, "assets");
export const RENDERED_DIR = path.join(PUBLIC_DIR, "rendered");
export const RECORDINGS_DIR = path.join(process.env.CLIPORA_DATA_DIR ? path.resolve(process.env.CLIPORA_DATA_DIR) : path.join(server, "data"), "recordings");

const validId = id => typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);

// The project folder a media URL lives in: /assets/<id>/… or Cloudinary clipora/<id>/….
export function mediaFolder(url) {
  return url?.match?.(/^\/assets\/([a-zA-Z0-9_-]+)\//)?.[1] || cloudFolder(url);
}

// Removes every generated asset, recording and rendered video of a project, on disk and in Cloudinary.
export async function deleteProjectFiles(projectId) {
  if (!validId(projectId)) return;
  await Promise.all([
    fs.rm(path.join(ASSETS_DIR, projectId), { recursive: true, force: true }),
    fs.rm(path.join(RECORDINGS_DIR, projectId), { recursive: true, force: true }),
    fs.rm(path.join(RENDERED_DIR, projectId + ".mp4"), { force: true }),
    deleteCloudProject(projectId),
  ]).catch(error => console.warn(`[files] Cleanup for ${projectId} failed: ${error.message}`));
}

// A duplicated project still points at the original project's files. Copy those files
// into the new project's folder so deleting the original does not break the copy.
export async function adoptForeignAssets(project) {
  if (!validId(project.id)) return project;
  const ownDir = path.join(ASSETS_DIR, project.id);
  const copyFile = async (url, kind) => {
    if (!url) return url;
    if (isCloudUrl(url)) return cloudFolder(url) === project.id ? url : copyToProject(url, project.id);
    const [clean, query] = url.split("?");
    const full = path.resolve(PUBLIC_DIR, clean.replace(/^\/+/, ""));
    if (!full.startsWith(ASSETS_DIR + path.sep) || full.startsWith(ownDir + path.sep)) return url;
    const relative = path.relative(ASSETS_DIR, full).split(path.sep).slice(1).join("/");
    const target = path.join(ownDir, relative);
    try {
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(full, target);
      const localUrl = "/assets/" + project.id + "/" + relative + (query ? "?" + query : "");
      // With Cloudinary on, an older local file is moved online in the copy.
      return relative.includes("/") ? localUrl : await publishMedia(target, localUrl, { folder: project.id, kind });
    } catch {
      return "";
    }
  };
  const scenes = [];
  for (const scene of project.scenes) {
    scenes.push({ ...scene, imageUrl: await copyFile(scene.imageUrl, "image"), audioUrl: await copyFile(scene.audioUrl, "audio") });
  }
  return { ...project, scenes };
}

// Deletes a previously stored asset file once a newer one replaces it.
export async function deleteAssetUrl(url, projectId) {
  if (typeof url !== "string" || !validId(projectId)) return;
  if (isCloudUrl(url)) return deleteCloudUrl(url, projectId);
  const full = path.resolve(PUBLIC_DIR, url.split("?")[0].replace(/^\/+/, ""));
  const projectDir = path.join(ASSETS_DIR, projectId) + path.sep;
  if (full.startsWith(projectDir)) await fs.rm(full, { force: true }).catch(() => {});
}

// A local /assets path that exists inside the assets folder, or null.
export function resolveLocalAsset(url) {
  if (typeof url !== "string" || !url.startsWith("/assets/")) return null;
  const file = path.resolve(PUBLIC_DIR, url.split("?")[0].slice(1));
  return file.startsWith(ASSETS_DIR + path.sep) && existsSync(file) ? file : null;
}

// FFmpeg needs files on disk: local media is used in place, this app's Cloudinary media is
// downloaded into `tempDir` (the caller deletes that folder). Returns null when there is no usable file.
export async function localMediaPath(url, tempDir) {
  if (!isCloudUrl(url)) return resolveLocalAsset(url);
  const target = path.join(tempDir, crypto.randomUUID() + cloudExtension(url));
  return downloadCloudFile(url, target);
}
