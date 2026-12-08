import mongoose from "mongoose";
import { STATUSES } from "../validation/project.js";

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
    title: { type: String, default: "Untitled scene", maxlength: 80 },
    visual: { camera: String, palette: String, characters: String },
    imageError: String,
    imageInstructions: { type: String, maxlength: 600 },
    imageSource: { type: String, enum: ["generated", "upload"] },
    voiceError: String,
    voiceSource: { type: String, enum: ["fish", "edge"] },
    audioDuration: Number,
    audioStart: Number,
    // Recorded-voice cuts can be as short as 0.1 s and a scene can hold up to the 11-minute recording.
    duration: { type: Number, default: 4, min: 0.1, max: 660 },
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
    aspectRatio: { type: String, enum: ["9:16", "16:9"], default: "9:16" },
    recording: { id: String, duration: Number, coverage: Number },
    sourceScript: String,
    targetSeconds: Number,
    plannerProvider: String,
    status: { type: String, enum: STATUSES, default: "draft" },
    scenes: { type: [SceneSchema], default: [] },
  },
  { timestamps: true }
);

export const ProjectModel = mongoose.model("Project", ProjectSchema);
