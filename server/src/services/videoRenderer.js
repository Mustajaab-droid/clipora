import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { ffmpegPath, hasDrawtext } from "./ffmpegBinary.js";
import { localMediaPath, RENDERED_DIR, resolveLocalAsset } from "../storage/projectFiles.js";
import { cloudEnabled, uploadFile } from "../storage/mediaStore.js";
import { measureAudioDuration } from "./audioDuration.js";
import { localRecording } from "./recordedVoice.js";
import { isStickmanStyle } from "./stickmanPrompts.js";

const FPS = 30;
const VALID_XFADES = new Set([
  "fade",
  "wipeleft",
  "wiperight",
  "slideleft",
  "slideright",
  "smoothleft",
  "smoothright",
  "circleopen",
  "dissolve",
]);

// Studio palette shared with the live preview (src/styles/app.css .stage-moment).
const CARD_COLOR = "0xFAF9F6";
const CARD_OPACITY = 0.96;
const INK = "0x161614";
const MUTED = "0x5C5A54";
const ACCENT = "0x1D4ED8";

// Runs FFmpeg. `cwd` lets filter graphs use short relative file names, which avoids
// escaping Windows drive letters (C:) inside filter arguments.
function runFfmpeg(args, cwd) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, ["-y", ...args], { stdio: ["ignore", "pipe", "pipe"], cwd, windowsHide: true });
    let stderr = "";
    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 20000) stderr = stderr.slice(-8000);
    });
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${stderr.slice(-1200)}`));
    });
  });
}

function getDimensions(aspectRatio) {
  if (aspectRatio === "9:16") return { width: 1080, height: 1920 };
  if (aspectRatio === "1:1") return { width: 1080, height: 1080 };
  return { width: 1920, height: 1080 };
}

// ---------------------------------------------------------------------------
// Captions (ASS, burned with libass)
// ---------------------------------------------------------------------------
function escapeAssText(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

function assTime(seconds) {
  const total = Math.max(0, seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = (total % 60).toFixed(2).padStart(5, "0");
  return `${h}:${String(m).padStart(2, "0")}:${s}`;
}

function buildAssSubtitleFile({ assPath, narration, durationSec, width, height }) {
  const clean = String(narration || "").trim();
  const fontSize = width < height ? 54 : 46;
  const marginV = width < height ? 220 : 75;
  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Arial,${fontSize},&H00FFFFFF,&H0000FFFF,&H00101010,&H88000000,-1,0,0,0,100,100,0,0,1,3,1,2,60,60,${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];
  if (clean) lines.push(`Dialogue: 0,${assTime(0.05)},${assTime(durationSec)},Default,,0,0,0,,${escapeAssText(clean)}`);
  fs.writeFileSync(assPath, lines.join("\n"), "utf8");
}

// ---------------------------------------------------------------------------
// Camera motion (2D Ken Burns with zoompan)
// ---------------------------------------------------------------------------
export const SLOW_ZOOM_SECONDS = 5;

// Zoom and pan curves per motion. P runs from 0 to 1 across the shot. The live preview uses
// the same numbers in CSS (see .motion-* in src/styles/app.css).
export function cameraCurve(bgMotion, duration) {
  const center = { x: "iw/2-(iw/zoom/2)", y: "ih/2-(ih/zoom/2)" };
  switch (bgMotion) {
    case "push":
      return { z: "1+0.12*P", ...center };
    case "pull":
      return { z: "1.12-0.12*P", ...center };
    case "slide-left":
      return { z: "1.10", x: "(iw-iw/zoom)*P", y: center.y };
    case "slide-right":
      return { z: "1.10", x: "(iw-iw/zoom)*(1-P)", y: center.y };
    case "zoom-in":
      return { z: "1+0.06*P", ...center };
    case "hold":
      return { z: "1", ...center };
    default:
      // A still shot: long ones get a barely visible zoom so the frame never feels frozen.
      return duration >= SLOW_ZOOM_SECONDS ? { z: "1+0.04*P", ...center } : { z: "1", ...center };
  }
}

// Builds a smooth zoompan chain. The image is upscaled 2x first, so zoompan's whole-pixel
// rounding becomes half an output pixel and the motion does not shudder.
export function buildKenBurnsFilter({ bgMotion, duration, width, height, fps = FPS }) {
  const frames = Math.max(2, Math.round(duration * fps));
  const upW = width * 2;
  const upH = height * 2;
  const progress = `(on/${frames - 1})`;
  const curve = cameraCurve(bgMotion, duration);
  const expr = value => value.replace(/P/g, progress);
  return [
    `scale=${upW}:${upH}:force_original_aspect_ratio=increase`,
    `crop=${upW}:${upH}`,
    "setsar=1",
    `zoompan=z='${expr(curve.z)}':x='${expr(curve.x)}':y='${expr(curve.y)}':d=${frames}:s=${width}x${height}:fps=${fps}`,
  ].join(",");
}

// ---------------------------------------------------------------------------
// Motion graphic moments (headline / stat / quote cards burned with drawtext)
// ---------------------------------------------------------------------------
const FONT_CANDIDATES = {
  bold: [
    "C:/Windows/Fonts/segoeuib.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/Library/Fonts/Arial Bold.ttf",
  ],
  regular: [
    "C:/Windows/Fonts/segoeui.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial.ttf",
  ],
};

// CAPTION_FONT (if set) is the regular face; bold prefers a real bold system font, then CAPTION_FONT.
export function findFont(weight = "regular") {
  const custom = process.env.CAPTION_FONT?.trim();
  const customFont = custom && fs.existsSync(custom) ? custom : null;
  if (weight === "regular" && customFont) return customFont;
  return FONT_CANDIDATES[weight].find(file => fs.existsSync(file)) || customFont;
}

function greedyWrap(words, limit) {
  const lines = [];
  for (const word of words) {
    const last = lines.at(-1);
    if (last !== undefined && (last + " " + word).length <= limit) lines[lines.length - 1] = last + " " + word;
    else lines.push(word.length > limit ? word.slice(0, limit) : word);
  }
  return lines;
}

// Wraps text into balanced lines of at most `limit` characters (whole words), up to `maxLines`.
// Balanced means "How Rome / spent its day" rather than "How Rome spent its / day".
export function wrapText(text, limit, maxLines = 3) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  let lines = greedyWrap(words, limit);
  if (lines.length > 1 && lines.length <= maxLines) {
    const total = words.join(" ").length;
    const longest = Math.max(...words.map(word => word.length));
    for (let width = Math.max(longest, Math.ceil(total / lines.length)); width < limit; width++) {
      const balanced = greedyWrap(words, width);
      if (balanced.length <= lines.length) {
        lines = balanced;
        break;
      }
    }
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, "") + "…";
    return kept;
  }
  return lines;
}

// Card size and text lines for a moment, in output pixels. Shared by the renderer and tests.
export function momentLayout(moment, width, height) {
  const kind = moment?.kind;
  const value = String(moment?.value || "").trim();
  const label = String(moment?.label || "").trim();
  if (!["headline", "stat", "quote"].includes(kind) || !value) return null;
  const unit = Math.min(width, height);
  const pad = Math.round(unit * 0.045);
  const accent = Math.max(6, Math.round(unit * 0.008));
  const maxCard = Math.round(width * 0.86);
  const charWidth = 0.6; // average glyph width as a share of the font size (bold sans)
  const textMax = maxCard - pad * 2 - accent;
  const fit = size => Math.max(8, Math.floor(textMax / (size * charWidth)));

  const blocks = [];
  if (kind === "stat") {
    const size = Math.round(unit * (value.length > 10 ? 0.075 : 0.11));
    blocks.push({ lines: wrapText(value, fit(size), 1), size, color: INK, bold: true });
    if (label) blocks.push({ lines: wrapText(label, fit(Math.round(unit * 0.036)), 2), size: Math.round(unit * 0.036), color: MUTED, bold: false });
  } else if (kind === "headline") {
    if (label) blocks.push({ lines: wrapText(label, fit(Math.round(unit * 0.03)), 1), size: Math.round(unit * 0.03), color: MUTED, bold: false });
    const size = Math.round(unit * 0.062);
    blocks.push({ lines: wrapText(value, fit(size), 3), size, color: INK, bold: true });
  } else {
    const size = Math.round(unit * 0.05);
    blocks.push({ lines: wrapText(`“${value.replace(/^["“]|["”]$/g, "")}”`, fit(size), 4), size, color: INK, bold: true });
    if (label) blocks.push({ lines: wrapText("— " + label, fit(Math.round(unit * 0.032)), 1), size: Math.round(unit * 0.032), color: MUTED, bold: false });
  }

  const widest = Math.max(...blocks.flatMap(block => block.lines.map(line => line.length * block.size * charWidth)));
  const cardW = Math.min(maxCard, Math.max(Math.round(unit * 0.42), Math.round(widest + pad * 2 + accent)));
  const lines = [];
  let cursor = pad;
  blocks.forEach((block, index) => {
    if (index > 0) cursor += Math.round(unit * 0.018);
    for (const text of block.lines) {
      lines.push({ text, size: block.size, color: block.color, bold: block.bold, y: cursor });
      cursor += Math.round(block.size * 1.22);
    }
  });
  const cardH = cursor + pad - Math.round(blocks.at(-1).size * 0.22);
  const x = Math.round((width - cardW) / 2);
  const y = Math.round(height * (height > width ? 0.13 : 0.09));
  return { x, y, width: cardW, height: cardH, accent, pad, lines };
}

// Returns extra FFmpeg inputs and filter steps that draw the moment card over `[base]`.
export function momentFilters({ layout, duration, tempDir, index, fonts, inputIndex }) {
  const fade = "if(lt(t,0.15),0,if(lt(t,0.45),(t-0.15)/0.3,1))";
  const input = ["-f", "lavfi", "-i", `color=c=${CARD_COLOR}:s=${layout.width}x${layout.height}:r=${FPS}:d=${duration.toFixed(3)}`];
  const steps = [
    `[${inputIndex}:v]format=rgba,colorchannelmixer=aa=${CARD_OPACITY},` +
      `drawbox=x=0:y=0:w=${layout.accent}:h=ih:color=${ACCENT}:t=fill,` +
      `fade=t=in:st=0.15:d=0.3:alpha=1[card]`,
    `[base][card]overlay=x=${layout.x}:y=${layout.y}:eof_action=pass[carded]`,
  ];
  let previous = "[carded]";
  layout.lines.forEach((line, lineIndex) => {
    const file = `moment_${String(index).padStart(3, "0")}_${lineIndex}.txt`;
    fs.writeFileSync(path.join(tempDir, file), line.text, "utf8");
    const next = lineIndex === layout.lines.length - 1 ? "[momented]" : `[m${lineIndex}]`;
    // expansion=none: "73%" must be drawn literally, not read as a %{...} expansion.
    steps.push(`${previous}drawtext=fontfile=${line.bold ? fonts.bold : fonts.regular}:textfile=${file}:expansion=none:` +
      `fontsize=${line.size}:fontcolor=${line.color}:x=${layout.x + layout.accent + layout.pad}:y=${layout.y + line.y}:` +
      `alpha='${fade}'${next}`);
    previous = next;
  });
  return { input, steps, output: "[momented]" };
}

// Copies the caption fonts into the render folder once, so drawtext can use plain relative names.
function prepareFonts(tempDir) {
  if (!hasDrawtext()) return null;
  const bold = findFont("bold");
  const regular = findFont("regular") || bold;
  if (!bold || !regular) return null;
  fs.copyFileSync(bold, path.join(tempDir, "font-bold" + path.extname(bold)));
  fs.copyFileSync(regular, path.join(tempDir, "font-regular" + path.extname(regular)));
  return { bold: "font-bold" + path.extname(bold), regular: "font-regular" + path.extname(regular) };
}

// ---------------------------------------------------------------------------
// Scene clips and joining
// ---------------------------------------------------------------------------
async function renderSceneClip({ scene, index, tempDir, width, height, fps, tailPadSec, fonts, captionsEnabled }) {
  const baseDuration = Math.max(0.1, Number(scene.durationSec) || 3.5);
  const clipDuration = Number((baseDuration + tailPadSec).toFixed(3));
  const name = `scene_${String(index).padStart(3, "0")}`;
  const outPath = path.join(tempDir, `${name}.mp4`);
  const assFile = `${name}.ass`;
  if (captionsEnabled) {
    buildAssSubtitleFile({ assPath: path.join(tempDir, assFile), narration: scene.narration, durationSec: baseDuration, width, height });
  }

  const hasImage = scene.imagePath && fs.existsSync(scene.imagePath);
  const hasAudio = scene.audioPath && fs.existsSync(scene.audioPath);
  const inputs = [];
  if (hasImage) {
    // A single still frame: zoompan turns it into exactly the needed number of frames.
    inputs.push("-i", scene.imagePath);
  } else {
    const bgHex = String(scene.accentColor || "#1e293b").replace("#", "0x");
    inputs.push("-f", "lavfi", "-t", String(clipDuration), "-i", `color=c=${bgHex}:s=${width}x${height}:r=${fps}`);
  }
  if (hasAudio) inputs.push("-i", scene.audioPath);
  else inputs.push("-f", "lavfi", "-t", String(clipDuration), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100");

  const motion = hasImage
    ? buildKenBurnsFilter({ bgMotion: scene.bgMotion || "none", duration: clipDuration, width, height, fps })
    : `scale=${width}:${height},setsar=1,fps=${fps}`;
  const graph = [`[0:v]${motion}${captionsEnabled ? `,ass=${assFile}` : ""}[base]`];
  let videoOut = "[base]";
  const layout = fonts ? momentLayout(scene.moment, width, height) : null;
  if (layout) {
    const moment = momentFilters({ layout, duration: clipDuration, tempDir, index, fonts, inputIndex: 2 });
    inputs.push(...moment.input);
    graph.push(...moment.steps);
    videoOut = moment.output;
  }
  graph.push(`${videoOut}format=yuv420p[v]`);
  // Pad audio to the exact clip length so a crossfade never cuts off spoken words.
  graph.push(`[1:a]aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=${clipDuration}[a]`);

  await runFfmpeg([
    ...inputs,
    "-filter_complex", graph.join(";"),
    "-map", "[v]", "-map", "[a]",
    "-t", String(clipDuration),
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "20",
    "-c:a", "aac", "-b:a", "160k",
    path.basename(outPath),
  ], tempDir);

  return {
    clipPath: outPath,
    clipDuration,
    transition: VALID_XFADES.has(scene.transition) ? scene.transition : "fade",
  };
}

async function concatSegmentsPlain(clipPaths, outputPath, tempDir) {
  const listPath = path.join(tempDir, "segments.txt");
  fs.writeFileSync(listPath, clipPaths.map(p => `file '${path.basename(p)}'`).join("\n"), "utf8");
  // Every segment comes from the same encoder settings, so video is copied; audio is re-encoded
  // once so segment boundaries stay gapless.
  await runFfmpeg([
    "-f", "concat", "-safe", "0", "-i", "segments.txt",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
    outputPath,
  ], tempDir);
}

async function joinBatchWithXfade(batchItems, transDur, outputPath) {
  if (batchItems.length === 1) {
    fs.copyFileSync(batchItems[0].clipPath, outputPath);
    return batchItems[0].clipDuration;
  }
  const inputs = [];
  batchItems.forEach((item) => inputs.push("-i", item.clipPath));
  const filters = [];
  let prevV = "[0:v]";
  let prevA = "[0:a]";
  let timelineCursor = batchItems[0].clipDuration;
  for (let i = 1; i < batchItems.length; i += 1) {
    const item = batchItems[i];
    const safeTrans = Math.min(transDur, item.clipDuration * 0.4, timelineCursor * 0.4);
    const offset = Math.max(0.1, Number((timelineCursor - safeTrans).toFixed(3)));
    const nextV = i === batchItems.length - 1 ? "[outv]" : `[v${i}]`;
    const nextA = i === batchItems.length - 1 ? "[outa]" : `[a${i}]`;
    filters.push(`${prevV}[${i}:v]xfade=transition=${item.transition}:duration=${safeTrans}:offset=${offset}${nextV}`);
    filters.push(`${prevA}[${i}:a]acrossfade=d=${safeTrans}:c1=tri:c2=tri${nextA}`);
    prevV = nextV;
    prevA = nextA;
    timelineCursor = Number((offset + item.clipDuration).toFixed(3));
  }
  await runFfmpeg([
    ...inputs,
    "-filter_complex", filters.join(";"),
    "-map", "[outv]", "-map", "[outa]",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "20",
    "-c:a", "aac", "-b:a", "160k",
    outputPath,
  ]);
  return timelineCursor;
}

async function concatSegmentsWithTransitions(renderedClips, tempDir, outputPath, transDur) {
  if (renderedClips.length === 1) {
    fs.copyFileSync(renderedClips[0].clipPath, outputPath);
    return;
  }
  try {
    // Process in chunks of 8 clips so long videos never hit FFmpeg filter graph limits
    const CHUNK_SIZE = 8;
    if (renderedClips.length <= CHUNK_SIZE) {
      await joinBatchWithXfade(renderedClips, transDur, outputPath);
      return;
    }
    const superClips = [];
    for (let i = 0; i < renderedClips.length; i += CHUNK_SIZE) {
      const slice = renderedClips.slice(i, i + CHUNK_SIZE);
      const batchOut = path.join(tempDir, `batch_${i}.mp4`);
      const batchDur = await joinBatchWithXfade(slice, transDur, batchOut);
      superClips.push({ clipPath: batchOut, clipDuration: batchDur, transition: slice[0].transition || "fade" });
    }
    await joinBatchWithXfade(superClips, transDur, outputPath);
  } catch (err) {
    console.warn("xfade failed, falling back to clean concat:", err.message);
    await concatSegmentsPlain(renderedClips.map((c) => c.clipPath), outputPath, tempDir);
  }
}

export function frameCounts(durations, fps = FPS) {
  let elapsed = 0;
  let frames = 0;
  return durations.map(duration => {
    elapsed += duration;
    const next = Math.max(frames + 1, Math.round(elapsed * fps));
    const count = next - frames;
    frames = next;
    return count;
  });
}

export async function renderProjectVideo({ project, outputDir }) {
  fs.mkdirSync(outputDir, { recursive: true });
  const tempDir = path.join(outputDir, `tmp_${project.id}_${Date.now()}`);
  fs.mkdirSync(tempDir, { recursive: true });

  const { width, height } = getDimensions(project.aspectRatio);
  const fps = FPS;
  const useHardCuts = isStickmanStyle(project.style);
  const transDur = useHardCuts ? 0 : 0.4;
  const scenes = Array.isArray(project.scenes) ? project.scenes : [];
  if (!scenes.length) throw new Error("Cannot render video with zero scenes.");

  try {
    const needsMoments = scenes.some(scene => momentLayout(scene.moment, width, height));
    const fonts = needsMoments ? prepareFonts(tempDir) : null;
    if (needsMoments && !fonts) {
      console.warn("[render] Moment cards skipped: FFmpeg has no drawtext filter or no font was found. Set FFMPEG_PATH or CAPTION_FONT.");
    }
    const renderedClips = [];
    const counts = frameCounts(scenes.map(scene => Math.max(0.1, Number(scene.durationSec) || 3.5)), fps);
    for (let i = 0; i < scenes.length; i += 1) {
      const isLast = i === scenes.length - 1;
      // Add transDur tail pad on non-final scenes so xfade overlap preserves 100% of voiceover
      renderedClips.push(await renderSceneClip({
        scene: { ...scenes[i], durationSec: counts[i] / fps },
        index: i, tempDir, width, height, fps, fonts, captionsEnabled: project.captionsEnabled !== false,
        tailPadSec: isLast ? 0 : transDur,
      }));
    }

    const finalFilename = `${project.id}_${Date.now()}.mp4`;
    const finalPath = path.join(outputDir, finalFilename);
    if (useHardCuts) await concatSegmentsPlain(renderedClips.map(clip => clip.clipPath), finalPath, tempDir);
    else await concatSegmentsWithTransitions(renderedClips, tempDir, finalPath, transDur);
    return { videoPath: finalPath, videoUrl: `/outputs/${finalFilename}` };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export const resolveAssetPath = resolveLocalAsset;

// Renders the project to MP4. Returns "/rendered/<id>.mp4", or the Cloudinary URL when Cloudinary is set.
export async function renderProjectMp4(project) {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(project.id)) throw new Error("Invalid project ID.");
  // Cloudinary media is downloaded here first, because FFmpeg reads local files. Removed at the end.
  const mediaDir = path.join(RENDERED_DIR, `media_${project.id}_${Date.now()}`);
  fs.mkdirSync(mediaDir, { recursive: true });
  let videoPath = "";
  let muxed = "";
  try {
    const scenes = [];
    for (const [index, scene] of project.scenes.entries()) {
      const imagePath = await localMediaPath(scene.imageUrl, mediaDir);
      const audioPath = await localMediaPath(scene.audioUrl, mediaDir);
      if (!imagePath || !audioPath) throw new Error("Generate an image and voiceover for scene " + (index + 1) + " before exporting.");
      const durationSec = scene.audioDuration > 0 ? scene.audioDuration : await measureAudioDuration(audioPath);
      scenes.push({ ...scene, imagePath, audioPath, durationSec });
    }
    ({ videoPath } = await renderProjectVideo({ project: { ...project, scenes }, outputDir: RENDERED_DIR }));
    muxed = videoPath + ".mux.mp4";
    let output = videoPath;
    if (project.recording?.id) {
      const recording = await localRecording(project.id, project.recording.id, mediaDir);
      await runFfmpeg(["-i", videoPath, "-i", recording,
        "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-movflags", "+faststart", muxed]);
      output = muxed;
    }
    if (cloudEnabled()) return await uploadFile(output, { folder: project.id, name: "video", kind: "video" });
    fs.renameSync(output, path.join(RENDERED_DIR, project.id + ".mp4"));
    return "/rendered/" + project.id + ".mp4";
  } finally {
    if (videoPath) fs.rmSync(videoPath, { force: true });
    if (muxed) fs.rmSync(muxed, { force: true });
    fs.rmSync(mediaDir, { recursive: true, force: true });
  }
}
