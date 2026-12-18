/**
 * Cloud Dynasty · Aether Director
 * Persistent SQLite Database (Node.js 22 built-in node:sqlite)
 * Zero native npm addons — works seamlessly on Linux, Termux, Windows, and Cloud.
 */

import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "../config/env.js";

export type JobStatus =
  | "PENDING"
  | "VALIDATING"
  | "PROCESSING"
  | "GENERATING_SCENES"
  | "GENERATING_IMAGES"
  | "GENERATING_VIDEO"
  | "RENDERING"
  | "UPLOADING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export interface ProjectRecord {
  id: string;
  title: string;
  script: string;
  style: string;
  aspect_ratio: string;
  resolution: string;
  color_grade: string;
  enable_subtitles: number;
  enable_audio: number;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface CharacterRecord {
  id: string;
  project_id: string;
  name: string;
  role: string;
  appearance: string;
  wardrobe: string;
  voice_profile: string;
  created_at: string;
}

export interface SceneRecord {
  id: string;
  project_id: string;
  scene_index: number;
  title: string;
  description: string;
  characters_json: string;
  location: string;
  environment: string;
  mood: string;
  camera_angle: string;
  camera_movement: string;
  lighting: string;
  visual_prompt: string;
  negative_prompt: string;
  duration_sec: number;
  dialogue: string;
  voiceover: string;
  sfx: string;
  transition: string;
  motifs_json: string;
  style: string;
  status: string;
  frame_file: string;
}

export interface JobRecord {
  id: string;
  project_id: string | null;
  channel: string;
  status: JobStatus;
  priority: number;
  progress: number;
  stage_label: string;
  script_preview: string;
  scene_count: number;
  attempts: number;
  max_attempts: number;
  error_message: string | null;
  options_json: string;
  sms_reply: string;
  download_token: string;
  video_size_bytes: number;
  preview_2g_size_bytes: number;
  duration_sec: number;
  elapsed_sec: number;
  has_thumb: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface JobLogRecord {
  id: number;
  job_id: string;
  level: string;
  stage: string;
  message: string;
  created_at: string;
}

export interface SmsMessageRecord {
  id: string;
  sender_masked: string;
  dedupe_hash: string;
  channel: string;
  direction: string;
  body_preview: string;
  reply_text: string;
  job_id: string | null;
  created_at: string;
}

export class AetherDatabase {
  public readonly db: DatabaseSync;
  public readonly dbPath: string;

