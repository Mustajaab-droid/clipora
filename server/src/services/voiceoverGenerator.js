import { measureAudioDuration } from "./audioDuration.js";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { ffmpegPath } from "./ffmpegBinary.js";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { cloudEnabled, cloudPreviewUrl, publishMedia } from "../storage/mediaStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ASSETS_DIR = path.resolve(__dirname, "../../public/assets");

export const DEFAULT_VOICE = "en-US-AndrewNeural";
export const VOICE_PRESETS = [
  { id: "en-US-AndrewNeural", label: "Andrew · Male (Warm Storyteller)" },
  { id: "en-US-GuyNeural", label: "Guy · Male (Crisp Narrator)" },
  { id: "en-US-BrianNeural", label: "Brian · Male (Deep Documentary)" },
  { id: "en-US-AriaNeural", label: "Aria · Female (Expressive Storyteller)" },
  { id: "en-US-JennyNeural", label: "Jenny · Female (Clear Conversational)" },
  { id: "en-GB-RyanNeural", label: "Ryan · Male (British)" },
  { id: "en-GB-SoniaNeural", label: "Sonia · Female (British)" },
];

export function sanitizeVoiceId(voice) {
  return VOICE_PRESETS.some((v) => v.id === voice) ? voice : DEFAULT_VOICE;
}

// Fish Audio is used when FISH_AUDIO_API_KEY is set; otherwise the free Edge TTS voice.
// FISH_AUDIO_VOICE_ID picks a voice from the Fish Audio library (the model ID on its page).
export function voiceProvider() {
  return process.env.FISH_AUDIO_API_KEY?.trim() ? "fish" : "edge";
}

const fishVoiceId = () => process.env.FISH_AUDIO_VOICE_ID?.trim() || "933563129e564b19a115bedd57b7406a";

const FISH_ERRORS = {
  401: "Fish Audio rejected the API key. Check FISH_AUDIO_API_KEY in server/.env.",
  402: "Fish Audio needs credits or a plan for this model. Add credits or use FISH_AUDIO_MODEL=s3-pro-free.",
  403: "Fish Audio refused the request. Check the key's tts:write scope and the voice ID.",
  429: "Fish Audio rate limit reached. Try again in a minute.",
  503: "Fish Audio is under high load. Try again shortly.",
};

