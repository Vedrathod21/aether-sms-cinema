/**
 * Cloud Dynasty · Aether Director
 * Core Orchestrator — Coordinates Story Director, Provider Adapters,
 * SQLite Persistence, Storage Manager, and SMS Reply Generation.
 */

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { APP_BRAND, APP_VERSION, config } from "./config/env.js";
import type { AetherDatabase, JobRecord } from "./db/database.js";
import {
  generateSfxTrack,
  generateSrtSubtitles,
  getActiveAudioProvider,
  mixAudioTracks,
} from "./providers/audioProvider.js";
import { getActiveImageProvider } from "./providers/imageProvider.js";
import { getActiveVideoProvider } from "./providers/videoProvider.js";
import {
  buildStoryBlueprint,
  scenesToSummary,
  type Scene,
  type VisualStyle,
} from "./sceneEngine.js";
import { isValidId } from "./security/guard.js";
import { StorageManager } from "./storage/storageManager.js";
import {
  probeVideo,
  resolveDimensions,
  type AspectRatio,
  type ColorGrade,
  type RenderPresetId,
  type ResolutionTier,
  type TransitionStyle,
} from "./videoBuilder.js";

export const VERSION = APP_VERSION;
export const BRAND = APP_BRAND;
export const DEFAULT_OUTPUT_ROOT = config.outputRoot;
export const DEMO_OUTPUT_ROOT = config.demoRoot;

export interface PipelineStepLog {
  stage: string;
  label: string;
  ms: number;
  detail: string;
}

export interface JobMeta {
  job_id: string;
  project_id?: string | null;
  brand: string;
  version: string;
  channel?: string;
  status?: string;
  created_utc: string;
  script_preview: string;
  scene_count: number;
  scenes: Array<{
    index: number;
    title: string;
    description?: string;
    location?: string;
    environment?: string;
    camera_angle?: string;
    lighting?: string;
    visual_prompt?: string;
    negative_prompt?: string;
    duration_sec: number;
    mood: string;
    camera?: string;
    sfx?: string;
    transition?: string;
    motifs?: string[];
    style?: string;
  }>;
  characters?: Array<{
    name: string;
    role: string;
    appearance: string;
    wardrobe: string;
    voice_profile: string;
  }>;
  video_path: string;
  video_size_bytes: number;
  preview_2g_size_bytes?: number;
  has_preview_2g?: boolean;
  has_thumb?: boolean;
  has_subtitles?: boolean;
  elapsed_sec: number;
  duration_sec?: number;
  format_name?: string;
  probe_error?: string;
  sms_reply: string;
  download_token: string;
  is_demo?: boolean;
  pipeline_trace?: PipelineStepLog[];
}

export interface ProcessScriptOptions {
  jobId?: string;
  projectId?: string;
  maxScenes?: number;
  keepFrames?: boolean;
  channel?: "sms" | "ussd" | "studio" | "api";
  fromNumber?: string;
  style?: VisualStyle;
  aspectRatio?: AspectRatio;
  resolution?: ResolutionTier;
  colorGrade?: ColorGrade;
  preset?: RenderPresetId;
  transition?: TransitionStyle;
  watermarkText?: string;
  includeIntroOutro?: boolean;
  enableAudio?: boolean;
  enableSfx?: boolean;
  enableSubtitles?: boolean;
  onProgress?: (
    status:
      | "VALIDATING"
      | "PROCESSING"
      | "GENERATING_SCENES"
      | "GENERATING_IMAGES"
      | "GENERATING_VIDEO"
      | "RENDERING",
    progress: number,
    label: string,
    detail: string
  ) => void;
  shouldCancel?: () => boolean;
}

export function isValidJobId(jobId: string): boolean {
  return isValidId(jobId);
}

export function computeDownloadToken(jobId: string): string {
  return crypto.createHash("sha1").update(jobId).digest("hex").slice(0, 8);
}

