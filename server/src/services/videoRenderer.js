import { recordingPath } from "./recordedVoice.js";
import { measureAudioDuration } from "./audioDuration.js";
import { ASSETS_DIR, RENDERED_DIR } from "../storage/projectFiles.js";
import fs from "node:fs/promises";
import { existsSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import ffmpeg from "fluent-ffmpeg";
import { ffmpegPath, hasDrawtext } from "./ffmpegBinary.js";

ffmpeg.setFfmpegPath(ffmpegPath);

const FPS = 30;
const PRESET_HEX = {
  mars: "#6488bd",
  city: "#1e293b",
  studio: "#d97706",
  meadow: "#059669",
  space: "#172554",
  paper: "#94a3b8",
};

// Font for burned-in captions. Set CAPTION_FONT to a .ttf path; otherwise common
// Linux, macOS and Windows locations are tried.
const FONT_CANDIDATES = [
  process.env.CAPTION_FONT,
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/dejavu/DejaVuSans.ttf",
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "C:/Windows/Fonts/arial.ttf",
].filter(Boolean);

// Quotes a value for use inside an FFmpeg filter option.
function filterPath(file) {
  return "'" + file.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "'\\''") + "'";
}

function captionFont() {
  if (!hasDrawtext()) {
    throw new Error("This FFmpeg build cannot draw captions (no drawtext filter). Install FFmpeg (for example apt install ffmpeg) and set FFMPEG_PATH in server/.env, or remove the captions.");
  }
  const font = FONT_CANDIDATES.find(file => existsSync(file));
  if (!font) {
    throw new Error("No caption font found. Install a TrueType font (for example fonts-dejavu-core) or set CAPTION_FONT in server/.env.");
  }
  return font;
}

// Only files inside public/assets may be used as render inputs.
export function resolveAssetPath(urlPath) {
  if (typeof urlPath !== "string" || !urlPath) return null;
  const clean = urlPath.split("?")[0].replace(/^\/+/, "");
  const full = path.resolve(ASSETS_DIR, "..", clean);
  if (!full.startsWith(ASSETS_DIR + path.sep)) return null;
  return existsSync(full) ? full : null;
}

function renderSceneSegment({ scene, index, frames, tempDir, aspectRatio = "9:16" }) {
  return new Promise((resolve, reject) => {
    const duration = frames / FPS;
    const isLandscape = aspectRatio === "16:9";
    const width = isLandscape ? 1280 : 720;
    const height = isLandscape ? 720 : 1280;
    const outPath = path.join(tempDir, `seg-${String(index).padStart(3, "0")}.mp4`);
    const imagePath = resolveAssetPath(scene.imageUrl);
    const audioPath = resolveAssetPath(scene.audioUrl);
    const fallbackColor = PRESET_HEX[scene.bgPreset] || "#1e293b";

    const cmd = ffmpeg();

    if (imagePath) {
      cmd.input(imagePath).inputOptions(["-loop 1", `-framerate ${FPS}`, `-t ${duration}`]);
    } else {
      cmd
        .input(`color=c=${fallbackColor}:s=${width}x${height}:r=${FPS}`)
        .inputOptions(["-f lavfi", `-t ${duration}`]);
    }

    if (audioPath) {
      cmd.input(audioPath);
    } else {
      cmd
        .input("anullsrc=channel_layout=stereo:sample_rate=44100")
        .inputOptions(["-f lavfi", `-t ${duration}`]);
    }

    const vfParts = [
      `scale=${width}:${height}:force_original_aspect_ratio=increase`,
      `crop=${width}:${height}`,
      "setsar=1",
    ];

    const caption = scene.caption?.trim().replace(/\s+/g, " ").slice(0, 72);
    if (caption) {
      // The caption is read from a file so quotes, colons and % signs cannot break the filter.
      const textFile = path.join(tempDir, `caption-${index}.txt`);
      writeFileSync(textFile, caption, "utf8");
      const yPos = isLandscape ? "h-110" : "h-190";
      vfParts.push(
        `drawtext=fontfile=${filterPath(captionFont())}:textfile=${filterPath(textFile)}:expansion=none:` +
        `fontcolor=white:fontsize=30:box=1:boxcolor=black@0.68:boxborderw=14:x=(w-text_w)/2:y=${yPos}`
      );
    }

    cmd
      .outputOptions([
        "-map 0:v:0",
        "-map 1:a:0",
        "-vf",
        vfParts.join(","),
        // An exact frame count keeps every scene on the frame grid, so total length matches the audio.
        "-frames:v",
        String(frames),
        "-t",
        String(duration),
        `-r ${FPS}`,
        "-c:v libx264",
        "-pix_fmt yuv420p",
        "-preset veryfast",
        "-c:a aac",
        "-ar 44100",
        "-ac 2",
        "-af",
        "apad",
      ])
      .output(outPath)
      .on("end", () => resolve(outPath))
      .on("error", (err) => reject(err))
      .run();
  });
}

