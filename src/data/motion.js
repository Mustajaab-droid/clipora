// Camera motion and motion-graphic moments shared by the editor, the live preview and the
// planner output. The FFmpeg export uses the same motions (server/src/services/videoRenderer.js).
export const CAMERA_MOTIONS = [
  { id: "push", label: "Push in", hint: "Slow zoom toward the subject" },
  { id: "pull", label: "Pull out", hint: "Slow zoom away from the subject" },
  { id: "slide-left", label: "Slide left", hint: "Picture drifts to the left" },
  { id: "slide-right", label: "Slide right", hint: "Picture drifts to the right" },
  { id: "zoom-in", label: "Slow zoom", hint: "Very slow zoom for long shots" },
  { id: "hold", label: "Locked frame", hint: "Hold the frame without camera movement" },
  { id: "none", label: "Still", hint: "No motion (shots of 5 s or more still zoom slightly)" },
];

const LEGACY = { "pan-left": "slide-left", "pan-right": "slide-right", "zoom-out": "pull" };
export const SLOW_ZOOM_SECONDS = 5;

export function normalizeMotion(value) {
  const id = LEGACY[value] || value;
  return CAMERA_MOTIONS.some(motion => motion.id === id) ? id : "none";
}

export function motionLabel(value) {
  return CAMERA_MOTIONS.find(motion => motion.id === normalizeMotion(value))?.label || "Still";
}

// EmberTube-style assemble: alternate push and pull so consecutive shots never move the same way.
export function assembleMotion(scenes) {
  return scenes.map((scene, index) => ({ ...scene, bgMotion: index % 2 === 0 ? "push" : "pull" }));
}

export const MOMENT_KINDS = [
  { id: "none", label: "None" },
  { id: "headline", label: "Headline" },
  { id: "stat", label: "Stat" },
  { id: "quote", label: "Quote" },
];

export const EMPTY_MOMENT = { kind: "none", label: "", value: "" };

export function hasMoment(moment) {
  return Boolean(moment && moment.kind && moment.kind !== "none" && String(moment.value || "").trim());
}
