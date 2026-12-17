import { randomUUID } from "node:crypto";
import { ANCIENT_HUMAN_ART, ANCIENT_HUMAN_SCRIPT, ANCIENT_HUMAN_SHOTS, isStickmanStyle, usesLockedCastReferences, usesRomanSetting, ROMAN_ART, ROMAN_SCRIPT, ROMAN_SETTING, ROMAN_SHOTS, STICKMAN_ART, STICKMAN_SCRIPT, STICKMAN_SHOTS } from "./stickmanPrompts.js";
import { sanitizeMoment } from "../validation/project.js";
import { geminiFailure, geminiModel } from "./gemini.js";

export const MIN_TARGET_SECONDS = 15;
export const MAX_TARGET_SECONDS = 600;
const WORDS_PER_SECOND = 2.5;
const STORYBOARD_BATCH = 8;
// Name reported when Groq and Gemini are unavailable and the built-in planner writes the plan.
export const LOCAL_PROVIDER = "Built-in";

const styles = {
  "stickman-animation": STICKMAN_ART,
  "ancient-rome": ROMAN_ART,
  "ancient-human": ANCIENT_HUMAN_ART,
  "dark-cartoon": "Dark adult-animation 2D cartoon. Thick uneven black outlines, flat cel shading with two or three tone shadow blocks, lanky characters with big round white eyes and simple faces, detailed painted backgrounds with strong perspective. Dark teal and navy palette with one warm accent light (moon, lamp or headlights) glowing softly. Moody abandoned or liminal location.",
};
const DARK_SCRIPT = "Write a grounded mystery or suspense story. Open with a small concrete detail that feels wrong and give the lead a reason to look closer. In a short video, build around one mystery. Any extra clue must help solve that same mystery. Finish by revealing who or what caused the opening clue and show the evidence that connects them. Avoid introducing unexplained thefts or other new mysteries in the last beat. For nonfiction, use the same tension and payoff without making up details.";
const DARK_SHOTS = "Draw the entire shot as a 2D graphic-novel panel, including its lighting. Use a small dark color palette and one motivated light source. Use simple outlined shadows and shapes for depth instead of photographic blur or textures. Show the clue clearly when the narration reveals it. Screens, notes and signs are blank or show simple non-text icons. Keep character appearance, room layout and important handheld props fixed in continuous scenes. Put the first handheld prop in that character's locked description and name it the same way later. A character who carries a flashlight keeps that same flashlight until the narrator explicitly changes it.";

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
  "Make the shot readable at a glance. Simplify the illustrated background of a close-up and give it a clear focal point. Keep the full body outside a prop insert.",
  "Use camera for the shot scale, viewpoint and subject placement. Specify a visible light source, shadows and dominant colors in the scene description, consistent with the shared palette.",
  "Write only visible details. Avoid generic quality adjectives and details unrelated to this beat.",
].join(" ");

const concreteShotDirection = "Make this a ready-to-render image description. Start with a specific subject doing something visible. Name a story-relevant object, say where it sits or how someone handles it, and give one or two details that put the scene in its actual location. Set the camera's size, angle and focal point. Use the previous or next beat to understand fragments. Give each beat a different visual focus. Skip abstract quality phrases and never reproduce a narration line, dialogue or captions in the artwork.";

const stickmanShotDirection = [
  "Write a 55–85 word scene description, with the visible action and focal subject in the first sentence.",
  STICKMAN_SHOTS,
].join(" ");

function shotDirectionFor(style) {
  const direction = isStickmanStyle(style) ? stickmanShotDirection : shotDirection;
  const preset = style === "ancient-human"
    ? ANCIENT_HUMAN_SHOTS + " Specify flat 2D black ink, round white faces, single-stroke arms and legs, and small black oval hands. For grips use tiny ink prongs. Stage the subject and key prop in distinct parts of the frame. Use muted stone, soil and foliage colors, pale blue in daylight and blue-grey after dark. Keep orange confined to small accents such as fire."
    : style === "ancient-rome" ? ROMAN_SHOTS : style === "dark-cartoon" ? DARK_SHOTS : "";
  return [concreteShotDirection, direction, preset].filter(Boolean).join(" ");
}

