/**
 * Cloud Dynasty · Aether Director
 * Core Orchestrator — SMS/USSD cinematic pipeline (Node.js/TypeScript port)
 *
 * Flow:
 *   1. Receive script (SMS body, HTTP request, or UI)
 *   2. Decompose into scenes
 *   3. Generate branded frames
 *   4. Stitch video with ffmpeg
 *   5. Produce download token / local path
 *   6. Return SMS-friendly response
 */

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { generateAllFrames } from "./frameGenerator.js";
import { decomposeScript, scenesToSummary } from "./sceneEngine.js";
import { buildVideo, probeVideo } from "./videoBuilder.js";

export const VERSION = "0.1.0-poc";
export const BRAND = "Cloud Dynasty · Aether Director";
export const DEFAULT_OUTPUT_ROOT = process.env.AETHER_OUTPUT || "output";
export const DEMO_OUTPUT_ROOT = path.resolve("demo/output");

export interface JobSceneMeta {
  index: number;
  title: string;
  duration_sec: number;
  mood: string;
}

export interface JobMeta {
  job_id: string;
  brand: string;
  version: string;
  created_utc: string;
  script_preview: string;
  scene_count: number;
  scenes: JobSceneMeta[];
  video_path: string;
  video_size_bytes: number;
  elapsed_sec: number;
  duration_sec?: number;
  format_name?: string;
  probe_error?: string;
  sms_reply: string;
  download_token: string;
  is_demo?: boolean;
}

export interface ProcessScriptOptions {
  jobId?: string;
  maxScenes?: number;
  keepFrames?: boolean;
}

const SAFE_JOB_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export function isValidJobId(jobId: string): boolean {
  return SAFE_JOB_ID.test(jobId);
}

export function computeDownloadToken(jobId: string): string {
  return crypto.createHash("sha1").update(jobId).digest("hex").slice(0, 8);
}

export function buildSmsReply(
  jobId: string,
  sceneCount: number,
  videoFileName: string
): { sms_reply: string; download_token: string } {
  const token = computeDownloadToken(jobId);
  return {
    download_token: token,
    sms_reply:
      `AETHER ${jobId}\n` +
      `${sceneCount} scenes ready.\n` +
      `Link: aether://${token}\n` +
      `(PoC local: ${videoFileName})`,
  };
}

export class AetherDirector {
  public readonly outputRoot: string;

  constructor(outputRoot: string = DEFAULT_OUTPUT_ROOT) {
    this.outputRoot = path.resolve(outputRoot);
  }

  async ensureOutputRoot(): Promise<void> {
    await fs.mkdir(this.outputRoot, { recursive: true });
  }

