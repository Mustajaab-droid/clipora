import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateProjectVoiceovers } from "../src/services/voiceoverGenerator.js";
import { ffmpegPath } from "../src/services/ffmpegBinary.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.FISH_AUDIO_API_KEY;
  delete process.env.FISH_AUDIO_VOICE_ID;
});

test("Fish Audio is used when the key is set and replaces Edge TTS clips", async () => {
  process.env.FISH_AUDIO_API_KEY = "sk-fish-test";
  process.env.FISH_AUDIO_VOICE_ID = "voice123";
  // A 1 s tone with 0.4 s of silence on each side, like a real TTS clip.
  const mp3 = path.join(os.tmpdir(), "clipora-fish.mp3");
  execFileSync(ffmpegPath, ["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.4",
    "-f", "lavfi", "-i", "sine=f=300:d=1:sample_rate=44100", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono:d=0.4",
    "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1", "-c:a", "libmp3lame", mp3]);
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(fs.readFileSync(mp3), { status: 200, headers: { "Content-Type": "audio/mpeg" } });
  };
  const projectId = "voicetest";
  const scenes = [
    { id: "a", narration: "Hello there." },
    // Old Edge TTS clip: must be remade so the video does not mix voices.
    { id: "b", narration: "Second line.", audioUrl: "/assets/voicetest/old.mp3", audioDuration: 2, voiceSource: "edge" },
  ];
  const result = await generateProjectVoiceovers({ projectId, scenes, voice: "en-US-AndrewNeural" });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://api.fish.audio/v1/tts");
  assert.equal(calls[0].headers.Authorization, "Bearer sk-fish-test");
  assert.equal(calls[0].headers.model, "s3-pro-free");
  assert.equal(calls[0].body.reference_id, "voice123");
  assert.equal(calls[0].body.text, "Hello there.");
  for (const scene of result) {
    assert.equal(scene.voiceSource, "fish");
    assert.equal(scene.voiceError, "");
    // Silence trimmed: about 1 s of tone + 0.25 s pause instead of 1.8 s.
    assert.ok(scene.audioDuration > 1 && scene.audioDuration < 1.5, `duration ${scene.audioDuration}`);
  }
  fs.rmSync(path.resolve("public/assets", projectId), { recursive: true, force: true });
});

test("Fish Audio errors are reported per scene with a clear message", async () => {
  process.env.FISH_AUDIO_API_KEY = "bad";
  globalThis.fetch = async () => new Response(JSON.stringify({ status: 401, message: "Invalid token" }), { status: 401 });
  const [scene] = await generateProjectVoiceovers({ projectId: "voicetest2", scenes: [{ id: "a", narration: "Hi." }] });
  assert.match(scene.voiceError, /rejected the API key/);
  fs.rmSync(path.resolve("public/assets/voicetest2"), { recursive: true, force: true });
});
