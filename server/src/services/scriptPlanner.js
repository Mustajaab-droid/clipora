import crypto from "node:crypto";

const STYLES = {
  "stickman-animation": "Hand-drawn 2D stick figures with round white faces, expressive dot eyes, thin black limbs, clear silhouettes and flat fills. Use settings and props from the narration. A simple whiteboard illustration is appropriate for an abstract beat.",
  "dark-cartoon": "Detailed 2D graphic novel illustration with expressive faces, bold ink contours, directional light and strong shadows. Use daylight or nighttime as the story requires. Keep characters readable even in dark scenes.",
};

// Providers are tried in order (Groq, then Qwen, then Gemini). Each gets this long before
// the next one is tried, so a dead provider cannot hold a request for minutes.
const PROVIDER_TIMEOUT_MS = Number(process.env.PLANNER_TIMEOUT_MS) || 45000;

// Natural narration pace used to turn a target duration into a word count.
export const WORDS_PER_SECOND = 2.5;
export const MIN_TARGET_SECONDS = 15;
export const MAX_TARGET_SECONDS = 600;
// Longer videos get longer scenes, so a 10-minute video has about 50 images instead of 100.
const LONG_FORM_SECONDS = 180;
const STORYBOARD_BATCH = 12;

export function beatLimits(totalWords) {
  return totalWords / WORDS_PER_SECOND > LONG_FORM_SECONDS ? { min: 18, max: 40 } : { min: 9, max: 25 };
}

