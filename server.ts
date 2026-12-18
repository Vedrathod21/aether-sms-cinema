/**
 * Cloud Dynasty · Aether Director
 * Express HTTP server + SMS Gateway endpoint (port 3000)
 */

import fs from "node:fs/promises";
import path from "node:path";
import express from "express";
import {
  AetherDirector,
  BRAND,
  DEFAULT_OUTPUT_ROOT,
  VERSION,
  isValidJobId,
} from "./src/aetherDirector.js";
import { decomposeScript, scenesToSummary } from "./src/sceneEngine.js";
import {
  DEFAULT_OUTBOX,
  listOutboxEntries,
  processIncoming,
} from "./src/smsGateway.js";

const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";
const SAFE_FRAME_FILE = /^scene_\d{2}\.jpg$/;

const director = new AetherDirector(DEFAULT_OUTPUT_ROOT);
const app = express();

app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: false, limit: "256kb" }));

function extractSmsPayload(req: express.Request): {
  fromNumber: string;
  body: string;
} {
  const data =
    req.body && typeof req.body === "object"
      ? (req.body as Record<string, unknown>)
      : {};
  const fromNumber = String(data.from ?? data.sender ?? "unknown");
  const body = String(data.body ?? data.text ?? data.message ?? "");
  return { fromNumber, body };
}

// Original sms_gateway.py health endpoint
app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "aether-sms" });
});

// Original sms_gateway.py POST / receiver for SMS-forwarding apps
app.post("/", async (req, res) => {
  try {
    const { fromNumber, body } = extractSmsPayload(req);
    const result = await processIncoming(fromNumber, body, director, DEFAULT_OUTBOX);
    res.json({ reply: result.reply });
  } catch (err) {
    console.error("[SMS-GW] Error:", err);
    res.status(500).json({ error: "Failed to process SMS request" });
  }
});

// SMS Gateway API endpoint (returns reply + optional job details for UI)
app.post("/api/sms", async (req, res) => {
  try {
    const { fromNumber, body } = extractSmsPayload(req);
    const result = await processIncoming(fromNumber, body, director, DEFAULT_OUTBOX);
    res.json(result);
  } catch (err) {
    console.error("[SMS-GW] Error:", err);
    res.status(500).json({ error: "Failed to process SMS request" });
  }
});

// Scene decomposition preview
app.post("/api/scenes/preview", (req, res) => {
  const script = String(req.body?.script ?? "");
  const maxScenes = Number(req.body?.max_scenes ?? 5);
  const scenes = decomposeScript(script, Number.isFinite(maxScenes) ? maxScenes : 5);
  res.json({
    scenes,
    summary: scenesToSummary(scenes),
  });
});

// Full Director pipeline endpoint
app.post("/api/direct", async (req, res) => {
  try {
    const script = String(req.body?.script ?? "").trim();
    if (!script) {
      res.status(400).json({ error: "Script text is required" });
      return;
    }
    const rawJobId = req.body?.job_id ? String(req.body.job_id).trim() : undefined;
    if (rawJobId && !isValidJobId(rawJobId)) {
      res.status(400).json({
        error: "job_id must be 1-64 alphanumeric characters, dashes, or underscores",
      });
      return;
    }
    const maxScenes = Number(req.body?.max_scenes ?? 5);
    const meta = await director.processScript(script, {
      jobId: rawJobId,
      maxScenes: Number.isFinite(maxScenes) ? maxScenes : 5,
      keepFrames: true,
    });
    res.json(meta);
  } catch (err) {
    console.error("[DIRECTOR] Error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Pipeline execution failed",
    });
  }
});

// List all generated jobs (including bundled demo001)
app.get("/api/jobs", async (_req, res) => {
  try {
    const jobs = await director.listJobs();
    res.json({ jobs });
  } catch (err) {
    console.error("[JOBS] List error:", err);
    res.status(500).json({ error: "Failed to list jobs" });
  }
});

// Get single job details + frame list + script/scenes text
app.get("/api/jobs/:jobId", async (req, res) => {
  const { jobId } = req.params;
  if (!isValidJobId(jobId)) {
    res.status(400).json({ error: "Invalid job ID" });
    return;
  }

  try {
    const resolved = await director.resolveJobDir(jobId);
    const meta = await director.readJobMeta(jobId);
    if (!resolved || !meta) {
      res.status(404).json({ error: "Job not found" });
      return;
    }

    let scriptText = "";
    let scenesText = "";
    let frames: string[] = [];

    try {
      scriptText = await fs.readFile(path.join(resolved.dir, "script.txt"), "utf-8");
    } catch {
      // optional
    }
    try {
      scenesText = await fs.readFile(path.join(resolved.dir, "scenes.txt"), "utf-8");
    } catch {
      // optional
    }
    try {
      const files = await fs.readdir(path.join(resolved.dir, "frames"));
      frames = files
        .filter((f) => SAFE_FRAME_FILE.test(f))
        .sort()
        .map((f) => `/api/jobs/${encodeURIComponent(jobId)}/frames/${f}`);
    } catch {
      // optional
    }

    res.json({
      meta,
      script: scriptText,
      scenes_text: scenesText,
      frames,
      video_url: `/api/jobs/${encodeURIComponent(jobId)}/video`,
    });
  } catch (err) {
    console.error("[JOBS] Read error:", err);
    res.status(500).json({ error: "Failed to load job" });
  }
});

// Serve job MP4 video
app.get("/api/jobs/:jobId/video", async (req, res) => {
  const { jobId } = req.params;
  if (!isValidJobId(jobId)) {
    res.status(400).json({ error: "Invalid job ID" });
    return;
  }
  const resolved = await director.resolveJobDir(jobId);
  if (!resolved) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  const videoPath = path.join(resolved.dir, `aether_${jobId}.mp4`);
  res.type("video/mp4").sendFile(videoPath, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ error: "Video file missing" });
    }
  });
});

// Serve job frame JPEG
app.get("/api/jobs/:jobId/frames/:filename", async (req, res) => {
  const { jobId, filename } = req.params;
  if (!isValidJobId(jobId) || !SAFE_FRAME_FILE.test(filename)) {
    res.status(400).json({ error: "Invalid frame request" });
    return;
  }
  const resolved = await director.resolveJobDir(jobId);
  if (!resolved) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  const framePath = path.join(resolved.dir, "frames", filename);
  res.type("image/jpeg").sendFile(framePath, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ error: "Frame file missing" });
    }
  });
});

// SMS outbox logs
app.get("/api/outbox", async (_req, res) => {
  try {
    const entries = await listOutboxEntries(DEFAULT_OUTBOX);
    res.json({ entries });
  } catch (err) {
    console.error("[OUTBOX] Error:", err);
    res.status(500).json({ error: "Failed to load outbox" });
  }
});

// Serve static console
app.use(express.static(path.resolve("public")));

app.listen(PORT, HOST, () => {
  console.log(`${BRAND} v${VERSION} running on http://${HOST}:${PORT}`);
});
