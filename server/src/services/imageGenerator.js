import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ffmpegPath } from "./ffmpegBinary.js";
import crypto from "node:crypto";
import { buildImagePrompt, expandScenePrompt, needsImageDescription } from "./scriptPlanner.js";
import { isStickmanStyle, usesLockedCastReferences } from "./stickmanPrompts.js";
import { geminiFailure, geminiModel } from "./gemini.js";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cloudFolder, cloudExtension, downloadCloudFile, publishMedia } from "../storage/mediaStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, "../../public/assets");
const exec = promisify(execFile);

function imageExtension(buffer) {
  const signature = buffer.subarray(0, 12);
  const isJpeg = signature[0] === 255 && signature[1] === 216;
  const isPng = signature.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const isWebp = signature.subarray(0, 4).toString() === "RIFF" && signature.subarray(8).toString() === "WEBP";
  return isJpeg ? "jpg" : isPng ? "png" : isWebp ? "webp" : null;
}

// Uploaded images are fitted to the project ratio the same way, so nothing is cropped in the video.
export async function storeUploadedSceneImage(projectId, sceneId, buffer, aspectRatio = "9:16") {
  if (![projectId, sceneId].every(id => typeof id === "string" && /^[a-zA-Z0-9_-]+$/.test(id))) {
    throw new Error("Invalid asset identifier");
  }
  if (!imageExtension(buffer)) {
    throw Object.assign(new Error("Choose a valid JPG, PNG, or WebP image."), { invalidImage: true });
  }
  const dir = path.join(PUBLIC_ASSETS_DIR, projectId);
  await fs.mkdir(dir, { recursive: true });
  const filename = sceneId + "-upload-" + crypto.randomUUID() + ".jpg";
  const { width, height } = frameSize(aspectRatio);
  try {
    await saveFramedImage(buffer, path.join(dir, filename), width, height);
  } catch {
    throw Object.assign(new Error("Could not decode the image. Try another JPG, PNG, or WebP file."), { invalidImage: true });
  }
  return publishMedia(path.join(dir, filename), "/assets/" + projectId + "/" + filename, { folder: projectId, kind: "image" });
}

// Default: FLUX.2 [klein] 4B, which accepts width/height, so images are drawn natively in the
// project ratio. FLUX.1 [schnell] always returns a 1024x1024 square.
// Override with CLOUDFLARE_IMAGE_MODEL (for example @cf/leonardo/lucid-origin).
const CLOUDFLARE_MODEL = () => process.env.CLOUDFLARE_IMAGE_MODEL?.trim() || "@cf/black-forest-labs/flux-2-klein-4b";

async function fetchFromCloudflare(prompt, accountId, token, width, height, reference) {
  const model = reference ? "@cf/black-forest-labs/flux-2-klein-4b" : CLOUDFLARE_MODEL();
  const url = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(accountId) + "/ai/run/" + model;
  let body;
  const headers = { Authorization: "Bearer " + token };
  if (model.includes("/flux-2-")) {
    // FLUX.2 models on Workers AI take multipart form data.
    body = new FormData();
    if (reference) body.append("input_image_0", new Blob([reference], { type: "image/png" }), "character-reference.png");
    body.append("prompt", prompt);
    body.append("width", String(width));
    body.append("height", String(height));
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({ prompt: prompt, width, height, ...(model.includes("flux-1-schnell") ? { steps: 4 } : {}) });
  }
  const response = await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(60000) });
  const data = await response.json().catch(() => null);
  if (response.status === 401 || response.status === 403) {
    throw new Error("Cloudflare rejected the account ID or Workers AI token. Check the token's account permissions.");
  }
  if (response.status === 429) {
    throw new Error("Cloudflare Workers AI quota or rate limit reached. Try again later.");
  }
  const image = data?.result?.image;
  if (!response.ok || data?.success === false || typeof image !== "string") {
    const code = data?.errors?.[0]?.code;
    const message = data?.errors?.[0]?.message;
    throw new Error("Cloudflare image generation failed (HTTP " + response.status +
      (Number.isInteger(code) ? ", provider code " + code : "") + (message ? ": " + String(message).slice(0, 160) : "") + ").");
  }
  return Buffer.from(image, "base64");
}

