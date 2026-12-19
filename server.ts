/**
 * Cloud Dynasty · Aether Director v1.0
 * Express HTTP Server — AI Cinematic Automation Platform
 * Preserves full backward compatibility with SMS/USSD v0.1/v0.2 endpoints.
 */

import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import express from "express";
import { AetherDirector, BRAND, VERSION, isValidJobId } from "./src/aetherDirector.js";
import { config } from "./src/config/env.js";
import { AetherDatabase, type CharacterRecord, type SceneRecord } from "./src/db/database.js";
import { getAudioProviders } from "./src/providers/audioProvider.js";
import { getActiveImageProvider, getImageProviders } from "./src/providers/imageProvider.js";
import { getSmsProviders } from "./src/providers/smsProvider.js";
import { getVideoProviders } from "./src/providers/videoProvider.js";
import { JobQueue } from "./src/queue/jobQueue.js";
import {
  buildStoryBlueprint,
  decomposeScript,
  scenesToSummary,
  type VisualStyle,
} from "./src/sceneEngine.js";
import {
  createRateLimiter,
  isSafeFilename,
  isValidId,
  optionalApiKeyGuard,
  sanitizeText,
  securityHeaders,
  signDownloadToken,
  verifyDownloadToken,
} from "./src/security/guard.js";
import { DEFAULT_OUTBOX, listOutboxEntries, processIncoming } from "./src/smsGateway.js";
import { handleUssdInput } from "./src/ussdEngine.js";
import {
  RENDER_PRESETS,
  type AspectRatio,
  type ColorGrade,
  type RenderPresetId,
  type ResolutionTier,
  type TransitionStyle,
} from "./src/videoBuilder.js";

const SAFE_FRAME_FILE = /^scene_\d{2}\.jpg$/;
const SAFE_VAR_FILE = /^scene_\d{2}_v[1-4]\.jpg$/;

const execFileAsync = promisify(execFile);
let ffmpegAvailableCache: boolean | null = null;
async function checkFfmpegAvailable(): Promise<boolean> {
  if (ffmpegAvailableCache !== null) return ffmpegAvailableCache;
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 5000 });
    ffmpegAvailableCache = true;
  } catch {
    ffmpegAvailableCache = false;
  }
  return ffmpegAvailableCache;
}

const db = new AetherDatabase(config.dbPath);
const director = new AetherDirector(config.outputRoot, db);
const queue = new JobQueue(db, director);

const app = express();
app.disable("x-powered-by");
app.use(securityHeaders);
app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: false, limit: "256kb" }));

// Lazy one-time initialization (essential for zero-config Vercel serverless cold starts)
app.use((_req, _res, next) => {
  ensureInitialized().then(() => next(), next);
});

// Privacy-safe request summary logger (never logs scripts, phone numbers, or tokens)
app.use((req, res, next) => {
  if (!req.path.startsWith("/api/") && req.path !== "/health") {
    next();
    return;
  }
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    const safePath = req.path.replace(/\/api\/download\/[^/]+/, "/api/download/[redacted]");
    console.log(`[HTTP] ${req.method} ${safePath} ${res.statusCode} ${ms}ms`);
  });
  next();
});

const writeLimiter = createRateLimiter(config.rateLimitPerMin);

function param(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : String(v ?? "");
}

function extractSmsPayload(req: express.Request): { fromNumber: string; body: string } {
  const data =
    req.body && typeof req.body === "object"
      ? (req.body as Record<string, unknown>)
      : {};
  const fromNumber = sanitizeText(data.from ?? data.sender ?? "unknown", 40);
  const body = sanitizeText(data.body ?? data.text ?? data.message ?? "", config.maxScriptChars);
  return { fromNumber, body };
}

function safeStyle(raw: unknown): VisualStyle {
  const allowed: VisualStyle[] = [
    "cinematic", "photoreal", "anime", "3d", "fantasy",
    "scifi", "horror", "documentary", "historical", "commercial",
  ];
  const v = String(raw || "cinematic").toLowerCase() as VisualStyle;
  return allowed.includes(v) ? v : "cinematic";
}

function safeAspect(raw: unknown): AspectRatio {
  const v = String(raw || "16:9");
  return v === "9:16" || v === "1:1" ? v : "16:9";
}

function safeResolution(raw: unknown): ResolutionTier {
  const v = String(raw || "720p");
  return v === "480p" || v === "1080p" || v === "2160p" ? v : "720p";
}

function safePreset(raw: unknown): RenderPresetId | undefined {
  const v = String(raw || "") as RenderPresetId;
  return v in RENDER_PRESETS ? v : undefined;
}

function safeTransition(raw: unknown): TransitionStyle {
  const allowed: TransitionStyle[] = ["fade", "xfade_dissolve", "xfade_wipe", "hard_cut"];
  const v = String(raw || "fade") as TransitionStyle;
  return allowed.includes(v) ? v : "fade";
}

function safeGrade(raw: unknown): ColorGrade {
  const allowed: ColorGrade[] = ["midnight_gold", "noir_mono", "warm_vintage", "teal_orange", "raw"];
  const v = String(raw || "midnight_gold") as ColorGrade;
  return allowed.includes(v) ? v : "midnight_gold";
}

