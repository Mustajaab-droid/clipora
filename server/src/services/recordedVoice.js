import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { ffmpegPath } from "./ffmpegBinary.js";

const exec = promisify(execFile);
// Long enough for a 10-minute video plus some slack.
export const MAX_RECORDING_SECONDS = 660;
import { ASSETS_DIR as assets, RECORDINGS_DIR as recordings, deleteAssetUrl } from "../storage/projectFiles.js";
import { cloudEnabled, deleteRecordingFile, isCloudUrl, downloadRecordingFile, publishMedia, uploadRecordingFile } from "../storage/mediaStore.js";

const server = fileURLToPath(new URL("../../", import.meta.url));
const worker = path.join(server, "scripts", "transcribe.py");
const validId = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const tokens = text => (String(text || "").toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [])
  .map(word => word.replace(/['’]/g, ""));

export function alignSceneStarts(scenes, words, duration) {
  if (!Array.isArray(words)) throw new Error("Transcription did not return word timestamps.");
  const sceneTokens = scenes.map(scene => tokens(scene.narration));
  if (sceneTokens.some(beat => !beat.length)) throw new Error("Add narration to every scene before aligning a recording.");
  const spoken = words.filter(item => Number.isFinite(item?.start) && item.start >= 0 && item.start < duration)
    .flatMap(item => tokens(item.word).map(word => ({ word, start: item.start })));
  const script = sceneTokens.flat();
  if (script.length * spoken.length > 9_000_000) throw new Error("Script or recording is too long to align.");
  const width = spoken.length + 1;
  const table = new Uint16Array((script.length + 1) * width);
  for (let i = script.length - 1; i >= 0; i--) {
    for (let j = spoken.length - 1; j >= 0; j--) {
      table[i * width + j] = script[i] === spoken[j].word
        ? 1 + table[(i + 1) * width + j + 1]
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  const matches = new Map();
  for (let i = 0, j = 0; i < script.length && j < spoken.length;) {
    if (script[i] === spoken[j].word) {
      matches.set(i++, spoken[j++].start);
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  const coverage = matches.size / Math.max(script.length, spoken.length, 1);
  if (coverage < 0.65) throw new Error("The recording does not match the script closely enough. Check the narration or set scene starts manually.");
  let offset = 0;
  const starts = sceneTokens.map((beat, index) => {
    const firstMatch = beat.findIndex((_word, position) => matches.has(offset + position));
    const start = index === 0 ? 0 : firstMatch < 0 ? NaN : matches.get(offset + firstMatch);
    offset += beat.length;
    return start;
  });
  validateStarts(starts, scenes.length, duration);
  return { starts, coverage };
}

function validateStarts(starts, count, duration) {
  if (!Array.isArray(starts) || starts.length !== count || starts[0] !== 0 ||
    starts.some((start, i) => !Number.isFinite(start) || start < 0 ||
      (i > 0 && start - starts[i - 1] < 0.1) || duration - start < 0.1)) {
    throw new Error("Enter a start time for each scene, beginning at 0, at least 0.1 seconds apart and before the end of the recording.");
  }
}

export function recordingPath(projectId, recordingId) {
  if (!validId(projectId) || !validId(recordingId)) throw new Error("Invalid recording identifier.");
  return path.join(recordings, projectId, recordingId + ".wav");
}

// The recording on disk, or (with Cloudinary) a copy downloaded into `tempDir`. The caller deletes tempDir.
export async function localRecording(projectId, recordingId, tempDir) {
  const file = recordingPath(projectId, recordingId);
  if (existsSync(file) || !cloudEnabled()) return file;
  return downloadRecordingFile(projectId, recordingId, path.join(tempDir, recordingId + ".wav"));
}

// With Cloudinary on, moves the recording to a private Cloudinary file so it survives a server restart.
export async function storeRecordingInCloud(projectId, recordingId) {
  const file = recordingPath(projectId, recordingId);
  if (cloudEnabled() && existsSync(file)) await uploadRecordingFile(file, projectId, recordingId);
}

export async function uploadRecording(projectId, buffer) {
  const id = crypto.randomUUID();
  const normalized = recordingPath(projectId, id);
  const input = normalized + ".upload";
  await fs.mkdir(path.dirname(input), { recursive: true });
  try {
    await fs.writeFile(input, buffer, { flag: "wx" });
    await exec(ffmpegPath, ["-v", "error", "-i", input, "-map", "0:a:0", "-t", String(MAX_RECORDING_SECONDS + 1),
      "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", normalized], { timeout: 180000 });
    const size = (await fs.stat(normalized)).size;
    const { stdout } = await exec(ffmpegPath, ["-hide_banner", "-i", normalized,
      "-map", "0:a:0", "-f", "s16le", "-"], { timeout: 60000, encoding: "buffer", maxBuffer: 32_000 * (MAX_RECORDING_SECONDS + 5) });
    const duration = stdout.length / 32000;
    if (!size || duration < 0.1 || duration > MAX_RECORDING_SECONDS) throw new Error("Recording must be between 0.1 seconds and 11 minutes.");
    return { id, duration };
  } catch (error) {
    await fs.unlink(normalized).catch(() => {});
    throw new Error(error.message.startsWith("Recording must") ? error.message : "Could not decode this recording. Try an MP3, WAV, M4A, or WebM audio file.");
  } finally {
    await fs.unlink(input).catch(() => {});
  }
}

export async function transcribeRecording(projectId, recording) {
  const { stdout } = await exec(process.env.CLIPORA_PYTHON || "python", [worker, recordingPath(projectId, recording.id)],
    { timeout: 1_800_000, maxBuffer: 8_000_000, windowsHide: true });
  return JSON.parse(stdout);
}

export async function cutRecording(project, starts) {
  const recording = project.recording;
  validateStarts(starts, project.scenes.length, recording.duration);
  const revision = crypto.randomUUID();
  const dir = path.join(assets, project.id, "voice-" + revision);
  await fs.mkdir(dir, { recursive: true });
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-cut-"));
  const outputs = [];
  try {
    const input = await localRecording(project.id, recording.id, tempDir);
    for (const [index, scene] of project.scenes.entries()) {
      const start = starts[index];
      const end = starts[index + 1] ?? recording.duration;
      const duration = end - start;
      const filename = index + ".wav";
      const output = path.join(dir, filename);
      outputs.push(output);
      await exec(ffmpegPath, ["-v", "error", "-ss", String(start), "-i", input,
        "-t", String(duration), "-c:a", "pcm_s16le", output], { timeout: 20000 });
      outputs[index] = { output, scene: { ...scene, audioUrl: "/assets/" + project.id + "/voice-" +
        revision + "/" + filename, audioStart: start, audioDuration: duration, duration, voiceError: "" } };
    }
    if (cloudEnabled()) {
      for (const [index, item] of outputs.entries()) {
        const named = path.join(dir, `voice-${revision}-${index}.wav`);
        await fs.rename(item.output, named);
        item.scene.audioUrl = await publishMedia(named, item.scene.audioUrl, { folder: project.id, kind: "audio" });
      }
      await fs.rm(dir, { recursive: true, force: true });
    }
    return outputs.map(item => item.scene);
  } catch (error) {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    if (cloudEnabled()) await Promise.all(outputs.map(item => item?.scene && deleteAssetUrl(item.scene.audioUrl, project.id)));
    throw error;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

// Keeps only the voice folder the saved scenes use and the current recording file.
// `previous` (scenes and recording id before the change) lets old Cloudinary clips be deleted too.
export async function removeOldVoiceDirs(projectId, scenes, recordingId, previous = {}) {
  if (!validId(projectId)) return;
  const usedUrls = new Set(scenes.map(scene => scene.audioUrl).filter(Boolean));
  const oldUrls = new Set((previous.scenes || []).map(scene => scene.audioUrl).filter(url => isCloudUrl(url) && !usedUrls.has(url)));
  await Promise.all([...oldUrls].map(url => deleteAssetUrl(url, projectId)));
  if (previous.recordingId && previous.recordingId !== recordingId) await deleteRecordingFile(projectId, previous.recordingId);
  const used = new Set(scenes.map(scene => String(scene.audioUrl || "").split("/")[3]).filter(Boolean));
  const projectAssets = path.join(assets, projectId);
  const entries = await fs.readdir(projectAssets, { withFileTypes: true }).catch(() => []);
  await Promise.all(entries
    .filter(entry => entry.isDirectory() && entry.name.startsWith("voice-") && !used.has(entry.name))
    .map(entry => fs.rm(path.join(projectAssets, entry.name), { recursive: true, force: true }).catch(() => {})));
  const projectRecordings = path.join(recordings, projectId);
  const files = await fs.readdir(projectRecordings).catch(() => []);
  await Promise.all(files
    .filter(name => name !== recordingId + ".wav")
    .map(name => fs.rm(path.join(projectRecordings, name), { force: true }).catch(() => {})));
}
