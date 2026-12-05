import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ffmpeg from "fluent-ffmpeg";
import ffmpegPath from "ffmpeg-static";

if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../../public");
const ASSETS_DIR = path.join(PUBLIC_DIR, "assets");
const VIDEOS_DIR = path.join(PUBLIC_DIR, "videos");

const PRESET_HEX = {
  mars: "#6488bd",
  city: "#1e293b",
  studio: "#d97706",
  meadow: "#059669",
  space: "#172554",
  paper: "#94a3b8",
};

function escapeDrawtext(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/\n/g, " ");
}

function getArialFontFilter() {
  const winArial = "C:/Windows/Fonts/arial.ttf";
  if (existsSync(winArial)) {
    return "fontfile='C\\:/Windows/Fonts/arial.ttf':";
  }
  return "";
}

function resolveAssetPath(urlPath) {
  if (!urlPath) return null;
  const clean = urlPath.split("?")[0].replace(/^\/+/, "");
  if (clean.startsWith("assets/")) {
    const full = path.join(PUBLIC_DIR, clean);
    return existsSync(full) ? full : null;
  }
  return null;
}

function renderSceneSegment({ projectId, scene, index, tempDir }) {
  return new Promise((resolve, reject) => {
    const duration = Math.max(2, Math.min(20, Number(scene.duration) || 4));
    const outPath = path.join(tempDir, `seg-${String(index).padStart(2, "0")}.mp4`);
    const imagePath = resolveAssetPath(scene.imageUrl);
    const audioPath = resolveAssetPath(scene.audioUrl);
    const fallbackColor = PRESET_HEX[scene.bgPreset] || "#1e293b";

    const cmd = ffmpeg();

    if (imagePath) {
      cmd.input(imagePath).inputOptions(["-loop 1", `-t ${duration}`]);
    } else {
      cmd
        .input(`color=c=${fallbackColor}:s=720x1280:r=30`)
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
      "scale=720:1280:force_original_aspect_ratio=increase",
      "crop=720:1280",
      "setsar=1",
    ];

    if (scene.caption?.trim()) {
      const fontSpec = getArialFontFilter();
      const safeCaption = escapeDrawtext(scene.caption.trim().slice(0, 72));
      vfParts.push(
        `drawtext=${fontSpec}text='${safeCaption}':fontcolor=white:fontsize=30:box=1:boxcolor=black@0.68:boxborderw=14:x=(w-text_w)/2:y=h-190`
      );
    }

    cmd
      .outputOptions([
        "-map 0:v:0",
        "-map 1:a:0",
        "-vf",
        vfParts.join(","),
        "-t",
        String(duration),
        "-r 30",
        "-c:v libx264",
        "-pix_fmt yuv420p",
        "-preset veryfast",
        "-c:a aac",
        "-ar 44100",
        "-ac 2",
        "-shortest",
      ])
      .output(outPath)
      .on("end", () => resolve(outPath))
      .on("error", (err) => reject(err))
      .run();
  });
}

function concatSegments(segmentPaths, finalPath, tempDir) {
  return new Promise(async (resolve, reject) => {
    const listFile = path.join(tempDir, "concat.txt");
    const content = segmentPaths
      .map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
      .join("\n");
    await fs.writeFile(listFile, content, "utf8");

    ffmpeg()
      .input(listFile)
      .inputOptions(["-f concat", "-safe 0"])
      .outputOptions(["-c copy", "-movflags +faststart"])
      .output(finalPath)
      .on("end", () => resolve(finalPath))
      .on("error", (err) => reject(err))
      .run();
  });
}

export async function renderProjectMp4(project) {
  const scenes = project.scenes || [];
  if (scenes.length === 0) {
    throw new Error("Project has no scenes to render");
  }

  await fs.mkdir(VIDEOS_DIR, { recursive: true });
  await fs.mkdir(ASSETS_DIR, { recursive: true });

  const tempDir = path.join(VIDEOS_DIR, `_tmp_${project.id}`);
  await fs.rm(tempDir, { recursive: true, force: true });
  await fs.mkdir(tempDir, { recursive: true });

  try {
    const segments = [];
    for (let i = 0; i < scenes.length; i++) {
      const seg = await renderSceneSegment({
        projectId: project.id,
        scene: scenes[i],
        index: i,
        tempDir,
      });
      segments.push(seg);
    }

    const finalPath = path.join(VIDEOS_DIR, `${project.id}.mp4`);
    if (segments.length === 1) {
      await fs.copyFile(segments[0], finalPath);
    } else {
      await concatSegments(segments, finalPath, tempDir);
    }

    return `/videos/${project.id}.mp4?v=${Date.now()}`;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
