import { randomUUID } from "node:crypto";
import { STICKMAN_ART, STICKMAN_SCRIPT, STICKMAN_SHOTS } from "./stickmanPrompts.js";
import { sanitizeMoment } from "../validation/project.js";

export const MIN_TARGET_SECONDS = 15;
export const MAX_TARGET_SECONDS = 600;
const WORDS_PER_SECOND = 2.5;
const STORYBOARD_BATCH = 8;
// Name reported when Groq and Gemini are unavailable and the built-in planner writes the plan.
export const LOCAL_PROVIDER = "Built-in";

const styles = {
  "stickman-animation": STICKMAN_ART,
  "dark-cartoon": "Detailed 2D graphic novel illustration, expressive faces, bold outlines and directional lighting.",
};

// ---------------------------------------------------------------------------
// Beats: fast animatic pacing, about 3–4 seconds (8–13 spoken words) per shot.
// ---------------------------------------------------------------------------
export function beatLimits() {
  return { min: 8, max: 13 };
}

const SENTENCE_END = /[.!?…]["')\]’”]*$/;
const CLAUSE_END = /[,;:]["')\]’”]*$|^[—–]$/;

// Splits one long sentence into near-equal chunks, preferring commas and semicolons as cut points.
function splitLongSentence(words, max) {
  const count = Math.ceil(words.length / max);
  const cuts = [0];
  for (let part = 1; part < count; part++) {
    const ideal = Math.round((words.length * part) / count);
    let cut = Math.min(ideal, cuts.at(-1) + max);
    for (const offset of [0, -1, 1, -2, 2]) {
      const index = ideal + offset;
      const size = index - cuts.at(-1);
      const rest = words.length - index;
      if (size >= 3 && size <= max && rest >= 3 && rest <= max * (count - part) && CLAUSE_END.test(words[index - 1])) {
        cut = index;
        break;
      }
    }
    cuts.push(cut);
  }
  cuts.push(words.length);
  return cuts.slice(1).map((end, index) => words.slice(cuts[index], end));
}

export function splitScript(script, { min, max } = beatLimits()) {
  const words = String(script || "").trim().split(/\s+/).filter(Boolean);
  const sentences = [];
  let current = [];
  for (const word of words) {
    current.push(word);
    if (SENTENCE_END.test(word)) {
      sentences.push(current);
      current = [];
    }
  }
  if (current.length) sentences.push(current);

  const beats = [];
  let beat = [];
  const flush = ({ final = false } = {}) => {
    if (!beat.length) return;
    // A short fragment ("Yes. No way.") joins the previous shot when it fits, so it does not
    // become a one-second flash. A short final line stays on its own as the punchline.
    const previous = beats.at(-1);
    if (!final && beat.length < min && previous && previous.split(" ").length + beat.length <= max) {
      beats[beats.length - 1] = previous + " " + beat.join(" ");
    } else {
      beats.push(beat.join(" "));
    }
    beat = [];
  };
  for (const sentence of sentences) {
    if (sentence.length > max) {
      let long = sentence;
      const previous = beats.at(-1);
      const fitsBack = previous && previous.split(" ").length + beat.length <= max;
      // A short fragment that cannot join the previous shot leads into the long sentence instead.
      if (beat.length && beat.length < min && !fitsBack) {
        long = [...beat, ...sentence];
        beat = [];
      } else {
        flush();
      }
      for (const chunk of splitLongSentence(long, max)) beats.push(chunk.join(" "));
      continue;
    }
    if (beat.length + sentence.length > max) flush();
    beat.push(...sentence);
    if (beat.length >= min) flush();
  }
  flush({ final: true });
  return beats;
}

// EmberTube-style "assemble": alternate push and pull so consecutive shots never move the same way.
export function assembleMotion(scenes) {
  return scenes.map((scene, index) => ({ ...scene, bgMotion: index % 2 === 0 ? "push" : "pull" }));
}

// ---------------------------------------------------------------------------
// Image prompts
// ---------------------------------------------------------------------------
const shotDirection = [
  "Write 55–85 useful words for each scene description (at least 160 characters).",
  "Describe a single drawable moment, not a synopsis. State the main subject, visible action or pose, the location and era if relevant, distinguishing props and their materials, and what sits in the foreground and background.",
  "Make the shot readable at a glance. A close-up should have a relevant blurred background and a clear focal point. Do not invent a full-body character in a prop insert.",
  "Use camera for the shot scale, viewpoint and subject placement. Specify a visible light source, shadows and dominant colors in the scene description, consistent with the shared palette.",
  "Write only visible details. Avoid generic quality adjectives and details unrelated to this beat.",
].join(" ");

const momentDirection = [
  "moment is an optional on-screen motion-graphic card.",
  'Use kind "stat" for a striking number from the narration (value is the number such as "73%" or "1,200 years"; label is 2–6 words of context),',
  '"headline" for the opening hook or a chapter title (value up to 6 words), or "quote" for a short memorable line (value is the line; label is the speaker).',
  'Use at most one moment in every four shots and set kind "none" otherwise. Never invent numbers or quotes that are not in the narration.',
].join(" ");

export function buildImagePrompt(scene, style, aspectRatio, limit = 2048) {
  const visual = scene.visual || {};
  const format = aspectRatio === "16:9" ? "16:9 landscape" : "9:16 portrait";
  const notes = scene.imageInstructions?.trim();
  const required = [
    "Style: " + (styles[style] || styles["stickman-animation"]),
    "Format: " + format + ". Keep the focal subject readable and clear of the frame edges.",
    "No text, captions, lettering, logos or watermarks.",
  ];
  const parts = [
    ["Scene: ", scene.imagePrompt || scene.narration || scene.title || "A clear story illustration", 44],
    ["Camera: ", visual.camera || "Eye-level shot with a clear focal point", 13],
    ["Palette and lighting: ", visual.palette || "Lighting and colors appropriate to the setting", 11],
    ["Characters: ", visual.characters || "Include only characters in this scene", 17],
    ...(notes ? [["Additional scene instructions: ", notes, 15]] : []),
  ];
  const values = parts.map(([, value]) => value.replace(/\s+/g, " ").trim());
  const remaining = Math.max(0, limit - required.join("\n").length -
    parts.reduce((size, [label]) => size + label.length + 1, 0));
  const lengths = parts.map(([, , share], index) => Math.min(values[index].length, Math.floor(remaining * share / 100)));
  let spare = remaining - lengths.reduce((sum, size) => sum + size, 0);
  for (let index = 0; index < parts.length && spare > 0; index++) {
    const extra = Math.min(spare, values[index].length - lengths[index]);
    lengths[index] += extra;
    spare -= extra;
  }
  const lines = parts.map(([label], index) => {
    const value = values[index];
    const prefix = value.slice(0, lengths[index]);
    const end = prefix.lastIndexOf(" ");
    return label + (prefix.length < value.length && end > prefix.length / 2 ? prefix.slice(0, end) : prefix);
  });
  return [...required.slice(0, 2), ...lines, required[2]].join("\n");
}

// ---------------------------------------------------------------------------
// Free LLM providers: Groq first, then Gemini 2.5 Flash. The built-in planner covers everything else.
// ---------------------------------------------------------------------------
const PROVIDER_TIMEOUT_MS = () => Number(process.env.PLANNER_TIMEOUT_MS) || 45000;

function providerList() {
  const providers = [];
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (groqKey) {
    providers.push({
      name: "Groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      headers: { Authorization: "Bearer " + groqKey },
      body: prompt => ({
        model: process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile",
        messages: [
          { role: "system", content: "You are a careful storyboard and script writer. Reply with one valid JSON object only." },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.7,
        max_completion_tokens: 8192,
      }),
      parse: data => JSON.parse(data.choices?.[0]?.message?.content || ""),
    });
  }
  if (geminiKey) {
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    providers.push({
      name: "Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
      headers: { "x-goog-api-key": geminiKey },
      body: (prompt, schema) => ({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          maxOutputTokens: 8192,
          // Gemini 2.5 thinks by default, which spends the free quota and can cut the JSON short.
          ...(model.includes("2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      }),
      parse: data => JSON.parse(
        data.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text || "").join("") || ""
      ),
    });
  }
  return providers;
}

export function plannerProviders() {
  return providerList().map(provider => provider.name);
}

export class PlannerUnavailableError extends Error {
  constructor(errors) {
    super("AI planning is unavailable. " + (errors.length ? errors.join(". ") : "No provider is configured") + ".");
    this.errors = errors;
  }
}

function describeFailure(name, error, status) {
  if (status === 429) return name + ": free quota or rate limit reached (HTTP 429)";
  if (status === 503) return name + ": service busy (HTTP 503)";
  if (status) return name + ": HTTP " + status;
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return name + ": request timed out";
  if (error?.name === "TypeError") return name + ": connection failed";
  return name + ": invalid JSON response";
}

async function requestPlan(prompt, reportProvider, isValid, schema) {
  const errors = [];
  for (const provider of providerList()) {
    let status = 0;
    try {
      const response = await fetch(provider.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...provider.headers },
        body: JSON.stringify(provider.body(prompt, schema)),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS()),
      });
      if (!response.ok) {
        status = response.status;
        throw new Error("HTTP " + status);
      }
      const result = provider.parse(await response.json());
      if (!isValid(result)) throw new Error("Invalid planner response");
      reportProvider(provider.name);
      return result;
    } catch (error) {
      errors.push(describeFailure(provider.name, error, status));
    }
  }
  throw new PlannerUnavailableError(errors);
}

function logFallback(task, error) {
  console.warn(`[planner] ${task}: using the built-in planner. ${error.message}`);
}

// ---------------------------------------------------------------------------
// Built-in planner: deterministic, no network, never fails. Used when Groq and Gemini are
// missing, rate limited (429), busy (503), slow or return invalid JSON.
// ---------------------------------------------------------------------------
const LOCAL_CAST = {
  "stickman-animation": "narrator: a stick figure with a round white head, two dot eyes, a small curved mouth, thin black stick limbs and a plain mustard-yellow t-shirt",
  "dark-cartoon": "lead: a young adult with short dark hair, a pale angular face, wide watchful eyes, an olive-green hooded jacket and dark jeans",
};
const LOCAL_PALETTE = {
  "stickman-animation": "Warm cream paper background, mustard yellow, brick red and teal accents, flat fills with thick black outlines",
  "dark-cartoon": "Deep navy and ink black with one warm amber light source, desaturated greens, strong cast shadows",
};
const LOCAL_SHOTS = [
  "Wide establishing shot at eye level, subject small in the lower third with open space around them",
  "Medium side-profile shot, subject centered, clear silhouette against a simple background",
  "Close-up insert on the key prop from the line, subject partly visible at the frame edge",
  "Over-the-shoulder medium shot looking toward the main object of the line",
  "Top-down view of the scene showing the layout of props on the ground or table",
  "Low-angle medium shot, subject slightly left of center with the setting rising behind them",
];

const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);
// "Why Romans brushed with bone?" -> "why Romans brushed with bone", so it reads inside a sentence.
const cleanTopic = topic => {
  const text = String(topic || "").replace(/\s+/g, " ").trim().replace(/[.?!]+$/, "");
  if (!text) return "this story";
  return /^(why|how|what|when|where|who|the|a|an|one|my|our)\b/i.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
};
const hashText = text => [...String(text)].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 7);
const wordCount = text => String(text).split(/\s+/).filter(Boolean).length;

export function buildLocalScript({ topic, targetSeconds = 60 }) {
  const subject = cleanTopic(topic);
  const target = Math.max(30, Math.round(targetSeconds * WORDS_PER_SECOND));
  const hooks = [
    `Here is something most people never stop to ask about ${subject}.`,
    `Let's talk about ${subject}, because the real story starts somewhere smaller than you think.`,
    `Everyone thinks they already understand ${subject}, but almost nobody knows how it really started.`,
  ];
  const context = [
    "To understand it, we have to start much smaller than you think.",
    `Every big story about ${subject} begins with one ordinary moment.`,
    "At first, nothing about that moment looks unusual at all.",
  ];
  const build = [
    "Then one small detail changes, and everything around it starts to shift.",
    "People notice, but they explain it away with the easiest answer they can find.",
    "The same pattern repeats, a little louder every single time.",
    "Look closer, and the separate pieces finally start to connect.",
    "Each step makes sense on its own, which is exactly why it is so easy to miss.",
    "Somewhere in the middle, the stakes quietly get much higher.",
    "And the people involved are making choices with only half of the picture.",
    `That is the point where ${subject} stops being simple.`,
  ];
  const turn = [
    "Here is the part that changes how you see the whole thing.",
    "It was never about one big moment. It was about many small ones adding up.",
  ];
  const payoff = [
    `So the next time you think about ${subject}, remember that quiet first moment.`,
    "Because that is where the real story was hiding all along.",
  ];
  const opening = [hooks[hashText(subject) % hooks.length]];
  const closing = [...turn, ...payoff];
  const middle = [];
  const words = () => wordCount([...opening, ...middle, ...closing].join(" "));
  const pool = [...context, ...build];
  for (let i = 0; words() < target && i < 400; i++) {
    middle.push(i < context.length ? context[i] : build[(i - context.length) % build.length]);
  }
  // Very short videos: keep the hook and the payoff only.
  const lines = target < 50 ? [...opening, turn[1], payoff[0]] : [...opening, ...middle, ...closing];
  return lines.join(" ").replace(/\s+/g, " ").trim() || pool[0];
}

function localTitle(line) {
  const words = line.replace(/[^\p{L}\p{N}'’\s-]/gu, "").split(/\s+/).filter(Boolean).slice(0, 5);
  return capitalize(words.join(" ").toLowerCase()) || "Scene";
}

const STAT_PATTERN = /(\$\s?\d[\d,.]*\s?(?:million|billion|thousand|k)?|\d[\d,.]*\s?(?:%|percent\b)|\b\d[\d,.]*\s(?:million|billion|thousand|hundred|years?|days?|hours?|minutes?|people|times|miles|kilometers|km|meters|feet|tons|dollars|pounds)\b|\b\d+\s?(?:BC|BCE|AD|CE)\b|\b(?:1[0-9]|20)\d{2}\b)/i;

function localMoment(line, index, subject) {
  if (index === 0) return { kind: "headline", value: capitalize(subject.split(/\s+/).slice(0, 6).join(" ")).slice(0, 60), label: "" };
  const stat = line.match(STAT_PATTERN);
  if (stat) {
    const label = line.replace(stat[0], "").replace(/[^\p{L}\p{N}'’\s]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 5).join(" ");
    return { kind: "stat", value: stat[0].trim().slice(0, 24), label: capitalize(label.toLowerCase()).slice(0, 80) };
  }
  return { kind: "none", label: "", value: "" };
}

export function buildLocalScene({ line, index, topic, style }) {
  const subject = cleanTopic(topic);
  const cast = LOCAL_CAST[style] || LOCAL_CAST["stickman-animation"];
  const castName = cast.split(":")[0];
  const quoted = line.replace(/["“”]/g, "'");
  return {
    title: localTitle(line).slice(0, 80),
    imagePrompt: (`The ${castName} acts out this moment from a story about ${subject}: "${quoted}". ` +
      "Show the main subject and one or two clear props named in the line, in a simple setting that fits the story. " +
      `Foreground: the ${castName} mid-gesture, reacting to the moment. Background: a plain environment with a few drawn details. ` +
      "One soft light source from the side with flat, readable shadows.").slice(0, 1200),
    camera: LOCAL_SHOTS[index % LOCAL_SHOTS.length],
    palette: LOCAL_PALETTE[style] || LOCAL_PALETTE["stickman-animation"],
    characters: cast,
    moment: localMoment(line, index, subject),
  };
}

function expandLocally(scene) {
  const base = (scene.imagePrompt || scene.narration || scene.title || "A clear story illustration").trim();
  const extra = [
    scene.narration && !base.includes(scene.narration.trim()) ? `The moment shows: "${scene.narration.trim()}".` : "",
    "Place the main subject on a clear focal point with one or two readable props in the foreground.",
    "Keep the background simple with a few details that set the location, lit by one visible light source with soft shadows.",
  ].filter(Boolean).join(" ");
  return {
    imagePrompt: (base + " " + extra).replace(/\s+/g, " ").trim().slice(0, 1200),
    camera: (scene.visual?.camera || LOCAL_SHOTS[0]).slice(0, 600),
    provider: LOCAL_PROVIDER,
  };
}

// ---------------------------------------------------------------------------
// Public planner API
// ---------------------------------------------------------------------------
export async function expandScenePrompt(scene, style, aspectRatio) {
  let provider;
  try {
    const result = await requestPlan([
      "Expand this image description for a Clipora shot. Keep the original subject and story facts. Return only JSON with scene and camera strings.",
      shotDirection,
      style === "stickman-animation" ? STICKMAN_SHOTS : "",
      buildImagePrompt(scene, style, aspectRatio),
    ].join("\n"), name => { provider = name; }, value =>
      typeof value?.scene === "string" && value.scene.trim().length >= 160 &&
      typeof value.camera === "string" && Boolean(value.camera.trim()), {
        type: "object", required: ["scene", "camera"],
        properties: { scene: { type: "string" }, camera: { type: "string" } },
      });
    return { imagePrompt: result.scene.trim().slice(0, 1200), camera: result.camera.trim().slice(0, 600), provider };
  } catch (error) {
    if (!(error instanceof PlannerUnavailableError)) throw error;
    logFallback("Expand description", error);
    return expandLocally(scene);
  }
}

function cleanOpenings(recentOpenings) {
  return Array.isArray(recentOpenings) ? recentOpenings.filter(v => typeof v === "string").slice(0, 5).map(v => v.slice(0, 200)) : [];
}

export async function writeScript({ topic, style = "stickman-animation", targetSeconds = 60, recentOpenings, previousScript = "" }) {
  let provider;
  const wordTarget = Math.round(targetSeconds * WORDS_PER_SECOND);
  try {
    const result = await requestPlan([
      "Write a voiceover script in natural spoken English. Open on a specific detail, build momentum with concrete moments, and end with a payoff. Avoid stock hooks, generic filler, and unsupported factual claims.",
      "Pace it like a fast animatic: short spoken lines of 8 to 13 words, each one a new picture.",
      style === "stickman-animation" ? STICKMAN_SCRIPT : "",
      "Return only a JSON object with a script string. No stage directions or headings.",
      "Length: about " + wordTarget + " words.",
      previousScript ? "Rewrite from a different opening angle and use a different story structure than the previous draft." : "",
      JSON.stringify({ topic, avoidRecentOpenings: cleanOpenings(recentOpenings), previousScript }),
    ].join("\n"), name => { provider = name; }, value => typeof value?.script === "string" && Boolean(value.script.trim()),
      { type: "object", properties: { script: { type: "string" } }, required: ["script"] });
    return { script: result.script.trim(), provider };
  } catch (error) {
    if (!(error instanceof PlannerUnavailableError)) throw error;
    logFallback("Script", error);
    return { script: buildLocalScript({ topic, targetSeconds }), provider: LOCAL_PROVIDER, fallbackReason: error.errors.join(". ") };
  }
}

function storyboardSchema(size) {
  return {
    type: "object", required: ["palette", "characters", "scenes"],
    properties: {
      palette: { type: "string" },
      characters: { type: "object", additionalProperties: { type: "string" } },
      scenes: { type: "array", minItems: size, maxItems: size, items: {
        type: "object", required: ["title", "scene", "camera", "characterIds"],
        properties: {
          title: { type: "string" },
          scene: { type: "string", description: "A 55–85 word drawable shot description with subject, visible action, setting, props and materials, foreground and background, and lighting." },
          camera: { type: "string" },
          characterIds: { type: "array", items: { type: "string" } },
          moment: { type: "object", properties: {
            kind: { type: "string", enum: ["none", "headline", "stat", "quote"] }, label: { type: "string" }, value: { type: "string" },
          } },
        },
      } },
    },
  };
}

export async function planScenesFromTopic({ topic, script, style, aspectRatio, recentOpenings, targetSeconds = 60, onProgress = () => {} }) {
  const providerNames = new Set();
  const reportProvider = name => providerNames.add(name);
  const ratio = aspectRatio === "16:9" ? "16:9" : "9:16";
  const openings = cleanOpenings(recentOpenings);
  let narration = script;
  if (!narration) {
    onProgress({ step: "script" });
    const draft = await writeScript({ topic, style, targetSeconds, recentOpenings });
    narration = draft.script;
    reportProvider(draft.provider);
  }
  const beats = splitScript(narration);
  if (!beats.length || beats.length > 400) throw new Error("This script needs too many shots. Shorten it and try again.");
  const batches = Array.from({ length: Math.ceil(beats.length / STORYBOARD_BATCH) }, (_, i) =>
    beats.slice(i * STORYBOARD_BATCH, i * STORYBOARD_BATCH + STORYBOARD_BATCH));
  onProgress({ step: "storyboard", done: 0, total: beats.length });
  const scenes = [];
  // Locked cast: character descriptions from the first batch are reused word for word in every shot.
  const profiles = new Map();
  let palette = "";
  let useLocal = false;
  for (const batch of batches) {
    let result = null;
    if (!useLocal) {
      const data = { topic, beats: batch, avoidRecentOpenings: openings };
      if (palette) Object.assign(data, { palette, characters: Object.fromEntries(profiles), previousScene: scenes.at(-1)?.title });
      try {
        result = await requestPlan([
          "You are the Clipora storyboard director. Return a valid JSON object only.",
          "Visual style: " + (styles[style] || styles["stickman-animation"]),
          shotDirection,
          style === "stickman-animation" ? STICKMAN_SHOTS : "",
          "Frame each composition for " + ratio + ". Art must contain no captions, lettering, logos or watermarks.",
          `Return exactly ${batch.length} shot objects, one per numbered narration beat in the same order. Each beat lasts about 3 to 4 seconds, so show one clear idea per shot. Vary shot size and focal subject. The app already has the narration, so omit it from the storyboard.`,
          palette ? "Keep this video palette exactly. Reuse existing character IDs and their locked descriptions word for word." :
            "Choose a palette based on the story. Lock the cast: describe each recurring character once with a fixed face, hair, outfit and colors, and reuse it in every shot.",
          momentDirection,
          'Format: {"palette":"...","characters":{"character-id":"appearance"},"scenes":[{"title":"...","scene":"visible action, setting and relevant props","camera":"shot size, angle and placement","characterIds":["character-id"],"moment":{"kind":"none","label":"","value":""}}]}',
          "Data follows: " + JSON.stringify(data),
        ].join("\n"), reportProvider, plan => Array.isArray(plan?.scenes) && plan.scenes.length === batch.length &&
          plan.scenes.every(item => typeof item?.scene === "string" && item.scene.trim().length >= 160), storyboardSchema(batch.length));
      } catch (error) {
        if (!(error instanceof PlannerUnavailableError)) throw error;
        // Stop calling providers that are down or out of quota; finish the storyboard locally.
        logFallback("Storyboard", error);
        useLocal = true;
      }
    }

    if (result) {
      if (!palette && typeof result.palette === "string") palette = result.palette.trim();
      for (const [id, description] of Object.entries(result.characters || {})) {
        if (!profiles.has(id) && typeof description === "string") profiles.set(id, description);
      }
    }
    for (const [index, line] of batch.entries()) {
      const item = result?.scenes[index];
      let shot;
      if (item) {
        const characters = (Array.isArray(item.characterIds) ? item.characterIds : [])
          .filter(id => profiles.has(id)).map(id => id + ": " + profiles.get(id)).join("; ");
        shot = {
          title: String(item.title || "Scene " + (scenes.length + 1)),
          imagePrompt: item.scene.trim(),
          camera: typeof item.camera === "string" ? item.camera : "",
          palette,
          characters,
          moment: item.moment,
        };
      } else {
        reportProvider(LOCAL_PROVIDER);
        shot = buildLocalScene({ line, index: scenes.length, topic, style });
        if (!palette) palette = shot.palette;
        shot.palette = palette;
        if (profiles.size) shot.characters = [...profiles].map(([id, text]) => id + ": " + text).join("; ");
      }
      scenes.push({
        id: randomUUID(),
        title: shot.title.slice(0, 80),
        narration: line,
        caption: "",
        duration: Math.min(4, Math.max(1, Number((wordCount(line) / WORDS_PER_SECOND).toFixed(2)))),
        imagePrompt: shot.imagePrompt.slice(0, 1200),
        visual: { camera: shot.camera, palette: shot.palette, characters: shot.characters },
        imageUrl: "",
        audioUrl: "",
        bgPreset: style === "dark-cartoon" ? "city" : "paper",
        bgMotion: "push",
        moment: sanitizeMoment(shot.moment),
        character: { x: 50, y: 79, scale: 100, action: "idle", expression: "neutral", walkToX: 72 },
      });
    }
    onProgress({ step: "storyboard", done: scenes.length, total: beats.length });
  }
  return { provider: [...providerNames].join(" / "), scenes: assembleMotion(scenes) };
}