function serializeSceneRow(row: SceneRecord) {
  let characters: string[] = [];
  let motifs: string[] = [];
  try { characters = JSON.parse(row.characters_json || "[]"); } catch { characters = []; }
  try { motifs = JSON.parse(row.motifs_json || "[]"); } catch { motifs = []; }
  return {
    id: row.id,
    project_id: row.project_id,
    index: row.scene_index,
    title: row.title,
    description: row.description,
    characters,
    location: row.location,
    environment: row.environment,
    mood: row.mood,
    camera_angle: row.camera_angle,
    camera: row.camera_movement,
    lighting: row.lighting,
    visual_prompt: row.visual_prompt,
    negative_prompt: row.negative_prompt,
    duration_sec: row.duration_sec,
    dialogue: row.dialogue,
    voiceover: row.voiceover,
    sfx: row.sfx,
    transition: row.transition,
    motifs,
    style: row.style,
    status: row.status,
    frame_file: row.frame_file,
  };
}

// ---------- HEALTH & SYSTEM ----------
const healthHandler = async (_req: express.Request, res: express.Response) => {
  const [storageStats, ffmpegAvailable] = await Promise.all([
    director.storage.getUsageStats(),
    checkFfmpegAvailable(),
  ]);
  res.json({
    status: "ok",
    service: "aether-director",
    version: VERSION,
    protocol: "aether-sms/1.0",
    runtime: config.isVercel ? "vercel-serverless" : "node-server",
    ephemeral_storage: config.isVercel,
    ffmpeg_available: ffmpegAvailable,
    database: "sqlite-ready",
    active_workers: queue.getActiveCount(),
    storage_used_bytes: storageStats.totalBytes,
  });
};

app.get("/health", healthHandler);
app.get("/api/health", healthHandler);

// Protect API mutations if AETHER_API_KEY is configured in server env
app.use("/api", optionalApiKeyGuard);

// ---------- LEGACY SMS/USSD RECEIVERS ----------
app.post("/", writeLimiter, async (req, res) => {
  try {
    const { fromNumber, body } = extractSmsPayload(req);
    const result = await processIncoming(fromNumber, body, director, DEFAULT_OUTBOX, db);
    res.json({ reply: result.reply });
  } catch (err) {
    console.error("[SMS-GW] Error:", err);
    res.status(500).json({ error: "Failed to process SMS request" });
  }
});

app.post("/api/sms", writeLimiter, async (req, res) => {
  try {
    const { fromNumber, body } = extractSmsPayload(req);
    const result = await processIncoming(fromNumber, body, director, DEFAULT_OUTBOX, db);
    res.json(result);
  } catch (err) {
    console.error("[SMS-GW] Error:", err);
    res.status(500).json({ error: "Failed to process SMS request" });
  }
});

app.post("/api/ussd", writeLimiter, async (req, res) => {
  try {
    const sessionId = sanitizeText(req.body?.sessionId ?? "demo-session", 64);
    const fromNumber = sanitizeText(req.body?.from ?? "+910000000000", 40);
    const text = sanitizeText(req.body?.text ?? "", 160);
    const response = await handleUssdInput(sessionId, fromNumber, text, director);
    res.json(response);
  } catch (err) {
    console.error("[USSD-GW] Error:", err);
    res.status(500).json({ error: "Failed to process USSD session" });
  }
});

// ---------- PROJECTS & STORY DIRECTOR (API v2) ----------
app.get("/api/projects", (_req, res) => {
  const projects = db.listProjects().map((p) => ({
    ...p,
    enable_subtitles: Boolean(p.enable_subtitles),
    enable_audio: Boolean(p.enable_audio),
    scene_count: db.listScenes(p.id).length,
    character_count: db.listCharacters(p.id).length,
  }));
  res.json({ projects });
});