async function concatSegments(segmentPaths, finalPath, tempDir, videoOnly) {
  const listFile = path.join(tempDir, "concat.txt");
  const content = segmentPaths
    .map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
    .join("\n");
  await fs.writeFile(listFile, content, "utf8");

  await new Promise((resolve, reject) => {
    ffmpeg()
      .input(listFile)
      .inputOptions(["-f concat", "-safe 0"])
      .outputOptions(videoOnly ? ["-map 0:v:0", "-c copy"] : ["-c copy", "-movflags +faststart"])
      .output(finalPath)
      .on("end", resolve)
      .on("error", reject)
      .run();
  });
}

// Converts scene durations to whole frame counts using cumulative rounding,
// so rounding errors never add up across scenes.
export function frameCounts(durations) {
  let elapsed = 0;
  let previousFrame = 0;
  return durations.map(duration => {
    elapsed += duration;
    const endFrame = Math.max(previousFrame + 1, Math.round(elapsed * FPS));
    const frames = endFrame - previousFrame;
    previousFrame = endFrame;
    return frames;
  });
}

export async function renderProjectMp4(project) {
  const scenes = project.scenes || [];
  if (scenes.length === 0) {
    throw new Error("Project has no scenes to render");
  }
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(project.id)) throw new Error("Invalid project id");

  await fs.mkdir(RENDERED_DIR, { recursive: true });
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "clipora-render-"));

  try {
    const durations = [];
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i];
      const audioPath = resolveAssetPath(scene.audioUrl);
      if (!resolveAssetPath(scene.imageUrl) || !audioPath) {
        throw new Error(`Generate the illustration and voiceover for scene ${i + 1} before exporting.`);
      }
      const audioDuration = project.recording?.id ? scene.audioDuration : await measureAudioDuration(audioPath);
      if (!(audioDuration > 0)) throw new Error("Apply recording timestamps before exporting.");
      durations.push(audioDuration);
    }
    // Fail early with a clear message instead of halfway through the render.
    if (scenes.some(scene => scene.caption?.trim())) captionFont();

    const frames = frameCounts(durations);
    const segments = [];
    for (let i = 0; i < scenes.length; i++) {
      segments.push(await renderSceneSegment({
        scene: scenes[i],
        index: i,
        frames: frames[i],
        tempDir,
        aspectRatio: project.aspectRatio || "9:16",
      }));
    }

    const finalPath = path.join(RENDERED_DIR, `${project.id}.mp4`);
    const assembledPath = path.join(tempDir, "assembled.mp4");
    const outputTemp = path.join(tempDir, "final.mp4");

    if (project.recording?.id) {
      // Video track from the scenes, audio from the original recording in one piece.
      await concatSegments(segments, assembledPath, tempDir, true);
      const master = recordingPath(project.id, project.recording.id);
      await new Promise((resolve, reject) => {
        ffmpeg().input(assembledPath).input(master)
          .outputOptions(["-map 0:v:0", "-map 1:a:0", "-c:v copy", "-c:a aac", "-shortest", "-movflags +faststart"])
          .output(outputTemp).on("end", resolve).on("error", reject).run();
      });
    } else if (segments.length === 1) {
      await new Promise((resolve, reject) => {
        ffmpeg().input(segments[0]).outputOptions(["-c copy", "-movflags +faststart"])
          .output(outputTemp).on("end", resolve).on("error", reject).run();
      });
    } else {
      await concatSegments(segments, outputTemp, tempDir, false);
    }
    // Copy into place last so a failed render never leaves a half-written public file.
    await fs.copyFile(outputTemp, finalPath);

    return `/rendered/${project.id}.mp4?v=${Date.now()}`;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
