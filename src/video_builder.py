#!/usr/bin/env python3
"""
Cloud Dynasty · Aether Director
Video Builder — stitches scene frames into a short cinematic MP4 using ffmpeg.
"""

from __future__ import annotations
import subprocess
import tempfile
from pathlib import Path
from typing import List

from scene_engine import Scene


def build_video(
    frame_paths: List[Path],
    scenes: List[Scene],
    output_path: Path,
    fps: int = 24,
    resolution: str = "1280x720",
) -> Path:
    """
    Create an MP4 by holding each frame for the scene's duration_sec.
    Uses ffmpeg concat demuxer for reliability on Termux / low-resource devices.
    """
    if not frame_paths:
        raise ValueError("No frames provided")

    output_path.parent.mkdir(parents=True, exist_ok=True)

    w, h = resolution.split("x")
    vf = (
        f"scale={w}:{h}:force_original_aspect_ratio=decrease,"
        f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2"
    )

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        list_file = tmp_path / "concat.txt"

        lines = []
        for frame, scene in zip(frame_paths, scenes):
            abs_frame = frame.resolve()
            duration = max(1.0, float(scene.duration_sec))
            lines.append(f"file '{abs_frame}'")
            lines.append(f"duration {duration}")
        # Repeat last frame (ffmpeg concat requirement)
        if frame_paths:
            lines.append(f"file '{frame_paths[-1].resolve()}'")

        list_file.write_text("\n".join(lines), encoding="utf-8")

        cmd = [
            "ffmpeg",
            "-y",
            "-f", "concat",
            "-safe", "0",
            "-i", str(list_file),
            "-vf", vf,
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-r", str(fps),
            "-movflags", "+faststart",
            str(output_path),
        ]

        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=120,
        )
        if result.returncode != 0:
            raise RuntimeError(
                f"ffmpeg failed ({result.returncode}):\n{result.stderr[-800:]}"
            )

    if not output_path.exists() or output_path.stat().st_size < 1000:
        raise RuntimeError("Video file was not created or is too small")

    return output_path


def probe_video(path: Path) -> dict:
    """Return basic metadata via ffprobe."""
    cmd = [
        "ffprobe",
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        str(path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if result.returncode != 0:
        return {"error": result.stderr}
    import json
    return json.loads(result.stdout)
