import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { beatLimits, buildImagePrompt, expandScenePrompt, planScenesFromTopic, splitScript, writeScript } from "../src/services/scriptPlanner.js";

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
      const sentence = "The market woke as bakers lit their clay ovens.";
      const words = Number(wordTarget[1]);
      content = { script: Array.from({ length: Math.ceil(words / 9) }, () => sentence).join(" ") };
    } else {
      const data = JSON.parse(prompt.slice(prompt.lastIndexOf("Data follows:") + 13));
      const count = data.beats ? data.beats.length : Number(prompt.match(/Write (\d+) to/)[1]) + 1;
      content = {
        palette: "warm ochre",
        characters: { baker: "round face, flour apron" },
        scenes: Array.from({ length: count }, (_, i) => ({
          title: `S${i}`, narration: "spoken line here", scene: `A Roman baker in a flour-dusted apron lifts a flat loaf onto a terracotta tray. A clay oven glows behind the counter while wicker baskets frame the foreground and a narrow window casts warm light. Fixture ${calls.length}-${i}.`, camera: "wide", characterIds: ["baker"],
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

test("Ancient Rome uses its own art direction and keeps the same cast across batches", async () => {
  const calls = [];
  fakeGemini(calls);
  const { scenes } = await planScenesFromTopic({ topic: "Roman markets", style: "ancient-rome", targetSeconds: 60 });
  assert.match(calls[0], /specific Roman objects/);
  assert.match(calls[1], /Hand-drawn 2D Roman history doodle on warm parchment/);
  assert.match(calls[2], /"baker":"round face, flour apron"/);
  assert.ok(scenes.every(scene => scene.visual.characters === "baker: round face, flour apron"));
  const compiled = buildImagePrompt(scenes[0], "ancient-rome", "16:9", 1500);
  assert.ok(compiled.length <= 1500);
  assert.match(compiled, /subtle dry paper grain/);
  assert.match(compiled, /Locked cast .*baker: round face, flour apron/);
  assert.ok(compiled.indexOf("Locked cast") < compiled.indexOf("Scene:"));
});

test("Roman project topics constrain individual shots even in other visual styles", () => {
  const shot = { imagePrompt: "Close-up of a shopkeeper placing a coin on a counter." };
  const prompt = buildImagePrompt(shot, "dark-cartoon", "9:16", 1500, "How Rome spent its day");
  assert.match(prompt, /Roman setting of the story/);
  assert.match(prompt, /Close-up of a shopkeeper/);
  assert.match(prompt, /No text, captions/);
  assert.doesNotMatch(buildImagePrompt(shot, "dark-cartoon", "9:16", 1500, "A midnight shop"), /Roman setting/);
});

test("Ancient Human storyboard keeps diagram holds and selective push-ins", async () => {
  process.env.GEMINI_API_KEY = "test";
  globalThis.fetch = async (_url, init) => {
    const prompt = JSON.parse(init.body).contents[0].parts[0].text;
    assert.match(prompt, /sparse diagram/);
    const content = { palette: "ochre", characters: {}, scenes: [
      { title: "Tracks", scene: "Two black outline tracks on a blank white field connect to a small stream icon by a curved green arrow. The two symbols sit far apart and a single thin line guides the eye from the track on the left to the water on the right.", camera: "Straight-on view of two icons", characterIds: [], edit: "diagram", moment: { kind: "headline", value: "Tracks" } },
      { title: "The clue", scene: "A pale hand points toward a fresh print in damp soil beside a shallow stream. The edge of a reed mat and the toes of a bare foot enter the frame from the left as water bends behind the muddy bank.", camera: "Tight overhead close-up on the track", characterIds: [], edit: "zoom-in" },
    ] };
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(content) }] } }] });
  };
  const { scenes } = await planScenesFromTopic({ topic: "Reading tracks", style: "ancient-human", script: "Tracks can show where an animal went. The print's sharp edge shows it passed recently." });
  assert.deepEqual(scenes.map(scene => scene.bgMotion), ["hold", "zoom-in"]);
  assert.equal(scenes[0].visual.characters, "");
  assert.equal(scenes[0].moment.kind, "none");
  const diagramPrompt = buildImagePrompt(scenes[0], "ancient-human", "16:9");
  assert.match(diagramPrompt, /Object-only 2D educational diagram/);
  assert.doesNotMatch(diagramPrompt, /Round paper-white heads|Characters:/);
});