const momentDirection = [
  "moment is an optional on-screen motion-graphic card.",
  'Use kind "stat" for a striking number from the narration (value is the number such as "73%" or "1,200 years"; label is 2–6 words of context),',
  'Use "quote" for a short memorable line (value is the line; label is the speaker). Use "headline" only at a real chapter break in a long project, never over the opening shot.',
  'Use at most one moment in every four shots and set kind "none" otherwise. Never invent numbers or quotes that are not in the narration.',
].join(" ");

function imageDescription(scene) {
  const visual = scene.imagePrompt?.trim() || "";
  // Older local drafts embedded a quoted voiceover line in these two formats.
  return visual
    .replace(/^The [^:]+ acts out this moment from a story about [^:]*: "[^"]*"\.\s*/i, "")
    .replace(/\bThe moment shows: "[^"]*"\.\s*/gi, "")
    .trim() || "An illustrated action or object in a simple, recognizable setting";
}

export function needsImageDescription(scene) {
  const description = scene.imagePrompt?.trim();
  return !description || /^(?:Turn this story beat into one visible action|Illustrate the story subject visually|The [^:]+ acts out this moment from a story about)\b/i.test(description)
    || /\bThe moment shows: "|^An illustrated action or object in a simple, recognizable setting/i.test(description);
}

function generatedShotIssue(scene, camera, narration, style) {
  if (needsImageDescription({ imagePrompt: scene }) || scene.trim().length < 160) {
    return "Describe a specific visible subject, action, prop and setting, using at least 160 characters.";
  }
  if (!camera?.trim()) return "Specify camera framing, viewpoint and focal subject.";
  if (/\b(?:the focal subject is|the dominant colors are|show a single visible action|in a recognizable setting|purposeful pose|visually appealing)\b/i.test(scene)) {
    return "Remove prompt filler and repeated labels. Replace them with visible shapes, placement and a specific action or expression.";
  }
  if (style === "dark-cartoon" && /\b(?:carved with hieroglyphs|handwritten notes|readable (?:labels|text)|lettered signs)\b/i.test(scene)) {
    return "Keep surfaces free of written marks. Use blank paper, an unmarked wall, or simple non-text icons.";
  }
  const spokenLine = narration.trim().replace(/[.!?]+$/, "").toLowerCase();
  if (wordCount(spokenLine) >= 5 && scene.toLowerCase().includes('"' + spokenLine + '"')) {
    return "Show the visible action without quoting the narrator's words as part of the image.";
  }
  return "";
}

function visibleShotDescription(description, style) {
  const scene = description.trim();
  return style === "ancient-human" && !/\b2D\b/i.test(scene)
    ? "Flat 2D ink cartoon. " + scene
    : scene;
}

