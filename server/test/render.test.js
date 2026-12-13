import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildKenBurnsFilter, cameraCurve, momentFilters, momentLayout, wrapText } from "../src/services/videoRenderer.js";
import { normalizeProject, upgradeStoredProject } from "../src/validation/project.js";

test("every camera motion has a zoompan curve and long still shots get a slow zoom", () => {
  assert.equal(cameraCurve("push", 3).z, "1+0.12*P");
  assert.equal(cameraCurve("pull", 3).z, "1.12-0.12*P");
  assert.match(cameraCurve("slide-left", 3).x, /\*P$/);
  assert.match(cameraCurve("slide-right", 3).x, /\(1-P\)$/);
  assert.equal(cameraCurve("none", 3.5).z, "1");
  assert.equal(cameraCurve("none", 5).z, "1+0.04*P");
  assert.equal(cameraCurve("hold", 15).z, "1");
  const filter = buildKenBurnsFilter({ bgMotion: "push", duration: 3, width: 1080, height: 1920 });
  assert.match(filter, /scale=2160:3840/);
  assert.match(filter, /zoompan=z='1\+0\.12\*\(on\/89\)'.*d=90:s=1080x1920:fps=30/);
});

test("moment cards fit inside the frame and wrap into balanced lines", () => {
  assert.equal(momentLayout({ kind: "none", value: "x" }, 1080, 1920), null);
  assert.equal(momentLayout({ kind: "stat", value: "" }, 1080, 1920), null);
  for (const [width, height] of [[1080, 1920], [1920, 1080]]) {
    for (const moment of [
      { kind: "stat", value: "73%", label: "of Romans brushed every day" },
      { kind: "headline", value: "How Rome spent its day, hour by hour, in the year 100", label: "Chapter one" },
      { kind: "quote", value: "Nobody questioned it, because everyone did it", label: "Seneca" },
    ]) {
      const card = momentLayout(moment, width, height);
      assert.ok(card.x >= 0 && card.x + card.width <= width, `${moment.kind} fits horizontally`);
      assert.ok(card.y + card.height < height / 2, `${moment.kind} stays in the top half`);
      assert.ok(card.lines.length >= 1);
    }
  }
  assert.deepEqual(wrapText("How Rome spent its day", 20), ["How Rome", "spent its day"]);
});

test("moment text is drawn literally, so a stat like 73% keeps its percent sign", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "clipora-moment-"));
  try {
    const layout = momentLayout({ kind: "stat", value: "73%", label: "of tides" }, 1080, 1920);
    const { steps } = momentFilters({ layout, duration: 3, tempDir, index: 0, fonts: { bold: "b.ttf", regular: "r.ttf" }, inputIndex: 2 });
    const drawtext = steps.filter(step => step.includes("drawtext="));
    assert.equal(drawtext.length, 2);
    assert.ok(drawtext.every(step => step.includes("expansion=none")));
    assert.equal(fs.readFileSync(path.join(tempDir, "moment_000_0.txt"), "utf8"), "73%");
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("projects keep camera motion and moments; old motion names are upgraded", () => {
  const project = normalizeProject({
    title: "T", topic: "x", autoMotion: true,
    scenes: [
      { id: "a", bgMotion: "pull", moment: { kind: "quote", value: "Hi", label: "Me" } },
      { id: "b", bgMotion: "pan-right", moment: { kind: "banner", value: "x" } },
      { id: "c", bgMotion: "spin" },
    ],
  });
  assert.equal(project.autoMotion, true);
  assert.deepEqual(project.scenes.map(scene => scene.bgMotion), ["pull", "slide-right", "none"]);
  assert.deepEqual(project.scenes[0].moment, { kind: "quote", value: "Hi", label: "Me" });
  assert.equal(project.scenes[1].moment.kind, "none");
});

test("the caption preference persists and older projects default to captions on", () => {
  const project = normalizeProject({ title: "Roman Bakery", captionsEnabled: false, scenes: [{ id: "opening", narration: "The oven is already warm." }] });
  assert.equal(upgradeStoredProject(project).captionsEnabled, false);
  assert.equal(upgradeStoredProject({ scenes: [] }).captionsEnabled, true);
  assert.equal(project.scenes[0].narration, "The oven is already warm.");
});