test("Ancient Human keeps the action and its object together in the same beat", async () => {
  const script = "You grind coarse wheat grains between two flat heavy stones before sunrise. Then you haul water buckets all afternoon. By evening, you stoke the hearth fire to keep the dark away.";
  const { scenes } = await planScenesFromTopic({ topic: "An ancient day", style: "ancient-human", script });
  assert.deepEqual(scenes.map(scene => scene.narration), [
    "You grind coarse wheat grains between two flat heavy stones before sunrise.",
    "Then you haul water buckets all afternoon.",
    "By evening, you stoke the hearth fire to keep the dark away.",
  ]);
});

test("Gemini (default gemini-3.1-flash-lite) takes over when Groq returns a quota error", async () => {
  process.env.GROQ_API_KEY = "groq-test";
  process.env.GEMINI_API_KEY = "gemini-test";
  process.env.GEMINI_MODEL = "";
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(url);
    if (url.includes("api.groq.com")) {
      assert.equal(init.headers.Authorization, "Bearer groq-test");
      return new Response("{}", { status: 429 });
    }
    assert.match(url, /models\/gemini-3\.1-flash-lite:generateContent$/);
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
  assert.match(stickman, /Flat 2D hand-drawn stickman explainer cartoon/);
  assert.match(stickman, /Props, scenery, sky and ground/);
  assert.match(stickman, /No text, captions/);
  assert.match(dark, /Dark adult-animation 2D cartoon/);
  const calls = [];
  fakeGemini(calls);
  await writeScript({ topic: "Roman roads", style: "stickman-animation", targetSeconds: 15 });
  await writeScript({ topic: "Roman roads", style: "dark-cartoon", targetSeconds: 15 });
  assert.match(calls[0], /Let the title determine the structure/);
  assert.doesNotMatch(calls[1], /Let the title determine the structure/);
});

test("An Ancient Rome draft that ends on a question is revised before review", async () => {
  process.env.GEMINI_API_KEY = "test";
  const calls = [];
  const shortDraft = "The streets wake at dawn as bakers open their shops. By midday, workers eat near the market. In the evening, lamps begin to glow through the open doors. But what did a Roman day really look like?";
  const complete = "Bakers sell bread at dawn. By midday, workers eat near the market. After work, some head to the baths, and families light oil lamps at home. For many Romans, dawn meant work and evening offered a little rest.";
  globalThis.fetch = async (_url, init) => {
    calls.push(JSON.parse(init.body).contents[0].parts[0].text);
    const script = calls.length === 1 ? shortDraft : complete;
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ script }) }] } }] });
  };
  const result = await writeScript({ topic: "How Rome spent its day", style: "ancient-rome", targetSeconds: 15 });
  assert.equal(result.script, complete);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /The draft ended with a question/);
});

test("splitScript keeps beats at 8–13 words and joins short fragments", () => {
  const script = "It started quietly, with a single coin dropped on a stone floor near the old temple gate where merchants gathered every morning. Yes. No way. Then the price of bread doubled in a week, and nobody could explain why. The end.";
  const beats = splitScript(script);
  assert.ok(beats.every(beat => words(beat) <= 13), beats.join(" | "));
  assert.ok(beats.slice(0, -1).every(beat => words(beat) >= 4), beats.join(" | "));
  assert.equal(beats.join(" "), script.replace(/\s+/g, " "));
});

