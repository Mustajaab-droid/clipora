import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { normalizeProject, ValidationError } from "../src/validation/project.js";
import { frameCounts, resolveAssetPath } from "../src/services/videoRenderer.js";
import { alignSceneStarts } from "../src/services/recordedVoice.js";

test("resolveAssetPath rejects paths outside public/assets", () => {
  assert.equal(resolveAssetPath("/assets/../../../../etc/passwd"), null);
  assert.equal(resolveAssetPath("assets/../src/index.js"), null);
  assert.equal(resolveAssetPath("/rendered/x.mp4"), null);
  assert.equal(resolveAssetPath("/assets/" + path.sep + "missing.png"), null);
});

test("normalizeProject cleans scene data and unknown status", () => {
  const project = normalizeProject({
    title: "T", topic: "x", status: "hacked",
    scenes: [{ id: "a", duration: 999, imageUrl: "/assets/../../etc/passwd", audioUrl: "https://evil.example/a.mp3" }],
  });
  assert.equal(project.status, "draft");
  assert.equal(project.scenes[0].duration, 660);
  assert.equal(project.scenes[0].imageUrl, "");
  assert.equal(project.scenes[0].audioUrl, "");
  assert.throws(() => normalizeProject({ scenes: "nope" }), ValidationError);
  assert.throws(() => normalizeProject({ id: "../bad" }), ValidationError);
});

test("frameCounts never drifts from the total duration", () => {
  const durations = Array.from({ length: 40 }, () => 2.345);
  const frames = frameCounts(durations);
  const total = frames.reduce((a, b) => a + b, 0);
  assert.equal(total, Math.round(2.345 * 40 * 30));
  assert.ok(frames.every(f => f >= 1));
});

test("alignSceneStarts finds the start of each scene", () => {
  const scenes = [{ narration: "hello there friend" }, { narration: "how are you today" }];
  const words = ["hello", "there", "friend", "how", "are", "you", "today"].map((word, i) => ({ word, start: i * 0.5 }));
  const { starts, coverage } = alignSceneStarts(scenes, words, 10);
  assert.deepEqual(starts, [0, 1.5]);
  assert.equal(coverage, 1);
});
