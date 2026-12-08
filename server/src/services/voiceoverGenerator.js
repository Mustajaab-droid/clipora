import { measureAudioDuration } from "./audioDuration.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ffmpegPath } from "./ffmpegBinary.js";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, "../../public/assets");

// Fish Audio is used when FISH_AUDIO_API_KEY is set; otherwise the free Edge TTS voice.
// FISH_AUDIO_VOICE_ID picks a voice from the Fish Audio library (the model ID on its page).
export function voiceProvider() {
  return process.env.FISH_AUDIO_API_KEY?.trim() ? "fish" : "edge";
}

const FISH_ERRORS = {
  401: "Fish Audio rejected the API key. Check FISH_AUDIO_API_KEY in server/.env.",
  402: "Fish Audio needs credits or a plan for this model. Add credits or use FISH_AUDIO_MODEL=s3-pro-free.",
  403: "Fish Audio refused the request. Check the key's tts:write scope and the voice ID.",
  429: "Fish Audio rate limit reached. Try again in a minute.",
  503: "Fish Audio is under high load. Try again shortly.",
};

async function synthesizeWithFish(text) {
  const voiceId = process.env.FISH_AUDIO_VOICE_ID?.trim();
  const body = {
    text,
    format: "mp3",
    mp3_bitrate: 128,
    normalize: true,
    language: "en",
    latency: "normal",
    ...(voiceId ? { reference_id: voiceId } : {}),
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch("https://api.fish.audio/v1/tts", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.FISH_AUDIO_API_KEY.trim(),
        "Content-Type": "application/json",
        model: process.env.FISH_AUDIO_MODEL?.trim() || "s3-pro-free",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
    });
    if (response.ok) {
      const audio = Buffer.from(await response.arrayBuffer());
      if (audio.length < 100) throw new Error("Fish Audio returned empty audio.");
      return audio;
    }
    // Busy or rate-limited: wait once and retry.
    if ((response.status === 429 || response.status === 503) && attempt === 0) {
      await new Promise(resolve => setTimeout(resolve, 5000));
      continue;
    }
    const detail = await response.json().catch(() => null);
    throw new Error(FISH_ERRORS[response.status] ||
      `Fish Audio TTS failed (HTTP ${response.status}${detail?.message ? ": " + String(detail.message).slice(0, 160) : ""}).`);
  }
  throw new Error("Fish Audio TTS failed.");
}

async function synthesizeWithEdge(text, voice) {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(text);
  const chunks = [];
  await new Promise((resolve, reject) => {
    audioStream.on("data", (chunk) => chunks.push(chunk));
    audioStream.on("end", resolve);
    audioStream.on("error", reject);
  });
  return Buffer.concat(chunks);
}

export async function generateSceneVoiceover({ projectId, scene, voice = "en-US-AndrewNeural" }) {
  const text = (scene.narration || scene.caption || "").trim();
  if (!text) throw new Error("Scene narration is empty.");

  if (![projectId, scene.id].every(id => typeof id === "string" && /^[a-zA-Z0-9_-]+$/.test(id))) throw new Error("Invalid asset identifier");
  const dir = path.join(PUBLIC_ASSETS_DIR, projectId);
  await fs.mkdir(dir, { recursive: true });

  const audio = voiceProvider() === "fish" ? await synthesizeWithFish(text) : await synthesizeWithEdge(text, voice);
  const filePath = path.join(dir, `${scene.id}.mp3`);

  const rawPath = filePath + ".raw.mp3";
  await fs.writeFile(rawPath, audio);
  try {
    await trimSilence(rawPath, filePath);
  } finally {
    await fs.unlink(rawPath).catch(() => {});
  }
  const audioDuration = await measureAudioDuration(filePath);
  return { audioUrl: `/assets/${projectId}/${scene.id}.mp3?v=${Date.now()}`, audioDuration, voiceSource: voiceProvider() };
}

const exec = promisify(execFile);
// TTS clips (Edge TTS especially) carry about 0.3 s of silence at both ends of every clip, which became a 0.6 s gap
// at every scene change. Trim both ends and keep one short, even pause after each line.
const TRAILING_PAUSE_SECONDS = 0.25;

async function trimSilence(input, output) {
  const trim = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04";
  await exec(ffmpegPath, [
    "-v", "error", "-y", "-i", input,
    "-af", `${trim},areverse,${trim},areverse,apad=pad_dur=${TRAILING_PAUSE_SECONDS}`,
    "-c:a", "libmp3lame", "-b:a", "64k", output,
  ], { timeout: 30000, windowsHide: true });
}

export async function generateProjectVoiceovers({ projectId, scenes, force = false, onProgress = () => {} }) {
  const updated = [];
  for (const [index, scene] of scenes.entries()) {
    onProgress(index, scenes.length);
    // Keep existing audio unless it was made by a different voice provider (for example
    // Edge TTS clips after FISH_AUDIO_API_KEY was added), so one video never mixes voices.
    if (scene.audioUrl && scene.audioDuration > 0 && !force && (scene.voiceSource || "edge") === voiceProvider()) {
      updated.push(scene);
      continue;
    }
    try {
      const audio = await generateSceneVoiceover({ projectId, scene });
      updated.push({ ...scene, ...audio, duration: audio.audioDuration, voiceError: "" });
    } catch (err) {
      console.warn(`[ai:tts] Scene ${scene.id} failed: ${err.message}`);
      updated.push({ ...scene, voiceError: err.message });
    }
  }
  onProgress(scenes.length, scenes.length);
  return updated;
}
