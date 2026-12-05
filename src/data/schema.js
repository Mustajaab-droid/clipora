/**
 * Shared scene & project schema used by both the React Scene Editor
 * and the future HyperFrames / FFmpeg render backend.
 */

export const STICKMAN_ACTIONS = [
  { id: "idle", label: "Idle & Breathe", description: "Subtle breathing, blinking, and weight shift" },
  { id: "nod", label: "Head Nod", description: "Affirmative nod for narration emphasis" },
  { id: "wave", label: "Wave", description: "Friendly greeting or hook opener" },
  { id: "point", label: "Point", description: "Directs attention toward captions or props" },
  { id: "walk", label: "Walk", description: "Animated stride across the scene" },
  { id: "think", label: "Think", description: "Pondering pose for mystery or questions" },
  { id: "excited", label: "Excited", description: "Upbeat bounce for reveals and payoffs" },
  { id: "react", label: "React", description: "Sudden surprised lean back" },
];

export const STICKMAN_EXPRESSIONS = [
  { id: "neutral", label: "Neutral" },
  { id: "happy", label: "Happy" },
  { id: "surprised", label: "Surprised" },
  { id: "focused", label: "Focused" },
];

export const BG_PRESETS = [
  { id: "mars", label: "Mars Horizon", gradient: "linear-gradient(180deg, #9ec5ff 0%, #dbeafe 62%, #6488bd 100%)", floor: "#5b7fb6" },
  { id: "city", label: "Midnight City", gradient: "linear-gradient(180deg, #0f172a 0%, #1e293b 65%, #334155 100%)", floor: "#1e293b" },
  { id: "studio", label: "Warm Studio", gradient: "linear-gradient(180deg, #fde68a 0%, #fef3c7 62%, #d97706 100%)", floor: "#b45309" },
  { id: "meadow", label: "Sunrise Meadow", gradient: "linear-gradient(180deg, #bae6fd 0%, #e0f2fe 58%, #34d399 100%)", floor: "#059669" },
  { id: "space", label: "Deep Space", gradient: "linear-gradient(180deg, #090d16 0%, #172554 68%, #1e3a8a 100%)", floor: "#172554" },
  { id: "paper", label: "Minimal Paper", gradient: "linear-gradient(180deg, #f8fafc 0%, #f1f5f9 65%, #cbd5e1 100%)", floor: "#94a3b8" },
];

export const BG_MOTIONS = [
  { id: "none", label: "Static" },
  { id: "pan-left", label: "Pan Left" },
  { id: "pan-right", label: "Pan Right" },
  { id: "zoom-in", label: "Slow Zoom" },
];

export function createScene(overrides = {}) {
  const characterOverrides = overrides.character || {};
  return {
    id: crypto.randomUUID(),
    title: overrides.title || "Untitled scene",
    duration: overrides.duration ?? 4,
    caption: overrides.caption ?? "",
    narration: overrides.narration ?? "",
    imagePrompt: overrides.imagePrompt ?? "Minimalist atmospheric scene backdrop, clean framing",
    bgPreset: overrides.bgPreset || "mars",
    bgMotion: overrides.bgMotion || "none",
    character: {
      x: characterOverrides.x ?? 50,
      y: characterOverrides.y ?? 79,
      scale: characterOverrides.scale ?? 100,
      action: characterOverrides.action || "idle",
      expression: characterOverrides.expression || "neutral",
      walkToX: characterOverrides.walkToX ?? 72,
    },
  };
}

export function buildStarterScenes(topic, count = 3) {
  const cleanTopic = topic.trim() || "your story";
  const templates = [
    {
      title: "01 · The Hook",
      duration: 4,
      caption: `What happens when ${cleanTopic.slice(0, 48)}?`,
      narration: `Here is the untold story behind ${cleanTopic}.`,
      imagePrompt: `Atmospheric wide shot introducing ${cleanTopic}`,
      bgPreset: "mars",
      bgMotion: "zoom-in",
      character: { x: 48, y: 80, scale: 105, action: "wave", expression: "happy" },
    },
    {
      title: "02 · The Turning Point",
      duration: 5,
      caption: "Nobody expected what came next.",
      narration: "Every clue pointed in one direction, until the signal changed.",
      imagePrompt: `Dramatic mid-shot with subtle lighting contrast for ${cleanTopic}`,
      bgPreset: "city",
      bgMotion: "pan-left",
      character: { x: 38, y: 80, scale: 100, action: "walk", expression: "focused", walkToX: 66 },
    },
    {
      title: "03 · The Reveal",
      duration: 4,
      caption: "And that changed everything.",
      narration: "Once you see the pattern, it is impossible to unsee.",
      imagePrompt: `Bright payoff scene with clear focal point for ${cleanTopic}`,
      bgPreset: "studio",
      bgMotion: "zoom-in",
      character: { x: 52, y: 80, scale: 112, action: "point", expression: "surprised" },
    },
    {
      title: "04 · The Twist",
      duration: 4,
      caption: "Wait — look closer at the numbers.",
      narration: "Most people miss this detail on their first watch.",
      imagePrompt: `Clean high-contrast explainer backdrop for ${cleanTopic}`,
      bgPreset: "space",
      bgMotion: "pan-right",
      character: { x: 50, y: 80, scale: 102, action: "think", expression: "focused" },
    },
    {
      title: "05 · The Takeaway",
      duration: 4,
      caption: "Save this for your next project.",
      narration: "Simple ideas win when the story moves.",
      imagePrompt: `Warm closing backdrop with open sky for ${cleanTopic}`,
      bgPreset: "meadow",
      bgMotion: "none",
      character: { x: 50, y: 80, scale: 108, action: "excited", expression: "happy" },
    },
  ];

  return templates.slice(0, Math.max(1, Math.min(count, templates.length))).map(createScene);
}

export function getTotalDuration(scenes = []) {
  return scenes.reduce((sum, s) => sum + (Number(s.duration) || 0), 0);
}
