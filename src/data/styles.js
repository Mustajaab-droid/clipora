export const VIDEO_STYLES = [
  {
    id: "stickman-animation",
    name: "Stickman Animation",
    badge: "Default",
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
    tagline: "Flat ink explainer with a locked stick-figure cast",
    summary:
      "Hand-drawn stick figures on flat, bold-outlined scenery. Built for explainers and history stories told in quick, funny beats.",
    highlights: [
      "Same character in every shot",
      "Fast 3–4 second beats with push and pull camera",
      "Stat and headline cards for key moments",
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
    tagline: "Moody graphic-novel suspense",
    summary:
      "High-contrast illustrated scenes with directional light and deep shadows. Made for mysteries, twists and late-night stories.",
    highlights: [
      "Graphic-novel lighting and ink",
      "Slow push-ins that build tension",
      "Soft crossfades between shots",
    ],
  },
  {
    id: "ancient-rome",
    name: "Ancient Rome",
    badge: "History",
    status: "active",
    aspectRatios: ["9:16", "16:9"],
    previewPoster: "/images/styles/ancient-rome.webp",
    samples: [{ title: "A Roman Street Bakery", poster: "/images/styles/ancient-rome.webp" }],
    tagline: "Roman life in flat ink and warm earth colors",
    summary: "Illustrated Roman streets, workshops and daily life, with period clothing and a consistent cast.",
    highlights: ["Flat sandstone and terracotta palette", "Period clothing, tools and settings", "Character references across related shots"],
  },
  {
    id: "ancient-human",
    name: "Ancient Human",
    badge: "Prehistory",
    status: "active",
    aspectRatios: ["9:16", "16:9"],
    previewPoster: "/images/styles/ancient-human.webp",
    samples: [{ title: "Tracks at the Water's Edge", poster: "/images/styles/ancient-human.webp" }],
    tagline: "Early humans, everyday survival and visual explainers",
    summary: "Hand-drawn prehistoric scenes cut between character action, close details and simple whiteboard diagrams.",
    highlights: ["Hard cuts between narration beats", "Still diagrams and occasional slow push-ins", "Recurring stick-figure cast"],
  },
];

export function getStyleLabel(styleId) {
  return VIDEO_STYLES.find(style => style.id === styleId)?.name || "Stickman Animation";
}
