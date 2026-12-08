import { execFile } from "node:child_process";
import { ffmpegPath } from "./ffmpegBinary.js";
import crypto from "node:crypto";
import { buildImagePrompt } from "./scriptPlanner.js";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, "../../public/assets");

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
  return "/assets/" + projectId + "/" + filename;
}

// Default: FLUX.2 [klein] 4B, which accepts width/height, so images are drawn natively in the
// project ratio. FLUX.1 [schnell] always returns a 1024x1024 square.
// Override with CLOUDFLARE_IMAGE_MODEL (for example @cf/leonardo/lucid-origin).
const CLOUDFLARE_MODEL = () => process.env.CLOUDFLARE_IMAGE_MODEL?.trim() || "@cf/black-forest-labs/flux-2-klein-4b";

async function fetchFromCloudflare(prompt, accountId, token, width, height) {
  const model = CLOUDFLARE_MODEL();
  const url = "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(accountId) + "/ai/run/" + model;
  let body;
  const headers = { Authorization: "Bearer " + token };
  if (model.includes("/flux-2-")) {
    // FLUX.2 models on Workers AI take multipart form data.
    body = new FormData();
    body.append("prompt", prompt.slice(0, 2048));
    body.append("width", String(width));
    body.append("height", String(height));
  } else {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({ prompt: prompt.slice(0, 2048), width, height, ...(model.includes("flux-1-schnell") ? { steps: 4 } : {}) });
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
  prompt = prompt.slice(0, POLLINATIONS_PROMPT_LIMIT);
  const params = new URLSearchParams({ model: "flux", width, height, seed: String(crypto.randomInt(1000000)) });
  const res = await fetch("https://gen.pollinations.ai/image/" + encodeURIComponent(prompt) + "?" + params, {
    headers: { Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(45000),
  });
  if (!res.ok) throw new Error("Pollinations HTTP " + res.status);
  return Buffer.from(await res.arrayBuffer());
}

export async function generateSceneImage({
  projectId,
  scene,
  style = "stickman-animation",
  aspectRatio = "9:16",
}) {
  if (![projectId, scene.id].every(id => typeof id === "string" && /^[a-zA-Z0-9_-]+$/.test(id))) throw new Error("Invalid asset identifier");
  const dir = path.join(PUBLIC_ASSETS_DIR, projectId);
  await fs.mkdir(dir, { recursive: true });

  const isLandscape = aspectRatio === "16:9";
  const { width, height } = frameSize(aspectRatio);
  let buffer;
  let provider;

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (accountId || token) {
    if (!accountId || !token) throw new Error("Set both CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in server/.env.");
    const camera = scene.visual?.camera?.slice(0, 140) || "eye-level shot with a clear focal point";
    const cloudflareScene = {
      ...scene,
      imagePrompt: (scene.imagePrompt || scene.narration || scene.title || "").slice(0, 490),
      imageInstructions: scene.imageInstructions?.slice(0, 260),
      visual: {
        camera: camera + (isLandscape
          ? ". Wide landscape composition; keep heads and key props fully inside the frame."
          : ". Tall portrait composition; keep heads and key props fully inside the frame."),
        palette: scene.visual?.palette?.slice(0, 120),
        characters: scene.visual?.characters?.slice(0, 420),
      },
    };
    buffer = await fetchFromCloudflare(buildImagePrompt(cloudflareScene, style, aspectRatio), accountId, token, width, height);
    provider = "cloudflare";
  } else {
    const fullPrompt = buildImagePrompt(scene, style, aspectRatio);
    const hfToken = process.env.HF_TOKEN?.trim();
    const pollinationsKey = process.env.POLLINATIONS_API_KEY?.trim();
    if (!hfToken && !pollinationsKey) throw new Error("Configure Cloudflare Workers AI, Pollinations or Hugging Face in server/.env.");
    if (pollinationsKey) {
      try {
        buffer = await fetchFromPollinations(fullPrompt, pollinationsKey, width, height);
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

  const filename = `${scene.id}-${provider}-${crypto.randomUUID()}.jpg`;
  await saveFramedImage(buffer, path.join(dir, filename), width, height);
  return "/assets/" + projectId + "/" + filename;
}

// Generates missing images two at a time. `onProgress(done, total)` reports progress.
export async function generateProjectImages({
  projectId,
  scenes,
  style,
  aspectRatio = "9:16",
  force = false,
  onProgress = () => {},
}) {
  const updated = [...scenes];
  let lastError = "";
  const todo = scenes
    .map((scene, index) => ({ scene, index }))
    .filter(({ scene }) => !(scene.imageUrl && (!force || scene.imageSource === "upload")));
  let done = 0;
  onProgress(0, todo.length);

  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const { scene, index } = todo[next++];
      try {
        const imageUrl = await generateSceneImage({ projectId, scene, style, aspectRatio });
        updated[index] = { ...scene, imageUrl, imageError: "", imageSource: "generated" };
      } catch (err) {
        lastError = err.message;
        console.warn(`[ai:image] Scene ${scene.id} failed: ${err.message}`);
        updated[index] = { ...scene, imageError: err.message };
      }
      onProgress(++done, todo.length);
    }
  }
  await Promise.all([worker(), worker()]);

  return { scenes: updated, generatedCount: updated.filter(scene => scene.imageUrl).length, lastError };
}
