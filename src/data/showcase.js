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
    q: "Which video styles does Clipora support?",
    a: "Clipora focuses on two signature faceless styles: Stickman Animation (driven by our reusable vector rig) and Dark Cartoon (moody, high-contrast illustrated stories).",
  },
  {
    q: "Can I move and resize the Stickman character?",
    a: "Yes. Drag the stickman directly inside the 9:16 stage preview to reposition it, and use the Size slider to scale from 40% to 160%. Its feet stay anchored so it never floats awkwardly.",
  },
  {
    q: "Where are my projects saved right now?",
    a: "In this Phase 1 frontend release, all projects, scenes, and theme preferences are saved locally in your browser so you can create, edit, and preview instantly.",
  },
  {
    q: "How will AI script generation and MP4 export work?",
    a: "Clipora uses a shared scene JSON format. When the Node.js/Express + MongoDB backend is connected, AI script generation, voiceover sync, and vertical MP4 rendering plug directly into these same scenes.",
  },
];

export function createDemoProject() {
  return {
    id: crypto.randomUUID(),
    title: "The First Night on Mars",
    topic: "A lone explorer hears an unexpected radio signal during the first night on Mars.",
    style: "stickman-animation",
    updatedAt: new Date().toISOString(),
    scenes: [
      createScene({
        title: "01 · Landing",
        duration: 4,
        caption: "Day 1 on Mars. Everything is quiet.",
        narration: "The dust settled across the crater as night fell.",
        imagePrompt: "Red Martian horizon at dusk with soft glowing sun",
        bgPreset: "mars",
        bgMotion: "zoom-in",
        character: { x: 46, y: 80, scale: 108, action: "wave", expression: "happy" },
      }),
      createScene({
        title: "02 · The Signal",
        duration: 5,
        caption: "Then the receiver started blinking.",
        narration: "A rhythmic pulse echoed through the helmet.",
        imagePrompt: "Dark sci-fi outpost skyline under starry night",
        bgPreset: "city",
        bgMotion: "pan-left",
        character: { x: 35, y: 80, scale: 102, action: "walk", expression: "focused", walkToX: 66 },
      }),
      createScene({
        title: "03 · Discovery",
        duration: 4,
        caption: "Someone else was already here.",
        narration: "Three meters ahead, a warm light flickered on.",
        imagePrompt: "Glowing amber beacon illuminating Martian rock",
        bgPreset: "studio",
        bgMotion: "zoom-in",
        character: { x: 52, y: 80, scale: 112, action: "point", expression: "surprised" },
      }),
    ],
  };
}
