/**
 * Cloud Dynasty · Aether Director v1.0 — Comprehensive Unit & Integration Tests
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AetherDirector } from "../src/aetherDirector.js";
import { AetherDatabase } from "../src/db/database.js";
import { generateAllFrames, generateFrame } from "../src/frameGenerator.js";
import {
  ExternalTtsAdapter,
  FfmpegAmbientAudioProvider,
  generateSfxTrack,
  generateSrtSubtitles,
  mixAudioTracks,
} from "../src/providers/audioProvider.js";
import {
  ExternalHttpImageAdapter,
  ProceduralCinemaProvider,
} from "../src/providers/imageProvider.js";
import { WebhookSmsProvider } from "../src/providers/smsProvider.js";
import { JobQueue } from "../src/queue/jobQueue.js";
import { buildStoryBlueprint, decomposeScript } from "../src/sceneEngine.js";
import {
  maskPhoneNumber,
  signDownloadToken,
  verifyDownloadToken,
} from "../src/security/guard.js";
import { processIncoming } from "../src/smsGateway.js";
import { assertInsideBase } from "../src/storage/storageManager.js";
import { handleUssdInput } from "../src/ussdEngine.js";
import {
  RENDER_PRESETS,
  buildVideo,
  resolveDimensions,
  validateRenderedVideo,
} from "../src/videoBuilder.js";

const DEMO_SCRIPT =
  "Scene 1: Baarish falls on a dark Mumbai rooftop under neon clouds. " +
  "Scene 2: A lone hero raises a Nokia 110 glowing with starlight. " +
  "Scene 3: Golden sunrise rises over quiet village hills.";

test("story director builds structured blueprint with characters & metadata", () => {
  const bp = buildStoryBlueprint(DEMO_SCRIPT, { maxScenes: 4, style: "scifi" });
  assert.equal(bp.scenes.length, 3);
  assert.ok(bp.characters.length >= 1);
  assert.equal(bp.scenes[0].style, "scifi");
  assert.equal(bp.scenes[0].location, "Mumbai Rooftop");
  assert.ok(bp.scenes[0].lighting.length > 5);
  assert.ok(bp.scenes[0].negative_prompt.length > 5);
  assert.ok(bp.scenes[0].sfx.length > 5);
  assert.ok(bp.scenes[0].motifs.includes("rain"));
});

test("decompose empty script safely", () => {
  const scenes = decomposeScript("", 3);
  assert.equal(scenes.length, 1);
  assert.ok(scenes[0].title.includes("Empty"));
});

test("security helpers: masking, signed tokens, path confinement", () => {
  const masked = maskPhoneNumber("+919876543210");
  assert.ok(masked.includes("•"));
  assert.ok(!masked.includes("987654"));

  const signed = signDownloadToken("job123", "hd", 120);
  const ok = verifyDownloadToken(signed.token);
  assert.ok(ok);
  assert.equal(ok!.jobId, "job123");
  assert.equal(ok!.variant, "hd");

  // Tampering must fail
  assert.equal(verifyDownloadToken(signed.token + "x"), null);
  const expired = signDownloadToken("job123", "hd", -10);
  assert.equal(verifyDownloadToken(expired.token), null);

  // Path traversal confinement
  const base = path.resolve("/tmp/aether-safe-base");
  assert.throws(() => assertInsideBase(base, path.join(base, "../../etc/passwd")));
});

test("SQLite database persists projects, scenes, jobs, and analytics", () => {
  const db = new AetherDatabase(":memory:");
  const now = new Date().toISOString();
  db.upsertProject({
    id: "p1",
    title: "Test Film",
    script: DEMO_SCRIPT,
    style: "cinematic",
    aspect_ratio: "16:9",
    resolution: "720p",
    color_grade: "midnight_gold",
    enable_subtitles: 1,
    enable_audio: 1,
    status: "READY",
    created_at: now,
    updated_at: now,
  });
  const got = db.getProject("p1");
  assert.equal(got?.title, "Test Film");
  const stats = db.getAnalytics();
  assert.equal(stats.projectCount, 1);
  db.close();
});

test("aspect ratio dimension resolver works for 16:9, 9:16, and 1:1", () => {
  assert.deepEqual(resolveDimensions("720p", "16:9"), [1280, 720]);
  assert.deepEqual(resolveDimensions("720p", "1:1"), [720, 720]);
  const [vw, vh] = resolveDimensions("720p", "9:16");
  assert.ok(vh > vw);
});

test("ambient audio synthesizer and SRT subtitle generator produce files", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-audio-"));
  try {
    const scenes = decomposeScript(DEMO_SCRIPT, 2);
    const srtPath = await generateSrtSubtitles(scenes, path.join(tmpDir, "subtitles.srt"));
    const srtContent = await fs.readFile(srtPath, "utf-8");
    assert.ok(srtContent.includes("-->"));

    const audio = new FfmpegAmbientAudioProvider();
    const outM4a = await audio.generateAmbientBed(3.0, "warm", path.join(tmpDir, "score.m4a"));
    const stat = await fs.stat(outM4a);
    assert.ok(stat.size > 1000);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("frame generation produces valid procedural JPEG", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-frame-"));
  try {
    const scene = decomposeScript(DEMO_SCRIPT, 1)[0];
    const out = path.join(tmpDir, "frame.jpg");
    await generateFrame(scene, out);
    const stat = await fs.stat(out);
    assert.ok(stat.size > 15000);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("full director pipeline creates HD MP4 with audio, thumb, 2G preview & SQLite job", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-pipe-"));
  const db = new AetherDatabase(":memory:");
  try {
    const director = new AetherDirector(tmpDir, db);
    const result = await director.processScript(DEMO_SCRIPT, {
      jobId: "testjobv1",
      maxScenes: 2,
      channel: "sms",
      colorGrade: "noir_mono",
      enableAudio: true,
      enableSubtitles: true,
    });
    assert.equal(result.job_id, "testjobv1");
    assert.equal(result.video_path, "aether_testjobv1.mp4"); // no internal path leaked
    assert.equal(result.has_preview_2g, true);
    assert.equal(result.has_thumb, true);
    assert.ok(result.video_size_bytes > 10000);
    assert.ok((result.preview_2g_size_bytes ?? Infinity) < result.video_size_bytes);
    assert.equal(db.getJob("testjobv1")?.status, "COMPLETED");
  } finally {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("SMS gateway masks sender and suppresses duplicate retries", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-sms-"));
  const db = new AetherDatabase(":memory:");
  try {
    const director = new AetherDirector(tmpDir, db);
    const first = await processIncoming("+919876543210", "Scene 1: Rain on rooftop.", director, tmpDir, db);
    assert.ok(first.job?.job_id);
    assert.ok(first.outboxEntry?.from.includes("•"));

    const dup = await processIncoming("+919876543210", "Scene 1: Rain on rooftop.", director, tmpDir, db);
    assert.equal(dup.duplicate, true);
  } finally {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("background job queue runs jobs to completion and records logs", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-q-"));
  const db = new AetherDatabase(":memory:");
  try {
    const director = new AetherDirector(tmpDir, db);
    const queue = new JobQueue(db, director);
    const job = queue.enqueue({
      script: "Scene 1: Golden sunrise over hills.",
      channel: "api",
      options: { maxScenes: 1, enableAudio: false },
    });
    assert.ok(job.id);
    // Wait up to 15s for worker completion
    const start = Date.now();
    let current = db.getJob(job.id);
    while (current && current.status !== "COMPLETED" && current.status !== "FAILED" && Date.now() - start < 15000) {
      await new Promise((r) => setTimeout(r, 150));
      current = db.getJob(job.id);
    }
    assert.equal(current?.status, "COMPLETED");
    assert.ok(db.getJobLogs(job.id).length >= 3);
  } finally {
    db.close();
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("video builder renders Ken Burns motion clips directly", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-vid-"));
  try {
    const scenes = decomposeScript(DEMO_SCRIPT, 2);
    const frames = await generateAllFrames(scenes, path.join(tmpDir, "frames"));
    const out = path.join(tmpDir, "out.mp4");
    await buildVideo(frames, scenes, out, { resolution: "480p", colorGrade: "warm_vintage" });
    const stat = await fs.stat(out);
    assert.ok(stat.size > 10000);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("ussd session navigates root -> genre menu", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-ussd-"));
  try {
    const director = new AetherDirector(tmpDir);
    const root = await handleUssdInput("sess1", "+91999", "*888#", director);
    assert.equal(root.prefix, "CON");
    assert.ok(root.text.includes("New Film"));
    const menu = await handleUssdInput("sess1", "+91999", "1", director);
    assert.equal(menu.prefix, "CON");
    assert.ok(menu.text.includes("Monsoon Rooftop"));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("image provider generates distinct style variations locally", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-var-"));
  try {
    const provider = new ProceduralCinemaProvider();
    const scene = decomposeScript(DEMO_SCRIPT, 1)[0];
    const outputs = await provider.generateVariations(scene, tmpDir, 3, { style: "cinematic" });
    assert.equal(outputs.length, 3);
    for (const out of outputs) {
      const st = await fs.stat(out);
      assert.ok(st.size > 10000);
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("SFX synthesizer and multi-track mixer normalize combined audio bed", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-mix-"));
  try {
    const scenes = decomposeScript(DEMO_SCRIPT, 2);
    const score = await new FfmpegAmbientAudioProvider().generateAmbientBed(
      3.0,
      "dramatic",
      path.join(tmpDir, "score.m4a")
    );
    const sfx = await generateSfxTrack(scenes, 3.0, path.join(tmpDir, "sfx.m4a"));
    const mixed = await mixAudioTracks(
      [
        { path: score, volume: 0.9 },
        { path: sfx, volume: 0.4 },
      ],
      path.join(tmpDir, "mix.m4a")
    );
    const st = await fs.stat(mixed);
    assert.ok(st.size > 1000);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("render presets and 4K 2160p dimension resolver", () => {
  assert.deepEqual(resolveDimensions("2160p", "16:9"), [3840, 2160]);
  assert.ok(RENDER_PRESETS.cinema_4k);
  assert.equal(RENDER_PRESETS.cinema_4k.resolution, "2160p");
  assert.equal(RENDER_PRESETS.social_vertical.aspectRatio, "9:16");
});

test("advanced video render: xfade dissolve, intro/outro cards, watermark & ffprobe validation", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-adv-"));
  try {
    const scenes = decomposeScript(DEMO_SCRIPT, 2);
    const frames = await generateAllFrames(scenes, path.join(tmpDir, "frames"));
    const out = path.join(tmpDir, "advanced.mp4");
    await buildVideo(frames, scenes, out, {
      resolution: "480p",
      aspectRatio: "16:9",
      colorGrade: "teal_orange",
      transition: "xfade_dissolve",
      watermarkText: "AETHER TEST",
      includeIntroOutro: true,
      introTitle: "Test Film",
      outroText: "End Slate",
    });
    const check = await validateRenderedVideo(out);
    assert.equal(check.ok, true);
    assert.ok((check.durationSec ?? 0) > 4.0);
    assert.equal(check.width, 854);
    assert.equal(check.height, 480);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("external adapters fail honestly when server credentials are unset", async () => {
  const scene = decomposeScript(DEMO_SCRIPT, 1)[0];
  const imgExt = new ExternalHttpImageAdapter();
  const ttsExt = new ExternalTtsAdapter();
  const smsExt = new WebhookSmsProvider();

  if (!imgExt.info.configured) {
    await assert.rejects(() => imgExt.generateSceneImage(scene, "/tmp/unused.jpg"));
  }
  if (!ttsExt.info.configured) {
    await assert.rejects(() => ttsExt.synthesizeSpeech("hello", "narrator", "/tmp/unused.mp3"));
  }
  if (!smsExt.info.configured) {
    await assert.rejects(() => smsExt.sendOutbound("+910000000000", "test"));
  }
});