app.post("/api/projects", writeLimiter, (req, res) => {
  const script = sanitizeText(req.body?.script, config.maxScriptChars);
  if (!script) {
    res.status(400).json({ error: "Script text is required" });
    return;
  }
  const style = safeStyle(req.body?.style);
  const maxScenes = Math.max(1, Math.min(6, Number(req.body?.max_scenes ?? 4)));
  const blueprint = buildStoryBlueprint(script, { maxScenes, style });
  const id = `proj_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const now = new Date().toISOString();
  const title = sanitizeText(req.body?.title || blueprint.title, 80);

  const record = {
    id,
    title,
    script,
    style,
    aspect_ratio: safeAspect(req.body?.aspect_ratio),
    resolution: safeResolution(req.body?.resolution),
    color_grade: safeGrade(req.body?.color_grade),
    enable_subtitles: req.body?.enable_subtitles === false ? 0 : 1,
    enable_audio: req.body?.enable_audio === false ? 0 : 1,
    status: "READY",
    created_at: now,
    updated_at: now,
  };

  db.upsertProject(record);
  const charRows: CharacterRecord[] = blueprint.characters.map((c, idx) => ({
    id: `${id}_c${idx + 1}`,
    project_id: id,
    name: c.name,
    role: c.role,
    appearance: c.appearance,
    wardrobe: c.wardrobe,
    voice_profile: c.voice_profile,
    created_at: now,
  }));
  db.replaceProjectCharacters(id, charRows);

  const sceneRows: SceneRecord[] = blueprint.scenes.map((s) => ({
    id: `${id}_s${String(s.index).padStart(2, "0")}`,
    project_id: id,
    scene_index: s.index,
    title: s.title,
    description: s.description,
    characters_json: JSON.stringify(s.characters),
    location: s.location,
    environment: s.environment,
    mood: s.mood,
    camera_angle: s.camera_angle,
    camera_movement: s.camera,
    lighting: s.lighting,
    visual_prompt: s.visual_prompt,
    negative_prompt: s.negative_prompt,
    duration_sec: s.duration_sec,
    dialogue: s.dialogue,
    voiceover: s.voiceover,
    sfx: s.sfx,
    transition: s.transition,
    motifs_json: JSON.stringify(s.motifs),
    style: s.style,
    status: s.status,
    frame_file: "",
  }));
  db.replaceProjectScenes(id, sceneRows);

  res.status(201).json({
    project: {
      ...record,
      enable_subtitles: Boolean(record.enable_subtitles),
      enable_audio: Boolean(record.enable_audio),
    },
    characters: charRows,
    scenes: sceneRows.map(serializeSceneRow),
    blueprint,
  });
});

app.get("/api/projects/:id", (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: "Invalid project ID" });
    return;
  }
  const project = db.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({
    project: {
      ...project,
      enable_subtitles: Boolean(project.enable_subtitles),
      enable_audio: Boolean(project.enable_audio),
    },
    characters: db.listCharacters(id),
    scenes: db.listScenes(id).map(serializeSceneRow),
  });
});

app.delete("/api/projects/:id", writeLimiter, (req, res) => {
  const id = param(req.params.id);
  if (!isValidId(id)) {
    res.status(400).json({ error: "Invalid project ID" });
    return;
  }
  const deleted = db.deleteProject(id);
  if (!deleted) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({ deleted: true, id });
});

app.post("/api/projects/:id/director", writeLimiter, (req, res) => {
  const id = param(req.params.id);
  if (!isValidId(id)) {
    res.status(400).json({ error: "Invalid project ID" });
    return;
  }
  const project = db.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  const script = sanitizeText(req.body?.script ?? project.script, config.maxScriptChars);
  const style = safeStyle(req.body?.style ?? project.style);
  const maxScenes = Math.max(1, Math.min(6, Number(req.body?.max_scenes ?? 4)));
  const blueprint = buildStoryBlueprint(script, { maxScenes, style });
  const now = new Date().toISOString();

  db.upsertProject({ ...project, script, style, updated_at: now });
  const charRows: CharacterRecord[] = blueprint.characters.map((c, idx) => ({
    id: `${id}_c${idx + 1}`,
    project_id: id,
    name: c.name,
    role: c.role,
    appearance: c.appearance,
    wardrobe: c.wardrobe,
    voice_profile: c.voice_profile,
    created_at: now,
  }));
  db.replaceProjectCharacters(id, charRows);

  const sceneRows: SceneRecord[] = blueprint.scenes.map((s) => ({
    id: `${id}_s${String(s.index).padStart(2, "0")}`,
    project_id: id,
    scene_index: s.index,
    title: s.title,
    description: s.description,
    characters_json: JSON.stringify(s.characters),
    location: s.location,
    environment: s.environment,
    mood: s.mood,
    camera_angle: s.camera_angle,
    camera_movement: s.camera,
    lighting: s.lighting,
    visual_prompt: s.visual_prompt,
    negative_prompt: s.negative_prompt,
    duration_sec: s.duration_sec,
    dialogue: s.dialogue,
    voiceover: s.voiceover,
    sfx: s.sfx,
    transition: s.transition,
    motifs_json: JSON.stringify(s.motifs),
    style: s.style,
    status: s.status,
    frame_file: "",
  }));
  db.replaceProjectScenes(id, sceneRows);

  res.json({
    blueprint,
    characters: charRows,
    scenes: sceneRows.map(serializeSceneRow),
  });
});

app.patch("/api/projects/:id/scenes/:sceneId", writeLimiter, (req, res) => {
  const id = param(req.params.id);
  const sceneId = param(req.params.sceneId);
  if (!isValidId(id) || !isValidId(sceneId)) {
    res.status(400).json({ error: "Invalid ID" });
    return;
  }
  const existing = db.getScene(sceneId);
  if (!existing || existing.project_id !== id) {
    res.status(404).json({ error: "Scene not found" });
    return;
  }
  db.updateScene(sceneId, {
    title: req.body?.title !== undefined ? sanitizeText(req.body.title, 80) : existing.title,
    description: req.body?.description !== undefined ? sanitizeText(req.body.description, 400) : existing.description,
    visual_prompt: req.body?.visual_prompt !== undefined ? sanitizeText(req.body.visual_prompt, 600) : existing.visual_prompt,
    negative_prompt: req.body?.negative_prompt !== undefined ? sanitizeText(req.body.negative_prompt, 300) : existing.negative_prompt,
    mood: req.body?.mood !== undefined ? sanitizeText(req.body.mood, 24) : existing.mood,
    duration_sec: req.body?.duration_sec !== undefined ? Math.max(1.5, Math.min(8, Number(req.body.duration_sec) || 3)) : existing.duration_sec,
    style: req.body?.style !== undefined ? safeStyle(req.body.style) : existing.style,
  });
  const updated = db.getScene(sceneId);
  res.json({ scene: updated ? serializeSceneRow(updated) : null });
});

app.post("/api/projects/:id/characters", writeLimiter, (req, res) => {
  const id = param(req.params.id);
  if (!isValidId(id) || !db.getProject(id)) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  const name = sanitizeText(req.body?.name, 60);
  if (!name) {
    res.status(400).json({ error: "Character name is required" });
    return;
  }
  const record: CharacterRecord = {
    id: `${id}_c_${crypto.randomUUID().slice(0, 6)}`,
    project_id: id,
    name,
    role: sanitizeText(req.body?.role || "Supporting", 40),
    appearance: sanitizeText(req.body?.appearance || "", 240),
    wardrobe: sanitizeText(req.body?.wardrobe || "", 160),
    voice_profile: sanitizeText(req.body?.voice_profile || "narrator_neutral", 40),
    created_at: new Date().toISOString(),
  };
  db.upsertCharacter(record);
  res.status(201).json({ character: record });
});

app.post("/api/projects/:id/generate", writeLimiter, (req, res) => {
  const id = param(req.params.id);
  if (!isValidId(id)) {
    res.status(400).json({ error: "Invalid project ID" });
    return;
  }
  const project = db.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  const job = queue.enqueue({
    projectId: id,
    script: project.script,
    channel: "studio",
    priority: Number(req.body?.priority ?? 4),
    options: {
      maxScenes: Math.max(1, Math.min(6, Number(req.body?.max_scenes ?? 4))),
      style: safeStyle(req.body?.style ?? project.style),
      preset: safePreset(req.body?.preset),
      aspectRatio: safeAspect(req.body?.aspect_ratio ?? project.aspect_ratio),
      resolution: safeResolution(req.body?.resolution ?? project.resolution),
      colorGrade: safeGrade(req.body?.color_grade ?? project.color_grade),
      transition: safeTransition(req.body?.transition),
      watermarkText: sanitizeText(req.body?.watermark_text ?? "", 36),
      includeIntroOutro: Boolean(req.body?.include_intro_outro),
      enableAudio: req.body?.enable_audio !== undefined ? Boolean(req.body.enable_audio) : Boolean(project.enable_audio),
      enableSfx: Boolean(req.body?.enable_sfx),
      enableSubtitles: req.body?.enable_subtitles !== undefined ? Boolean(req.body.enable_subtitles) : Boolean(project.enable_subtitles),
    },
  });
  res.status(202).json({ job });
});

// Regenerate a single storyboard frame inside a completed job
app.post("/api/jobs/:jobId/scenes/:sceneIndex/regenerate", writeLimiter, async (req, res) => {
  const jobId = param(req.params.jobId);
  const sceneIndex = param(req.params.sceneIndex);
  const idx = Number(sceneIndex);
  if (!isValidJobId(jobId) || !Number.isInteger(idx) || idx < 1 || idx > 10) {
    res.status(400).json({ error: "Invalid job or scene index" });
    return;
  }
  const meta = await director.readJobMeta(jobId);
  const resolved = await director.resolveJobDir(jobId);
  if (!meta || !resolved || resolved.isDemo) {
    res.status(404).json({ error: "Editable job not found" });
    return;
  }
  const sceneMeta = meta.scenes.find((s) => s.index === idx);
  if (!sceneMeta) {
    res.status(404).json({ error: "Scene not found" });
    return;
  }
  const style = safeStyle(req.body?.style ?? sceneMeta.style ?? "cinematic");
  const outPath = path.join(resolved.dir, "frames", `scene_${String(idx).padStart(2, "0")}.jpg`);
  const provider = getActiveImageProvider();
  await provider.generateSceneImage(
    {
      index: sceneMeta.index,
      title: sceneMeta.title,
      description: sceneMeta.description || sceneMeta.title,
      characters: [],
      location: sceneMeta.location || "Open Horizon",
      environment: sceneMeta.environment || "",
      mood: sceneMeta.mood,
      camera_angle: sceneMeta.camera_angle || "Wide shot",
      camera: (sceneMeta.camera as "push_in" | "pull_out" | "pan_right" | "pan_left") || "push_in",
      lighting: sceneMeta.lighting || "",
      visual_prompt: sceneMeta.visual_prompt || "",
      negative_prompt: sceneMeta.negative_prompt || "",
      duration_sec: sceneMeta.duration_sec,
      dialogue: "",
      voiceover: "",
      sfx: sceneMeta.sfx || "",
      transition: sceneMeta.transition || "fade",
      motifs: sceneMeta.motifs || ["stars"],
      style,
      status: "READY",
    },
    outPath,
    { style, seedOffset: Math.floor(Math.random() * 900) + 1 }
  );
  res.json({
    regenerated: true,
    frame_url: `/api/jobs/${encodeURIComponent(jobId)}/frames/scene_${String(idx).padStart(2, "0")}.jpg?t=${Date.now()}`,
  });
});

// Generate 2-4 visual style variations for a storyboard scene
app.post("/api/jobs/:jobId/scenes/:sceneIndex/variations", writeLimiter, async (req, res) => {
  const jobId = param(req.params.jobId);
  const idx = Number(param(req.params.sceneIndex));
  if (!isValidJobId(jobId) || !Number.isInteger(idx) || idx < 1 || idx > 10) {
    res.status(400).json({ error: "Invalid job or scene index" });
    return;
  }
  const meta = await director.readJobMeta(jobId);
  const resolved = await director.resolveJobDir(jobId);
  if (!meta || !resolved || resolved.isDemo) {
    res.status(404).json({ error: "Editable job not found" });
    return;
  }
  const sceneMeta = meta.scenes.find((s) => s.index === idx);
  if (!sceneMeta) {
    res.status(404).json({ error: "Scene not found" });
    return;
  }
  const count = Math.max(2, Math.min(4, Number(req.body?.count ?? 3)));
  const style = safeStyle(req.body?.style ?? sceneMeta.style ?? "cinematic");
  const varDir = path.join(resolved.dir, "frames", "variations");
  const provider = getActiveImageProvider();
  const paths = await provider.generateVariations(
    {
      index: sceneMeta.index,
      title: sceneMeta.title,
      description: sceneMeta.description || sceneMeta.title,
      characters: [],
      location: sceneMeta.location || "Open Horizon",
      environment: sceneMeta.environment || "",
      mood: sceneMeta.mood,
      camera_angle: sceneMeta.camera_angle || "Wide shot",
      camera: (sceneMeta.camera as "push_in" | "pull_out" | "pan_right" | "pan_left") || "push_in",
      lighting: sceneMeta.lighting || "",
      visual_prompt: sceneMeta.visual_prompt || "",
      negative_prompt: sceneMeta.negative_prompt || "",
      duration_sec: sceneMeta.duration_sec,
      dialogue: "",
      voiceover: "",
      sfx: sceneMeta.sfx || "",
      transition: sceneMeta.transition || "fade",
      motifs: sceneMeta.motifs || ["stars"],
      style,
      status: "READY",
    },
    varDir,
    count,
    { style, seedOffset: Math.floor(Math.random() * 500) + 1 }
  );
  const stamp = Date.now();
  res.json({
    scene_index: idx,
    variations: paths.map((p) => {
      const f = path.basename(p);
      return `/api/jobs/${encodeURIComponent(jobId)}/variations/${f}?t=${stamp}`;
    }),
  });
});

// ---------- DIRECT & PREVIEW ----------
app.post("/api/scenes/preview", (req, res) => {
  const script = sanitizeText(req.body?.script ?? "", config.maxScriptChars);
  const maxScenes = Math.max(1, Math.min(6, Number(req.body?.max_scenes ?? 4)));
  const style = safeStyle(req.body?.style);
  const blueprint = buildStoryBlueprint(script, { maxScenes, style });
  res.json({
    title: blueprint.title,
    enhanced_script: blueprint.enhanced_script,
    characters: blueprint.characters,
    locations: blueprint.locations,
    scenes: blueprint.scenes,
    estimated_duration_sec: blueprint.estimated_duration_sec,
    summary: scenesToSummary(blueprint.scenes),
  });
});

app.post("/api/direct", writeLimiter, async (req, res) => {
  try {
    const script = sanitizeText(req.body?.script ?? "", config.maxScriptChars);
    if (!script) {
      res.status(400).json({ error: "Script text is required" });
      return;
    }
    const rawJobId = req.body?.job_id ? sanitizeText(req.body.job_id, 64) : undefined;
    if (rawJobId && !isValidJobId(rawJobId)) {
      res.status(400).json({ error: "job_id must be 1-64 alphanumeric characters, dashes, or underscores" });
      return;
    }
    const meta = await director.processScript(script, {
      jobId: rawJobId,
      maxScenes: Math.max(1, Math.min(6, Number(req.body?.max_scenes ?? 4))),
      style: safeStyle(req.body?.style),
      preset: safePreset(req.body?.preset),
      aspectRatio: safeAspect(req.body?.aspect_ratio),
      resolution: safeResolution(req.body?.resolution),
      colorGrade: safeGrade(req.body?.color_grade),
      transition: safeTransition(req.body?.transition),
      watermarkText: sanitizeText(req.body?.watermark_text ?? "", 36),
      includeIntroOutro: Boolean(req.body?.include_intro_outro),
      enableAudio: req.body?.enable_audio !== false,
      enableSfx: Boolean(req.body?.enable_sfx),
      enableSubtitles: req.body?.enable_subtitles !== false,
      keepFrames: true,
      channel: "studio",
    });
    res.json(meta);
  } catch (err) {
    console.error("[DIRECTOR] Error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Pipeline execution failed",
    });
  }
});

// Enqueue async background render directly from a script
app.post("/api/jobs/enqueue", writeLimiter, (req, res) => {
  const script = sanitizeText(req.body?.script ?? "", config.maxScriptChars);
  if (!script) {
    res.status(400).json({ error: "Script text is required" });
    return;
  }
  const job = queue.enqueue({
    script,
    channel: "api",
    priority: Number(req.body?.priority ?? 5),
    options: {
      maxScenes: Math.max(1, Math.min(6, Number(req.body?.max_scenes ?? 4))),
      style: safeStyle(req.body?.style),
      preset: safePreset(req.body?.preset),
      aspectRatio: safeAspect(req.body?.aspect_ratio),
      resolution: safeResolution(req.body?.resolution),
      colorGrade: safeGrade(req.body?.color_grade),
      transition: safeTransition(req.body?.transition),
      watermarkText: sanitizeText(req.body?.watermark_text ?? "", 36),
      includeIntroOutro: Boolean(req.body?.include_intro_outro),
      enableAudio: req.body?.enable_audio !== false,
      enableSfx: Boolean(req.body?.enable_sfx),
      enableSubtitles: req.body?.enable_subtitles !== false,
    },
  });
  res.status(202).json({ job });
});

// ---------- JOBS, LOGS, CANCEL ----------
app.get("/api/jobs", async (_req, res) => {
  try {
    const dbRows = db.listJobs(100);
    const diskJobs = await director.listJobs();
    const map = new Map<string, Record<string, unknown>>();

    for (const j of diskJobs) {
      map.set(j.job_id, {
        ...j,
        status: "COMPLETED",
        progress: 100,
        stage_label: "Completed",
      });
    }
    for (const r of dbRows) {
      const existing = map.get(r.id);
      if (existing) {
        map.set(r.id, { ...existing, status: r.status, progress: r.progress, stage_label: r.stage_label });
      } else {
        map.set(r.id, {
          job_id: r.id,
          project_id: r.project_id,
          channel: r.channel,
          status: r.status,
          progress: r.progress,
          stage_label: r.stage_label,
          script_preview: r.script_preview,
          scene_count: r.scene_count,
          video_size_bytes: r.video_size_bytes,
          preview_2g_size_bytes: r.preview_2g_size_bytes,
          duration_sec: r.duration_sec,
          elapsed_sec: r.elapsed_sec,
          download_token: r.download_token,
          has_preview_2g: r.preview_2g_size_bytes > 0,
          has_thumb: r.has_thumb === 1,
          created_utc: r.created_at,
          error_message: r.error_message,
        });
      }
    }

    const jobs = Array.from(map.values()).sort((a, b) =>
      String(b.created_utc || "").localeCompare(String(a.created_utc || ""))
    );
    res.json({ jobs });
  } catch (err) {
    console.error("[JOBS] List error:", err);
    res.status(500).json({ error: "Failed to list jobs" });
  }
});

app.get("/api/jobs/:jobId", async (req, res) => {
  const { jobId } = req.params;
  if (!isValidJobId(jobId)) {
    res.status(400).json({ error: "Invalid job ID" });
    return;
  }

  try {
    const dbRow = db.getJob(jobId);
    const meta = await director.readJobMeta(jobId);
    const resolved = await director.resolveJobDir(jobId);

    if (!meta && !dbRow) {
      res.status(404).json({ error: "Job not found" });
      return;
    }

    let scriptText = "";
    let scenesText = "";
    let frames: string[] = [];

    if (resolved) {
      try { scriptText = await fs.readFile(path.join(resolved.dir, "script.txt"), "utf-8"); } catch { /* optional */ }
      try { scenesText = await fs.readFile(path.join(resolved.dir, "scenes.txt"), "utf-8"); } catch { /* optional */ }
      try {
        const files = await fs.readdir(path.join(resolved.dir, "frames"));
        frames = files
          .filter((f) => SAFE_FRAME_FILE.test(f))
          .sort()
          .map((f) => `/api/jobs/${encodeURIComponent(jobId)}/frames/${f}`);
      } catch { /* optional */ }
    }

    res.json({
      meta: meta ?? {
        job_id: dbRow!.id,
        channel: dbRow!.channel,
        status: dbRow!.status,
        progress: dbRow!.progress,
        stage_label: dbRow!.stage_label,
        script_preview: dbRow!.script_preview,
        scene_count: dbRow!.scene_count,
        error_message: dbRow!.error_message,
        created_utc: dbRow!.created_at,
        scenes: [],
      },
      logs: db.getJobLogs(jobId, 100),
      script: scriptText,
      scenes_text: scenesText,
      frames,
      video_url: meta ? `/api/jobs/${encodeURIComponent(jobId)}/video` : null,
      video_2g_url: meta?.has_preview_2g
        ? `/api/jobs/${encodeURIComponent(jobId)}/video-2g`
        : null,
      thumb_url: meta?.has_thumb
        ? `/api/jobs/${encodeURIComponent(jobId)}/thumb`
        : null,
      subtitles_url: meta?.has_subtitles
        ? `/api/jobs/${encodeURIComponent(jobId)}/subtitles`
        : null,
    });
  } catch (err) {
    console.error("[JOBS] Read error:", err);
    res.status(500).json({ error: "Failed to load job" });
  }
});

app.post("/api/jobs/:jobId/cancel", writeLimiter, (req, res) => {
  const jobId = param(req.params.jobId);
  if (!isValidJobId(jobId)) {
    res.status(400).json({ error: "Invalid job ID" });
    return;
  }
  const updated = queue.cancel(jobId);
  if (!updated) {
    res.status(404).json({ error: "Job not found in active queue" });
    return;
  }
  res.json({ job: updated });
});

app.get("/api/jobs/:jobId/logs", (req, res) => {
  const { jobId } = req.params;
  if (!isValidJobId(jobId)) {
    res.status(400).json({ error: "Invalid job ID" });
    return;
  }
  res.json({ logs: db.getJobLogs(jobId, 150) });
});

// ---------- VIDEOS & SIGNED DOWNLOADS ----------
app.get("/api/videos", (_req, res) => {
  const rows = db.listCompletedVideos(100);
  res.json({
    videos: rows.map((r) => ({
      id: r.id,
      project_id: r.project_id,
      channel: r.channel,
      script_preview: r.script_preview,
      scene_count: r.scene_count,
      duration_sec: r.duration_sec,
      video_size_bytes: r.video_size_bytes,
      preview_2g_size_bytes: r.preview_2g_size_bytes,
      has_preview_2g: r.preview_2g_size_bytes > 0,
      has_thumb: r.has_thumb === 1,
      download_token: r.download_token,
      video_url: `/api/jobs/${encodeURIComponent(r.id)}/video`,
      video_2g_url:
        r.preview_2g_size_bytes > 0 ? `/api/jobs/${encodeURIComponent(r.id)}/video-2g` : null,
      thumb_url: r.has_thumb === 1 ? `/api/jobs/${encodeURIComponent(r.id)}/thumb` : null,
      created_utc: r.created_at,
    })),
  });
});

app.get("/api/videos/:id/signed-url", async (req, res) => {
  const { id } = req.params;
  const variant = req.query.variant === "2g" ? "2g" : req.query.variant === "thumb" ? "thumb" : "hd";
  if (!isValidJobId(id)) {
    res.status(400).json({ error: "Invalid video ID" });
    return;
  }
  const meta = await director.readJobMeta(id);
  if (!meta) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  const { token, expiresAt } = signDownloadToken(id, variant, 3600);
  res.json({
    url: `/api/download/${encodeURIComponent(token)}`,
    variant,
    expires_at_utc: new Date(expiresAt * 1000).toISOString(),
  });
});

app.get("/api/download/:token", async (req, res) => {
  const verified = verifyDownloadToken(req.params.token);
  if (!verified) {
    res.status(403).json({ error: "Invalid or expired download link" });
    return;
  }
  const filename =
    verified.variant === "2g"
      ? `aether_${verified.jobId}_2g.mp4`
      : verified.variant === "thumb"
        ? "thumb.jpg"
        : `aether_${verified.jobId}.mp4`;
  const filePath = await director.storage.resolveAssetFile(verified.jobId, [filename]);
  if (!filePath) {
    res.status(404).json({ error: "Asset not found" });
    return;
  }
  res.download(filePath, filename);
});

// Media streaming endpoints
app.get("/api/jobs/:jobId/video", async (req, res) => {
  const filePath = await director.storage.resolveAssetFile(req.params.jobId, [
    `aether_${req.params.jobId}.mp4`,
  ]);
  if (!filePath) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.type("video/mp4").sendFile(filePath);
});

app.get("/api/jobs/:jobId/video-2g", async (req, res) => {
  const filePath = await director.storage.resolveAssetFile(req.params.jobId, [
    `aether_${req.params.jobId}_2g.mp4`,
  ]);
  if (!filePath) {
    res.status(404).json({ error: "2G preview not available" });
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.type("video/mp4").sendFile(filePath);
});

app.get("/api/jobs/:jobId/thumb", async (req, res) => {
  const filePath = await director.storage.resolveAssetFile(req.params.jobId, ["thumb.jpg"]);
  if (!filePath) {
    res.status(404).json({ error: "Thumbnail not available" });
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.type("image/jpeg").sendFile(filePath);
});

app.get("/api/jobs/:jobId/subtitles", async (req, res) => {
  const filePath = await director.storage.resolveAssetFile(req.params.jobId, ["subtitles.srt"]);
  if (!filePath) {
    res.status(404).json({ error: "Subtitles not available" });
    return;
  }
  res.setHeader("Content-Disposition", `attachment; filename="aether_${req.params.jobId}.srt"`);
  res.type("application/x-subrip; charset=utf-8").sendFile(filePath);
});

app.get("/api/jobs/:jobId/frames/:filename", async (req, res) => {
  const { jobId, filename } = req.params;
  if (!isSafeFilename(filename) || !SAFE_FRAME_FILE.test(filename)) {
    res.status(400).json({ error: "Invalid frame filename" });
    return;
  }
  const filePath = await director.storage.resolveAssetFile(jobId, ["frames", filename]);
  if (!filePath) {
    res.status(404).json({ error: "Frame not found" });
    return;
  }
  res.setHeader("Cache-Control", "no-cache");
  res.type("image/jpeg").sendFile(filePath);
});

app.get("/api/jobs/:jobId/variations/:filename", async (req, res) => {
  const { jobId, filename } = req.params;
  if (!isSafeFilename(filename) || !SAFE_VAR_FILE.test(filename)) {
    res.status(400).json({ error: "Invalid variation filename" });
    return;
  }
  const filePath = await director.storage.resolveAssetFile(jobId, ["frames", "variations", filename]);
  if (!filePath) {
    res.status(404).json({ error: "Variation not found" });
    return;
  }
  res.setHeader("Cache-Control", "no-cache");
  res.type("image/jpeg").sendFile(filePath);
});

app.get("/api/render-presets", (_req, res) => {
  res.json({ presets: Object.values(RENDER_PRESETS) });
});

// ---------- ANALYTICS, PROVIDERS, OUTBOX, PROTOCOL ----------
app.get("/api/analytics", async (_req, res) => {
  const stats = db.getAnalytics();
  const storage = await director.storage.getUsageStats();
  const savingsPct =
    stats.totalHdBytes > 0 && stats.total2gBytes > 0
      ? Math.max(0, Math.round((1 - stats.total2gBytes / stats.totalHdBytes) * 100))
      : 0;
  res.json({
    ...stats,
    savings_2g_pct: savingsPct,
    storage,
    active_workers: queue.getActiveCount(),
  });
});

app.get("/api/providers", (_req, res) => {
  res.json({
    image: getImageProviders().map((p) => p.info),
    video: getVideoProviders().map((p) => p.info),
    audio: getAudioProviders().map((p) => p.info),
    sms: getSmsProviders().map((p) => p.info),
  });
});

app.get("/api/outbox", async (_req, res) => {
  try {
    const entries = await listOutboxEntries(DEFAULT_OUTBOX, db);
    res.json({ entries });
  } catch (err) {
    console.error("[OUTBOX] Error:", err);
    res.status(500).json({ error: "Failed to load outbox" });
  }
});

app.get("/api/protocol", (req, res) => {
  const origin = `${req.protocol}://${req.get("host") || `localhost:${config.port}`}`;
  res.json({
    protocol: "Aether SMS/USSD Open Protocol v1.0",
    endpoints: [
      { method: "GET", path: "/api/health", desc: "Platform, SQLite, queue & storage health" },
      { method: "POST", path: "/api/sms", desc: "Receive SMS JSON or form payload (deduped + masked)" },
      { method: "POST", path: "/api/ussd", desc: "Stateful *888# USSD menu handler (CON/END)" },
      { method: "POST", path: "/api/projects", desc: "Create project with Story Director breakdown" },
      { method: "POST", path: "/api/projects/:id/generate", desc: "Enqueue async background render job (presets, 4K, xfade, watermark, intro/outro, SFX)" },
      { method: "POST", path: "/api/jobs/:id/scenes/:idx/variations", desc: "Generate 2-4 visual style variations for a scene" },
      { method: "GET", path: "/api/jobs/:id/subtitles", desc: "Download synchronized SRT subtitles" },
      { method: "GET", path: "/api/render-presets", desc: "List available render presets" },
      { method: "GET", path: "/api/jobs/:id", desc: "Poll job progress, stage & logs" },
      { method: "POST", path: "/api/jobs/:id/cancel", desc: "Cancel pending or active job" },
      { method: "GET", path: "/api/videos/:id/signed-url", desc: "Generate expiring HMAC download URL" },
      { method: "GET", path: "/api/download/:token", desc: "Download verified HD / 2G / thumbnail asset" },
    ],
    curl_example: `curl -X POST ${origin}/api/sms \\\n  -H "Content-Type: application/json" \\\n  -d '{"from":"+919876543210","body":"Scene 1: Baarish on rooftop. Scene 2: Nokia glows under stars."}'`,
    termux_setup: [
      "# On an idle Android phone (Termux + Termux:API)",
      "pkg update -y && pkg install -y nodejs ffmpeg termux-api",
      "# Forward incoming SMS to Aether gateway",
      `termux-sms-list -l 1 | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8'))[0]; fetch('${origin}/api/sms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({from:d.number,body:d.body})}).then(r=>r.json()).then(console.log)"`,
    ].join("\n"),
  });
});

