/**
 * Cloud Dynasty · Aether Director
 * Procedural Cinematic Frame Generator (sharp SVG-to-JPEG)
 * Renders layered, mood-lit, scene-aware anamorphic film frames offline.
 */

import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { Scene } from "./sceneEngine.js";

export const CD_BLACK = "#030509";
export const CD_MIDNIGHT = "#080F1D";
export const CD_IVORY = "#F4F3EF";
export const CD_SILVER = "#D9E0E8";
export const CD_PLATINUM = "#AAB7C8";
export const CD_GOLD = "#C8A96B";
export const CD_BLUE = "#315D91";
export const CD_VIOLET = "#6550A0";

interface MoodPalette {
  skyTop: string;
  skyMid: string;
  horizon: string;
  glow: string;
  ground: string;
  accent: string;
}

const MOOD_PALETTES: Record<string, MoodPalette> = {
  cinematic: {
    skyTop: "#03060D",
    skyMid: "#0B1930",
    horizon: "#24436E",
    glow: "#6EA2DC",
    ground: "#040810",
    accent: "#C8A96B",
  },
  dramatic: {
    skyTop: "#06040D",
    skyMid: "#1B1235",
    horizon: "#4A2A5E",
    glow: "#C8A96B",
    ground: "#05040A",
    accent: "#E0B973",
  },
  ethereal: {
    skyTop: "#040814",
    skyMid: "#13294B",
    horizon: "#3B6291",
    glow: "#A8C8F0",
    ground: "#050B16",
    accent: "#D9E6F5",
  },
  tense: {
    skyTop: "#0B0507",
    skyMid: "#2A0F14",
    horizon: "#6B2626",
    glow: "#E07A5F",
    ground: "#060304",
    accent: "#F2B880",
  },
  warm: {
    skyTop: "#0D0906",
    skyMid: "#331F12",
    horizon: "#8F5A29",
    glow: "#F2C47E",
    ground: "#080503",
    accent: "#F5D08A",
  },
  mysterious: {
    skyTop: "#03080B",
    skyMid: "#0C212A",
    horizon: "#1F4B57",
    glow: "#6CB2BA",
    ground: "#030609",
    accent: "#C8A96B",
  },
  void: {
    skyTop: "#030509",
    skyMid: "#080F1D",
    horizon: "#101827",
    glow: "#315D91",
    ground: "#020306",
    accent: "#C8A96B",
  },
};

function createRng(seedInput: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedInput.length; i++) {
    h ^= seedInput.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

function buildStars(w: number, h: number, rng: () => number, count: number): string {
  const items: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = (rng() * w).toFixed(1);
    const y = (rng() * h * 0.56).toFixed(1);
    const r = (0.6 + rng() * 1.9).toFixed(2);
    const op = (0.25 + rng() * 0.7).toFixed(2);
    items.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#F4F3EF" opacity="${op}" />`);
  }
  return items.join("");
}

function buildCelestialBody(w: number, h: number, palette: MoodPalette, rng: () => number, isSun: boolean): string {
  const cx = Math.round(w * (0.28 + rng() * 0.44));
  const cy = isSun ? Math.round(h * 0.55) : Math.round(h * 0.28);
  const radius = isSun ? 96 : 54;
  return `
    <circle cx="${cx}" cy="${cy}" r="${radius * 3.1}" fill="url(#celestialGlow)" opacity="0.55" />
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="${isSun ? palette.glow : CD_IVORY}" opacity="${isSun ? 0.92 : 0.85}" />
    ${isSun ? `<ellipse cx="${cx}" cy="${Math.round(h * 0.58)}" rx="${w * 0.45}" ry="38" fill="${palette.glow}" opacity="0.16" />` : ""}
  `;
}

function buildMountains(w: number, h: number, palette: MoodPalette, rng: () => number): string {
  const backPoints: string[] = [`0,${h}`];
  const frontPoints: string[] = [`0,${h}`];
  const step = 120;
  for (let x = 0; x <= w + step; x += step) {
    const by = Math.round(h * 0.52 - rng() * 95 - Math.sin(x * 0.005) * 28);
    backPoints.push(`${x},${by}`);
    const fy = Math.round(h * 0.63 - rng() * 58 - Math.cos(x * 0.007) * 18);
    frontPoints.push(`${x},${fy}`);
  }
  backPoints.push(`${w},${h}`);
  frontPoints.push(`${w},${h}`);
  return `
    <polygon points="${backPoints.join(" ")}" fill="${palette.skyMid}" opacity="0.78" />
    <polygon points="${frontPoints.join(" ")}" fill="${palette.ground}" opacity="0.96" />
  `;
}

