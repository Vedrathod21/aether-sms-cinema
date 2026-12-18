#!/usr/bin/env python3
"""
Cloud Dynasty · Aether Director
Core Orchestrator — SMS/USSD cinematic pipeline (PoC)

Flow:
  1. Receive script (SMS body or CLI / file)
  2. Decompose into scenes
  3. Generate branded frames
  4. Stitch video with ffmpeg
  5. Produce download token / local path
  6. Return SMS-friendly response

Designed for Termux on an idle Android phone acting as gateway.
"""

from __future__ import annotations
import argparse
import hashlib
import json
import os
import shutil
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

# Allow running from src/ or project root
sys.path.insert(0, str(Path(__file__).resolve().parent))

from scene_engine import decompose_script, scenes_to_summary, Scene
from frame_generator import generate_all_frames
from video_builder import build_video, probe_video


VERSION = "0.1.0-poc"
BRAND = "Cloud Dynasty · Aether Director"
DEFAULT_OUTPUT_ROOT = Path(os.environ.get("AETHER_OUTPUT", "output"))


class AetherDirector:
    def __init__(self, output_root: Path = DEFAULT_OUTPUT_ROOT):
        self.output_root = Path(output_root)
        self.output_root.mkdir(parents=True, exist_ok=True)

    def process_script(
        self,
        script: str,
        job_id: Optional[str] = None,
        max_scenes: int = 5,
        keep_frames: bool = True,
    ) -> dict:
        """
        Full pipeline. Returns a result dict suitable for SMS reply + logging.
        """
        started = time.time()
        job_id = job_id or uuid.uuid4().hex[:12]
        job_dir = self.output_root / job_id
        frames_dir = job_dir / "frames"
        job_dir.mkdir(parents=True, exist_ok=True)

        # 1. Scene breakdown
        scenes = decompose_script(script, max_scenes=max_scenes)
        summary = scenes_to_summary(scenes)

        # 2. Frames
        frame_paths = generate_all_frames(scenes, frames_dir)

        # 3. Video
        video_path = job_dir / f"aether_{job_id}.mp4"
        build_video(frame_paths, scenes, video_path)

        # 4. Metadata
        meta = {
            "job_id": job_id,
            "brand": BRAND,
            "version": VERSION,
            "created_utc": datetime.now(timezone.utc).isoformat(),
            "script_preview": script[:200],
            "scene_count": len(scenes),
            "scenes": [
                {
                    "index": s.index,
                    "title": s.title,
                    "duration_sec": s.duration_sec,
                    "mood": s.mood,
                }
                for s in scenes
            ],
            "video_path": str(video_path.resolve()),
            "video_size_bytes": video_path.stat().st_size,
            "elapsed_sec": round(time.time() - started, 2),
        }

        # Optional probe
        try:
            probe = probe_video(video_path)
            if "format" in probe:
                meta["duration_sec"] = float(probe["format"].get("duration", 0))
                meta["format_name"] = probe["format"].get("format_name")
        except Exception as e:
            meta["probe_error"] = str(e)

        # Persist
        (job_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        (job_dir / "script.txt").write_text(script, encoding="utf-8")
        (job_dir / "scenes.txt").write_text(summary, encoding="utf-8")

        if not keep_frames:
            shutil.rmtree(frames_dir, ignore_errors=True)

        # SMS-friendly short reply
        token = hashlib.sha1(job_id.encode()).hexdigest()[:8]
        meta["sms_reply"] = (
            f"AETHER {job_id}\n"
            f"{len(scenes)} scenes ready.\n"
            f"Link: aether://{token}\n"
            f"(PoC local: {video_path.name})"
        )
        meta["download_token"] = token

        return meta


def main():
    parser = argparse.ArgumentParser(
        description=f"{BRAND} — Cinematic AI for Feature Phones (PoC)"
    )
    parser.add_argument(
        "--script",
        "-s",
        type=str,
        help="Script text (or use --file / stdin)",
    )
    parser.add_argument(
        "--file",
        "-f",
        type=str,
        help="Path to script file",
    )
    parser.add_argument(
        "--job-id",
        type=str,
        default=None,
    )
    parser.add_argument(
        "--max-scenes",
        type=int,
        default=5,
    )
    parser.add_argument(
        "--output",
        "-o",
        type=str,
        default=str(DEFAULT_OUTPUT_ROOT),
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print full JSON result",
    )
    args = parser.parse_args()

    if args.file:
        script = Path(args.file).read_text(encoding="utf-8")
    elif args.script:
        script = args.script
    else:
        if not sys.stdin.isatty():
            script = sys.stdin.read()
        else:
            # Demo script
            script = (
                "Scene 1: A lone figure stands on a rain-soaked rooftop under neon clouds. "
                "Scene 2: Lightning reveals an ancient symbol glowing on the concrete. "
                "Scene 3: The figure raises a feature phone; the screen pulses with celestial light. "
                "Scene 4: Across the city, screens awaken. The dynasty begins."
            )
            print("No script given — using built-in demo script.", file=sys.stderr)

    director = AetherDirector(output_root=Path(args.output))
    result = director.process_script(
        script=script,
        job_id=args.job_id,
        max_scenes=args.max_scenes,
    )

    if args.json:
        print(json.dumps(result, indent=2))
    else:
        print(result["sms_reply"])
        print(f"\nVideo: {result['video_path']}")
        print(f"Elapsed: {result['elapsed_sec']}s | Size: {result['video_size_bytes']} bytes")
        print("\nScenes:")
        for s in result["scenes"]:
            print(f"  [{s['index']}] {s['title']} ({s['duration_sec']}s) — {s['mood']}")


if __name__ == "__main__":
    main()