  constructor(dbPath: string = config.dbPath) {
    this.dbPath = dbPath;
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        script TEXT NOT NULL,
        style TEXT NOT NULL DEFAULT 'cinematic',
        aspect_ratio TEXT NOT NULL DEFAULT '16:9',
        resolution TEXT NOT NULL DEFAULT '720p',
        color_grade TEXT NOT NULL DEFAULT 'midnight_gold',
        enable_subtitles INTEGER NOT NULL DEFAULT 1,
        enable_audio INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'DRAFT',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS characters (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'Lead',
        appearance TEXT NOT NULL DEFAULT '',
        wardrobe TEXT NOT NULL DEFAULT '',
        voice_profile TEXT NOT NULL DEFAULT 'narrator_neutral',
        created_at TEXT NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS scenes (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        scene_index INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        characters_json TEXT NOT NULL DEFAULT '[]',
        location TEXT NOT NULL DEFAULT '',
        environment TEXT NOT NULL DEFAULT '',
        mood TEXT NOT NULL DEFAULT 'cinematic',
        camera_angle TEXT NOT NULL DEFAULT 'Eye-level wide',
        camera_movement TEXT NOT NULL DEFAULT 'push_in',
        lighting TEXT NOT NULL DEFAULT 'Atmospheric key light',
        visual_prompt TEXT NOT NULL,
        negative_prompt TEXT NOT NULL DEFAULT '',
        duration_sec REAL NOT NULL DEFAULT 3.0,
        dialogue TEXT NOT NULL DEFAULT '',
        voiceover TEXT NOT NULL DEFAULT '',
        sfx TEXT NOT NULL DEFAULT '',
        transition TEXT NOT NULL DEFAULT 'fade',
        motifs_json TEXT NOT NULL DEFAULT '[]',
        style TEXT NOT NULL DEFAULT 'cinematic',
        status TEXT NOT NULL DEFAULT 'READY',
        frame_file TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        project_id TEXT,
        channel TEXT NOT NULL DEFAULT 'studio',
        status TEXT NOT NULL DEFAULT 'PENDING',
        priority INTEGER NOT NULL DEFAULT 5,
        progress INTEGER NOT NULL DEFAULT 0,
        stage_label TEXT NOT NULL DEFAULT 'Queued',
        script_preview TEXT NOT NULL DEFAULT '',
        scene_count INTEGER NOT NULL DEFAULT 0,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 2,
        error_message TEXT,
        options_json TEXT NOT NULL DEFAULT '{}',
        sms_reply TEXT NOT NULL DEFAULT '',
        download_token TEXT NOT NULL DEFAULT '',
        video_size_bytes INTEGER NOT NULL DEFAULT 0,
        preview_2g_size_bytes INTEGER NOT NULL DEFAULT 0,
        duration_sec REAL NOT NULL DEFAULT 0,
        elapsed_sec REAL NOT NULL DEFAULT 0,
        has_thumb INTEGER NOT NULL DEFAULT 0,
        is_demo INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS job_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id TEXT NOT NULL,
        level TEXT NOT NULL DEFAULT 'INFO',
        stage TEXT NOT NULL DEFAULT 'system',
        message TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS sms_messages (
        id TEXT PRIMARY KEY,
        sender_masked TEXT NOT NULL,
        dedupe_hash TEXT NOT NULL,
        channel TEXT NOT NULL DEFAULT 'sms',
        direction TEXT NOT NULL DEFAULT 'inbound',
        body_preview TEXT NOT NULL,
        reply_text TEXT NOT NULL DEFAULT '',
        job_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_scenes_project ON scenes(project_id, scene_index);
      CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, priority, created_at);
      CREATE INDEX IF NOT EXISTS idx_logs_job ON job_logs(job_id, id);
      CREATE INDEX IF NOT EXISTS idx_sms_dedupe ON sms_messages(dedupe_hash, created_at);
    `);
  }

  // Projects
  upsertProject(project: ProjectRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO projects (
        id, title, script, style, aspect_ratio, resolution, color_grade,
        enable_subtitles, enable_audio, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        script = excluded.script,
        style = excluded.style,
        aspect_ratio = excluded.aspect_ratio,
        resolution = excluded.resolution,
        color_grade = excluded.color_grade,
        enable_subtitles = excluded.enable_subtitles,
        enable_audio = excluded.enable_audio,
        status = excluded.status,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      project.id,
      project.title,
      project.script,
      project.style,
      project.aspect_ratio,
      project.resolution,
      project.color_grade,
      project.enable_subtitles,
      project.enable_audio,
      project.status,
      project.created_at,
      project.updated_at
    );
  }

  getProject(id: string): ProjectRecord | null {
    const row = this.db.prepare("SELECT * FROM projects WHERE id = ?").get(id);
    return (row as unknown as ProjectRecord) ?? null;
  }

  listProjects(): ProjectRecord[] {
    return this.db
      .prepare("SELECT * FROM projects ORDER BY updated_at DESC")
      .all() as unknown as ProjectRecord[];
  }

  deleteProject(id: string): boolean {
    const result = this.db.prepare("DELETE FROM projects WHERE id = ?").run(id);
    return Number(result.changes) > 0;
  }

  // Characters
  replaceProjectCharacters(projectId: string, chars: CharacterRecord[]): void {
    this.db.prepare("DELETE FROM characters WHERE project_id = ?").run(projectId);
    const stmt = this.db.prepare(`
      INSERT INTO characters (id, project_id, name, role, appearance, wardrobe, voice_profile, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of chars) {
      stmt.run(c.id, projectId, c.name, c.role, c.appearance, c.wardrobe, c.voice_profile, c.created_at);
    }
  }

  upsertCharacter(c: CharacterRecord): void {
    this.db.prepare(`
      INSERT INTO characters (id, project_id, name, role, appearance, wardrobe, voice_profile, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        role = excluded.role,
        appearance = excluded.appearance,
        wardrobe = excluded.wardrobe,
        voice_profile = excluded.voice_profile
    `).run(c.id, c.project_id, c.name, c.role, c.appearance, c.wardrobe, c.voice_profile, c.created_at);
  }

  listCharacters(projectId: string): CharacterRecord[] {
    return this.db
      .prepare("SELECT * FROM characters WHERE project_id = ? ORDER BY created_at ASC")
      .all(projectId) as unknown as CharacterRecord[];
  }

  // Scenes
  replaceProjectScenes(projectId: string, scenes: SceneRecord[]): void {
    this.db.prepare("DELETE FROM scenes WHERE project_id = ?").run(projectId);
    const stmt = this.db.prepare(`
      INSERT INTO scenes (
        id, project_id, scene_index, title, description, characters_json,
        location, environment, mood, camera_angle, camera_movement, lighting,
        visual_prompt, negative_prompt, duration_sec, dialogue, voiceover,
        sfx, transition, motifs_json, style, status, frame_file
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of scenes) {
      stmt.run(
        s.id,
        projectId,
        s.scene_index,
        s.title,
        s.description,
        s.characters_json,
        s.location,
        s.environment,
        s.mood,
        s.camera_angle,
        s.camera_movement,
        s.lighting,
        s.visual_prompt,
        s.negative_prompt,
        s.duration_sec,
        s.dialogue,
        s.voiceover,
        s.sfx,
        s.transition,
        s.motifs_json,
        s.style,
        s.status,
        s.frame_file
      );
    }
  }

  listScenes(projectId: string): SceneRecord[] {
    return this.db
      .prepare("SELECT * FROM scenes WHERE project_id = ? ORDER BY scene_index ASC")
      .all(projectId) as unknown as SceneRecord[];
  }

  getScene(sceneId: string): SceneRecord | null {
    const row = this.db.prepare("SELECT * FROM scenes WHERE id = ?").get(sceneId);
    return (row as unknown as SceneRecord) ?? null;
  }

  updateScene(sceneId: string, patch: Partial<SceneRecord>): void {
    const current = this.getScene(sceneId);
    if (!current) return;
    const merged = { ...current, ...patch };
    this.db.prepare(`
      UPDATE scenes SET
        title = ?, description = ?, location = ?, environment = ?, mood = ?,
        camera_angle = ?, camera_movement = ?, lighting = ?, visual_prompt = ?,
        negative_prompt = ?, duration_sec = ?, dialogue = ?, voiceover = ?,
        sfx = ?, transition = ?, motifs_json = ?, style = ?, status = ?, frame_file = ?
      WHERE id = ?
    `).run(
      merged.title,
      merged.description,
      merged.location,
      merged.environment,
      merged.mood,
      merged.camera_angle,
      merged.camera_movement,
      merged.lighting,
      merged.visual_prompt,
      merged.negative_prompt,
      merged.duration_sec,
      merged.dialogue,
      merged.voiceover,
      merged.sfx,
      merged.transition,
      merged.motifs_json,
      merged.style,
      merged.status,
      merged.frame_file,
      sceneId
    );
  }

  // Jobs
  insertJob(job: JobRecord): void {
    this.db.prepare(`
      INSERT INTO jobs (
        id, project_id, channel, status, priority, progress, stage_label,
        script_preview, scene_count, attempts, max_attempts, error_message,
        options_json, sms_reply, download_token, video_size_bytes,
        preview_2g_size_bytes, duration_sec, elapsed_sec, has_thumb, is_demo,
        created_at, updated_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      job.id,
      job.project_id,
      job.channel,
      job.status,
      job.priority,
      job.progress,
      job.stage_label,
      job.script_preview,
      job.scene_count,
      job.attempts,
      job.max_attempts,
      job.error_message,
      job.options_json,
      job.sms_reply,
      job.download_token,
      job.video_size_bytes,
      job.preview_2g_size_bytes,
      job.duration_sec,
      job.elapsed_sec,
      job.has_thumb,
      job.is_demo,
      job.created_at,
      job.updated_at,
      job.completed_at
    );
  }

  updateJob(id: string, patch: Partial<JobRecord>): void {
    const current = this.getJob(id);
    if (!current) return;
    const m = { ...current, ...patch, updated_at: new Date().toISOString() };
    this.db.prepare(`
      UPDATE jobs SET
        project_id = ?, channel = ?, status = ?, priority = ?, progress = ?,
        stage_label = ?, script_preview = ?, scene_count = ?, attempts = ?,
        max_attempts = ?, error_message = ?, options_json = ?, sms_reply = ?,
        download_token = ?, video_size_bytes = ?, preview_2g_size_bytes = ?,
        duration_sec = ?, elapsed_sec = ?, has_thumb = ?, is_demo = ?,
        updated_at = ?, completed_at = ?
      WHERE id = ?
    `).run(
      m.project_id,
      m.channel,
      m.status,
      m.priority,
      m.progress,
      m.stage_label,
      m.script_preview,
      m.scene_count,
      m.attempts,
      m.max_attempts,
      m.error_message,
      m.options_json,
      m.sms_reply,
      m.download_token,
      m.video_size_bytes,
      m.preview_2g_size_bytes,
      m.duration_sec,
      m.elapsed_sec,
      m.has_thumb,
      m.is_demo,
      m.updated_at,
      m.completed_at,
      id
    );
  }

  getJob(id: string): JobRecord | null {
    const row = this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id);
    return (row as unknown as JobRecord) ?? null;
  }

  listJobs(limit = 100): JobRecord[] {
    return this.db
      .prepare("SELECT * FROM jobs ORDER BY created_at DESC LIMIT ?")
      .all(Math.max(1, Math.min(200, limit))) as unknown as JobRecord[];
  }

  listCompletedVideos(limit = 100): JobRecord[] {
    return this.db
      .prepare(
        "SELECT * FROM jobs WHERE status = 'COMPLETED' AND video_size_bytes > 0 ORDER BY created_at DESC LIMIT ?"
      )
      .all(Math.max(1, Math.min(200, limit))) as unknown as JobRecord[];
  }

  nextPendingJob(): JobRecord | null {
    const row = this.db
      .prepare(
        "SELECT * FROM jobs WHERE status = 'PENDING' ORDER BY priority ASC, created_at ASC LIMIT 1"
      )
      .get();
    return (row as unknown as JobRecord) ?? null;
  }

  // Job Logs
  addJobLog(jobId: string, stage: string, message: string, level = "INFO"): void {
    this.db
      .prepare(
        "INSERT INTO job_logs (job_id, level, stage, message, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(jobId, level, stage, message.slice(0, 600), new Date().toISOString());
  }

  getJobLogs(jobId: string, limit = 100): JobLogRecord[] {
    return this.db
      .prepare("SELECT * FROM job_logs WHERE job_id = ? ORDER BY id ASC LIMIT ?")
      .all(jobId, Math.max(1, Math.min(500, limit))) as unknown as JobLogRecord[];
  }

  // SMS Messages
  insertSmsMessage(msg: SmsMessageRecord): void {
    this.db.prepare(`
      INSERT INTO sms_messages (
        id, sender_masked, dedupe_hash, channel, direction, body_preview, reply_text, job_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      msg.id,
      msg.sender_masked,
      msg.dedupe_hash,
      msg.channel,
      msg.direction,
      msg.body_preview.slice(0, 400),
      msg.reply_text.slice(0, 400),
      msg.job_id,
      msg.created_at
    );
  }

  findRecentDuplicateSms(dedupeHash: string, windowSeconds = 30): SmsMessageRecord | null {
    const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
    const row = this.db
      .prepare(
        "SELECT * FROM sms_messages WHERE dedupe_hash = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1"
      )
      .get(dedupeHash, since);
    return (row as unknown as SmsMessageRecord) ?? null;
  }

  listSmsMessages(limit = 50): SmsMessageRecord[] {
    return this.db
      .prepare("SELECT * FROM sms_messages ORDER BY created_at DESC LIMIT ?")
      .all(Math.max(1, Math.min(200, limit))) as unknown as SmsMessageRecord[];
  }

  // Real Analytics Aggregates
  getAnalytics(): {
    projectCount: number;
    sceneCount: number;
    characterCount: number;
    smsCount: number;
    jobsByStatus: Record<string, number>;
    totalHdBytes: number;
    total2gBytes: number;
    totalDurationSec: number;
  } {
    const projectCount = Number((this.db.prepare("SELECT COUNT(*) AS c FROM projects").get() as { c: number }).c);
    const sceneCount = Number((this.db.prepare("SELECT COUNT(*) AS c FROM scenes").get() as { c: number }).c);
    const characterCount = Number((this.db.prepare("SELECT COUNT(*) AS c FROM characters").get() as { c: number }).c);
    const smsCount = Number((this.db.prepare("SELECT COUNT(*) AS c FROM sms_messages").get() as { c: number }).c);

    const statusRows = this.db
      .prepare("SELECT status, COUNT(*) AS c FROM jobs GROUP BY status")
      .all() as unknown as Array<{ status: string; c: number }>;
    const jobsByStatus: Record<string, number> = {};
    for (const r of statusRows) jobsByStatus[r.status] = Number(r.c);

    const totals = this.db
      .prepare(
        "SELECT COALESCE(SUM(video_size_bytes),0) AS hd, COALESCE(SUM(preview_2g_size_bytes),0) AS p2g, COALESCE(SUM(duration_sec),0) AS dur FROM jobs WHERE status='COMPLETED'"
      )
      .get() as unknown as { hd: number; p2g: number; dur: number };

    return {
      projectCount,
      sceneCount,
      characterCount,
      smsCount,
      jobsByStatus,
      totalHdBytes: Number(totals.hd),
      total2gBytes: Number(totals.p2g),
      totalDurationSec: Number(Number(totals.dur).toFixed(1)),
    };
  }

  close(): void {
    this.db.close();
  }
}