function buildCitySkyline(w: number, h: number, palette: MoodPalette, rng: () => number): string {
  const buildings: string[] = [];
  const windows: string[] = [];
  let x = 0;
  while (x < w) {
    const bw = Math.round(46 + rng() * 88);
    const bh = Math.round(90 + rng() * 210);
    const by = Math.round(h * 0.66 - bh);
    buildings.push(
      `<rect x="${x}" y="${by}" width="${bw + 2}" height="${bh + 180}" fill="${rng() > 0.45 ? "#060B15" : "#0A1222"}" />`
    );
    // Tiny lit windows
    for (let wy = by + 16; wy < h * 0.62; wy += 18) {
      for (let wx = x + 10; wx < x + bw - 12; wx += 14) {
        if (rng() > 0.68) {
          const wColor = rng() > 0.35 ? palette.accent : "#8EB9E5";
          windows.push(
            `<rect x="${wx}" y="${wy}" width="5" height="8" fill="${wColor}" opacity="${(0.28 + rng() * 0.55).toFixed(2)}" />`
          );
        }
      }
    }
    x += bw - 4;
  }
  return buildings.join("") + windows.join("");
}

function buildRain(w: number, h: number, rng: () => number): string {
  const drops: string[] = [];
  for (let i = 0; i < 110; i++) {
    const x = Math.round(rng() * (w + 160) - 80);
    const y = Math.round(rng() * h);
    const len = Math.round(28 + rng() * 44);
    const op = (0.09 + rng() * 0.22).toFixed(2);
    drops.push(
      `<line x1="${x}" y1="${y}" x2="${x - 14}" y2="${y + len}" stroke="#D9E6F5" stroke-width="1.2" opacity="${op}" />`
    );
  }
  return drops.join("");
}

function buildLightning(w: number, h: number, rng: () => number): string {
  let x = Math.round(w * (0.3 + rng() * 0.4));
  let y = 55;
  const pts: string[] = [`${x},${y}`];
  while (y < h * 0.58) {
    x += Math.round((rng() - 0.5) * 90);
    y += Math.round(36 + rng() * 44);
    pts.push(`${x},${y}`);
  }
  const d = pts.join(" ");
  return `
    <polyline points="${d}" fill="none" stroke="#B7D7FF" stroke-width="9" opacity="0.22" stroke-linejoin="round" />
    <polyline points="${d}" fill="none" stroke="#FFFFFF" stroke-width="2.5" opacity="0.92" stroke-linejoin="round" />
  `;
}

function buildOcean(w: number, h: number, palette: MoodPalette, rng: () => number): string {
  const horizonY = Math.round(h * 0.58);
  const ripples: string[] = [];
  for (let i = 0; i < 28; i++) {
    const y = horizonY + 12 + i * 7;
    const rw = Math.round(80 + rng() * 260);
    const rx = Math.round(w * 0.5 + (rng() - 0.5) * 420 - rw / 2);
    ripples.push(
      `<rect x="${rx}" y="${y}" width="${rw}" height="2" rx="1" fill="${palette.glow}" opacity="${(0.08 + (1 - i / 28) * 0.35).toFixed(2)}" />`
    );
  }
  return `
    <rect x="0" y="${horizonY}" width="${w}" height="${h - horizonY}" fill="${palette.ground}" />
    <line x1="0" y1="${horizonY}" x2="${w}" y2="${horizonY}" stroke="${palette.glow}" stroke-width="1.5" opacity="0.45" />
    ${ripples.join("")}
  `;
}

function buildTrainTrack(w: number, h: number, palette: MoodPalette): string {
  const vx = Math.round(w * 0.5);
  const vy = Math.round(h * 0.56);
  const sleepers: string[] = [];
  for (let i = 1; i <= 10; i++) {
    const t = i / 10;
    const y = Math.round(vy + t * t * (h - vy));
    const spread = Math.round(24 + t * t * 380);
    sleepers.push(
      `<line x1="${vx - spread}" y1="${y}" x2="${vx + spread}" y2="${y}" stroke="${palette.accent}" stroke-width="${(1 + t * 3).toFixed(1)}" opacity="${(0.18 + t * 0.35).toFixed(2)}" />`
    );
  }
  return `
    ${sleepers.join("")}
    <line x1="${vx - 16}" y1="${vy}" x2="${vx - 410}" y2="${h}" stroke="#AAB7C8" stroke-width="3" opacity="0.55" />
    <line x1="${vx + 16}" y1="${vy}" x2="${vx + 410}" y2="${h}" stroke="#AAB7C8" stroke-width="3" opacity="0.55" />
    <circle cx="${vx}" cy="${vy - 6}" r="18" fill="${palette.glow}" opacity="0.88" />
    <ellipse cx="${vx}" cy="${vy + 8}" rx="120" ry="22" fill="${palette.glow}" opacity="0.22" />
  `;
}

