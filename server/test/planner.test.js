import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { beatLimits, expandScenePrompt, planScenesFromTopic, splitScript, writeScript } from "../src/services/scriptPlanner.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; delete process.env.GEMINI_API_KEY; delete process.env.GROQ_API_KEY; });
const words = text => text.split(/\s+/).filter(Boolean).length;

// Fake Gemini: answers script requests with N words and storyboard requests with one scene per beat.
function fakeGemini(calls) {
  process.env.GEMINI_API_KEY = "test";
  globalThis.fetch = async (_url, init) => {
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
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
          title: `S${i}`, narration: "spoken line here", scene: "A Roman baker in a flour-dusted apron lifts a flat loaf onto a terracotta tray. A clay oven glows behind the counter while wicker baskets frame the foreground and a narrow window casts warm light.", camera: "wide", characterIds: ["baker"],
        })),
      };
    }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(content) }] } }] }), { status: 200 });
  };
}

test("all scripts use short visual beats", () => {
  // Fast animatic pacing: 8–13 spoken words, about 3–4 seconds per shot.
  assert.deepEqual(beatLimits(150), { min: 8, max: 13 });
  assert.deepEqual(beatLimits(1500), { min: 8, max: 13 });
  const beats = splitScript("One two three four five six seven eight nine. Ten eleven.", { min: 9, max: 25 });
  assert.equal(beats.length, 2);
});

test("10-minute plan writes a script, then storyboards it in batches with the same palette", async () => {
  const calls = [];
  fakeGemini(calls);
  const progress = [];
  const { scenes, provider } = await planScenesFromTopic({
    topic: "Roman markets", style: "stickman-animation", aspectRatio: "16:9", targetSeconds: 600, onProgress: p => progress.push(p),
  });
  assert.equal(provider, "Gemini");
  const words = scenes.reduce((n, s) => n + s.narration.split(/\s+/).length, 0);
  assert.ok(words >= 1400 && words <= 1700, `words ${words}`);
  assert.ok(scenes.length >= 165 && scenes.length <= 300, `scenes ${scenes.length}`);
  assert.ok(calls.length > 3, "script + several storyboard batches");
  assert.ok(calls.slice(2).every(prompt => prompt.includes("Keep this video palette exactly")));
  assert.ok(scenes.every(s => s.visual.palette === "warm ochre"));
  assert.equal(progress[0].step, "script");
  assert.equal(progress.at(-1).done, progress.at(-1).total);
});

test("1-minute plan uses short shots", async () => {
  const calls = [];
  fakeGemini(calls);
  const { scenes } = await planScenesFromTopic({ topic: "x", style: "dark-cartoon", aspectRatio: "9:16", targetSeconds: 60 });
  assert.ok(calls.length > 1);
  assert.ok(calls[0].includes("about 150 words"));
  assert.ok(scenes.length >= 16 && scenes.length <= 30);
  assert.ok(scenes.every(scene => scene.duration <= 4));
});

test("Gemini 2.5 Flash takes over when Groq returns a quota error", async () => {
  process.env.GROQ_API_KEY = "groq-test";
  process.env.GEMINI_API_KEY = "gemini-test";
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(url);
    if (url.includes("api.groq.com")) {
      assert.equal(init.headers.Authorization, "Bearer groq-test");
      return new Response("{}", { status: 429 });
    }
    assert.match(url, /models\/gemini-2\.5-flash:generateContent$/);
    assert.match(JSON.parse(init.body).contents[0].parts[0].text, /On Mars/);
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ palette: "amber", characters: {}, scenes: [{ title: "Quiet", scene: "A silent handheld radio rests on the scratched steel desk inside a Mars shelter. A small window reveals the red hillside, and a narrow strip of afternoon light catches the dusty antenna.", camera: "close-up", characterIds: [] }] }) }] } }] });
  };
  const result = await planScenesFromTopic({ topic: "On Mars", script: "The radio goes quiet." });
  assert.equal(result.provider, "Gemini");
  assert.equal(result.scenes.length, 1);
  assert.equal(result.scenes[0].narration, "The radio goes quiet.");
  assert.match(calls[0], /api\.groq\.com/);
  assert.match(calls.at(-1), /generativelanguage\.googleapis\.com/);
});

