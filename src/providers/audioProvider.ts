/**
 * Cloud Dynasty · Aether Director
 * Modular Audio, SFX, Mixing & Subtitle Provider Architecture
 * Synthesizes subtle mood-matched ambient sound beds & SFX pulses locally via ffmpeg lavfi
 * (zero copyrighted assets, works completely offline) + multi-track mixing + SRT generation.
 */

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "../config/env.js";
import type { Scene } from "../sceneEngine.js";

const execFileAsync = promisify(execFile);

export interface AudioProviderInfo {
  id: string;
  name: string;
  mode: "local" | "external";
  configured: boolean;
  capabilities: string[];
}

export interface AudioProvider {
  readonly info: AudioProviderInfo;
  generateAmbientBed(
    totalDurationSec: number,
    primaryMood: string,
    outputPath: string
  ): Promise<string>;
}

const MOOD_FREQS: Record<string, [number, number]> = {
  cinematic: [110, 164.8],
  dramatic: [98, 146.8],
  ethereal: [130.8, 196.0],
  tense: [82.4, 116.5],
  warm: [146.8, 220.0],
  mysterious: [103.8, 155.6],
  void: [65.4, 98.0],
};

function formatSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const p = (n: number, len = 2) => String(n).padStart(len, "0");
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}

export async function generateSrtSubtitles(
  scenes: Scene[],
  outputPath: string,
  startOffsetSec: number = 0
): Promise<string> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  let cursor = Math.max(0, startOffsetSec);
  const blocks: string[] = [];
  for (const scene of scenes) {
    const start = cursor;
    const dur = Math.max(1.5, Number(scene.duration_sec || 3.0));
    const end = cursor + dur;
    cursor = end;
    const text = (scene.voiceover || scene.description || scene.title).slice(0, 140);
    blocks.push(`${scene.index}\n${formatSrtTime(start)} --> ${formatSrtTime(end - 0.15)}\n${text}`);
  }
  await fs.writeFile(outputPath, blocks.join("\n\n") + "\n", "utf-8");
  return outputPath;
}

/**
 * Generates a subtle atmospheric SFX layer (soft rain/wind noise + low pulse)
 * matching detected scene motifs offline via ffmpeg lavfi.
 */
export async function generateSfxTrack(
  scenes: Scene[],
  totalDurationSec: number,
  outputPath: string
): Promise<string> {
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  const dur = Math.max(2, Math.min(90, Number(totalDurationSec) || 6));
  const motifs = new Set(scenes.flatMap((s) => s.motifs || []));
  const hasRain = motifs.has("rain") || motifs.has("ocean") || motifs.has("storm");
  const hasPhone = motifs.has("phone");

  const fadeOutStart = Math.max(0.2, dur - 1.0).toFixed(2);
  let inputExpr: string;
  let filterChain: string;

  if (hasRain) {
    inputExpr = `anoisesrc=color=pink:amplitude=0.045:sample_rate=22050:duration=${dur.toFixed(2)}`;
    filterChain = `lowpass=f=1100,highpass=f=180,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.0`;
  } else if (hasPhone) {
    inputExpr = `aevalsrc=0.03*sin(2*PI*880*t)*gt(sin(2*PI*0.35*t),0.96)+0.015*sin(2*PI*220*t):s=22050:d=${dur.toFixed(2)}`;
    filterChain = `lowpass=f=2400,afade=t=in:st=0:d=0.5,afade=t=out:st=${fadeOutStart}:d=1.0`;
  } else {
    inputExpr = `anoisesrc=color=brown:amplitude=0.025:sample_rate=22050:duration=${dur.toFixed(2)}`;
    filterChain = `lowpass=f=600,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.0`;
  }

  await execFileAsync(
    "ffmpeg",
    [
      "-y",
      "-f",
      "lavfi",
      "-i",
      inputExpr,
      "-af",
      filterChain,
      "-c:a",
      "aac",
      "-b:a",
      "48k",
      outputPath,
    ],
    { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 }
  );
  return outputPath;
}

/**
 * Mixes 2+ audio tracks (e.g. ambient score + SFX + optional voiceover)
 * with balanced gains and EBU R128 loudness normalization.
 */