  /**
   * Full pipeline. Returns a result object suitable for SMS reply + logging.
   */
  async processScript(
    script: string,
    options: ProcessScriptOptions = {}
  ): Promise<JobMeta> {
    const started = Date.now();
    await this.ensureOutputRoot();

    const rawId = options.jobId?.trim();
    const jobId =
      rawId && isValidJobId(rawId)
        ? rawId
        : crypto.randomUUID().replace(/-/g, "").slice(0, 12);

    const maxScenes = Math.max(1, Math.min(10, options.maxScenes ?? 5));
    const keepFrames = options.keepFrames ?? true;

    const jobDir = path.join(this.outputRoot, jobId);
    const framesDir = path.join(jobDir, "frames");
    await fs.mkdir(jobDir, { recursive: true });

    // 1. Scene breakdown
    const scenes = decomposeScript(script, maxScenes);
    const summary = scenesToSummary(scenes);

    // 2. Frames
    const framePaths = await generateAllFrames(scenes, framesDir);

    // 3. Video
    const videoFileName = `aether_${jobId}.mp4`;
    const videoPath = path.join(jobDir, videoFileName);
    await buildVideo(framePaths, scenes, videoPath);

    const videoStat = await fs.stat(videoPath);

    // 4. Metadata
    const { sms_reply, download_token } = buildSmsReply(
      jobId,
      scenes.length,
      videoFileName
    );

    const meta: JobMeta = {
      job_id: jobId,
      brand: BRAND,
      version: VERSION,
      created_utc: new Date().toISOString(),
      script_preview: script.slice(0, 200),
      scene_count: scenes.length,
      scenes: scenes.map((s) => ({
        index: s.index,
        title: s.title,
        duration_sec: s.duration_sec,
        mood: s.mood,
      })),
      video_path: path.resolve(videoPath),
      video_size_bytes: videoStat.size,
      elapsed_sec: Number(((Date.now() - started) / 1000).toFixed(2)),
      sms_reply,
      download_token,
    };

    // Optional probe
    const probe = await probeVideo(videoPath);
    if (probe.format) {
      meta.duration_sec = Number(probe.format.duration ?? 0);
      meta.format_name = probe.format.format_name;
    } else if (probe.error) {
      meta.probe_error = probe.error;
    }

    // Persist
    await fs.writeFile(
      path.join(jobDir, "meta.json"),
      JSON.stringify(meta, null, 2),
      "utf-8"
    );
    await fs.writeFile(path.join(jobDir, "script.txt"), script, "utf-8");
    await fs.writeFile(path.join(jobDir, "scenes.txt"), summary, "utf-8");

    if (!keepFrames) {
      await fs.rm(framesDir, { recursive: true, force: true });
    }

    return meta;
  }

  /**
   * Resolve a job directory across runtime output root and bundled demo output.
   */
  async resolveJobDir(
    jobId: string
  ): Promise<{ dir: string; isDemo: boolean } | null> {
    if (!isValidJobId(jobId)) return null;

    const runtimeDir = path.join(this.outputRoot, jobId);
    try {
      const stat = await fs.stat(path.join(runtimeDir, "meta.json"));
      if (stat.isFile()) return { dir: runtimeDir, isDemo: false };
    } catch {
      // fall through
    }

    const demoDir = path.join(DEMO_OUTPUT_ROOT, jobId);
    try {
      const stat = await fs.stat(path.join(demoDir, "meta.json"));
      if (stat.isFile()) return { dir: demoDir, isDemo: true };
    } catch {
      // not found
    }

    return null;
  }

  async readJobMeta(jobId: string): Promise<JobMeta | null> {
    const resolved = await this.resolveJobDir(jobId);
    if (!resolved) return null;
    const raw = await fs.readFile(path.join(resolved.dir, "meta.json"), "utf-8");
    const parsed = JSON.parse(raw) as Partial<JobMeta>;
    const videoFileName = `aether_${jobId}.mp4`;
    const replyFallback = buildSmsReply(
      jobId,
      parsed.scene_count ?? parsed.scenes?.length ?? 0,
      videoFileName
    );
    return {
      job_id: parsed.job_id ?? jobId,
      brand: parsed.brand ?? BRAND,
      version: parsed.version ?? VERSION,
      created_utc: parsed.created_utc ?? "",
      script_preview: parsed.script_preview ?? "",
      scene_count: parsed.scene_count ?? parsed.scenes?.length ?? 0,
      scenes: parsed.scenes ?? [],
      video_path: path.join(resolved.dir, videoFileName),
      video_size_bytes: parsed.video_size_bytes ?? 0,
      elapsed_sec: parsed.elapsed_sec ?? 0,
      duration_sec: parsed.duration_sec,
      format_name: parsed.format_name,
      probe_error: parsed.probe_error,
      sms_reply: parsed.sms_reply ?? replyFallback.sms_reply,
      download_token: parsed.download_token ?? replyFallback.download_token,
      is_demo: resolved.isDemo,
    };
  }

  async listJobs(): Promise<JobMeta[]> {
    const seen = new Set<string>();
    const results: JobMeta[] = [];

    for (const root of [this.outputRoot, DEMO_OUTPUT_ROOT]) {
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
