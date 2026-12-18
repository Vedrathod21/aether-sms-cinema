/**
 * Cloud Dynasty · Aether Director — Unit & Integration Tests (Node.js port)
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { AetherDirector } from "../src/aetherDirector.js";
import { generateAllFrames, generateFrame } from "../src/frameGenerator.js";
import { decomposeScript } from "../src/sceneEngine.js";
import { buildVideo } from "../src/videoBuilder.js";

const DEMO_SCRIPT =
  "Scene 1: Rain falls on a silent street under violet clouds. " +
  "Scene 2: A feature phone screen glows with platinum light. " +
  "Scene 3: Distant thunder. The dynasty awakens.";

test("decompose explicit scenes", () => {
  const scenes = decomposeScript(DEMO_SCRIPT, 5);
  assert.ok(scenes.length >= 2);
  assert.equal(scenes[0].index, 1);
  assert.ok(
    scenes[0].description.toLowerCase().includes("rain") ||
      scenes[0].title.includes("Rain")
  );
});

test("decompose empty script", () => {
  const scenes = decomposeScript("", 3);
  assert.equal(scenes.length, 1);
  assert.ok(
    scenes[0].title.includes("Empty") ||
      scenes[0].visual_prompt.toLowerCase().includes("empty")
  );
});

test("decompose without explicit markers", () => {
  const text = "A bird flies over the ocean. Waves crash. The sun sets in gold.";
  const scenes = decomposeScript(text, 3);
  assert.ok(scenes.length >= 1 && scenes.length <= 3);
});

test("frame generation produces valid JPEG", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-frame-"));
  try {
    const out = path.join(tmpDir, "frame.jpg");
    await generateFrame(
      {
        index: 1,
        title: "Test Frame",
        description: "A test cinematic frame for Cloud Dynasty.",
        visual_prompt: "test",
        duration_sec: 2.0,
        mood: "cinematic",
      },
      out
    );
    const stat = await fs.stat(out);
    assert.ok(stat.size > 5000, `Expected frame > 5000 bytes, got ${stat.size}`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("full director pipeline creates video and metadata", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-pipe-"));
  try {
    const director = new AetherDirector(tmpDir);
    const result = await director.processScript(DEMO_SCRIPT, {
      jobId: "testjob01",
      maxScenes: 3,
    });
    assert.equal(result.job_id, "testjob01");
    assert.ok(result.scene_count >= 2);
    const videoStat = await fs.stat(result.video_path);
    assert.ok(videoStat.size > 10000);
    assert.ok(result.sms_reply.includes("AETHER"));
    const metaRaw = await fs.readFile(
      path.join(tmpDir, "testjob01", "meta.json"),
      "utf-8"
    );
    const meta = JSON.parse(metaRaw);
    assert.equal(meta.scene_count, result.scene_count);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test("video builder stitches generated frames directly", async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "aether-test-vid-"));
  try {
    const scenes = decomposeScript(DEMO_SCRIPT, 2);
    const frames = await generateAllFrames(scenes, path.join(tmpDir, "frames"));
    const out = path.join(tmpDir, "out.mp4");
    await buildVideo(frames, scenes, out);
    const stat = await fs.stat(out);
    assert.ok(stat.size > 5000);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
