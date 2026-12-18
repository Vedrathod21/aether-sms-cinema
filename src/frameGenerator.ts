/**
 * Cloud Dynasty · Aether Director
 * Frame Generator — deterministic cinematic placeholders (Node.js/sharp port).
 * Produces branded frames using the exact Cloud Dynasty design tokens.
 */

import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { Scene } from "./sceneEngine.js";

// Cloud Dynasty palette
export const CD_BLACK = "#030509";
export const CD_MIDNIGHT = "#080F1D";
export const CD_SURFACE = "#101827";
export const CD_IVORY = "#F4F3EF";
export const CD_SILVER = "#D9E0E8";
export const CD_PLATINUM = "#AAB7C8";
export const CD_GOLD = "#C8A96B";
export const CD_BLUE = "#315D91";
export const CD_VIOLET = "#6550A0";

const MOOD_COLORS: Record<string, [number, number, number]> = {
  cinematic: [8, 15, 29],
  dramatic: [20, 10, 30],
  ethereal: [12, 20, 40],
  tense: [30, 12, 12],
  warm: [28, 20, 12],
  mysterious: [10, 12, 28],
  void: [3, 5, 9],
};

function rgbToHex([r, g, b]: [number, number, number]): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Create a single branded cinematic frame for the scene as a JPEG via SVG + sharp.
 */
export async function generateFrame(
  scene: Scene,
  outputPath: string,
  size: [number, number] = [1280, 720],
  brand = "CLOUD DYNASTY · AETHER DIRECTOR"
): Promise<string> {
  const [w, h] = size;
  const bgRgb = MOOD_COLORS[scene.mood] ?? MOOD_COLORS.cinematic;
  const bgHex = rgbToHex(bgRgb);
  const topHex = rgbToHex([bgRgb[0] * 0.6, bgRgb[1] * 0.6, bgRgb[2] * 0.6]);

  const badge = `SCENE ${String(scene.index).padStart(2, "0")}`;
  const title = scene.title.slice(0, 55);
  const descRaw =
    scene.description.slice(0, 110) + (scene.description.length > 110 ? "…" : "");
  const approxMaxChars = Math.max(24, Math.floor((w - 160) / 12.5));
  const descLines = wrapText(descRaw, approxMaxChars).slice(0, 3);
  const footer = `${scene.mood.toUpperCase()}  ·  ${scene.duration_sec.toFixed(1)}s  ·  AETHER PROTOCOL`;

  const descSvg = descLines
    .map(
      (line, idx) =>
        `<text x="${w / 2}" y="${Math.floor(h / 2) + idx * 32}" text-anchor="middle" ` +
        `font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="22" fill="${CD_SILVER}">` +
        `${escapeXml(line)}</text>`
    )
    .join("\n  ");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="topShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${topHex}" />
      <stop offset="100%" stop-color="${bgHex}" />
    </linearGradient>
  </defs>

  <rect width="${w}" height="${h}" fill="${bgHex}" />
  <rect width="${w}" height="${Math.floor(h / 3)}" fill="url(#topShade)" />

  <!-- Top brand bar -->
  <rect x="0" y="0" width="${w}" height="48" fill="${CD_BLACK}" />
  <text x="24" y="30" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="18" fill="${CD_PLATINUM}">${escapeXml(brand)}</text>

  <!-- Scene number badge -->
  <rect x="${w - 160}" y="12" width="136" height="24" fill="none" stroke="${CD_GOLD}" stroke-width="1" />
  <text x="${w - 92}" y="30" text-anchor="middle" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="16" fill="${CD_GOLD}">${escapeXml(badge)}</text>

  <!-- Main title -->
  <text x="${w / 2}" y="${Math.floor(h / 2) - 44}" text-anchor="middle" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="42" fill="${CD_IVORY}">${escapeXml(title)}</text>

  <!-- Description snippet -->
  ${descSvg}

  <!-- Thin gold accent line -->
  <line x1="80" y1="${Math.floor(h / 2) + 90}" x2="${w - 80}" y2="${Math.floor(h / 2) + 90}" stroke="${CD_GOLD}" stroke-width="1" />

  <!-- Mood + duration footer -->
  <text x="24" y="${h - 22}" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="16" fill="${CD_PLATINUM}">${escapeXml(footer)}</text>
</svg>`;

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await sharp(Buffer.from(svg, "utf-8"))
    .jpeg({ quality: 92 })
    .toFile(outputPath);

  return outputPath;
}

export async function generateAllFrames(
  scenes: Scene[],
  outDir: string,
  size: [number, number] = [1280, 720]
): Promise<string[]> {
  const paths: string[] = [];
  for (const scene of scenes) {
    const filePath = path.join(
      outDir,
      `scene_${String(scene.index).padStart(2, "0")}.jpg`
    );
    await generateFrame(scene, filePath, size);
    paths.push(filePath);
  }
  return paths;
}