// Serve static studio UI
app.use(express.static(path.resolve(process.cwd(), "public")));

// Startup: seed existing disk jobs into SQLite idempotently (safe for serverless cold starts)
let initPromise: Promise<void> | null = null;
export function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await director.ensureOutputRoot();
      await director.syncDiskJobsToDb();

  // Ensure one rich sample project exists in SQLite for Story Director exploration
  if (db.listProjects().length === 0) {
    const sampleScript =
      "Scene 1: Baarish falls on a dark Mumbai rooftop under neon clouds. " +
      "Scene 2: Lightning flashes over the city skyline. " +
      "Scene 3: A lone hero raises a Nokia 110 glowing with starlight. " +
      "Scene 4: Morning sun rises golden over quiet village hills.";
    const bp = buildStoryBlueprint(sampleScript, { maxScenes: 4, style: "cinematic" });
    const now = new Date().toISOString();
    const pid = "proj_monsoon";
    db.upsertProject({
      id: pid,
      title: "Monsoon Rooftop Signal",
      script: sampleScript,
      style: "cinematic",
      aspect_ratio: "16:9",
      resolution: "720p",
      color_grade: "midnight_gold",
      enable_subtitles: 1,
      enable_audio: 1,
      status: "COMPLETED",
      created_at: now,
      updated_at: now,
    });
    db.replaceProjectCharacters(
      pid,
      bp.characters.map((c, idx) => ({
        id: `${pid}_c${idx + 1}`,
        project_id: pid,
        name: c.name,
        role: c.role,
        appearance: c.appearance,
        wardrobe: c.wardrobe,
        voice_profile: c.voice_profile,
        created_at: now,
      }))
    );
    db.replaceProjectScenes(
      pid,
      bp.scenes.map((s) => ({
        id: `${pid}_s${String(s.index).padStart(2, "0")}`,
        project_id: pid,
        scene_index: s.index,
        title: s.title,
        description: s.description,
        characters_json: JSON.stringify(s.characters),
        location: s.location,
        environment: s.environment,
        mood: s.mood,
        camera_angle: s.camera_angle,
        camera_movement: s.camera,
        lighting: s.lighting,
        visual_prompt: s.visual_prompt,
        negative_prompt: s.negative_prompt,
        duration_sec: s.duration_sec,
        dialogue: s.dialogue,
        voiceover: s.voiceover,
        sfx: s.sfx,
        transition: s.transition,
        motifs_json: JSON.stringify(s.motifs),
        style: s.style,
        status: s.status,
        frame_file: `scene_${String(s.index).padStart(2, "0")}.jpg`,
      }))
    );
    }
    })();
  }
  return initPromise;
}

export { app };
export default app;

async function startStandaloneServer() {
  await ensureInitialized();
  const server = app.listen(config.port, config.host, () => {
    console.log(`${BRAND} v${VERSION} running on http://${config.host}:${config.port}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[SHUTDOWN] Received ${signal}, closing HTTP server and SQLite database...`);
    server.close(() => {
      try {
        db.db.close();
      } catch {
        // ignore already closed
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

if (!config.isVercel && process.env.AETHER_SKIP_LISTEN !== "1") {
  startStandaloneServer().catch((err) => {
    console.error("[BOOT] Fatal error:", err);
    process.exit(1);
  });
}
