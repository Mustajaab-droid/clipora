import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { beatLimits, planScenesFromTopic, splitScript } from "../src/services/scriptPlanner.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; delete process.env.GROQ_API_KEY; });

// Fake Groq: answers script requests with N words and storyboard requests with one scene per beat.
function fakeGroq(calls) {
  process.env.GROQ_API_KEY = "test";
  globalThis.fetch = async (_url, init) => {
    const prompt = JSON.parse(init.body).messages[0].content;
    calls.push(prompt);
    let content;
    const wordTarget = prompt.match(/Length: about (\d+) words/);
    if (wordTarget) {
      const sentence = "The market woke slowly as bakers lit their ovens and traders argued over prices.";
      const words = Number(wordTarget[1]);
      content = { script: Array.from({ length: Math.ceil(words / 14) }, () => sentence).join(" ") };
    } else {
      const data = JSON.parse(prompt.slice(prompt.lastIndexOf("Data follows:") + 13));
      const count = data.beats ? data.beats.length : Number(prompt.match(/Write (\d+) to/)[1]) + 1;
      content = {
        palette: "warm ochre",
        characters: { baker: "round face, flour apron" },
        scenes: Array.from({ length: count }, (_, i) => ({
          title: `S${i}`, narration: "spoken line here", scene: "a market", camera: "wide", characterIds: ["baker"],
        })),
      };
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 });
  };
}

test("long scripts get longer beats", () => {
  assert.deepEqual(beatLimits(150), { min: 9, max: 25 });
  assert.deepEqual(beatLimits(1500), { min: 18, max: 40 });
  const beats = splitScript("One two three four five six seven eight nine. Ten eleven.", { min: 9, max: 25 });
  assert.equal(beats.length, 2);
});

test("10-minute plan writes a script, then storyboards it in batches with the same palette", async () => {
  const calls = [];
  fakeGroq(calls);
  const progress = [];
  const { scenes, provider } = await planScenesFromTopic({
    topic: "Roman markets", style: "stickman-animation", aspectRatio: "16:9", targetSeconds: 600, onProgress: p => progress.push(p),
  });
  assert.equal(provider, "Groq");
  const words = scenes.reduce((n, s) => n + s.narration.split(/\s+/).length, 0);
  assert.ok(words >= 1400 && words <= 1700, `words ${words}`);
  assert.ok(scenes.length >= 35 && scenes.length <= 85, `scenes ${scenes.length}`);
  assert.ok(calls.length > 3, "script + several storyboard batches");
  assert.ok(calls.slice(2).every(prompt => prompt.includes("Keep this video palette exactly")));
  assert.ok(scenes.every(s => s.visual.palette === "warm ochre"));
  assert.equal(progress[0].step, "script");
  assert.equal(progress.at(-1).done, progress.at(-1).total);
});

test("1-minute plan uses a single call", async () => {
  const calls = [];
  fakeGroq(calls);
  const { scenes } = await planScenesFromTopic({ topic: "x", style: "dark-cartoon", aspectRatio: "9:16", targetSeconds: 60 });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("about 150 words"));
  assert.ok(scenes.length >= 6 && scenes.length <= 9);
});
