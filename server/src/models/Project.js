import mongoose from "mongoose";

const CharacterSchema = new mongoose.Schema(
  {
    x: { type: Number, default: 50, min: 0, max: 100 },
    y: { type: Number, default: 79, min: 0, max: 100 },
    scale: { type: Number, default: 100, min: 40, max: 160 },
    action: { type: String, default: "idle" },
    expression: { type: String, default: "neutral" },
    walkToX: { type: Number, default: 72, min: 0, max: 100 },
  },
  { _id: false }
);

const SceneSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, default: "Untitled scene" },
    duration: { type: Number, default: 4, min: 1, max: 20 },
    caption: { type: String, default: "" },
    narration: { type: String, default: "" },
    imagePrompt: { type: String, default: "" },
    bgPreset: { type: String, default: "mars" },
    bgMotion: { type: String, default: "none" },
    imageUrl: { type: String, default: "" },
    audioUrl: { type: String, default: "" },
    character: { type: CharacterSchema, default: () => ({}) },
  },
  { _id: false }
);

const ProjectSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    topic: { type: String, required: true, trim: true, maxlength: 500 },
    style: { type: String, default: "stickman-animation" },
    status: {
      type: String,
      enum: ["draft", "pending", "generating", "rendering", "completed", "failed"],
      default: "draft",
    },
    scenes: { type: [SceneSchema], default: [] },
  },
  { timestamps: true }
);

export const ProjectModel = mongoose.model("Project", ProjectSchema);