export function buildSmsReply(
  jobId: string,
  sceneCount: number,
  previewBytes?: number
): { sms_reply: string; download_token: string } {
  const token = computeDownloadToken(jobId);
  const sizeHint = previewBytes
    ? `2G: ${Math.max(1, Math.round(previewBytes / 1024))}KB`
    : "MP4 ready";
  return {
    download_token: token,
    sms_reply:
      `AETHER ${jobId}\n` +
      `${sceneCount} scenes · ${sizeHint}\n` +
      `Link: aether://${token}\n` +
      `Reply STATUS ${jobId}`,
  };
}

export class AetherDirector {
  public readonly outputRoot: string;
  public readonly storage: StorageManager;
  private readonly db?: AetherDatabase;

  constructor(outputRoot: string = config.outputRoot, db?: AetherDatabase) {
    this.outputRoot = path.resolve(outputRoot);
    this.storage = new StorageManager(this.outputRoot, config.demoRoot);
    this.db = db;
  }

  async ensureOutputRoot(): Promise<void> {
    await this.storage.ensureDirs();
  }

  /**
   * Import any pre-existing disk jobs (demo001, monsoon01) into SQLite idempotently.
   */
  async syncDiskJobsToDb(): Promise<void> {
    if (!this.db) return;
    const jobs = await this.listJobs();
    for (const meta of jobs) {
      if (this.db.getJob(meta.job_id)) continue;
      const now = meta.created_utc || new Date().toISOString();
      this.db.insertJob({
        id: meta.job_id,
        project_id: meta.project_id ?? null,
        channel: meta.is_demo ? "demo" : meta.channel ?? "studio",
        status: "COMPLETED",
        priority: 5,
        progress: 100,
        stage_label: "Completed",
        script_preview: meta.script_preview,
        scene_count: meta.scene_count,
        attempts: 1,
        max_attempts: 2,
        error_message: null,
        options_json: "{}",
        sms_reply: meta.sms_reply,
        download_token: meta.download_token,
        video_size_bytes: meta.video_size_bytes,
        preview_2g_size_bytes: meta.preview_2g_size_bytes ?? 0,
        duration_sec: meta.duration_sec ?? 0,
        elapsed_sec: meta.elapsed_sec ?? 0,
        has_thumb: meta.has_thumb ? 1 : 0,
        is_demo: meta.is_demo ? 1 : 0,
        created_at: now,
        updated_at: now,
        completed_at: now,
      });
    }
  }

