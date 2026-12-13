import { createScene } from "./schema";

export const SAMPLE_TOPICS = [
  "Why 3AM ideas always feel like million-dollar startups",
  "The neighbor whose lights never turn off after midnight",
  "One door standing in the middle of an empty desert",
];

export const HERO_CAROUSEL_ITEMS = [
  {
    id: "stickman-internet",
    label: "Stickman Animation",
    title: "When the Wi-Fi Drops at 2AM",
    video: "/videos/stickman-internet-down.mp4",
    poster: "/videos/stickman-internet-down.webp",
  },
  {
    id: "dark-neighbor",
    label: "Dark Cartoon",
    title: "The Neighbor Across the Street",
    video: "/videos/creepy-neighbor.mp4",
    poster: "/videos/creepy-neighbor.webp",
  },
  {
    id: "stickman-door",
    label: "Stickman Animation",
    title: "One Door. No Walls.",
    video: "/videos/stickman-door.mp4",
    poster: "/videos/stickman-door.webp",
  },
  {
    id: "dark-babysitter",
    label: "Dark Cartoon",
    title: "The Midnight Babysitter",
    video: "/videos/babysitter.mp4",
    poster: "/videos/babysitter.webp",
  },
  {
    id: "stickman-shortcut",
    label: "Stickman Animation",
    title: "The Shortcut Gone Wrong",
    video: "/videos/stickman-shortcut.mp4",
    poster: "/videos/stickman-shortcut.webp",
  },
];

export const STORYBOARD_SCENES = [
  {
    step: "01",
    label: "The setup",
    caption: "Everything started with one quiet signal.",
    action: "wave",
    bgPreset: "mars",
  },
  {
    step: "02",
    label: "The tension",
    caption: "Then the radar picked up footsteps.",
    action: "walk",
    bgPreset: "city",
  },
  {
    step: "03",
    label: "The payoff",
    caption: "It was never a glitch after all.",
    action: "point",
    bgPreset: "studio",
  },
];

export const MARQUEE_TEMPLATES = [
  {
    title: "Stickman Explainer",
    tag: "Stickman Animation",
    video: "/videos/stickman-wide-1.mp4",
  },
  {
    title: "Dark Mystery",
    tag: "Dark Cartoon",
    video: "/videos/dark-cartoon-wide-1.mp4",
  },
  {
    title: "Classic Stickman",
    tag: "Stickman Animation",
    video: "/videos/stickman-wide-2.mp4",
  },
  {
    title: "Creepy Thriller",
    tag: "Dark Cartoon",
    video: "/videos/dark-cartoon-wide-2.mp4",
  },
];

export const FAQ_ITEMS = [
  {
    q: "Does Clipora cost anything to run?",
    a: "No paid APIs are needed. Scripts come from the free Groq or Gemini tiers with a built-in planner as a backup, images from Cloudflare Workers AI's free daily allowance, voiceovers from free Edge TTS voices, and the MP4 is rendered on your own machine with FFmpeg.",
  },
  {
    q: "What happens if the AI script service is down or out of quota?",
    a: "Clipora tries Groq first, then Gemini 2.5 Flash. If both fail, its built-in planner writes a draft script and storyboard so you never hit a dead end. You can edit everything before generating media.",
  },
  {
    q: "How does the camera motion work?",
    a: "Every shot gets a subtle 2D camera move: push in, pull out, slide left or slide right. Auto-motion alternates push and pull for you, and you can override any shot. The preview and the exported MP4 use the same motion.",
  },
  {
    q: "Who can see my projects?",
    a: "Projects belong to your account. They are stored on your Clipora server and only appear when you are logged in.",
  },
];

export function createDemoProject() {
  return {
    id: crypto.randomUUID(),
    title: "The First Night on Mars",
    topic: "A lone explorer hears an unexpected radio signal during the first night on Mars.",
    style: "stickman-animation",
    aspectRatio: "9:16",
    autoMotion: true,
    updatedAt: new Date().toISOString(),
    scenes: [
      createScene({
        title: "01 · Landing",
        duration: 4,
        caption: "Day 1 on Mars. Everything is quiet.",
        narration: "The dust settled across the crater as night fell.",
        imagePrompt: "Red Martian horizon at dusk with soft glowing sun",
        bgPreset: "mars",
        bgMotion: "push",
        moment: { kind: "headline", value: "The first night on Mars", label: "Day 1" },
        character: { x: 46, y: 80, scale: 108, action: "wave", expression: "happy" },
      }),
      createScene({
        title: "02 · The Signal",
        duration: 5,
        caption: "Then the receiver started blinking.",
        narration: "A rhythmic pulse echoed through the helmet.",
        imagePrompt: "Dark sci-fi outpost skyline under starry night",
        bgPreset: "city",
        bgMotion: "pull",
        character: { x: 35, y: 80, scale: 102, action: "walk", expression: "focused", walkToX: 66 },
      }),
      createScene({
        title: "03 · Discovery",
        duration: 4,
        caption: "Someone else was already here.",
        narration: "Three meters ahead, a warm light flickered on.",
        imagePrompt: "Glowing amber beacon illuminating Martian rock",
        bgPreset: "studio",
        bgMotion: "push",
        moment: { kind: "stat", value: "3 meters", label: "to the light" },
        character: { x: 52, y: 80, scale: 112, action: "point", expression: "surprised" },
      }),
    ],
  };
}
