import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, "../../public/assets");

export async function generateSceneVoiceover({ projectId, scene, voice = "en-US-AndrewNeural" }) {
  const text = (scene.narration || scene.caption || "").trim();
  if (!text) return "";

  const dir = path.join(PUBLIC_ASSETS_DIR, projectId);
  await fs.mkdir(dir, { recursive: true });

  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);

  const filePath = path.join(dir, `${scene.id}.mp3`);
  const { audioStream } = tts.toStream(text);

  const chunks = [];
  await new Promise((resolve, reject) => {
    audioStream.on("data", (chunk) => chunks.push(chunk));
    audioStream.on("end", resolve);
    audioStream.on("error", reject);
  });

  await fs.writeFile(filePath, Buffer.concat(chunks));
  return `/assets/${projectId}/${scene.id}.mp3?v=${Date.now()}`;
}

export async function generateProjectVoiceovers({ projectId, scenes, force = false }) {
  const updated = [];
  for (const scene of scenes) {
    if (scene.audioUrl && !force) {
      updated.push(scene);
      continue;
    }
    try {
      const audioUrl = await generateSceneVoiceover({ projectId, scene });
      updated.push({ ...scene, audioUrl });
    } catch (err) {
      console.warn(`[ai:tts] Scene ${scene.id} failed: ${err.message}`);
      updated.push(scene);
    }
  }
  return updated;
}