async function synthesizeWithFish(text) {
  const voiceId = fishVoiceId();
  const body = {
    text,
    format: "mp3",
    mp3_bitrate: 128,
    normalize: true,
    language: "en",
    latency: "normal",
    reference_id: voiceId,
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

export async function generateVoicePreview(voice = DEFAULT_VOICE) {
  const safeVoice = sanitizeVoiceId(voice);
  const useFish = voiceProvider() === "fish";
  const previewId = useFish ? "fish-" + createHash("sha256")
    .update(JSON.stringify([process.env.FISH_AUDIO_MODEL?.trim() || "s3-pro-free", fishVoiceId()]))
    .digest("hex").slice(0, 16) : safeVoice;
  const dir = path.join(PUBLIC_ASSETS_DIR, "_previews");
  await fs.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `${previewId}.mp3`);
  const audioUrl = `/assets/_previews/${previewId}.mp3`;
  const sampleText = "Welcome to Clipora. Here is how this voice sounds for your story.";
  const synthesize = () => useFish ? synthesizeWithFish(sampleText) : synthesizeWithEdge(sampleText, safeVoice);
  if (cloudEnabled()) {
    const url = await cloudPreviewUrl(previewId, async () => {
      await fs.writeFile(filePath, await synthesize());
      return filePath;
    });
    return { audioUrl: url, voice: safeVoice };
  }
  try {
    const stat = await fs.stat(filePath);
    if (stat.size > 100) return { audioUrl, voice: safeVoice };
  } catch {
    // not cached yet
  }
  await fs.writeFile(filePath, await synthesize());
  return { audioUrl, voice: safeVoice };
}

export async function generateSceneVoiceover({ projectId, scene, voice }) {
  const safeVoice = sanitizeVoiceId(voice);
  const text = (scene.narration || scene.caption || "").trim();
  if (!text) throw new Error("Scene narration is empty.");

  if (![projectId, scene.id].every(id => typeof id === "string" && /^[a-zA-Z0-9_-]+$/.test(id))) throw new Error("Invalid asset identifier");
  const dir = path.join(PUBLIC_ASSETS_DIR, projectId);
  await fs.mkdir(dir, { recursive: true });

  const useFish = voiceProvider() === "fish";
  const audio = useFish ? await synthesizeWithFish(text) : await synthesizeWithEdge(text, safeVoice);
  const source = useFish ? "fish" : "edge";
  const filePath = path.join(dir, `${scene.id}.mp3`);

  const rawPath = filePath + ".raw.mp3";
  await fs.writeFile(rawPath, audio);
  try {
    await trimSilence(rawPath, filePath);
  } finally {
    await fs.unlink(rawPath).catch(() => {});
  }
  let audioDuration = await measureAudioDuration(filePath);
  // Fast animatic beats (8–13 words) should land at about 3–4 seconds. A slightly slow read is
  // tightened with a pitch-preserving tempo change, never more than MAX_TEMPO so it stays natural.
  if (text.split(/\s+/).length <= BEAT_MAX_WORDS && audioDuration > BEAT_TARGET_SECONDS) {
    const fittedPath = filePath + ".paced.mp3";
    try {
      await fitShortVoiceover(filePath, fittedPath, audioDuration);
      await fs.rename(fittedPath, filePath);
      audioDuration = await measureAudioDuration(filePath);
    } catch (error) {
      console.warn(`[ai:tts] Could not tighten scene ${scene.id}: ${error.message}`);
    } finally {
      await fs.unlink(fittedPath).catch(() => {});
    }
  }
  const localUrl = `/assets/${projectId}/${scene.id}.mp3?v=${Date.now()}`;
  let audioUrl = localUrl;
  if (cloudEnabled()) {
    // A new name for every take, so the replaced take can be deleted from Cloudinary.
    const take = path.join(dir, `${scene.id}-${randomUUID()}.mp3`);
    await fs.rename(filePath, take);
    audioUrl = await publishMedia(take, localUrl, { folder: projectId, kind: "audio" });
  }
  return { audioUrl, audioDuration, voiceSource: source, voiceId: useFish ? fishVoiceId() : safeVoice };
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

const BEAT_MAX_WORDS = 13;
const BEAT_TARGET_SECONDS = 4.4;
const MAX_TEMPO = 1.25;

async function fitShortVoiceover(input, output, duration) {
  // Leave room for MP3 encoder padding. Tempo changes preserve pitch and spoken words.
  const speed = Math.min(MAX_TEMPO, duration / (BEAT_TARGET_SECONDS - 0.08));
  await exec(ffmpegPath, [
    "-v", "error", "-y", "-i", input, "-af", "atempo=" + speed.toFixed(5),
    "-c:a", "libmp3lame", "-b:a", "64k", output,
  ], { timeout: 30000, windowsHide: true });
}

export async function generateProjectVoiceovers({ projectId, scenes, voice, force = false, onProgress = () => {} }) {
  const explicitVoice = typeof voice === "string" && VOICE_PRESETS.some((v) => v.id === voice);
  const safeVoice = explicitVoice ? voice : undefined;
  const targetProvider = voiceProvider();
  const updated = [];
  // `done` counts scenes with a voiceover (kept or new); failures are counted separately.
  let done = 0;
  let failed = 0;
  onProgress(0, scenes.length, 0);
  for (const scene of scenes) {
    // Keep existing audio unless provider or selected voice changed, so one video never mixes voices.
    const sameVoice = targetProvider === "fish" ? scene.voiceId === fishVoiceId() :
      !explicitVoice || !scene.voiceId || scene.voiceId === safeVoice;
    if (scene.audioUrl && scene.audioDuration > 0 && !force && (scene.voiceSource || "edge") === targetProvider && sameVoice) {
      updated.push(scene);
      done++;
    } else {
      try {
        const audio = await generateSceneVoiceover({ projectId, scene, voice: safeVoice });
        updated.push({ ...scene, ...audio, duration: audio.audioDuration, voiceError: "" });
        done++;
      } catch (err) {
        console.warn(`[ai:tts] Scene ${scene.id} failed: ${err.message}`);
        updated.push({ ...scene, voiceError: err.message });
        failed++;
      }
    }
    onProgress(done, scenes.length, failed);
  }
  return updated;
}