export function splitScript(script, { min = 9, max = 25 } = {}) {
  const words = script.trim().split(/\s+/).filter(Boolean);
  const beats = [];
  let start = 0;
  for (let i = 0; i < words.length; i++) {
    const length = i - start + 1;
    if ((length >= min && /[.!?]["')\]]?$/.test(words[i])) || length >= max || i === words.length - 1) {
      beats.push(words.slice(start, i + 1).join(" "));
      start = i + 1;
    }
  }
  return beats;
}

export function buildImagePrompt(scene, style, aspectRatio) {
  const visual = scene.visual || {};
  return [
    "Style: " + (STYLES[style] || STYLES["stickman-animation"]),
    "Scene: " + (scene.imagePrompt || scene.narration || scene.title || "A clear story illustration"),
    "Camera: " + (visual.camera || "eye-level medium shot with a clear focal point") + (aspectRatio === "16:9" ? "; native 16:9 widescreen framing" : "; native 9:16 portrait framing"),
    "Palette and lighting: " + (visual.palette || "colors and lighting appropriate to the setting"),
    "Characters: " + (visual.characters || "include only characters called for by this scene"),
    ...(typeof scene.imageInstructions === "string" && scene.imageInstructions.trim()
      ? ["Additional scene instructions: " + scene.imageInstructions.trim().slice(0, 600)] : []),
    "No text, no captions, no lettering, no logos, no watermarks. Do not add unmentioned people or props.",
  ].join("\n");
}

function plannerProviders() {
  const colab = process.env.COLAB_LLM_URL?.trim().replace(/\/+$/, "");
  const colabSecret = process.env.COLAB_LLM_SECRET?.trim();
  const gemini = process.env.GEMINI_API_KEY?.trim();
  const groq = process.env.GROQ_API_KEY?.trim();
  const providers = [];
  if (groq) providers.push({
    name: "Groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    headers: { Authorization: "Bearer " + groq },
    body: prompt => ({
      model: process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      max_completion_tokens: 8192,
    }),
    extract: data => JSON.parse(data.choices?.[0]?.message?.content || "{}"),
  });
  if (colab) providers.push({
    name: "Qwen",
    url: colab + "/plan",
    headers: colabSecret ? { "X-Worker-Secret": colabSecret } : {},
    body: prompt => ({ prompt }),
    extract: data => data.plan,
  });
  if (gemini) providers.push({
    name: "Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    headers: { "x-goog-api-key": gemini },
    body: prompt => ({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json" } }),
    extract: data => JSON.parse(data.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("") || "{}"),
  });
  if (!providers.length) throw new Error("Configure Groq, a Qwen worker or Gemini before planning scenes.");
  return providers;
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Sends one prompt, trying each provider in order. `check(result)` throws if the JSON is unusable.
// A rate-limited provider (HTTP 429) is retried once after a short wait before moving on.
async function askPlanner(prompt, check) {
  const errors = [];
  for (const provider of plannerProviders()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(provider.url, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...provider.headers },
          body: JSON.stringify(provider.body(prompt)),
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        });
        if (response.status === 429 && attempt === 0) {
          await wait(8000);
          continue;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const result = provider.extract(await response.json());
        return { provider: provider.name, value: check(result) };
      } catch (error) {
        errors.push(`${provider.name}: ${error.name === "TimeoutError" ? "timed out" : error.name === "TypeError" ? "connection or invalid response" : error.message}`);
        break;
      }
    }
  }
  throw new Error("Storyboard planning failed. " + errors.join("; "));
}

const OUTPUT_FORMAT = `Return strict JSON: {"palette":"video palette and lighting direction","characters":{"character-id":"fixed face, hair, proportions, outfit and signature details"},"scenes":[{"title":"short title","narration":"spoken English","caption":"short optional overlay","scene":"visible action or subject, setting, time and relevant props","camera":"shot size, angle and subject placement","characterIds":["character-id"]}]}.
Reference only characters present in that shot. Reuse IDs for recurring characters.`;

function toScenes(plan, beats, style) {
  return plan.scenes.map((item, index) => {
    const narration = beats ? beats[index] : item.narration?.trim();
    if (!narration || !item.scene?.trim() || !item.camera?.trim() || !Array.isArray(item.characterIds)) {
      throw new Error(`scene ${index + 1} is missing narration, visual direction, camera or characters`);
    }
    const characters = item.characterIds.map(id => {
      const profile = Object.hasOwn(plan.characters || {}, id) && plan.characters[id];
      if (typeof profile !== "string" || !profile.trim()) throw new Error("scene includes an undefined character");
      return id + ": " + profile;
    }).join("; ");
    return {
      id: crypto.randomUUID(),
      title: String(item.title || `Scene ${index + 1}`).slice(0, 80),
      narration,
      caption: String(item.caption || "").slice(0, 120),
      duration: Math.round(Math.max(1, narration.split(/\s+/).length / WORDS_PER_SECOND) * 10) / 10,
      imagePrompt: item.scene,
      visual: { camera: item.camera, palette: plan.palette, characters },
      imageUrl: "",
      audioUrl: "",
      bgPreset: style === "dark-cartoon" ? "city" : "paper",
      bgMotion: "none",
      character: { x: 50, y: 79, scale: 100, action: "idle", expression: "neutral", walkToX: 72 },
    };
  });
}

function checkPlan(plan, { count, min, max }) {
  if (!plan?.palette?.trim() || !Array.isArray(plan.scenes)) throw new Error("invalid storyboard format");
  if (count != null ? plan.scenes.length !== count : plan.scenes.length < min || plan.scenes.length > max) {
    throw new Error("wrong scene count");
  }
  return plan;
}

// Step 1 for longer videos: write the full narration at the requested length.
async function writeScript({ topic, words, openingExamples }) {
  const prompt = `Write the narration for an English faceless video about the topic below.
Length: about ${words} words (it is read aloud at about ${WORDS_PER_SECOND * 60} words per minute). Do not go under ${Math.round(words * 0.85)} words.
Open on a concrete surprising detail, a specific moment or an immediate unanswered question. Build the topic in clear sections with specific details and examples, and end with a payoff. Use natural spoken English in full sentences. No headings, stage directions, lists, or speaker labels. Avoid recycled catchphrases, filler, and unsupported factual claims.
Return strict JSON: {"script":"the full narration"}.
Data follows:
${JSON.stringify({ topic, avoidRecentOpenings: openingExamples })}`;
  return askPlanner(prompt, result => {
    const script = typeof result?.script === "string" ? result.script.trim() : "";
    const count = script.split(/\s+/).filter(Boolean).length;
    if (count < words * 0.6) throw new Error(`script too short (${count} of about ${words} words)`);
    return script;
  });
}

// Step 2: storyboard the beats in batches. Later batches receive the palette and characters
// chosen so far, so the look and the cast stay consistent across the whole video.
async function storyboardBeats({ beats, topic, style, ratio, onProgress }) {
  const scenes = [];
  let palette = "";
  const characters = {};
  let provider = "";
  for (let start = 0; start < beats.length; start += STORYBOARD_BATCH) {
    const batch = beats.slice(start, start + STORYBOARD_BATCH);
    onProgress?.({ step: "storyboard", done: start, total: beats.length });
    const prompt = `You are storyboarding an English video for Clipora.
Visual style: ${STYLES[style] || STYLES["stickman-animation"]}
Compose natively for ${ratio}. Vary the shot and lighting as the narrative changes. Keep captions out of the artwork.
Keep the supplied narration beats in order. Produce exactly ${batch.length} visual scenes, one for each beat. The application preserves the original narration.
${palette ? `Keep this video palette exactly: ${JSON.stringify(palette)}. These characters are already defined; reuse their IDs and descriptions unchanged when they appear, and add new IDs only for new characters: ${JSON.stringify(characters)}.` : "Pick one topic-specific palette for this video."}
${OUTPUT_FORMAT}
Data follows:
${JSON.stringify({ topic, beats: batch, part: `${Math.floor(start / STORYBOARD_BATCH) + 1} of ${Math.ceil(beats.length / STORYBOARD_BATCH)}` })}`;
    const result = await askPlanner(prompt, plan => {
      checkPlan(plan, { count: batch.length });
      const merged = { ...plan, palette: palette || plan.palette, characters: { ...(plan.characters || {}), ...characters } };
      return { plan: merged, scenes: toScenes(merged, batch, style) };
    });
    provider ||= result.provider;
    palette ||= result.value.plan.palette;
    Object.assign(characters, result.value.plan.characters);
    scenes.push(...result.value.scenes);
  }
  onProgress?.({ step: "storyboard", done: beats.length, total: beats.length });
  return { provider, scenes };
}

export async function planScenesFromTopic({ topic, script, style, aspectRatio, recentOpenings, targetSeconds = 60, onProgress }) {
  const ratio = aspectRatio === "16:9" ? "16:9" : "9:16";
  const openingExamples = (Array.isArray(recentOpenings) ? recentOpenings : []).slice(0, 5).map(item => String(item).slice(0, 200));
  const seconds = Math.min(MAX_TARGET_SECONDS, Math.max(MIN_TARGET_SECONDS, Number(targetSeconds) || 60));
  const words = Math.round(seconds * WORDS_PER_SECOND);

  // Pasted script: the script decides the length.
  if (script) {
    const beats = splitScript(script, beatLimits(script.split(/\s+/).length));
    return storyboardBeats({ beats, topic, style, ratio, onProgress });
  }

  // Up to about 90 seconds: write and storyboard in a single call.
  if (seconds <= 90) {
    const sceneCount = Math.min(12, Math.max(3, Math.round(seconds / 8)));
    onProgress?.({ step: "storyboard", done: 0, total: sceneCount });
    const prompt = `You are writing and storyboarding an English video for Clipora.
Visual style: ${STYLES[style] || STYLES["stickman-animation"]}
Compose natively for ${ratio}. Pick one topic-specific palette for this video and vary the shot and lighting as the narrative changes. Keep captions out of the artwork.
Write ${sceneCount - 1} to ${sceneCount + 1} spoken scenes with about ${words} words of narration in total, so the video runs about ${seconds} seconds. Open on a concrete surprising detail, a specific moment or an immediate unanswered question. Vary the narrative structure with the topic, develop it with specific details, and deliver a payoff. Use natural spoken English. Avoid recycled catchphrases, filler, and unsupported factual claims.
${OUTPUT_FORMAT}
Data follows:
${JSON.stringify({ topic, avoidRecentOpenings: openingExamples })}`;
    const result = await askPlanner(prompt, plan => toScenes(checkPlan(plan, { min: sceneCount - 1, max: sceneCount + 1 }), null, style));
    return { provider: result.provider, scenes: result.value };
  }

  // Longer videos: write the full script first, then storyboard it in batches.
  onProgress?.({ step: "script", done: 0, total: 1 });
  const written = await writeScript({ topic, words, openingExamples });
  const beats = splitScript(written.value, beatLimits(words));
  const storyboard = await storyboardBeats({ beats, topic, style, ratio, onProgress });
  return { provider: written.provider, scenes: storyboard.scenes };
}
