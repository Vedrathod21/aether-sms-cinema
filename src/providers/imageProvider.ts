/**
 * Cloud Dynasty · Aether Director
 * Modular Image Generation Provider Architecture
 * Default: ProceduralCinemaProvider (offline, zero credentials required, 10 visual styles, multi-variation).
 * Optional: ExternalHttpImageAdapter (configurable via server-side env vars; never faked).
 */

import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config/env.js";
import { generateFrame } from "../frameGenerator.js";
import type { Scene, VisualStyle } from "../sceneEngine.js";

export interface ImageGenerateOptions {
  size?: [number, number];
  style?: VisualStyle;
  seedOffset?: number;
  referenceNote?: string;
}

export interface ImageProviderInfo {
  id: string;
  name: string;
  mode: "local" | "external";
  configured: boolean;
  styles: VisualStyle[];
  capabilities: string[];
}

export interface ImageProvider {
  readonly info: ImageProviderInfo;
  generateSceneImage(
    scene: Scene,
    outputPath: string,
    options?: ImageGenerateOptions
  ): Promise<string>;
}

const ALL_STYLES: VisualStyle[] = [
  "cinematic",
  "photoreal",
  "anime",
  "3d",
  "fantasy",
  "scifi",
  "horror",
  "documentary",
  "historical",
  "commercial",
];

export class ProceduralCinemaProvider implements ImageProvider {
  public readonly info: ImageProviderInfo = {
    id: "procedural-local",
    name: "Procedural Cinema Engine",
    mode: "local",
    configured: true,
    styles: ALL_STYLES,
    capabilities: ["10_styles", "scene_regeneration", "seed_variations", "offline"],
  };

  async generateSceneImage(
    scene: Scene,
    outputPath: string,
    options: ImageGenerateOptions = {}
  ): Promise<string> {
    const size = options.size ?? [1280, 720];
    const styledScene: Scene = options.style
      ? { ...scene, style: options.style }
      : scene;
    const styleLabel = (styledScene.style || "cinematic").toUpperCase();
    const brand =
      options.seedOffset && options.seedOffset > 0
        ? `AETHER · ${styleLabel} · VAR ${options.seedOffset}`
        : `CLOUD DYNASTY · ${styleLabel}`;
    return generateFrame(styledScene, outputPath, size, brand);
  }

  async generateVariations(
    scene: Scene,
    outputDir: string,
    count: number = 3,
    options: ImageGenerateOptions = {}
  ): Promise<string[]> {
    const safeCount = Math.max(1, Math.min(4, count));
    await fs.mkdir(outputDir, { recursive: true });
    const outputs: string[] = [];
    const baseSeed = options.seedOffset ?? 1;
    const baseStyleIdx = Math.max(0, ALL_STYLES.indexOf(options.style ?? scene.style ?? "cinematic"));

    for (let i = 0; i < safeCount; i++) {
      const style = ALL_STYLES[(baseStyleIdx + i) % ALL_STYLES.length];
      const fileName = `scene_${String(scene.index).padStart(2, "0")}_v${i + 1}.jpg`;
      const outPath = path.join(outputDir, fileName);
      await this.generateSceneImage(scene, outPath, {
        ...options,
        style,
        seedOffset: baseSeed + i + 1,
      });
      outputs.push(outPath);
    }
    return outputs;
  }
}

export class ExternalHttpImageAdapter implements ImageProvider {
  public readonly info: ImageProviderInfo = {
    id: "external-http-image",
    name: "External Diffusion HTTP Adapter",
    mode: "external",
    configured: Boolean(config.externalImageUrl && config.externalImageKey),
    styles: ALL_STYLES,
    capabilities: ["text_to_image", "negative_prompt", "aspect_ratio"],
  };

  async generateSceneImage(
    scene: Scene,
    outputPath: string,
    options: ImageGenerateOptions = {}
  ): Promise<string> {
    if (!this.info.configured) {
      throw new Error(
        "External image provider is not configured. Set AETHER_IMAGE_PROVIDER_URL and AETHER_IMAGE_PROVIDER_KEY on the server."
      );
    }
    const [width, height] = options.size ?? [1280, 720];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const res = await fetch(config.externalImageUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.externalImageKey}`,
        },
        body: JSON.stringify({
          prompt: scene.visual_prompt || scene.description,
          negative_prompt: scene.negative_prompt || "",
          style: options.style ?? scene.style ?? "cinematic",
          width,
          height,
          seed_offset: options.seedOffset ?? 0,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`External image provider returned HTTP ${res.status}`);
      }
      await fs.mkdir(path.dirname(outputPath), { recursive: true });
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const data = (await res.json()) as { image_base64?: string };
        if (!data.image_base64) {
          throw new Error("External image response missing image_base64 field");
        }
        await fs.writeFile(outputPath, Buffer.from(data.image_base64, "base64"));
      } else {
        const buf = Buffer.from(await res.arrayBuffer());
        await fs.writeFile(outputPath, buf);
      }
      return outputPath;
    } finally {
      clearTimeout(timer);
    }
  }
}

export function getImageProviders(): ImageProvider[] {
  return [new ProceduralCinemaProvider(), new ExternalHttpImageAdapter()];
}

export function getActiveImageProvider(): ProceduralCinemaProvider {
  return new ProceduralCinemaProvider();
}
