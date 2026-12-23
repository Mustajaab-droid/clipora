import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// No image provider, AI planner or cloud storage: every image fails without any network call.
process.env.CLIPORA_DATA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-progress-test-"));
for (const key of ["GROQ_API_KEY", "GEMINI_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "HF_TOKEN", "POLLINATIONS_API_KEY",
  "FISH_AUDIO_API_KEY", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
  process.env[key] = "";
}

const { generateProjectImages } = await import("../src/services/imageGenerator.js");
const { generateProjectVoiceovers } = await import("../src/services/voiceoverGenerator.js");

const scenes = ["a", "b", "c"].map(id => ({ id, narration: "Bees carry nectar back to the hive.", imagePrompt: "A bee above a flower." }));

test("image progress counts only created images and reports failures", async () => {
  const calls = [];
  const result = await generateProjectImages({ projectId: "progress-test", scenes, style: "stickman-animation",
    onProgress: (done, total, failed) => calls.push({ done, total, failed }) });
  assert.deepEqual(calls[0], { done: 0, total: 3, failed: 0 });
  assert.deepEqual(calls.at(-1), { done: 0, total: 3, failed: 3 });
  assert.equal(result.generatedCount, 0);
  assert.ok(result.scenes.every(scene => scene.imageError));
});

test("voice progress counts kept voiceovers as done", async () => {
  const voiced = scenes.map(scene => ({ ...scene, audioUrl: "/assets/progress-test/" + scene.id + ".mp3", audioDuration: 3, voiceSource: "edge" }));
  const calls = [];
  await generateProjectVoiceovers({ projectId: "progress-test", scenes: voiced, onProgress: (done, total, failed) => calls.push({ done, total, failed }) });
  assert.deepEqual(calls.at(-1), { done: 3, total: 3, failed: 0 });
});