test("only Stickman uses the flat illustrated master art direction", async () => {
  const { buildImagePrompt, writeScript } = await import("../src/services/scriptPlanner.js");
  const scene = { imagePrompt: "A sandal on a stone road", imageInstructions: "Keep the red strap visible." };
  const stickman = buildImagePrompt(scene, "stickman-animation", "16:9");
  const dark = buildImagePrompt(scene, "dark-cartoon", "16:9");
  assert.match(stickman, /No photography/);
  assert.match(stickman, /including props, scenery/);
  assert.match(stickman, /No text, captions/);
  assert.doesNotMatch(dark, /No photography/);
  const calls = [];
  fakeGemini(calls);
  await writeScript({ topic: "Roman roads", style: "stickman-animation", targetSeconds: 15 });
  await writeScript({ topic: "Roman roads", style: "dark-cartoon", targetSeconds: 15 });
  assert.match(calls[0], /earliest to latest/);
  assert.doesNotMatch(calls[1], /earliest to latest/);
});

test("splitScript keeps beats at 8–13 words and joins short fragments", () => {
  const script = "It started quietly, with a single coin dropped on a stone floor near the old temple gate where merchants gathered every morning. Yes. No way. Then the price of bread doubled in a week, and nobody could explain why. The end.";
  const beats = splitScript(script);
  assert.ok(beats.every(beat => words(beat) <= 13), beats.join(" | "));
  assert.ok(beats.slice(0, -1).every(beat => words(beat) >= 4), beats.join(" | "));
  assert.equal(beats.join(" "), script.replace(/\s+/g, " "));
});

test("built-in planner takes over when Groq and Gemini return 503", async () => {
  process.env.GROQ_API_KEY = "groq-test";
  process.env.GEMINI_API_KEY = "gemini-test";
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("busy", { status: 503 }); };
  const { scenes, provider } = await planScenesFromTopic({ topic: "Why Romans brushed with bone", style: "stickman-animation", aspectRatio: "9:16", targetSeconds: 60 });
  assert.equal(provider, "Built-in");
  // Script once per provider, then the storyboard tries both once and stops calling them.
  assert.equal(calls, 4);
  assert.ok(scenes.length >= 11 && scenes.length <= 22, `scenes ${scenes.length}`);
  assert.ok(scenes.every(scene => words(scene.narration) <= 13 && scene.imagePrompt.length >= 160));
  // Locked cast: every shot carries the same character description.
  assert.equal(new Set(scenes.map(scene => scene.visual.characters)).size, 1);
  assert.match(scenes[0].visual.characters, /round white head/);
  // Camera motion alternates push / pull.
  assert.deepEqual(scenes.slice(0, 4).map(scene => scene.bgMotion), ["push", "pull", "push", "pull"]);
  assert.equal(scenes[0].moment.kind, "headline");
});

test("built-in planner works with no provider configured", async () => {
  globalThis.fetch = async () => { throw new Error("network must not be used"); };
  const { script, provider } = await writeScript({ topic: "The neighbor whose lights never turn off", style: "dark-cartoon", targetSeconds: 60 });
  assert.equal(provider, "Built-in");
  assert.ok(words(script) >= 120 && words(script) <= 190, `words ${words(script)}`);
  const plan = await planScenesFromTopic({ topic: "Roman roads", script: "In 312 BC the Romans began the Appian Way. It ran for 350 miles of stone.", style: "dark-cartoon" });
  assert.equal(plan.provider, "Built-in");
  assert.ok(plan.scenes.some(scene => scene.moment.kind === "stat"), "a number in the narration becomes a stat card");
  const expanded = await expandScenePrompt({ imagePrompt: "A stone road", narration: "The road ran straight." }, "dark-cartoon", "16:9");
  assert.equal(expanded.provider, "Built-in");
  assert.ok(expanded.imagePrompt.length > "A stone road".length);
});

test("invalid storyboard JSON falls back to the built-in planner for that batch", async () => {
  process.env.GEMINI_API_KEY = "gemini-test";
  globalThis.fetch = async () => Response.json({ candidates: [{ content: { parts: [{ text: "{not json" }] } }] });
  const { scenes, provider } = await planScenesFromTopic({ topic: "Tides", script: "The tide pulls back twice a day, and the beach changes shape every time." });
  assert.equal(provider, "Built-in");
  assert.equal(scenes.length, 2);
});
