export const VIDEO_STYLES = [
  {
    id: "stickman-animation",
    name: "Stickman Animation",
    badge: "v1 Default",
    status: "active",
    aspectRatios: ["9:16", "16:9"],
    previewVideo: "/videos/stickman-internet-down.mp4",
    previewPoster: "/videos/stickman-internet-down.webp",
    samples: [
      {
        title: "Stickman Stories",
        video: "/videos/stickman-internet-down.mp4",
        poster: "/videos/stickman-internet-down.webp",
      },
      {
        title: "One Door. No Walls.",
        video: "/videos/stickman-door.mp4",
        poster: "/videos/stickman-door.webp",
      },
      {
        title: "Painted Stickman",
        video: "/videos/painted-lighthouse.mp4",
        poster: "/videos/painted-lighthouse.webp",
      },
    ],
    summary:
      "Expressive stickman storytelling with our reusable vector rig — breathing, blinking, gestures, walking, and clean caption pacing.",
    highlights: [
      "Feet-anchored drag & resize",
      "8 data-driven character actions",
      "Ideal for explainers & story hooks",
    ],
  },
  {
    id: "dark-cartoon",
    name: "Dark Cartoon",
    badge: "Popular",
    status: "active",
    aspectRatios: ["9:16", "16:9"],
    previewVideo: "/videos/creepy-neighbor.mp4",
    previewPoster: "/videos/creepy-neighbor.webp",
    samples: [
      {
        title: "The Creepy Neighbor",
        video: "/videos/creepy-neighbor.mp4",
        poster: "/videos/creepy-neighbor.webp",
      },
      {
        title: "Late Night Babysitter",
        video: "/videos/babysitter.mp4",
        poster: "/videos/babysitter.webp",
      },
      {
        title: "Dark Cartoon 9:16",
        video: "/videos/creepy-cartoon-916.mp4",
        poster: "/videos/creepy-cartoon-916.jpg",
      },
    ],
    summary:
      "Moody, high-contrast illustrated storytelling with dramatic shadows, eerie tension, and viral thriller pacing for Shorts and Reels.",
    highlights: [
      "Atmospheric dark-cartoon visuals",
      "Built for mystery, horror & twists",
      "9:16 vertical & 16:9 widescreen",
    ],
  },
];

export function getStyleLabel(styleId) {
  if (styleId === "dark-cartoon") return "Dark Cartoon";
  return "Stickman Animation";
}
