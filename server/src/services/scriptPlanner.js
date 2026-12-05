import crypto from "node:crypto";

const VALID_ACTIONS = new Set([
  "idle",
  "nod",
  "wave",
  "point",
  "walk",
  "think",
  "excited",
  "react",
]);

const VALID_EXPRESSIONS = new Set(["neutral", "happy", "surprised", "focused"]);
const VALID_PRESETS = new Set(["mars", "city", "studio", "meadow", "space", "paper"]);
const VALID_MOTIONS = new Set(["none", "pan-left", "pan-right", "zoom-in"]);

function sanitizeScene(raw, index, style) {
  const char = raw?.character || {};
  const action = VALID_ACTIONS.has(char.action) ? char.action : "idle";
  const expression = VALID_EXPRESSIONS.has(char.expression) ? char.expression : "neutral";

  return {
    id: crypto.randomUUID(),
    title: String(raw?.title || `0${index + 1} · Scene`).slice(0, 60),
    duration: Math.max(2, Math.min(15, Number(raw?.duration) || 4)),
    caption: String(raw?.caption || "").slice(0, 120),
    narration: String(raw?.narration || "").slice(0, 300),
    imagePrompt: String(
      raw?.imagePrompt ||
        (style === "dark-cartoon"
          ? "Dark moody cartoon illustration, atmospheric shadows, vertical 9:16"
          : "Minimalist atmospheric scene backdrop, clean framing, vertical 9:16")
    ).slice(0, 240),
    bgPreset: VALID_PRESETS.has(raw?.bgPreset) ? raw.bgPreset : style === "dark-cartoon" ? "city" : "mars",
    bgMotion: VALID_MOTIONS.has(raw?.bgMotion) ? raw.bgMotion : "zoom-in",
    imageUrl: "",
    audioUrl: "",
    character: {
      x: Math.max(15, Math.min(85, Number(char.x) || 50)),
      y: Math.max(55, Math.min(92, Number(char.y) || 80)),
      scale: Math.max(70, Math.min(130, Number(char.scale) || 105)),
      action,
      expression,
      walkToX: Math.max(15, Math.min(85, Number(char.walkToX) || 68)),
    },
  };
}

function buildLocalFallbackScenes(topic, style, sceneCount) {
  const clean = topic.trim() || "an unexpected discovery";
  const isDark = style === "dark-cartoon";
  const beats = [
    {
      title: "01 · The Hook",
      duration: 4,
      caption: isDark ? "Nobody told you what happens after midnight." : `Here is the story behind ${clean.slice(0, 36)}.`,
      narration: `It started with ${clean}. At first, nothing seemed unusual.`,
      imagePrompt: isDark
        ? `Dark cartoon eerie night street related to ${clean}, dramatic moonlight shadows, no text`
        : `Clean minimalist atmospheric backdrop introducing ${clean}, soft lighting, no text`,
      bgPreset: isDark ? "city" : "mars",
      bgMotion: "zoom-in",
      character: { x: 48, y: 80, scale: 106, action: isDark ? "think" : "wave", expression: isDark ? "focused" : "happy" },
    },
    {
      title: "02 · The Shift",
      duration: 5,
      caption: "Then one small detail changed everything.",
      narration: `Every clue about ${clean} pointed to something nobody expected.`,
      imagePrompt: isDark
        ? `Dark cartoon shadowy hallway with glowing doorway, suspenseful mood, no text`
        : `Minimalist wide scene with subtle contrast for ${clean}, no text`,
      bgPreset: isDark ? "space" : "city",
      bgMotion: "pan-left",
      character: { x: 36, y: 80, scale: 102, action: "walk", expression: "focused", walkToX: 66 },
    },
    {
      title: "03 · The Reveal",
      duration: 4,
      caption: "Look closer — it was right there.",
      narration: "Once you notice the pattern, the whole story clicks into place.",
      imagePrompt: isDark
        ? `Dark cartoon dramatic reveal with sharp spotlight in dark room, no text`
        : `Warm bright payoff scene with clean composition, no text`,
      bgPreset: "studio",
      bgMotion: "zoom-in",
      character: { x: 52, y: 80, scale: 110, action: isDark ? "react" : "point", expression: "surprised" },
    },
    {
      title: "04 · The Twist",
      duration: 4,
      caption: "Wait — that was only half of it.",
      narration: "Most people stop looking right before the real twist.",
      imagePrompt: isDark
        ? `Dark cartoon mysterious window silhouette at night, moody fog, no text`
        : `Clean deep sky backdrop with minimal horizon, no text`,
      bgPreset: "space",
      bgMotion: "pan-right",
      character: { x: 50, y: 80, scale: 104, action: "think", expression: "focused" },
    },
    {
      title: "05 · Takeaway",
      duration: 4,
      caption: "Would you have noticed in time?",
      narration: "And that is why this story still keeps people awake.",
      imagePrompt: isDark
        ? `Dark cartoon dawn mist over quiet town, cinematic contrast, no text`
        : `Open sunrise meadow minimal illustration, clean sky, no text`,
      bgPreset: isDark ? "city" : "meadow",
      bgMotion: "none",
      character: { x: 50, y: 80, scale: 108, action: isDark ? "nod" : "excited", expression: isDark ? "neutral" : "happy" },
    },
  ];

  return beats
    .slice(0, Math.max(1, Math.min(sceneCount, beats.length)))
    .map((b, i) => sanitizeScene(b, i, style));
}