test("an uploaded script still splits into editable scenes when providers return 503", async () => {
  process.env.GROQ_API_KEY = "groq-test";
  process.env.GEMINI_API_KEY = "gemini-test";
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("busy", { status: 503 }); };
  const script = Array(12).fill("A Roman shopkeeper opens his door and puts the bread outside.").join(" ");
  const { scenes, provider } = await planScenesFromTopic({ topic: "A Roman bakery", script, style: "stickman-animation", aspectRatio: "9:16", targetSeconds: 60 });
  assert.equal(provider, "Built-in");
  assert.equal(calls, 8);
  assert.ok(scenes.length >= 11 && scenes.length <= 22, `scenes ${scenes.length}`);
  assert.ok(scenes.every(scene => words(scene.narration) <= 13 && scene.imagePrompt === ""));
  // Locked cast: every shot carries the same character description.
  assert.equal(new Set(scenes.map(scene => scene.visual.characters)).size, 1);
  assert.match(scenes[0].visual.characters, /round white head/);
  // Camera motion alternates push / pull.
  assert.deepEqual(scenes.slice(0, 4).map(scene => scene.bgMotion), ["push", "pull", "push", "pull"]);
  assert.equal(scenes[0].moment.kind, "headline");
});

test("manual scenes work without a provider but the app never fabricates a draft", async () => {
  globalThis.fetch = async () => { throw new Error("network must not be used"); };
  await assert.rejects(writeScript({ topic: "The neighbor whose lights never turn off", style: "dark-cartoon", targetSeconds: 60 }), /Could not write a complete script/);
  const plan = await planScenesFromTopic({ topic: "Roman roads", script: "In 312 BC the Romans began the Appian Way. It ran for 350 miles of stone.", style: "dark-cartoon" });
  assert.equal(plan.provider, "Built-in");
  assert.ok(plan.scenes.some(scene => scene.moment.kind === "stat"), "a number in the narration becomes a stat card");
  await assert.rejects(expandScenePrompt({ imagePrompt: "A stone road", narration: "The road ran straight." }, "dark-cartoon", "16:9"), /Could not write a detailed scene prompt/);
});

test("a successful later batch can recover after the first batch falls back", async () => {
  const calls = [];
  fakeGemini(calls);
  const respond = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async (...args) => {
    if (++attempts <= 2) return new Response("busy", { status: 503 });
    return respond(...args);
  };
  const script = Array(12).fill("A Roman shopkeeper opens his door and puts the bread outside.").join(" ");
  const { scenes } = await planScenesFromTopic({ topic: "A Roman bakery", script, style: "ancient-rome" });
  assert.ok(scenes.slice(0, 8).every(scene => scene.imagePrompt === ""));
  assert.ok(scenes.slice(8).every(scene => scene.imagePrompt.length > 0));
  assert.equal(calls.length, 1);
});

test("invalid storyboard JSON falls back to the built-in planner for that batch", async () => {
  process.env.GEMINI_API_KEY = "gemini-test";
  globalThis.fetch = async () => Response.json({ candidates: [{ content: { parts: [{ text: "{not json" }] } }] });
  const { scenes, provider } = await planScenesFromTopic({ topic: "Tides", script: "The tide pulls back twice a day. The beach changes shape every time." });
  assert.equal(provider, "Built-in");
  assert.equal(scenes.length, 2);
});

test("a retired Gemini model (HTTP 404) is logged with a hint to check the model setting", async () => {
  process.env.GEMINI_API_KEY = "gemini-test";
  process.env.GEMINI_MODEL = "gemini-2.5-flash";
  globalThis.fetch = async () => Response.json({ error: { code: 404, status: "NOT_FOUND" } }, { status: 404 });
  const warn = console.warn;
  const warnings = [];
  console.warn = message => warnings.push(String(message));
  try {
    const result = await planScenesFromTopic({ topic: "On Mars", script: "The radio goes quiet." });
    assert.notEqual(result.provider, "Gemini", "the built-in planner takes over");
  } finally {
    console.warn = warn;
    delete process.env.GEMINI_MODEL;
  }
  assert.ok(
    warnings.some(text => text.includes('Gemini: model "gemini-2.5-flash" not found (HTTP 404) — check GEMINI_MODEL/ASSISTANT_GEMINI_MODEL')),
    warnings.join("\n"),
  );
});