export function buildImagePrompt(scene, style, aspectRatio, limit = 2048, topic) {
  const visual = scene.visual || {};
  const format = aspectRatio === "16:9" ? "16:9 landscape" : "9:16 portrait";
  const notes = scene.imageInstructions?.trim();
  const objectDiagram = style === "ancient-human" && !visual.characters?.trim() &&
    (/\b(?:diagram|whiteboard)\b/i.test(visual.camera || "") ||
      visual.palette === "Pure white background, black ink icons and one flat accent color");
  const handInsert = isStickmanStyle(style) && /\b(?:close[- ]?up|insert)\b/i.test(visual.camera || "") &&
    /\bhands?\b/i.test(visual.camera || "");
  const required = [
    "Style: " + (objectDiagram
      ? "Object-only 2D educational diagram. Bold black ink contours, flat fills, pure white background, and one muted accent. Crop to the required objects and use at most one clear unlabeled arrow."
      : (styles[style] || styles["stickman-animation"])),
    "Format: " + format + ". Keep the focal subject readable and clear of the frame edges.",
    ...(usesRomanSetting(style, topic) ? [ROMAN_SETTING] : []),
    ...(handInsert ? ["Framing priority: Crop to the prop, two thin black stick arms and their small oval or two-prong ink grips. Keep the head and torso outside the frame."] : []),
    ...(style === "stickman-animation" && visual.characters
      ? ["Draw each named character exactly once. A visual metaphor may add a simple icon or prop, with no extra copy of the character."] : []),
    "No text, captions, lettering, numerals, speech bubbles, signs with writing, logos or watermarks. Ignore any writing in the reference.",
  ];
  const stickman = isStickmanStyle(style) || !styles[style];
  const palette = stickman
    ? (visual.palette || "Flat colors chosen for this scene, simple solid shapes for light and shadow")
    : (visual.palette || "Lighting and colors appropriate to the setting");
  const characters = visual.characters || "Include only characters described in the scene";
  const lockedCast = usesLockedCastReferences(style) && visual.characters;
  const parts = [
    ...(lockedCast
      ? [[style === "ancient-human" ? "Locked cast (keep hair and clothing colors within the stick anatomy above): " : "Locked cast (appearance and outfit take priority over scene details): ", characters, 22]]
      : []),
    ["Scene: ", imageDescription(scene), 44],
    ["Camera: ", visual.camera || "Eye-level shot with a clear focal point", 13],
    [stickman ? "Flat color palette: " : "Palette and lighting: ", palette, 11],
    ...(lockedCast || objectDiagram ? [] : [["Characters: ", characters, 17]]),
    ...(notes ? [["Additional scene instructions: ", notes, 15]] : []),
  ];
  const values = parts.map(([, value]) => {
    const clean = value.replace(/\s+/g, " ").trim();
    return style === "ancient-human"
      ? clean.replace(/\b(?:flat )?(?:burnt )?orange (sky|backdrop|background)\b/gi, "muted blue $1")
      : clean;
  });
  const remaining = Math.max(0, limit - required.join("\n").length -
    parts.reduce((size, [label]) => size + label.length + 1, 0));
  const lengths = parts.map(([, , share], index) => Math.min(values[index].length, Math.floor(remaining * share / 100)));
  const sceneAt = parts.findIndex(([label]) => label === "Scene: ");
  const otherLength = lengths.reduce((sum, size, index) => index === sceneAt ? sum : sum + size, 0);
  lengths[sceneAt] = Math.min(values[sceneAt].length, Math.max(0, remaining - otherLength));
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
  return [...required.slice(0, -1), ...lines, required.at(-1)].join("\n");
}

