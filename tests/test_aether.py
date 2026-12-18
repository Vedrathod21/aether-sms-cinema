#!/usr/bin/env python3
"""
Cloud Dynasty · Aether Director — Unit & Integration Tests
"""

from __future__ import annotations
import json
import sys
import tempfile
from pathlib import Path

import pytest

# Ensure src on path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from scene_engine import decompose_script, Scene
from frame_generator import generate_frame, generate_all_frames
from video_builder import build_video
from aether_director import AetherDirector


DEMO_SCRIPT = (
    "Scene 1: Rain falls on a silent street under violet clouds. "
    "Scene 2: A feature phone screen glows with platinum light. "
    "Scene 3: Distant thunder. The dynasty awakens."
)


def test_decompose_explicit_scenes():
    scenes = decompose_script(DEMO_SCRIPT, max_scenes=5)
    assert len(scenes) >= 2
    assert all(isinstance(s, Scene) for s in scenes)
    assert scenes[0].index == 1
    assert "rain" in scenes[0].description.lower() or "Rain" in scenes[0].title


def test_decompose_empty():
    scenes = decompose_script("", max_scenes=3)
    assert len(scenes) == 1
    assert "Empty" in scenes[0].title or "empty" in scenes[0].visual_prompt.lower()


def test_decompose_no_markers():
    text = "A bird flies over the ocean. Waves crash. The sun sets in gold."
    scenes = decompose_script(text, max_scenes=3)
    assert 1 <= len(scenes) <= 3


def test_frame_generation(tmp_path):
    scene = Scene(
        index=1,
        title="Test Frame",
        description="A test cinematic frame for Cloud Dynasty.",
        visual_prompt="test",
        duration_sec=2.0,
        mood="cinematic",
    )
    out = tmp_path / "frame.jpg"
    path = generate_frame(scene, out)
    assert path.exists()
    assert path.stat().st_size > 5000


def test_full_pipeline(tmp_path):
    director = AetherDirector(output_root=tmp_path)
    result = director.process_script(DEMO_SCRIPT, job_id="testjob01", max_scenes=3)
    assert result["job_id"] == "testjob01"
    assert result["scene_count"] >= 2
    video = Path(result["video_path"])
    assert video.exists()
    assert video.stat().st_size > 10000
    assert "sms_reply" in result
    assert "AETHER" in result["sms_reply"]
    meta_path = tmp_path / "testjob01" / "meta.json"
    assert meta_path.exists()
    meta = json.loads(meta_path.read_text())
    assert meta["scene_count"] == result["scene_count"]


def test_video_builder_direct(tmp_path):
    scenes = decompose_script(DEMO_SCRIPT, max_scenes=2)
    frames = generate_all_frames(scenes, tmp_path / "frames")
    video = tmp_path / "out.mp4"
    build_video(frames, scenes, video)
    assert video.exists()
    assert video.stat().st_size > 5000


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