  async processScript(
    script: string,
    options: ProcessScriptOptions = {}
  ): Promise<JobMeta> {
    const started = Date.now();
    await this.ensureOutputRoot();

    const imageProvider = getActiveImageProvider();
    const videoProvider = getActiveVideoProvider();
    const audioProvider = getActiveAudioProvider();

    const rawId = options.jobId?.trim();
    const jobId =
      rawId && isValidJobId(rawId)
        ? rawId
        : crypto.randomUUID().replace(/-/g, "").slice(0, 10);

    const maxScenes = Math.max(1, Math.min(6, options.maxScenes ?? 4));
    const keepFrames = options.keepFrames ?? true;
    const channel = options.channel ?? "studio";
    const style = options.style ?? "cinematic";
    const aspectRatio = options.aspectRatio ?? "16:9";
    const resolution = options.resolution ?? "720p";
    const colorGrade = options.colorGrade ?? "midnight_gold";
    const preset = options.preset;
    const transition = options.transition ?? "fade";
    const watermarkText = (options.watermarkText ?? "").trim().slice(0, 36);
    const includeIntroOutro = options.includeIntroOutro ?? false;
    const enableAudio = options.enableAudio ?? true;
    const enableSfx = options.enableSfx ?? false;
    const enableSubtitles = options.enableSubtitles ?? true;

    const jobDir = this.storage.getJobDir(jobId);
    const framesDir = this.storage.getFramesDir(jobId);
    await fs.mkdir(framesDir, { recursive: true });

    const checkCancel = () => {
      if (options.shouldCancel?.()) {
        throw new Error("JOB_CANCELLED");
      }
    };

    const trace: PipelineStepLog[] = [];
    const smsSegments = Math.max(1, Math.ceil(script.length / 160));
    trace.push({
      stage: "gateway",
      label: `${channel.toUpperCase()} Gateway`,
      ms: 6,
      detail: `${script.length} chars · ${smsSegments} SMS segment${smsSegments > 1 ? "s" : ""}`,
    });

    options.onProgress?.("VALIDATING", 10, "Validating script", "Checking input & constraints");
    checkCancel();

    // 1. Story Director breakdown
    options.onProgress?.("GENERATING_SCENES", 22, "Story Director", "Breaking scenes & characters");
    const tScene = Date.now();
    const blueprint = buildStoryBlueprint(script, { maxScenes, style });
    const scenes: Scene[] = blueprint.scenes;
    const summary = scenesToSummary(scenes);
    trace.push({
      stage: "scenes",
      label: "Story Director",
      ms: Math.max(1, Date.now() - tScene),
      detail: `${scenes.length} shots · ${blueprint.characters.length} character${blueprint.characters.length > 1 ? "s" : ""} · ${style}`,
    });
    checkCancel();

    // 2. Frame-by-frame generation
    options.onProgress?.("GENERATING_IMAGES", 45, "Frame Generator", `Rendering ${scenes.length} frames`);
    const tFrames = Date.now();
    const frameTier =
      resolution === "2160p" || resolution === "1080p" ? "720p" : resolution;
    const frameSize = resolveDimensions(frameTier, aspectRatio);
    const framePaths: string[] = [];
    for (const scene of scenes) {
      checkCancel();
      const outPath = path.join(framesDir, `scene_${String(scene.index).padStart(2, "0")}.jpg`);
      await imageProvider.generateSceneImage(scene, outPath, { size: frameSize, style });
      framePaths.push(outPath);
    }
    trace.push({
      stage: "frames",
      label: "Frame Generator",
      ms: Math.max(1, Date.now() - tFrames),
      detail: `${framePaths.length} frames @ ${frameSize[0]}x${frameSize[1]} (${style})`,
    });

    // 3. Optional SRT subtitles + ambient audio bed + optional SFX mix
    const totalEstDuration =
      blueprint.estimated_duration_sec + (includeIntroOutro ? 3.0 : 0);
    let audioPath: string | undefined;
    let hasSubtitles = false;
    if (enableSubtitles) {
      await generateSrtSubtitles(
        scenes,
        path.join(jobDir, "subtitles.srt"),
        includeIntroOutro ? 1.5 : 0
      );
      hasSubtitles = true;
    }
    if (enableAudio || enableSfx) {
      const tAudio = Date.now();
      try {
        const tracks: Array<{ path: string; volume: number }> = [];
        if (enableAudio) {
          const scorePath = path.join(jobDir, "score.m4a");
          await audioProvider.generateAmbientBed(
            totalEstDuration,
            scenes[0]?.mood ?? "cinematic",
            scorePath
          );
          tracks.push({ path: scorePath, volume: 0.9 });
        }
        if (enableSfx) {
          const sfxPath = path.join(jobDir, "sfx.m4a");
          await generateSfxTrack(scenes, totalEstDuration, sfxPath);
          tracks.push({ path: sfxPath, volume: 0.45 });
        }
        if (tracks.length > 1) {
          const mixedPath = path.join(jobDir, "mix.m4a");
          await mixAudioTracks(tracks, mixedPath);
          audioPath = mixedPath;
        } else if (tracks.length === 1) {
          audioPath = tracks[0].path;
        }
        trace.push({
          stage: "audio",
          label: enableSfx ? "Score + SFX Mix" : "Ambient Score",
          ms: Math.max(1, Date.now() - tAudio),
          detail: `${tracks.length} track${tracks.length === 1 ? "" : "s"} · ${scenes[0]?.mood ?? "cinematic"}`,
        });
      } catch {
        audioPath = undefined;
      }
    }
    checkCancel();

    // 4. HD/4K Video Render via FFmpeg
    options.onProgress?.("RENDERING", 72, "FFmpeg Render", `${resolution} ${aspectRatio} · ${colorGrade} · ${transition}`);
    const videoFileName = `aether_${jobId}.mp4`;
    const videoPath = path.join(jobDir, videoFileName);
    const tVid = Date.now();
    await videoProvider.renderVideo(framePaths, scenes, videoPath, {
      preset,
      resolution,
      aspectRatio,
      colorGrade,
      transition,
      watermarkText,
      includeIntroOutro,
      introTitle: blueprint.title,
      fps: 24,
      audioPath,
    });
    const videoStat = await fs.stat(videoPath);
    trace.push({
      stage: "ffmpeg_hd",
      label: "FFmpeg Render",
      ms: Math.max(1, Date.now() - tVid),
      detail: `${Math.round(videoStat.size / 1024)} KB · ${resolution} ${aspectRatio} · ${transition}`,
    });

    // 5. Thumbnail + 2G Preview
    options.onProgress?.("GENERATING_VIDEO", 90, "2G Pack & Thumbnail", "Compressing feature-phone preview");
    let hasThumb = false;
    try {
      await videoProvider.createThumbnail(videoPath, path.join(jobDir, "thumb.jpg"));
      hasThumb = true;
    } catch {
      hasThumb = false;
    }

    const previewPath = path.join(jobDir, `aether_${jobId}_2g.mp4`);
    let previewBytes: number | undefined;
    let hasPreview2g = false;
    const t2g = Date.now();
    try {
      await videoProvider.create2gPreview(videoPath, previewPath);
      const pStat = await fs.stat(previewPath);
      previewBytes = pStat.size;
      hasPreview2g = true;
      trace.push({
        stage: "ffmpeg_2g",
        label: "2G Preview Pack",
        ms: Math.max(1, Date.now() - t2g),
        detail: `${Math.round(pStat.size / 1024)} KB · 320x180 12fps`,
      });
    } catch {
      trace.push({
        stage: "ffmpeg_2g",
        label: "2G Preview Pack",
        ms: Math.max(1, Date.now() - t2g),
        detail: "Skipped",
      });
    }

    // 6. Metadata + SMS reply
    const { sms_reply, download_token } = buildSmsReply(jobId, scenes.length, previewBytes);
    const meta: JobMeta = {
      job_id: jobId,
      project_id: options.projectId ?? null,
      brand: BRAND,
      version: VERSION,
      channel,
      status: "COMPLETED",
      created_utc: new Date().toISOString(),
      script_preview: script.slice(0, 200),
      scene_count: scenes.length,
      scenes: scenes.map((s) => ({
        index: s.index,
        title: s.title,
        description: s.description,
        location: s.location,
        environment: s.environment,
        camera_angle: s.camera_angle,
        lighting: s.lighting,
        visual_prompt: s.visual_prompt,
        negative_prompt: s.negative_prompt,
        duration_sec: s.duration_sec,
        mood: s.mood,
        camera: s.camera,
        sfx: s.sfx,
        transition: s.transition,
        motifs: s.motifs,
        style: s.style,
      })),
      characters: blueprint.characters,
      video_path: videoFileName,
      video_size_bytes: videoStat.size,
      preview_2g_size_bytes: previewBytes,
      has_preview_2g: hasPreview2g,
      has_thumb: hasThumb,
      has_subtitles: hasSubtitles,
      elapsed_sec: Number(((Date.now() - started) / 1000).toFixed(2)),
      sms_reply,
      download_token,
      pipeline_trace: trace,
    };

    const probe = await probeVideo(videoPath);
    if (probe.format) {
      meta.duration_sec = Number(probe.format.duration ?? 0);
      meta.format_name = probe.format.format_name;
    } else if (probe.error) {
      meta.probe_error = probe.error;
    }

    await fs.writeFile(path.join(jobDir, "meta.json"), JSON.stringify(meta, null, 2), "utf-8");
    await fs.writeFile(path.join(jobDir, "script.txt"), script, "utf-8");
    await fs.writeFile(path.join(jobDir, "scenes.txt"), summary, "utf-8");

    if (!keepFrames) {
      await fs.rm(framesDir, { recursive: true, force: true });
    }

    // Persist to SQLite when attached
    if (this.db) {
      const existing = this.db.getJob(jobId);
      const record: JobRecord = {
        id: jobId,
        project_id: options.projectId ?? null,
        channel,
        status: "COMPLETED",
        priority: existing?.priority ?? 5,
        progress: 100,
        stage_label: "Completed",
        script_preview: meta.script_preview,
        scene_count: meta.scene_count,
        attempts: (existing?.attempts ?? 0) + 1,
        max_attempts: existing?.max_attempts ?? 2,
        error_message: null,
        options_json: JSON.stringify({ style, aspectRatio, resolution, colorGrade, enableAudio }),
        sms_reply,
        download_token,
        video_size_bytes: videoStat.size,
        preview_2g_size_bytes: previewBytes ?? 0,
        duration_sec: meta.duration_sec ?? 0,
        elapsed_sec: meta.elapsed_sec,
        has_thumb: hasThumb ? 1 : 0,
        is_demo: 0,
        created_at: existing?.created_at ?? meta.created_utc,
        updated_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      };
      if (existing) {
        this.db.updateJob(jobId, record);
      } else {
        this.db.insertJob(record);
      }
    }

    return meta;
  }

