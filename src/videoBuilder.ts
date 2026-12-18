/**
 * Cloud Dynasty · Aether Director
 * Video Builder — stitches scene frames into a short cinematic MP4 using ffmpeg.
 */

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { Scene } from "./sceneEngine.js";

const execFileAsync = promisify(execFile);

function escapeConcatPath(p: string): string {
  return p.replace(/'/g, "'\\''");
}

export interface VideoProbe {
  format?: {
    duration?: string;
    format_name?: string;
    [key: string]: unknown;
  };
  streams?: unknown[];
  error?: string;
}

/**
 * Create an MP4 by holding each frame for the scene's duration_sec.
 * Uses ffmpeg concat demuxer for reliability on low-resource devices.
 */
export async function buildVideo(
  framePaths: string[],
  scenes: Scene[],
  outputPath: string,
  fps = 24,
  resolution = "1280x720"
): Promise<string> {
  if (framePaths.length === 0) {
    throw new Error("No frames provided");
  }

  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  const match = resolution.match(/^(\d+)x(\d+)$/);
  const w = match ? match[1] : "1280";
  const h = match ? match[2] : "720";
  const vf = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`;

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-ffmpeg-"));
  try {
    const listFile = path.join(tmpDir, "concat.txt");
    const lines: string[] = [];

    for (let i = 0; i < framePaths.length; i++) {
      const absFrame = path.resolve(framePaths[i]);
      const scene = scenes[i];
      const duration = Math.max(1.0, Number(scene?.duration_sec ?? 3.0));
      lines.push(`file '${escapeConcatPath(absFrame)}'`);
      lines.push(`duration ${duration}`);
    }

    // Repeat last frame (ffmpeg concat demuxer requirement)
    const lastAbs = path.resolve(framePaths[framePaths.length - 1]);
    lines.push(`file '${escapeConcatPath(lastAbs)}'`);

    await fs.writeFile(listFile, lines.join("\n"), "utf-8");

    const args = [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
      "-vf",
      vf,
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-r",
      String(fps),
      "-movflags",
      "+faststart",
      outputPath,
    ];

    try {
      await execFileAsync("ffmpeg", args, {
        timeout: 120_000,
        maxBuffer: 4 * 1024 * 1024,
      });
    } catch (err: unknown) {
      const stderr =
        err && typeof err === "object" && "stderr" in err
          ? String((err as { stderr?: unknown }).stderr ?? "")
          : String(err);
      throw new Error(`ffmpeg failed:\n${stderr.slice(-800)}`);
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }

  const stat = await fs.stat(outputPath);
  if (!stat.isFile() || stat.size < 1000) {
    throw new Error("Video file was not created or is too small");
  }

  return outputPath;
}

/**
 * Return basic metadata via ffprobe.
 */
export async function probeVideo(filePath: string): Promise<VideoProbe> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      { timeout: 30_000 }
    );
    return JSON.parse(stdout) as VideoProbe;
  } catch (err: unknown) {
    return {
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
