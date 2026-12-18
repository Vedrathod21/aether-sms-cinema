/**
 * Cloud Dynasty · Aether Director
 * Modular Video Provider Adapter Interface
 */

import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config/env.js";
import type { Scene } from "../sceneEngine.js";
import {
  buildPreview2G,
  buildThumbnail,
  buildVideo,
  type RenderOptions,
} from "../videoBuilder.js";

export interface VideoProviderInfo {
  id: string;
  name: string;
  mode: "local" | "external";
  configured: boolean;
  presets: string[];
}

export interface VideoProvider {
  readonly info: VideoProviderInfo;
  renderVideo(
    framePaths: string[],
    scenes: Scene[],
    outputPath: string,
    options?: RenderOptions
  ): Promise<string>;
  create2gPreview(inputPath: string, outputPath: string): Promise<string>;
  createThumbnail(inputPath: string, outputPath: string): Promise<string>;
}

export class FfmpegLocalVideoProvider implements VideoProvider {
  public readonly info: VideoProviderInfo = {
    id: "ffmpeg-local",
    name: "FFmpeg Local Cinema Renderer",
    mode: "local",
    configured: true,
    presets: [
      "480p",
      "720p",
      "1080p",
      "2160p",
      "16:9",
      "9:16",
      "1:1",
      "web_hd",
      "social_vertical",
      "cinema_4k",
      "sms_2g",
      "ken_burns",
      "xfade_transitions",
      "color_grading",
      "watermark",
      "intro_outro",
    ],
  };

  async renderVideo(
    framePaths: string[],
    scenes: Scene[],
    outputPath: string,
    options?: RenderOptions
  ): Promise<string> {
    return buildVideo(framePaths, scenes, outputPath, options);
  }

  async create2gPreview(inputPath: string, outputPath: string): Promise<string> {
    return buildPreview2G(inputPath, outputPath);
  }

  async createThumbnail(inputPath: string, outputPath: string): Promise<string> {
    return buildThumbnail(inputPath, outputPath);
  }
}

export class ExternalHttpVideoAdapter implements VideoProvider {
  public readonly info: VideoProviderInfo = {
    id: "external-http-video",
    name: "External Video Generation Adapter",
    mode: "external",
    configured: Boolean(config.externalVideoUrl && config.externalVideoKey),
    presets: ["text_to_video", "image_to_video"],
  };

  async renderVideo(
    _framePaths: string[],
    scenes: Scene[],
    outputPath: string,
    options?: RenderOptions
  ): Promise<string> {
    if (!this.info.configured) {
      throw new Error(
        "External video provider is not configured. Set AETHER_VIDEO_PROVIDER_URL and AETHER_VIDEO_PROVIDER_KEY on the server."
      );
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const res = await fetch(config.externalVideoUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.externalVideoKey}`,
        },
        body: JSON.stringify({
          scenes: scenes.map((s) => ({
            prompt: s.visual_prompt || s.description,
            duration_sec: s.duration_sec,
            camera: s.camera,
          })),
          aspect_ratio: options?.aspectRatio ?? "16:9",
          resolution: options?.resolution ?? "720p",
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`External video provider returned HTTP ${res.status}`);
      }
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      const buf = Buffer.from(await res.arrayBuffer());
      await fs.writeFile(outputPath, buf);
      return outputPath;
    } finally {
      clearTimeout(timer);
    }
  }

  async create2gPreview(): Promise<string> {
    throw new Error("External video provider does not supply local 2G transcoding.");
  }

  async createThumbnail(): Promise<string> {
    throw new Error("External video provider does not supply local thumbnailing.");
  }
}

export function getVideoProviders(): VideoProvider[] {
  return [new FfmpegLocalVideoProvider(), new ExternalHttpVideoAdapter()];
}

export function getActiveVideoProvider(): VideoProvider {
  return new FfmpegLocalVideoProvider();
}