function buildLanterns(w: number, h: number, palette: MoodPalette, rng: () => number): string {
  const items: string[] = [];
  for (let i = 0; i < 6; i++) {
    const lx = Math.round(140 + i * ((w - 280) / 5) + (rng() - 0.5) * 35);
    const ly = Math.round(h * (0.49 + rng() * 0.1));
    items.push(
      `<circle cx="${lx}" cy="${ly}" r="52" fill="${palette.glow}" opacity="0.16" />` +
      `<circle cx="${lx}" cy="${ly}" r="11" fill="${palette.accent}" opacity="0.85" />` +
      `<rect x="${lx - 1.5}" y="${ly}" width="3" height="120" fill="#0B0E14" opacity="0.65" />`
    );
  }
  return items.join("");
}

function buildFigureWithPhone(w: number, h: number, palette: MoodPalette, hasPhone: boolean): string {
  const fx = Math.round(w * 0.5);
  const fy = Math.round(h * 0.67);
  const signal = hasPhone
    ? `
      <circle cx="${fx + 32}" cy="${fy - 68}" r="74" fill="${palette.glow}" opacity="0.22" />
      <circle cx="${fx + 32}" cy="${fy - 68}" r="118" fill="none" stroke="${palette.accent}" stroke-width="1.2" opacity="0.32" />
      <circle cx="${fx + 32}" cy="${fy - 68}" r="168" fill="none" stroke="${palette.accent}" stroke-width="0.9" opacity="0.18" />
      <rect x="${fx + 24}" y="${fy - 80}" width="16" height="24" rx="2" fill="#E9F2FF" opacity="0.96" />
      <line x1="${fx + 26}" y1="${fy - 70}" x2="${fx + 38}" y2="${fy - 70}" stroke="${palette.accent}" stroke-width="1.5" />
    `
    : "";
  return `
    ${signal}
    <!-- Silhouette figure -->
    <circle cx="${fx}" cy="${fy - 102}" r="17" fill="#04060B" />
    <path d="M ${fx - 26} ${fy - 80} Q ${fx} ${fy - 88} ${fx + 26} ${fy - 80} L ${fx + 32} ${fy - 10} L ${fx + 18} ${fy + 96} L ${fx + 4} ${fy + 96} L ${fx} ${fy + 16} L ${fx - 6} ${fy + 96} L ${fx - 20} ${fy + 96} L ${fx - 30} ${fy - 10} Z" fill="#04060B" />
    ${hasPhone ? `<path d="M ${fx + 18} ${fy - 68} L ${fx + 30} ${fy - 70}" stroke="#04060B" stroke-width="8" stroke-linecap="round" />` : ""}
    <!-- Rim light -->
    <circle cx="${fx}" cy="${fy - 102}" r="17" fill="none" stroke="${palette.glow}" stroke-width="1.2" opacity="0.45" />
  `;
}

function buildBokeh(w: number, h: number, palette: MoodPalette, rng: () => number): string {
  const dots: string[] = [];
  for (let i = 0; i < 18; i++) {
    const x = Math.round(rng() * w);
    const y = Math.round(h * 0.25 + rng() * h * 0.52);
    const r = Math.round(4 + rng() * 14);
    dots.push(
      `<circle cx="${x}" cy="${y}" r="${r}" fill="${rng() > 0.5 ? palette.accent : palette.glow}" opacity="${(0.05 + rng() * 0.12).toFixed(2)}" />`
    );
  }
  return dots.join("");
}

/**
 * Create a single branded, scene-aware cinematic frame as a JPEG via SVG + sharp.
 */