export async function planScenesFromTopic({ topic, style = "stickman-animation", sceneCount = 3 }) {
  const count = Math.max(1, Math.min(5, Number(sceneCount) || 3));
  const colabUrl = process.env.COLAB_LLM_URL?.trim().replace(/\/+$/, "");

  if (colabUrl) {
    try {
      const res = await fetch(`${colabUrl}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, style, sceneCount: count }),
        signal: AbortSignal.timeout(120000),
      });
      if (!res.ok) throw new Error(`Colab HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data?.scenes) && data.scenes.length > 0) {
        return {
          provider: data.provider || "colab-qwen3-4b",
          scenes: data.scenes.slice(0, count).map((item, idx) => sanitizeScene(item, idx, style)),
        };
      }
    } catch (err) {
      console.warn(`[ai:plan] Colab failed (${err.message}), falling back`);
    }
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return {
      provider: "local-fallback",
      scenes: buildLocalFallbackScenes(topic, style, count),
    };
  }

  const prompt = `You are a viral short-form video script planner for Clipora.
Create a ${count}-scene English vertical (9:16) short script for the topic: "${topic}".
Visual style: "${style === "dark-cartoon" ? "Dark Cartoon (moody, dramatic shadows, suspense)" : "Stickman Animation (clean storytelling, expressive character)"}".

Return ONLY a valid JSON array of ${count} objects. Each object must have:
- "title": short scene label (e.g. "01 · The Hook")
- "duration": integer 3 to 6 (seconds)
- "caption": punchy on-screen caption (max 80 chars, no hashtags)
- "narration": natural spoken English voiceover sentence (max 180 chars)
- "imagePrompt": descriptive background prompt for an AI image generator (no text in image, vertical framing)
- "bgPreset": one of "mars", "city", "studio", "meadow", "space", "paper"
- "bgMotion": one of "none", "pan-left", "pan-right", "zoom-in"
- "character": { "action": one of "idle","nod","wave","point","walk","think","excited","react", "expression": one of "neutral","happy","surprised","focused", "x": 35..65, "y": 80, "scale": 100..115 }`;

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.7,
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Gemini HTTP ${response.status}`);
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error("Gemini returned empty scene array");
    }

    return {
      provider: "gemini-2.5-flash",
      scenes: parsed.slice(0, count).map((item, idx) => sanitizeScene(item, idx, style)),
    };
  } catch (err) {
    console.warn(`[ai:plan] Gemini failed (${err.message}), using local fallback`);
    return {
      provider: "local-fallback",
      scenes: buildLocalFallbackScenes(topic, style, count),
    };
  }
}
