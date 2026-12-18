/**
 * Cloud Dynasty · Aether Director
 * Hardened Provider-Independent SMS Gateway
 * Features:
 *  - Command parsing (HELP, LIST, STATUS <id>, CANCEL <id>)
 *  - Phone number masking for privacy
 *  - Duplicate SMS suppression (SHA-256 rolling window)
 *  - SQLite message history + legacy file outbox logging
 */

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { AetherDirector, BRAND, VERSION, type JobMeta } from "./aetherDirector.js";
import { config } from "./config/env.js";
import type { AetherDatabase } from "./db/database.js";
import { hashForDedupe, maskPhoneNumber, sanitizeText } from "./security/guard.js";

export const DEFAULT_OUTBOX = config.outboxDir;

export interface OutboxEntry {
  from: string;
  received: string;
  reply: string;
  job_id: string | null;
  ts: string;
  channel: string;
}

export interface IncomingResult {
  reply: string;
  duplicate?: boolean;
  job?: JobMeta;
  outboxEntry?: OutboxEntry;
}

function formatStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}_` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  );
}

export async function processIncoming(
  fromNumber: string,
  rawBody: string,
  director: AetherDirector,
  outboxDir: string = DEFAULT_OUTBOX,
  db?: AetherDatabase
): Promise<IncomingResult> {
  const body = sanitizeText(rawBody, config.maxScriptChars);
  const maskedSender = maskPhoneNumber(fromNumber);

  if (!body) {
    return { reply: "AETHER: Empty script. Send your scene text or HELP." };
  }

  const lower = body.toLowerCase();
  if (lower === "help" || lower === "?" || lower === "info") {
    return {
      reply:
        `${BRAND} v${VERSION}\n` +
        "Send a short script (English/Hinglish).\n" +
        "Ex: Scene 1: Rain on rooftop. Scene 2: Phone glows.\n" +
        "Cmds: LIST, STATUS <id>, *888# (USSD)",
    };
  }

  if (lower === "list" || lower === "jobs") {
    const jobs = (await director.listJobs()).slice(0, 5);
    if (jobs.length === 0) {
      return { reply: "AETHER: No films generated yet." };
    }
    return {
      reply:
        "AETHER FILMS:\n" +
        jobs
          .map((j) => `${j.job_id} · ${j.scene_count}sc · aether://${j.download_token}`)
          .join("\n"),
    };
  }

  if (lower.startsWith("status ")) {
    const jobId = body.split(/\s+/, 2)[1]?.trim() ?? "";
    const dbJob = db?.getJob(jobId);
    if (dbJob && dbJob.status !== "COMPLETED") {
      return {
        reply: `AETHER ${jobId}\nStatus: ${dbJob.status} (${dbJob.progress}%)\nStage: ${dbJob.stage_label}`,
      };
    }
    const meta = await director.readJobMeta(jobId);
    if (meta) {
      return { reply: meta.sms_reply || `Job ${jobId} found.`, job: meta };
    }
    return { reply: `AETHER: Job ${jobId} not found.` };
  }

  // Duplicate message suppression (prevents double-renders from carrier retries)
  const dedupeHash = hashForDedupe(fromNumber || "unknown", body);
  if (db) {
    const dup = db.findRecentDuplicateSms(dedupeHash, 30);
    if (dup) {
      return {
        duplicate: true,
        reply: dup.reply_text || "AETHER: Duplicate SMS ignored (already processed).",
      };
    }
  }

  const result = await director.processScript(body, {
    maxScenes: 4,
    channel: "sms",
    fromNumber: maskedSender,
  });
  const reply = result.sms_reply;
  const nowIso = new Date().toISOString();

  if (db) {
    db.insertSmsMessage({
      id: crypto.randomUUID().slice(0, 12),
      sender_masked: maskedSender,
      dedupe_hash: dedupeHash,
      channel: "sms",
      direction: "inbound",
      body_preview: body.slice(0, 300),
      reply_text: reply,
      job_id: result.job_id,
      created_at: nowIso,
    });
  }

  const stamp = formatStamp(new Date());
  const log: OutboxEntry = {
    from: maskedSender,
    received: body.slice(0, 500),
    reply,
    job_id: result.job_id,
    ts: stamp,
    channel: "sms",
  };

  const resolvedOutbox = path.resolve(outboxDir);
  await fs.mkdir(resolvedOutbox, { recursive: true });
  await fs.writeFile(
    path.join(resolvedOutbox, `${stamp}_${result.job_id}.json`),
    JSON.stringify(log, null, 2),
    "utf-8"
  );

  return { reply, job: result, outboxEntry: log };
}

export async function listOutboxEntries(
  outboxDir: string = DEFAULT_OUTBOX,
  db?: AetherDatabase
): Promise<OutboxEntry[]> {
  if (db) {
    const rows = db.listSmsMessages(50);
    if (rows.length > 0) {
      return rows.map((r) => ({
        from: r.sender_masked,
        received: r.body_preview,
        reply: r.reply_text,
        job_id: r.job_id,
        ts: r.created_at,
        channel: r.channel,
      }));
    }
  }

  const resolvedOutbox = path.resolve(outboxDir);
  let files: string[] = [];
  try {
    files = await fs.readdir(resolvedOutbox);
  } catch {
    return [];
  }

  const entries: OutboxEntry[] = [];
  for (const file of files.filter((f) => f.endsWith(".json")).sort().reverse()) {
    try {
      const raw = await fs.readFile(path.join(resolvedOutbox, file), "utf-8");
      const parsed = JSON.parse(raw) as OutboxEntry;
      entries.push({ ...parsed, from: maskPhoneNumber(parsed.from) });
    } catch {
      // skip malformed log
    }
  }
  return entries.slice(0, 50);
}