// Writes the image at exactly width x height without cutting anything off.
// A matching image is just resized. If a provider returns another shape (for example a
// square), the whole picture is centred over a blurred, filled copy of itself instead of
// being cropped, so heads and props at the edges are never lost.
export async function saveFramedImage(buffer, output, width, height) {
  if (!imageExtension(buffer)) throw new Error("The image provider returned an invalid image.");
  const filter =
    "[0:v]split=2[a][b];" +
    `[a]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},boxblur=40:2,eq=brightness=-0.04[bg];` +
    `[b]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg];` +
    "[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1";
  try {
    await new Promise((resolve, reject) => {
      const child = execFile(ffmpegPath, [
        "-v", "error", "-i", "pipe:0", "-frames:v", "1", "-filter_complex", filter,
        "-q:v", "2", "-update", "1", "-y", output,
      ], { timeout: 30000, windowsHide: true }, error => {
        if (error) reject(error);
        else resolve();
      });
      child.stdin.on("error", reject);
      child.stdin.end(buffer);
    });
  } catch {
    await fs.unlink(output).catch(() => {});
    throw new Error("Could not fit the image to the selected project format.");
  }
}

// Which free image provider generateSceneImage will use, for /api/health.
export function imageProvider() {
  if (process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim()) return "Cloudflare Workers AI";
  if (process.env.POLLINATIONS_API_KEY?.trim()) return "Pollinations";
  if (process.env.HF_TOKEN?.trim()) return "Hugging Face";
  return "Not configured";
}

export function frameSize(aspectRatio) {
  return aspectRatio === "16:9" ? { width: 1280, height: 720 } : { width: 720, height: 1280 };
}

