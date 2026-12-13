export const DEFAULT_VOICE = "en-US-AndrewNeural";

// Free Microsoft Edge neural voices. One voice is locked per project so every scene sounds the same.
export const VOICE_PRESETS = [
  { id: "en-US-AndrewNeural", label: "Andrew · Warm storyteller", gender: "Male" },
  { id: "en-US-GuyNeural", label: "Guy · Crisp narrator", gender: "Male" },
  { id: "en-US-BrianNeural", label: "Brian · Deep documentary", gender: "Male" },
  { id: "en-GB-RyanNeural", label: "Ryan · British", gender: "Male" },
  { id: "en-US-AriaNeural", label: "Aria · Expressive storyteller", gender: "Female" },
  { id: "en-US-JennyNeural", label: "Jenny · Clear conversational", gender: "Female" },
  { id: "en-GB-SoniaNeural", label: "Sonia · British", gender: "Female" },
];

export const VOICE_GROUPS = ["Male", "Female"].map(gender => ({
  gender,
  voices: VOICE_PRESETS.filter(voice => voice.gender === gender),
}));

export function voiceLabel(id) {
  const voice = VOICE_PRESETS.find(item => item.id === id) || VOICE_PRESETS[0];
  return `${voice.label.split(" · ")[0]} (${voice.gender.toLowerCase()})`;
}
