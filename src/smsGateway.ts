/**
 * Cloud Dynasty · Aether Director
 * SMS Gateway processor + outbox logger (Node.js/TypeScript port)
 */

import fs from "node:fs/promises";
import path from "node:path";
import { AetherDirector, BRAND, VERSION, type JobMeta } from "./aetherDirector.js";

export const DEFAULT_OUTBOX = process.env.AETHER_OUTBOX || "outbox";

export interface OutboxEntry {
  from: string;
  received: string;
  reply: string;
  job_id: string;
  ts: string;
}

export interface IncomingResult {
  reply: string;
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

/**
 * Process one SMS body and return reply text + optional generated job metadata.
 */
export async function processIncoming(
  fromNumber: string,
  rawBody: string,
  director: AetherDirector,
  outboxDir: string = DEFAULT_OUTBOX
): Promise<IncomingResult> {
  const body = rawBody.trim();
  if (!body) {
    return { reply: "AETHER: Empty script. Send your scene text." };
  }

  const lower = body.toLowerCase();
  if (lower === "help" || lower === "?" || lower === "info") {
    return {
      reply:
        `${BRAND} v${VERSION}\n` +
        "Send a short script (max ~400 chars recommended).\n" +
        "Example: A hero walks into rain. Neon signs flicker. Cut to black.",
    };
  }

  if (lower.startsWith("status ")) {
    const jobId = body.split(/\s+/, 2)[1]?.trim() ?? "";
    const meta = await director.readJobMeta(jobId);
    if (meta) {
      return { reply: meta.sms_reply || `Job ${jobId} found.`, job: meta };
    }
    return { reply: `AETHER: Job ${jobId} not found.` };
  }

  const result = await director.processScript(body, { maxScenes: 4 });
  const reply = result.sms_reply;

  const stamp = formatStamp(new Date());
  const log: OutboxEntry = {
    from: fromNumber || "unknown",
    received: body.slice(0, 500),
    reply,
    job_id: result.job_id,
    ts: stamp,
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
  outboxDir: string = DEFAULT_OUTBOX
): Promise<OutboxEntry[]> {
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
      entries.push(JSON.parse(raw) as OutboxEntry);
    } catch {
      // skip malformed log
    }
  }
  return entries.slice(0, 50);
}