async function fetchFromHuggingFace(prompt, hfToken, width, height) {
  const res = await fetch(
    "https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: prompt,
        parameters: { width, height },
      }),
      signal: AbortSignal.timeout(45000),
    }
  );
  if (!res.ok) {
    throw new Error(`HuggingFace HTTP ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

// Pollinations takes the prompt in the URL path, so keep it short enough to avoid HTTP 414.
const POLLINATIONS_PROMPT_LIMIT = 1500;

async function fetchFromPollinations(prompt, key, width, height) {
  const params = new URLSearchParams({ model: "flux", width, height, seed: String(crypto.randomInt(1000000)) });
  const res = await fetch("https://gen.pollinations.ai/image/" + encodeURIComponent(prompt) + "?" + params, {
    headers: { Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error("Pollinations HTTP " + res.status);
  return Buffer.from(await res.arrayBuffer());
}

async function loadReference(projectId, url) {
  const inCloud = cloudFolder(url) === projectId;
  if (!inCloud && !url?.startsWith("/assets/" + projectId + "/")) throw new Error("The selected reference image is unavailable.");
  const dir = path.resolve(PUBLIC_ASSETS_DIR, projectId);
  // A Cloudinary reference is downloaded to a temporary folder first, because FFmpeg reads local files.
  const tempDir = inCloud ? await fs.mkdtemp(path.join(os.tmpdir(), "clipora-ref-")) : "";
  try {
    const input = inCloud
      ? await downloadCloudFile(url, path.join(tempDir, "reference" + cloudExtension(url)))
      : path.resolve(PUBLIC_ASSETS_DIR, url.split("?")[0].slice("/assets/".length));
    if (!inCloud && !input.startsWith(dir + path.sep)) throw new Error("Invalid reference image.");
    return await readReference(input);
  } finally {
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function readReference(input) {
  try {
    const { stdout } = await exec(ffmpegPath || "ffmpeg", [
      "-v", "error", "-i", input, "-frames:v", "1", "-vf",
      "scale=480:480:force_original_aspect_ratio=decrease", "-f", "image2pipe", "-c:v", "png", "-",
    ], { encoding: "buffer", maxBuffer: 2_000_000, timeout: 15000, windowsHide: true });
    return stdout;
  } catch (error) {
    throw new Error("Could not read the reference image. Select another scene as the reference.", { cause: error });
  }
}

export function compileSceneImageRequest({ scene, style, aspectRatio, topic, referenceUrl,
  cloudflare = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || process.env.CLOUDFLARE_API_TOKEN?.trim()),
  pollinations = Boolean(process.env.POLLINATIONS_API_KEY?.trim()),
  promptLimit = 2048,
}) {
  if (!cloudflare) {
    return { prompt: buildImagePrompt(scene, style, aspectRatio, pollinations ? POLLINATIONS_PROMPT_LIMIT : 2048, topic), attachReference: false };
  }
  const camera = scene.visual?.camera || "eye-level shot with a clear focal point";
  const cloudflareScene = {
    ...scene,
    visual: {
      ...scene.visual,
      camera: camera + (aspectRatio === "16:9" ? ", native 16:9 widescreen composition" : ", native 9:16 portrait composition"),
    },
  };
  const isAncientDetail = style === "ancient-human" &&
    (!scene.visual?.characters?.trim() || /\b(?:close[- ]?up|insert|diagram|overhead)\b/i.test(camera));
  const attachReference = Boolean(referenceUrl && isStickmanStyle(style) && !isAncientDetail);
  const referenceDirection = !attachReference ? "" : usesLockedCastReferences(style)
    ? "Image 0 anchors the recurring cast. Match the face, hair and outfit of the characters listed below. Follow the prompt for the illustration style, camera, setting and action.\n"
    : "Image 0 is a style and character reference. When this shot calls for the recurring character, match their head shape, hair, line weight and outfit colors. Draw the new action and background exactly as described. If the shot is a prop insert, use only the reference drawing style.\n";
  return {
    prompt: referenceDirection + buildImagePrompt(cloudflareScene, style, aspectRatio, promptLimit - referenceDirection.length, topic),
    attachReference,
  };
}

class ImageReviewError extends Error {}

async function verifyCharacterImage(buffer, scene) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || process.env.IMAGE_REVIEW === "off") return;
  const model = geminiModel();
  const mimeType = buffer[0] === 0xff && buffer[1] === 0xd8 ? "image/jpeg"
    : buffer.subarray(8, 12).toString() === "WEBP" ? "image/webp" : "image/png";
  let issue;
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [
          { text: "Check only these three issues: broken anatomy, missing or wrong main prop, or missing or wrong central action. Trace lines from torso to visible hands and feet. Reject extra or disconnected limbs and floating faces. Occlusion is fine. A diagram can show the action with arrows and objects without a person. If the shot calls for two flat grinding stones, a bowl or round roller is a mismatch. If it calls for a millstone, a glowing oven is a mismatch. Ignore facial expressions, exact poses, shading and minor decorative details. Return JSON with issue as one short sentence, or an empty string if none of the three issues are present. Narration: " + JSON.stringify(scene.narration || "") + "\nShot: " + JSON.stringify(scene.imagePrompt),
          },
          { inlineData: { mimeType, data: buffer.toString("base64") } },
        ] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: { type: "object", required: ["issue"], properties: { issue: { type: "string" } } },
          maxOutputTokens: 1024,
          ...(model.includes("2.5") ? { thinkingConfig: { thinkingBudget: 512 } } : {}),
        },
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error("Image review " + geminiFailure(response.status, model));
    const data = await response.json();
    issue = JSON.parse(data.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text).join("") || "{}").issue;
    if (typeof issue !== "string") throw new Error("Invalid image review");
  } catch (error) {
    console.warn("[ai:image] review skipped: " + error.message);
    return;
  }
  if (issue.trim()) throw new ImageReviewError("Image review flagged this frame. " + issue.trim().slice(0, 240));
}

export async function generateSceneImage({
  projectId,
  scene,
  style = "stickman-animation",
  topic,
  aspectRatio = "9:16",
  referenceUrl,
}) {
  if (![projectId, scene.id].every(id => typeof id === "string" && /^[a-zA-Z0-9_-]+$/.test(id))) throw new Error("Invalid asset identifier");
  if (needsImageDescription(scene)) {
    const { imagePrompt, camera } = await expandScenePrompt(scene, style, aspectRatio, topic);
    scene = { ...scene, imagePrompt, visual: { ...scene.visual, camera } };
  }
  const dir = path.join(PUBLIC_ASSETS_DIR, projectId);
  await fs.mkdir(dir, { recursive: true });

  const { width, height } = frameSize(aspectRatio);
  let buffer;
  let provider;
  let retryWithReview;

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (accountId || token) {
    if (!accountId || !token) throw new Error("Set both CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in server/.env.");
    const { prompt, attachReference } = compileSceneImageRequest({ scene, style, aspectRatio, topic, referenceUrl, cloudflare: true });
    const reference = attachReference ? await loadReference(projectId, referenceUrl) : null;
    buffer = await fetchFromCloudflare(prompt, accountId, token, width, height, reference);
    provider = "cloudflare";
    retryWithReview = feedback => {
      const detailShot = /\b(?:close[- ]?up|insert|overhead|detail)\b/i.test(scene.visual?.camera || "");
      const diagram = detailShot && (style === "ancient-human" ||
        (isStickmanStyle(style) && /\b(?:hand|arm|limb|face|head)s?\b/i.test(feedback)));
      const correction = diagram
        ? "Object-only instructional diagram. Draw the required props and one unlabeled motion arrow on pure white. No people or body parts. " + feedback + "\n"
        : "Fix this visible issue in the new image: " + feedback + "\n";
      const revisedScene = diagram ? {
        ...scene,
        imagePrompt: "Show the actual objects and motion in this narration as a whiteboard diagram: " + scene.narration,
        visual: { camera: "Clear close-up diagram focused on the objects", palette: "White, black ink and one muted accent", characters: "" },
      } : scene;
      const revised = correction + compileSceneImageRequest({
        scene: revisedScene, style, aspectRatio, topic, cloudflare: true, promptLimit: 2048 - correction.length,
      }).prompt;
      return fetchFromCloudflare(revised, accountId, token, width, height, null);
    };
  } else {
    const { prompt: fullPrompt } = compileSceneImageRequest({ scene, style, aspectRatio, topic, cloudflare: false, pollinations: false });
    const hfToken = process.env.HF_TOKEN?.trim();
    const pollinationsKey = process.env.POLLINATIONS_API_KEY?.trim();
    if (!hfToken && !pollinationsKey) {
      throw new Error("No image provider is set up. Add the free CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (or HF_TOKEN) to server/.env, or upload an image for this scene.");
    }
    if (pollinationsKey) {
      try {
        const { prompt } = compileSceneImageRequest({ scene, style, aspectRatio, topic, cloudflare: false, pollinations: true });
        buffer = await fetchFromPollinations(prompt, pollinationsKey, width, height);
        provider = "pollinations";
      } catch (error) {
        if (!hfToken) throw error;
      }
    }
    if (!buffer) {
      buffer = await fetchFromHuggingFace(fullPrompt, hfToken, width, height);
      provider = "hf";
    }
  }

  if (isStickmanStyle(style)) {
    try {
      await verifyCharacterImage(buffer, scene);
    } catch (error) {
      if (!(error instanceof ImageReviewError) || !retryWithReview) throw error;
      buffer = await retryWithReview(error.message.replace("Image review flagged this frame. ", ""));
      await verifyCharacterImage(buffer, scene);
    }
  }
  const filename = `${scene.id}-${provider}-${crypto.randomUUID()}.jpg`;
  await saveFramedImage(buffer, path.join(dir, filename), width, height);
  return publishMedia(path.join(dir, filename), "/assets/" + projectId + "/" + filename, { folder: projectId, kind: "image" });
}

// Generates missing images two at a time. `onProgress(done, total, failed)` reports progress.
export function findCastReference(scene, scenes) {
  const profiles = (scene.visual?.characters || "").split(/; (?=[\w-]+: )/).filter(profile => /^[\w-]+: /.test(profile));
  if (!profiles.length) return undefined;
  return scenes.find(candidate => candidate.id !== scene.id && candidate.imageUrl &&
    (candidate.visual?.characters || "").split(/; (?=[\w-]+: )/).some(profile => profiles.includes(profile)))?.imageUrl;
}

export async function generateProjectImages({
  projectId,
  scenes,
  style,
  topic,
  aspectRatio = "9:16",
  force = false,
  referenceSceneId,
  onProgress = () => {},
}) {
  const updated = [...scenes];
  let lastError = "";
  const reference = scenes.find(scene => scene.id === referenceSceneId && scene.imageUrl);
  const todo = scenes
    .map((scene, index) => ({ scene, index }))
    .filter(({ scene }) => !(scene.imageUrl && (!force || scene.imageSource === "upload" || scene.id === reference?.id)));
  // `done` counts only images that were created; failures are counted separately.
  let done = 0;
  let failed = 0;
  onProgress(0, todo.length, 0);

  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const { scene, index } = todo[next++];
      try {
        const referenceUrl = reference?.imageUrl || (style === "ancient-rome" ? findCastReference(scene, updated) : undefined);
        const imageUrl = await generateSceneImage({ projectId, scene, style, topic, aspectRatio, referenceUrl });
        updated[index] = { ...scene, imageUrl, imageError: "", imageSource: "generated" };
        done++;
      } catch (err) {
        lastError = err.message;
        console.warn(`[ai:image] Scene ${scene.id} failed: ${err.message}`);
        updated[index] = { ...scene, imageError: err.message };
        failed++;
      }
      onProgress(done, todo.length, failed);
    }
  }
  // A cast shot can reference the previous generated image once a character has appeared.
  if (usesLockedCastReferences(style)) await worker();
  else await Promise.all([worker(), worker()]);

  return { scenes: updated, generatedCount: updated.filter(scene => scene.imageUrl).length, lastError };
}