export async function mixAudioTracks(
  tracks: Array<{ path: string; volume?: number }>,
  outputPath: string
): Promise<string> {
  const valid = tracks.filter((t) => Boolean(t.path));
  if (valid.length === 0) {
    throw new Error("At least one audio track is required for mixing");
  }
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  if (valid.length === 1) {
    await fs.copyFile(valid[0].path, outputPath);
    return outputPath;
  }

  const args: string[] = ["-y"];
  const filterParts: string[] = [];
  const labels: string[] = [];

  valid.forEach((t, idx) => {
    args.push("-i", path.resolve(t.path));
    const vol = Math.max(0.05, Math.min(2.0, t.volume ?? 1.0)).toFixed(2);
    filterParts.push(`[${idx}:a]volume=${vol}[a${idx}]`);
    labels.push(`[a${idx}]`);
  });

  filterParts.push(
    `${labels.join("")}amix=inputs=${valid.length}:duration=longest:dropout_transition=2,loudnorm=I=-20:TP=-1.5:LRA=9[out]`
  );

  args.push(
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[out]",
    "-c:a",
    "aac",
    "-b:a",
    "80k",
    outputPath
  );

  await execFileAsync("ffmpeg", args, {
    timeout: 45_000,
    maxBuffer: 2 * 1024 * 1024,
  });
  return outputPath;
}

export class FfmpegAmbientAudioProvider implements AudioProvider {
  public readonly info: AudioProviderInfo = {
    id: "ffmpeg-ambient",
    name: "FFmpeg Ambient & SFX Synthesizer",
    mode: "local",
    configured: true,
    capabilities: [
      "ambient_score",
      "atmospheric_sfx",
      "multitrack_mix",
      "srt_subtitles",
      "loudness_norm",
    ],
  };

  async generateAmbientBed(
    totalDurationSec: number,
    primaryMood: string,
    outputPath: string
  ): Promise<string> {
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    const [f1, f2] = MOOD_FREQS[primaryMood] ?? MOOD_FREQS.cinematic;
    const dur = Math.max(2, Math.min(90, Number(totalDurationSec) || 6));
    const fadeOutStart = Math.max(0.2, dur - 1.2).toFixed(2);
    const expr = `0.07*sin(2*PI*${f1}*t)+0.04*sin(2*PI*${f2}*t)+0.015*sin(2*PI*${(f1 * 0.5).toFixed(1)}*t)`;

    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-f",
        "lavfi",
        "-i",
        `aevalsrc=${expr}:s=22050:d=${dur.toFixed(2)}`,
        "-af",
        `afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutStart}:d=1.2,loudnorm=I=-24:TP=-2:LRA=7`,
        "-c:a",
        "aac",
        "-b:a",
        "64k",
        outputPath,
      ],
      { timeout: 30_000, maxBuffer: 2 * 1024 * 1024 }
    );
    return outputPath;
  }
}

export class ExternalTtsAdapter implements AudioProvider {
  public readonly info: AudioProviderInfo = {
    id: "external-tts",
    name: "External TTS Voice Adapter",
    mode: "external",
    configured: Boolean(config.externalTtsUrl && config.externalTtsKey),
    capabilities: ["tts", "multilingual_narration", "voice_profiles"],
  };

  async synthesizeSpeech(
    text: string,
    voiceProfile: string,
    outputPath: string
  ): Promise<string> {
    if (!this.info.configured) {
      throw new Error(
        "External TTS provider is not configured. Set AETHER_TTS_PROVIDER_URL and AETHER_TTS_PROVIDER_KEY on the server."
      );
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch(config.externalTtsUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.externalTtsKey}`,
        },
        body: JSON.stringify({ text, voice_profile: voiceProfile }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`External TTS provider returned HTTP ${res.status}`);
      }
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      const buf = Buffer.from(await res.arrayBuffer());
      await fs.writeFile(outputPath, buf);
      return outputPath;
    } finally {
      clearTimeout(timer);
    }
  }

  async generateAmbientBed(): Promise<string> {
    throw new Error(
      "External TTS provider handles speech synthesis; use FfmpegAmbientAudioProvider for ambient beds."
    );
  }
}

export function getAudioProviders(): AudioProvider[] {
  return [new FfmpegAmbientAudioProvider(), new ExternalTtsAdapter()];
}

export function getActiveAudioProvider(): AudioProvider {
  return new FfmpegAmbientAudioProvider();
}
