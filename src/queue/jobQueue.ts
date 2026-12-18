/**
 * Cloud Dynasty · Aether Director
 * Persistent SQLite-backed Background Job Queue
 * Supports priorities, stage progress, retries, cancellation, and structured logs.
 */

import crypto from "node:crypto";
import type { AetherDirector, ProcessScriptOptions } from "../aetherDirector.js";
import { config } from "../config/env.js";
import type { AetherDatabase, JobRecord } from "../db/database.js";

export interface EnqueueJobInput {
  projectId?: string | null;
  script: string;
  channel?: "sms" | "ussd" | "studio" | "api";
  priority?: number;
  maxAttempts?: number;
  options?: Omit<ProcessScriptOptions, "jobId" | "onProgress" | "shouldCancel">;
}

export class JobQueue {
  private readonly db: AetherDatabase;
  private readonly director: AetherDirector;
  private activeWorkers = 0;
  private readonly cancelled = new Set<string>();
  private readonly maxConcurrent = config.maxConcurrentJobs;
  private readonly scriptsByJob = new Map<string, string>();

  constructor(db: AetherDatabase, director: AetherDirector) {
    this.db = db;
    this.director = director;
  }

  enqueue(input: EnqueueJobInput): JobRecord {
    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
    const now = new Date().toISOString();
    const record: JobRecord = {
      id,
      project_id: input.projectId ?? null,
      channel: input.channel ?? "studio",
      status: "PENDING",
      priority: Math.max(1, Math.min(10, input.priority ?? 5)),
      progress: 0,
      stage_label: "Queued",
      script_preview: input.script.slice(0, 200),
      scene_count: 0,
      attempts: 0,
      max_attempts: Math.max(1, Math.min(3, input.maxAttempts ?? 2)),
      error_message: null,
      options_json: JSON.stringify(input.options ?? {}),
      sms_reply: "",
      download_token: "",
      video_size_bytes: 0,
      preview_2g_size_bytes: 0,
      duration_sec: 0,
      elapsed_sec: 0,
      has_thumb: 0,
      is_demo: 0,
      created_at: now,
      updated_at: now,
      completed_at: null,
    };
    this.scriptsByJob.set(id, input.script);
    this.db.insertJob(record);
    this.db.addJobLog(id, "queue", `Job enqueued via ${record.channel} (priority ${record.priority})`);
    this.pump();
    return record;
  }

  cancel(jobId: string): JobRecord | null {
    const job = this.db.getJob(jobId);
    if (!job) return null;
    if (job.status === "COMPLETED" || job.status === "FAILED" || job.status === "CANCELLED") {
      return job;
    }
    this.cancelled.add(jobId);
    this.db.updateJob(jobId, {
      status: "CANCELLED",
      stage_label: "Cancelled by user",
      completed_at: new Date().toISOString(),
    });
    this.db.addJobLog(jobId, "queue", "Cancellation requested", "WARN");
    return this.db.getJob(jobId);
  }

  getActiveCount(): number {
    return this.activeWorkers;
  }

  private pump(): void {
    while (this.activeWorkers < this.maxConcurrent) {
      const next = this.db.nextPendingJob();
      if (!next) break;
      this.activeWorkers += 1;
      this.runJob(next).finally(() => {
        this.activeWorkers -= 1;
        this.pump();
      });
    }
  }

  private async runJob(job: JobRecord): Promise<void> {
    if (this.cancelled.has(job.id)) {
      this.cancelled.delete(job.id);
      return;
    }

    let opts: ProcessScriptOptions = {};
    try {
      opts = JSON.parse(job.options_json || "{}") as ProcessScriptOptions;
    } catch {
      opts = {};
    }

    const project = job.project_id ? this.db.getProject(job.project_id) : null;
    const script =
      this.scriptsByJob.get(job.id) ||
      project?.script ||
      job.script_preview;

    if (!script.trim()) {
      this.db.updateJob(job.id, {
        status: "FAILED",
        stage_label: "Failed",
        error_message: "Script content unavailable for queued job",
        completed_at: new Date().toISOString(),
      });
      this.db.addJobLog(job.id, "error", "Script content missing", "ERROR");
      return;
    }

    this.db.updateJob(job.id, {
      status: "PROCESSING",
      progress: 5,
      stage_label: "Starting worker",
      attempts: job.attempts + 1,
    });
    this.db.addJobLog(job.id, "worker", `Attempt ${job.attempts + 1}/${job.max_attempts} started`);

    try {
      const meta = await this.director.processScript(script, {
        ...opts,
        jobId: job.id,
        projectId: job.project_id ?? undefined,
        channel: (job.channel as "sms" | "ussd" | "studio" | "api") || "studio",
        onProgress: (status, progress, label, detail) => {
          if (this.cancelled.has(job.id)) return;
          this.db.updateJob(job.id, {
            status,
            progress,
            stage_label: label,
          });
          this.db.addJobLog(job.id, status.toLowerCase(), detail);
        },
        shouldCancel: () => this.cancelled.has(job.id),
      });

      this.scriptsByJob.delete(job.id);
      this.db.addJobLog(
        job.id,
        "completed",
        `Rendered ${meta.scene_count} scenes · HD ${Math.round(meta.video_size_bytes / 1024)}KB · 2G ${Math.round((meta.preview_2g_size_bytes ?? 0) / 1024)}KB`
      );
      if (job.project_id) {
        const p = this.db.getProject(job.project_id);
        if (p) {
          this.db.upsertProject({
            ...p,
            status: "COMPLETED",
            updated_at: new Date().toISOString(),
          });
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === "JOB_CANCELLED" || this.cancelled.has(job.id)) {
        this.cancelled.delete(job.id);
        this.scriptsByJob.delete(job.id);
        this.db.updateJob(job.id, {
          status: "CANCELLED",
          stage_label: "Cancelled",
          completed_at: new Date().toISOString(),
        });
        return;
      }

      const fresh = this.db.getJob(job.id);
      const canRetry = fresh && fresh.attempts < fresh.max_attempts;
      if (canRetry) {
        this.db.updateJob(job.id, {
          status: "PENDING",
          progress: 0,
          stage_label: "Retrying",
          error_message: message,
        });
        this.db.addJobLog(job.id, "retry", `Retrying after error: ${message}`, "WARN");
      } else {
        this.scriptsByJob.delete(job.id);
        this.db.updateJob(job.id, {
          status: "FAILED",
          stage_label: "Failed",
          error_message: message,
          completed_at: new Date().toISOString(),
        });
        this.db.addJobLog(job.id, "error", message, "ERROR");
      }
    }
  }
}
