import { v2 as sdk } from "cloudinary";
import fs from "node:fs/promises";
import path from "node:path";

// All Cloudinary code lives here. When CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and
// CLOUDINARY_API_SECRET are set, generated media is uploaded to clipora/<projectId>/ and the
// local file is deleted. Without them every function here is unused and media stays in /assets.
const ROOT = "clipora";
const SAFE_ID = /^[a-zA-Z0-9_-]{1,80}$/;
const SAFE_NAME = /^[a-zA-Z0-9_-]{1,120}$/;
const MAX_DOWNLOAD_BYTES = 150 * 1024 * 1024;
const RESOURCE = { image: "image", audio: "video", video: "video" };

let client = sdk;
let fetcher = (...args) => fetch(...args);
let configuredWith = "";
const previews = new Map();

const settings = () => ({
  cloud: process.env.CLOUDINARY_CLOUD_NAME?.trim() || "",
  key: process.env.CLOUDINARY_API_KEY?.trim() || "",
  secret: process.env.CLOUDINARY_API_SECRET?.trim() || "",
});

export function cloudEnabled() {
  const { cloud, key, secret } = settings();
  return Boolean(cloud && key && secret);
}

function cloudinary() {
  const { cloud, key, secret } = settings();
  if (!cloud || !key || !secret) throw new Error("Cloudinary is not configured.");
  const signature = [cloud, key, secret].join(":");
  if (client === sdk && configuredWith !== signature) {
    sdk.config({ cloud_name: cloud, api_key: key, api_secret: secret, secure: true });
    configuredWith = signature;
  }
  return client;
}

// Tests replace the SDK and the downloader so nothing is uploaded for real.
export function setCloudinaryForTests({ client: fake, fetch: fakeFetch } = {}) {
  client = fake || sdk;
  fetcher = fakeFetch || ((...args) => fetch(...args));
  configuredWith = "";
  previews.clear();
}

const errorText = error => error?.error?.message || error?.message || "unknown error";
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Our own media only: https://res.cloudinary.com/<our cloud>/<image|video>/upload/v<n>/clipora/<project>/<name>.<ext>
function parseCloudUrl(url) {
  const { cloud } = settings();
  if (!cloud || typeof url !== "string" || url.length > 300) return null;
  const pattern = new RegExp(`^https://res\\.cloudinary\\.com/${escapeRegExp(cloud)}/(image|video)/upload/v\\d{1,12}/${ROOT}/([a-zA-Z0-9_-]{1,80})/([a-zA-Z0-9_-]{1,120})\\.([a-z0-9]{2,5})$`);
  const match = url.match(pattern);
  if (!match) return null;
  const [, resourceType, folder, name, format] = match;
  return { resourceType, folder, name, format, publicId: `${ROOT}/${folder}/${name}` };
}

export const isCloudUrl = url => Boolean(parseCloudUrl(url));
// The project folder a Cloudinary URL belongs to, or null for anything else.
export const cloudFolder = url => parseCloudUrl(url)?.folder || null;

// Uploads a local file to clipora/<folder>/<name>, always deletes the local file, and returns the https URL.
export async function uploadFile(localPath, { folder, name, kind, privateFile = false }) {
  try {
    if (!SAFE_ID.test(folder) || !SAFE_NAME.test(name) || !RESOURCE[kind]) throw new Error("Invalid media name.");
    const result = await cloudinary().uploader.upload(localPath, {
      public_id: `${ROOT}/${folder}/${name}`,
      asset_folder: `${ROOT}/${folder}`,
      resource_type: RESOURCE[kind],
      type: privateFile ? "private" : "upload",
      overwrite: true,
      invalidate: true,
    });
    return result.secure_url;
  } catch (error) {
    throw new Error("Could not upload media to Cloudinary: " + errorText(error));
  } finally {
    await fs.rm(localPath, { force: true }).catch(() => {});
  }
}

// Saves a freshly written local file: uploads it when Cloudinary is set, otherwise keeps the local URL.
export async function publishMedia(localPath, localUrl, { folder, kind }) {
  if (!cloudEnabled()) return localUrl;
  const name = path.basename(localPath, path.extname(localPath));
  return uploadFile(localPath, { folder, name, kind });
}

