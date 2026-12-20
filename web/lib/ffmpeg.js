import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegStatic from "ffmpeg-static";

const run = promisify(execFile);
export const FFMPEG = process.env.FFMPEG_PATH || ffmpegStatic;

export async function ffmpeg(args) {
  try {
    await run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args.map(String)],
      { maxBuffer: 16 * 1024 * 1024 });
  } catch (e) {
    throw new Error("ffmpeg falhou: " + (e.stderr || e.message).slice(0, 500));
  }
}