  async resolveJobDir(jobId: string): Promise<{ dir: string; isDemo: boolean } | null> {
    return this.storage.resolveJobDir(jobId);
  }

  async readJobMeta(jobId: string): Promise<JobMeta | null> {
    const resolved = await this.storage.resolveJobDir(jobId);
    if (!resolved) return null;
    try {
      const raw = await fs.readFile(path.join(resolved.dir, "meta.json"), "utf-8");
      const parsed = JSON.parse(raw) as Partial<JobMeta>;
      const videoFileName = `aether_${jobId}.mp4`;
      const previewFile = await this.storage.resolveAssetFile(jobId, [`aether_${jobId}_2g.mp4`]);
      const thumbFile = await this.storage.resolveAssetFile(jobId, ["thumb.jpg"]);
      const srtFile = await this.storage.resolveAssetFile(jobId, ["subtitles.srt"]);
      let previewBytes = parsed.preview_2g_size_bytes;
      if (previewFile && !previewBytes) {
        const st = await fs.stat(previewFile);
        previewBytes = st.size;
      }

      const replyFallback = buildSmsReply(
        jobId,
        parsed.scene_count ?? parsed.scenes?.length ?? 0,
        previewBytes
      );

      return {
        job_id: parsed.job_id ?? jobId,
        project_id: parsed.project_id ?? null,
        brand: parsed.brand ?? BRAND,
        version: parsed.version ?? VERSION,
        channel: resolved.isDemo ? "demo" : parsed.channel ?? "studio",
        status: "COMPLETED",
        created_utc: parsed.created_utc ?? "",
        script_preview: parsed.script_preview ?? "",
        scene_count: parsed.scene_count ?? parsed.scenes?.length ?? 0,
        scenes: parsed.scenes ?? [],
        characters: parsed.characters,
        // Never expose absolute server filesystem paths
        video_path: videoFileName,
        video_size_bytes: parsed.video_size_bytes ?? 0,
        preview_2g_size_bytes: previewBytes,
        has_preview_2g: Boolean(previewFile),
        has_thumb: Boolean(thumbFile),
        has_subtitles: Boolean(srtFile),
        elapsed_sec: parsed.elapsed_sec ?? 0,
        duration_sec: parsed.duration_sec,
        format_name: parsed.format_name,
        probe_error: parsed.probe_error,
        sms_reply: parsed.sms_reply ?? replyFallback.sms_reply,
        download_token: parsed.download_token ?? replyFallback.download_token,
        is_demo: resolved.isDemo,
        pipeline_trace: parsed.pipeline_trace,
      };
    } catch {
      return null;
    }
  }

  async listJobs(): Promise<JobMeta[]> {
    const seen = new Set<string>();
    const results: JobMeta[] = [];

    for (const root of [this.outputRoot, config.demoRoot]) {
      let entries: string[] = [];
      try {
        entries = await fs.readdir(root);
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!isValidJobId(entry) || seen.has(entry)) continue;
        const meta = await this.readJobMeta(entry);
        if (meta) {
          seen.add(entry);
          results.push(meta);
        }
      }
    }

    return results.sort((a, b) =>
      (b.created_utc || "").localeCompare(a.created_utc || "")
    );
  }
}