export async function generateFrame(
  scene: Scene,
  outputPath: string,
  size: [number, number] = [1280, 720],
  brand = "CLOUD DYNASTY · AETHER DIRECTOR"
): Promise<string> {
  const [w, h] = size;
  const palette = MOOD_PALETTES[scene.mood] ?? MOOD_PALETTES.cinematic;
  const rng = createRng(`${scene.index}-${scene.title}-${scene.description}`);
  const motifs = new Set(scene.motifs ?? ["stars", "village"]);

  const barH = Math.round(h * 0.095);
  const title = scene.title.slice(0, 56);
  const descRaw =
    scene.description.slice(0, 128) + (scene.description.length > 128 ? "…" : "");
  const descLines = wrapText(descRaw, 78).slice(0, 2);

  const layers: string[] = [];
  if (motifs.has("stars") || scene.mood === "ethereal" || scene.mood === "cinematic") {
    layers.push(buildStars(w, h, rng, 64));
  }
  if (motifs.has("sun")) {
    layers.push(buildCelestialBody(w, h, palette, rng, true));
  } else if (motifs.has("stars") || motifs.has("ocean") || motifs.has("village")) {
    layers.push(buildCelestialBody(w, h, palette, rng, false));
  }
  if (motifs.has("lightning")) {
    layers.push(buildLightning(w, h, rng));
  }
  if (motifs.has("city")) {
    layers.push(buildCitySkyline(w, h, palette, rng));
  } else {
    layers.push(buildMountains(w, h, palette, rng));
  }
  if (motifs.has("ocean")) {
    layers.push(buildOcean(w, h, palette, rng));
  }
  if (motifs.has("train")) {
    layers.push(buildTrainTrack(w, h, palette));
  }
  if (motifs.has("lantern")) {
    layers.push(buildLanterns(w, h, palette, rng));
  }
  if (motifs.has("figure") || motifs.has("phone")) {
    layers.push(buildFigureWithPhone(w, h, palette, motifs.has("phone")));
  }
  if (motifs.has("rain")) {
    layers.push(buildRain(w, h, rng));
  }
  layers.push(buildBokeh(w, h, palette, rng));

  const subtitleY = h - barH - 26 - (descLines.length - 1) * 28;
  const descSvg = descLines
    .map(
      (line, idx) =>
        `<text x="${w / 2}" y="${subtitleY + idx * 28}" text-anchor="middle" ` +
        `font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="21" fill="${CD_SILVER}">${escapeXml(line)}</text>`
    )
    .join("\n  ");

  const cameraLabel = (scene.camera || "push_in").replace("_", " ").toUpperCase();
  const topLeft = `${brand}  ·  SCENE ${String(scene.index).padStart(2, "0")}`;
  const topRight = `${scene.mood.toUpperCase()}  ·  ${cameraLabel}  ·  ${scene.duration_sec.toFixed(1)}s`;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.skyTop}" />
      <stop offset="52%" stop-color="${palette.skyMid}" />
      <stop offset="76%" stop-color="${palette.horizon}" />
      <stop offset="100%" stop-color="${palette.ground}" />
    </linearGradient>
    <radialGradient id="celestialGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${palette.glow}" stop-opacity="0.85" />
      <stop offset="100%" stop-color="${palette.glow}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="vignette" cx="50%" cy="48%" r="72%">
      <stop offset="55%" stop-color="#000000" stop-opacity="0" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0.72" />
    </radialGradient>
    <linearGradient id="lowerScrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#030509" stop-opacity="0" />
      <stop offset="100%" stop-color="#030509" stop-opacity="0.92" />
    </linearGradient>
  </defs>

  <!-- Atmospheric sky backdrop -->
  <rect width="${w}" height="${h}" fill="url(#skyGrad)" />

  <!-- Procedural scene illustration layers -->
  ${layers.join("\n  ")}

  <!-- Lower readability scrim + subtle vignette -->
  <rect x="0" y="${Math.round(h * 0.56)}" width="${w}" height="${Math.round(h * 0.44)}" fill="url(#lowerScrim)" />
  <rect width="${w}" height="${h}" fill="url(#vignette)" />

  <!-- Subtle anamorphic horizon rule -->
  <line x1="64" y1="${subtitleY - 68}" x2="${w - 64}" y2="${subtitleY - 68}" stroke="${palette.accent}" stroke-width="0.8" opacity="0.35" />

  <!-- Scene title & subtitle -->
  <text x="${w / 2}" y="${subtitleY - 34}" text-anchor="middle" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-weight="bold" font-size="30" fill="${CD_IVORY}">${escapeXml(title)}</text>
  ${descSvg}

  <!-- Anamorphic cinema letterbox bars -->
  <rect x="0" y="0" width="${w}" height="${barH}" fill="${CD_BLACK}" />
  <rect x="0" y="${h - barH}" width="${w}" height="${barH}" fill="${CD_BLACK}" />

  <!-- Minimal top bar metadata -->
  <text x="36" y="${Math.round(barH / 2) + 5}" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="14" letter-spacing="1.6" fill="${CD_PLATINUM}">${escapeXml(topLeft)}</text>
  <text x="${w - 36}" y="${Math.round(barH / 2) + 5}" text-anchor="end" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="13" letter-spacing="1.4" fill="${palette.accent}">${escapeXml(topRight)}</text>

  <!-- Minimal bottom protocol line -->
  <text x="${w / 2}" y="${h - Math.round(barH / 2) + 5}" text-anchor="middle" font-family="DejaVu Sans, Liberation Sans, sans-serif" font-size="12" letter-spacing="2" fill="${CD_PLATINUM}" opacity="0.72">SMS-FIRST CINEMA  ·  AETHER PROTOCOL</text>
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
