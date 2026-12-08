import { execFile } from "node:child_process";
import { ffmpegPath } from "./ffmpegBinary.js";

export function measureAudioDuration(file) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, ["-hide_banner", "-i", file, "-f", "null", "-"], { timeout: 30000 }, (error, _stdout, stderr) => {
      if (error) return reject(new Error("Unable to decode voiceover audio."));
      const match = stderr.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/);
      const duration = match && (+match[1] * 3600 + +match[2] * 60 + +match[3]);
      if (duration > 0) resolve(duration);
      else reject(new Error("Unable to measure voiceover duration."));
    });
  });
}