// ---------------------------------------------------------------------------
// Free LLM providers: Groq first, then Gemini (GEMINI_MODEL, default gemini-3.1-flash-lite). The built-in planner covers everything else.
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
    const model = geminiModel();
    providers.push({
      name: "Gemini",
      model,
      url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
      headers: { "x-goog-api-key": geminiKey },
      body: (prompt, schema) => ({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          maxOutputTokens: 8192,
          // Older Gemini 2.5 models think by default, which spends the free quota and can cut the JSON short.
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

function describeFailure(name, error, status, model) {
  if (status === 404 && model) return name + ": " + geminiFailure(404, model);
  if (status === 429) return name + ": free quota or rate limit reached (HTTP 429)";
  if (status === 503) return name + ": service busy (HTTP 503)";
  if (status) return name + ": HTTP " + status;
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return name + ": request timed out";
  if (error?.name === "TypeError") return name + ": connection failed";
  return name + ": invalid JSON response";
}

async function requestPlan(prompt, reportProvider, isValid, schema, draftIssue) {
  const errors = [];
  for (const provider of providerList()) {
    let status = 0;
    let feedback = "";
    let retriedBusy = false;
    for (let attempt = 0; attempt < (draftIssue ? 2 : 1); attempt++) {
      try {
        const send = () => fetch(provider.url, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...provider.headers },
          body: JSON.stringify(provider.body(feedback ? prompt + "\nRevise the draft. " + feedback : prompt, schema)),
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS()),
        });
        let response = await send();
        if ((response.status === 503 || response.status === 429) && !retriedBusy) {
          retriedBusy = true;
          await new Promise(resolve => setTimeout(resolve, response.status === 429 ? 8000 : 750));
          response = await send();
        }
        if (!response.ok) {
          status = response.status;
          throw new Error("HTTP " + status);
        }
        const result = provider.parse(await response.json());
        if (!isValid(result)) throw new Error("Invalid planner response");
        feedback = draftIssue?.(result) || "";
        if (feedback) {
          if (attempt === 1) errors.push(provider.name + ": " + feedback);
          continue;
        }
        reportProvider(provider.name);
        return result;
      } catch (error) {
        errors.push(describeFailure(provider.name, error, status, provider.model));
        break;
      }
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
  "ancient-human": "lead: round off-white head, short dark hair, thin black limbs and a tan shoulder wrap where the setting calls for it",
  "ancient-rome": "lead: when visible, keep the same round white head, cropped dark hair and plain cream tunic with an ochre belt; dress for the role described in the shot",
  "stickman-animation": "narrator: a stick figure with a round white head, two dot eyes, a small curved mouth, thin black stick limbs and a plain mustard-yellow t-shirt",
  "dark-cartoon": "lead: a young adult with short dark hair, a pale angular face, wide watchful eyes, an olive-green hooded jacket and dark jeans",
};
const LOCAL_PALETTE = {
  "ancient-human": "Muted stone grey, beige soil, moss green and pale blue sky; pure white for diagrams",
  "ancient-rome": "Flat sandstone, ochre, terracotta, cream and muted olive",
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
const wordCount = text => String(text).split(/\s+/).filter(Boolean).length;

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
  return {
    title: localTitle(line).slice(0, 80),
    imagePrompt: "",
    camera: LOCAL_SHOTS[index % LOCAL_SHOTS.length],
    palette: LOCAL_PALETTE[style] || LOCAL_PALETTE["stickman-animation"],
    characters: cast,
    moment: localMoment(line, index, subject),
  };
}

// ---------------------------------------------------------------------------
// Public planner API
// ---------------------------------------------------------------------------
export async function expandScenePrompt(scene, style = "stickman-animation", aspectRatio, topic) {
  let provider;
  try {
    const result = await requestPlan([
      "Rewrite this image description as a ready-to-draw shot. Keep useful story details. Replace vague staging, filler and duplicate directions. Return only JSON with scene and camera strings.",
      shotDirectionFor(style),
      topic ? "Project topic (context only): " + JSON.stringify(topic) : "",
      scene.narration
        ? "Use this narration only to understand the beat. Replace generic directions with a concrete image for this specific beat. Preserve any concrete visual details already specified. Omit all spoken wording from the scene description. Narration: " + JSON.stringify(scene.narration)
        : "",
      buildImagePrompt(needsImageDescription(scene)
        ? { ...scene, imagePrompt: "" } : scene, style, aspectRatio, 2048, topic),
    ].join("\n"), name => { provider = name; }, value =>
      typeof value?.scene === "string" && typeof value.camera === "string", {
        type: "object", required: ["scene", "camera"],
        properties: { scene: { type: "string" }, camera: { type: "string" } },
      }, value => generatedShotIssue(value.scene, value.camera, scene.narration || "", style));
    return { imagePrompt: visibleShotDescription(result.scene, style).slice(0, 1200), camera: result.camera.trim().slice(0, 600), provider };
  } catch (error) {
    if (!(error instanceof PlannerUnavailableError)) throw error;
    throw new Error("Could not write a detailed scene prompt. Try again or edit the description in the Image tab.");
  }
}

function cleanOpenings(recentOpenings) {
  return Array.isArray(recentOpenings) ? recentOpenings.filter(v => typeof v === "string").slice(0, 5).map(v => v.slice(0, 200)) : [];
}

export async function writeScript({ topic, style = "stickman-animation", targetSeconds = 60, recentOpenings, previousScript = "" }) {
  let provider;
  const wordTarget = Math.round(targetSeconds * WORDS_PER_SECOND);
  const minWords = Math.floor(wordTarget * 0.8);
  const maxWords = Math.ceil(wordTarget * 1.2);
  try {
    const result = await requestPlan([
      "Write a complete voiceover in natural spoken English. Cover the topic at the scope the title promises. A concrete opening example can introduce the subject, then move on to distinct moments that answer it. Finish with a declarative line that actually answers the title or resolves the story.",
      "Sound like a friend telling the story out loud. Use common daily-life words, contractions where they sound natural, and strong simple verbs like grab, carry, open and sell. Prefer 'people bought bread' over 'citizens procured provisions'. Give an unfamiliar name or term a short plain-English explanation in the same sentence.",
      "Most sentences should fit one spoken beat, roughly 8 to 12 words. Keep each action with its object and use longer sentences only when needed for clarity.",
      "Make the opening interesting through a surprising real detail, a useful contrast or something someone actually does. Keep attention by introducing new information in each beat. Choose actions and objects that fit the person's role and matter to what happens next. Show an object doing its actual job. Cut any line that could fit an unrelated topic.",
      "For advice topics, introduce one specific everyday task and return to that same task in the ending. End with a tiny step the listener can actually do for it. Describe what the person feels or does in plain language. Avoid unsupported claims about what the brain or nervous system is doing, and avoid abstract closers such as start small or trick your brain.",
      "Use a visual metaphor at most once. After it makes the point, advance the story with an actual action, clue or consequence.",
      style === "ancient-human" ? "Use short complete sentences of about 6 to 10 words, each built around one visible action. Keep the action and its object in the same sentence. Give a specific example, place or group instead of calling it a standard ancient day." : "",
      "Use natural sentences of varied length. The app splits the script into visual beats. Avoid stock hooks, unanswered questions, exaggerated stakes, forced suspense and unsupported factual claims. End on a specific takeaway or action that follows from the story. Avoid a slogan or a dramatic summary.",
      targetSeconds <= 30
        ? "Start directly, fit two or three concrete developments into the body, and reserve the final line for the payoff. For a topic covering an entire day, move through morning, daytime and evening in brief details."
        : "Develop a sequence of distinct moments with clear transitions. For a topic covering an entire day, give morning, daytime and evening meaningful coverage.",
      isStickmanStyle(style) ? STICKMAN_SCRIPT : "",
      style === "dark-cartoon" ? DARK_SCRIPT : "",
      style === "ancient-human" ? ANCIENT_HUMAN_SCRIPT : "",
      usesRomanSetting(style, topic) ? ROMAN_SCRIPT : "",
      "Return only a JSON object with a script string. No stage directions or headings.",
      "Length: about " + wordTarget + " words. Keep the finished script between " + minWords + " and " + maxWords + " words.",
      previousScript ? "Keep the title's scope and duration. Change the opening and replace weak or repetitive beats in the previous draft." : "",
      JSON.stringify({ topic, avoidRecentOpenings: cleanOpenings(recentOpenings), previousScript }),
    ].join("\n"), name => { provider = name; }, value => typeof value?.script === "string" && Boolean(value.script.trim()),
      { type: "object", properties: { script: { type: "string" } }, required: ["script"] }, ({ script }) => {
        const count = wordCount(script.trim());
        if (count < minWords || count > maxWords) return `The draft had ${count} words. Write a complete script of ${minWords}–${maxWords} words.`;
        if (/\b(?:let['’]s talk about|in today['’]s video|dive into|here['’]s the crazy part|you won['’]t believe|procure|utilize|commence)\b/i.test(script)) {
          return "Replace stock hook phrases with a concrete action or fact from this topic.";
        }
        if (/\b(?:perceived chaos|nervous system (?:is )?bracing)\b/i.test(script)) {
          return "Replace the unsupported explanation with a simple, recognizable feeling or action tied to this task.";
        }
        if (style === "dark-cartoon") {
          const lines = script.trim().match(/[^.!?]+[.!?]*/g) || [];
          const newMystery = lines.at(-1)?.match(/\bmissing\s+([a-z][a-z-]*)\b/i)?.[1]?.toLowerCase();
          if (newMystery && !lines.slice(0, -1).join(" ").toLowerCase().split(/[^a-z-]+/).includes(newMystery)) {
            return "The ending introduces a new missing item. Resolve the opening mystery with evidence instead of adding an unexplained object.";
          }
        }
        return /\?["'”’)\]]*$/.test(script.trim()) ? "The draft ended with a question. End by answering the title or resolving the story." : "";
      });
    return { script: result.script.trim(), provider };
  } catch (error) {
    if (!(error instanceof PlannerUnavailableError)) throw error;
    throw new Error("Could not write a complete script. Try again or paste your own script.");
  }
}

function storyboardSchema(size, style) {
  return {
    type: "object", required: ["palette", "characters", "scenes"],
    properties: {
      palette: { type: "string" },
      characters: { type: "object", additionalProperties: { type: "string" } },
      scenes: { type: "array", minItems: size, maxItems: size, items: {
        type: "object", required: ["title", "scene", "camera", "characterIds", "mustShow", ...(style === "ancient-human" ? ["edit"] : [])],
        properties: {
          title: { type: "string" },
          scene: { type: "string", description: isStickmanStyle(style)
            ? "A 55–85 word flat 2D shot description with one visible action, a focal subject, story props, setting cues and the dominant flat colors."
            : "A 55–85 word drawable shot description with subject, visible action, setting, props and materials, foreground and background, and lighting." },
          camera: { type: "string" },
          mustShow: { type: "string", description: "One short visible action and its key prop taken from this narration beat." },
          characterIds: { type: "array", items: { type: "string" } },
          ...(style === "ancient-human" ? { edit: { type: "string", enum: ["diagram", "hold", "zoom-in"] } } : {}),
          moment: { type: "object", properties: {
            kind: { type: "string", enum: ["none", "headline", "stat", "quote"] }, label: { type: "string" }, value: { type: "string" },
          } },
        },
      } },
    },
  };
}

export async function planScenesFromTopic({ topic, script, style = "stickman-animation", aspectRatio, recentOpenings, targetSeconds = 60, onProgress = () => {} }) {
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
  const beats = splitScript(narration, { min: 1, max: 18 });
  if (!beats.length || beats.length > 400) throw new Error("This script needs too many shots. Shorten it and try again.");
  const batches = Array.from({ length: Math.ceil(beats.length / STORYBOARD_BATCH) }, (_, i) =>
    beats.slice(i * STORYBOARD_BATCH, i * STORYBOARD_BATCH + STORYBOARD_BATCH));
  onProgress({ step: "storyboard", done: 0, total: beats.length });
  const scenes = [];
  // Locked cast: character descriptions from the first batch are reused word for word in every shot.
  const profiles = new Map();
  let palette = "";
  let useLocal = false;
  let batchFailures = 0;
  for (const batch of batches) {
    let result = null;
    if (!useLocal) {
      const data = { topic, beats: batch, avoidRecentOpenings: openings };
      if (scenes.length) Object.assign(data, { palette, characters: Object.fromEntries(profiles), previousScene: scenes.at(-1)?.title });
      if (scenes.length) {
        const previous = scenes.at(-1);
        data.previousBeat = previous.narration;
        data.previousShot = previous.imagePrompt;
      }
      try {
        result = await requestPlan([
          "You are the Clipora storyboard director. Return a valid JSON object only.",
          "Visual style: " + (styles[style] || styles["stickman-animation"]),
          shotDirectionFor(style),
          "For each shot, write a short mustShow entry with the exact visible action and key prop from that beat. Put the same action and prop in the first sentence of the scene. Nearby beats provide context only. Skip decorative props that compete with the story object. Titles and camera framing must show the same action.",
          usesRomanSetting(style, topic) ? ROMAN_SETTING + " Specify a distinct Roman setting cue in the description of each shot, including transition shots. Keep the same era across batches unless the script explicitly moves through time." : "",
          "Frame each composition for " + ratio + ". Art must contain no captions, lettering, logos or watermarks.",
          `Return exactly ${batch.length} shot objects, one per numbered narration beat in the same order. Each beat lasts about ${style === "ancient-human" ? "2 to 3" : "3 to 4"} seconds, so show one clear idea per shot. Vary shot size and focal subject. The app already has the narration, so omit it from the storyboard.`,
          scenes.length ? "Keep this video palette exactly when one is provided. Reuse existing character IDs and their locked descriptions word for word." :
            "Choose a palette based on the story. Lock the cast: describe each recurring character once with a fixed face, hair, outfit and colors, and reuse it in every shot.",
          momentDirection,
          style === "ancient-human" ? 'Each shot also needs an "edit" field. For a whiteboard or icon diagram use "diagram", no character IDs, and no moment card so the illustration stays clear.' : "",
          'Format: {"palette":"...","characters":{"character-id":"appearance"},"scenes":[{"title":"...","scene":"visible action, setting and relevant props","camera":"shot size, angle and placement","characterIds":["character-id"],"moment":{"kind":"none","label":"","value":""}}]}',
          "Data follows: " + JSON.stringify(data),
        ].join("\n"), reportProvider, plan => Array.isArray(plan?.scenes) && plan.scenes.length === batch.length &&
          plan.scenes.every(item => typeof item?.scene === "string" && typeof item.camera === "string"), storyboardSchema(batch.length, style), plan => {
          const seen = new Set(scenes.map(scene => scene.imagePrompt.trim().toLowerCase()));
          let previousDescription = scenes.at(-1)?.imagePrompt || "";
          for (const [index, shot] of plan.scenes.entries()) {
            const issue = generatedShotIssue(shot.scene, shot.camera, batch[index], style);
            if (issue) return `Shot ${index + 1}: ${issue}`;
            const description = shot.scene.trim().toLowerCase();
            if (seen.has(description)) return `Shot ${index + 1} repeats an earlier description. Give this beat its own subject, action or framing.`;
            if (style === "dark-cartoon" && /\bflashlight\b/i.test(previousDescription)
              && /\b(?:hold\w*|carr\w*|grip\w*|rais\w*)\s+(?:\w+\s+){0,4}lantern\b/i.test(description)
              && !/\blantern\b/i.test(batch[index])) {
              return `Shot ${index + 1} swaps the flashlight for a lantern despite no change in the narration. Keep the same flashlight.`;
            }
            seen.add(description);
            previousDescription = description;
          }
          return "";
        });
      } catch (error) {
        if (!(error instanceof PlannerUnavailableError)) throw error;
        logFallback("Storyboard", error);
        if (++batchFailures >= 2) useLocal = true;
      }
      if (result) batchFailures = 0;
    }

    if (result) {
      if (!palette && typeof result.palette === "string") palette = result.palette.trim();
      for (const [id, description] of Object.entries(result.characters || {})) {
        if (!profiles.has(id) && typeof description === "string") profiles.set(id, description);
      }
    }
    for (const [index, line] of batch.entries()) {
      const item = result?.scenes[index];
      const isDiagram = style === "ancient-human" && item?.edit === "diagram";
      let shot;
      if (item) {
        const characters = (!isDiagram && Array.isArray(item.characterIds) ? item.characterIds : [])
          .filter(id => profiles.has(id)).map(id => id + ": " + profiles.get(id)).join("; ");
        shot = {
          title: String(item.title || "Scene " + (scenes.length + 1)),
          imagePrompt: visibleShotDescription(
            typeof item.mustShow === "string" && item.mustShow.trim()
              ? "Must show: " + item.mustShow.trim().slice(0, 180) + "\n" + item.scene
              : item.scene,
            style,
          ),
          camera: typeof item.camera === "string" ? item.camera : "",
          palette: isDiagram ? "Pure white background, black ink icons and one flat accent color" : palette,
          characters,
          moment: style === "ancient-human" ? undefined : item.moment,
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
        bgMotion: style === "ancient-human" ? (item?.edit === "zoom-in" ? "zoom-in" : "hold") : "push",
        moment: sanitizeMoment(style === "ancient-human" || (scenes.length === 0 && shot.moment?.kind === "headline" && item) ? undefined : shot.moment),
        character: { x: 50, y: 79, scale: 100, action: "idle", expression: "neutral", walkToX: 72 },
      });
    }
    onProgress({ step: "storyboard", done: scenes.length, total: beats.length });
  }
  return { provider: [...providerNames].join(" / "), scenes: style === "ancient-human" ? scenes : assembleMotion(scenes) };
}
