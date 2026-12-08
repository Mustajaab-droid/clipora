import { execFileSync } from "node:child_process";
import ffmpegStatic from "ffmpeg-static";

// FFMPEG_PATH (for example /usr/bin/ffmpeg in Docker) wins over the bundled ffmpeg-static binary.
// The Linux ffmpeg-static build has no drawtext filter, so captions need a system FFmpeg there.
export const ffmpegPath = process.env.FFMPEG_PATH?.trim() || ffmpegStatic || "ffmpeg";

let drawtext;
export function hasDrawtext() {
  if (drawtext === undefined) {
    try {
      drawtext = /\bdrawtext\b/.test(execFileSync(ffmpegPath, ["-hide_banner", "-filters"], { encoding: "utf8", timeout: 10000 }));
    } catch {
      drawtext = false;
    }
  }
  return drawtext;
}
