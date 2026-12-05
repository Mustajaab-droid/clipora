import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, "../../public/assets");

async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

export async function generateSceneImage({ projectId, scene, style = "stickman-animation" }) {
  const dir = path.join(PUBLIC_ASSETS_DIR, projectId);
  await fs.mkdir(dir, { recursive: true });

  const styleSuffix =
    style === "dark-cartoon"
      ? "dark moody cartoon style, dramatic shadows, atmospheric lighting, no text, no watermark"
      : "clean minimalist 2d animated background, soft atmosphere, clear center space, no text, no watermark";

  const fullPrompt = `${scene.imagePrompt || scene.title || "atmospheric scene"}, ${styleSuffix}`;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(
    fullPrompt
  )}?model=flux&width=720&height=1280&nologo=true&seed=${Math.floor(Math.random() * 100000)}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
  if (!res.ok) {
    throw new Error(`Pollinations HTTP ${res.status}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const filename = `${scene.id}.jpg`;
  await fs.writeFile(path.join(dir, filename), buffer);

  return `/assets/${projectId}/${filename}?v=${Date.now()}`;
}

export async function generateProjectImages({ projectId, scenes, style, force = false }) {
  return mapWithConcurrency(scenes, 3, async (scene) => {
    if (scene.imageUrl && !force) {
      return scene;
    }
    try {
      const imageUrl = await generateSceneImage({ projectId, scene, style });
      return { ...scene, imageUrl };
    } catch (err) {
      console.warn(`[ai:image] Scene ${scene.id} failed: ${err.message}`);
      return scene;
    }
  });
}