// Gives another project its own copy of one of our Cloudinary files (used when duplicating a project).
export async function copyToProject(url, projectId) {
  const parsed = parseCloudUrl(url);
  if (!parsed || !SAFE_ID.test(projectId)) return "";
  try {
    const result = await cloudinary().uploader.upload(url, {
      public_id: `${ROOT}/${projectId}/${parsed.name}`,
      asset_folder: `${ROOT}/${projectId}`,
      resource_type: parsed.resourceType,
      overwrite: true,
    });
    return result.secure_url;
  } catch (error) {
    console.warn(`[media] Could not copy a file into ${projectId}: ${errorText(error)}`);
    return "";
  }
}

// Deletes one of our files, but only from the given project's folder.
export async function deleteCloudUrl(url, projectId) {
  const parsed = parseCloudUrl(url);
  if (!parsed || parsed.folder !== projectId) return;
  await cloudinary().uploader.destroy(parsed.publicId, { resource_type: parsed.resourceType, invalidate: true })
    .catch(error => console.warn(`[media] Could not delete ${parsed.publicId}: ${errorText(error)}`));
}

// Deletes every file in clipora/<projectId>/: images, voices, the video and the private recording.
export async function deleteCloudProject(projectId) {
  if (!cloudEnabled() || !SAFE_ID.test(projectId)) return;
  const api = cloudinary().api;
  for (const [resource_type, type] of [["image", "upload"], ["video", "upload"], ["video", "private"]]) {
    await api.delete_resources_by_prefix(`${ROOT}/${projectId}/`, { resource_type, type })
      .catch(error => console.warn(`[media] Cleanup of ${projectId} (${resource_type}/${type}) failed: ${errorText(error)}`));
  }
  await api.delete_folder(`${ROOT}/${projectId}`).catch(() => {});
}

async function fetchToFile(url, target) {
  const response = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error(`Could not download media from Cloudinary (HTTP ${response.status}).`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_DOWNLOAD_BYTES) throw new Error("A media file is too large to download.");
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, buffer);
  return target;
}

// FFmpeg needs local files. Downloads one of our Cloudinary files (never any other URL) to `target`.
export async function downloadCloudFile(url, target) {
  if (!parseCloudUrl(url)) throw new Error("Only this app's Cloudinary media can be downloaded.");
  return fetchToFile(url, target);
}

export function cloudExtension(url) {
  const parsed = parseCloudUrl(url);
  return parsed ? "." + parsed.format : "";
}

// The uploaded voice recording is private: it has no public link and is fetched with a short-lived signed URL.
const recordingId = (projectId, id) => `${ROOT}/${projectId}/recording-${id}`;

export async function uploadRecordingFile(localPath, projectId, id) {
  return uploadFile(localPath, { folder: projectId, name: "recording-" + id, kind: "audio", privateFile: true });
}

export async function downloadRecordingFile(projectId, id, target) {
  if (!SAFE_ID.test(projectId) || !SAFE_ID.test(id)) throw new Error("Invalid recording identifier.");
  const url = cloudinary().utils.private_download_url(recordingId(projectId, id), "wav", {
    resource_type: "video", type: "private", expires_at: Math.floor(Date.now() / 1000) + 600,
  });
  return fetchToFile(url, target);
}

export async function deleteRecordingFile(projectId, id) {
  if (!cloudEnabled() || !SAFE_ID.test(projectId) || !SAFE_ID.test(id)) return;
  await cloudinary().uploader.destroy(recordingId(projectId, id), { resource_type: "video", type: "private", invalidate: true })
    .catch(error => console.warn(`[media] Could not delete an old recording: ${errorText(error)}`));
}

// A link that makes the browser download the video instead of playing it.
export function attachmentUrl(url, title) {
  if (!parseCloudUrl(url)) return url;
  const name = String(title || "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "clipora-video";
  return url.replace("/upload/", `/upload/fl_attachment:${name}/`);
}

// Voice previews are shared by everyone, so each one is made once and kept in clipora/_previews/.
export async function cloudPreviewUrl(previewId, createLocalFile) {
  if (!SAFE_NAME.test(previewId)) throw new Error("Invalid preview identifier.");
  if (previews.has(previewId)) return previews.get(previewId);
  let url;
  try {
    url = (await cloudinary().api.resource(`${ROOT}/_previews/${previewId}`, { resource_type: "video" })).secure_url;
  } catch {
    url = await uploadFile(await createLocalFile(), { folder: "_previews", name: previewId, kind: "audio" });
  }
  previews.set(previewId, url);
  return url;
}
