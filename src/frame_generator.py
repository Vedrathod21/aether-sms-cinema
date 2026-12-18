#!/usr/bin/env python3
"""
Cloud Dynasty · Aether Director
Frame Generator — deterministic cinematic placeholders for offline PoC.
Produces branded frames that can be replaced by real diffusion calls later.
"""

from __future__ import annotations
import os
from pathlib import Path
from typing import List, Tuple

from PIL import Image, ImageDraw, ImageFont

from scene_engine import Scene

# Cloud Dynasty palette
CD_BLACK = (3, 5, 9)
CD_MIDNIGHT = (8, 15, 29)
CD_SURFACE = (16, 24, 39)
CD_IVORY = (244, 243, 239)
CD_SILVER = (217, 224, 232)
CD_PLATINUM = (170, 183, 200)
CD_GOLD = (200, 169, 107)
CD_BLUE = (49, 93, 145)
CD_VIOLET = (101, 80, 160)

MOOD_COLORS = {
    "cinematic": CD_MIDNIGHT,
    "dramatic": (20, 10, 30),
    "ethereal": (12, 20, 40),
    "tense": (30, 12, 12),
    "warm": (28, 20, 12),
    "mysterious": (10, 12, 28),
    "void": CD_BLACK,
}


def _load_font(size: int):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
    return ImageFont.load_default()


def generate_frame(
    scene: Scene,
    output_path: Path,
    size: Tuple[int, int] = (1280, 720),
    brand: str = "CLOUD DYNASTY · AETHER DIRECTOR",
) -> Path:
    """Create a single branded cinematic frame for the scene."""
    w, h = size
    bg = MOOD_COLORS.get(scene.mood, CD_MIDNIGHT)
    img = Image.new("RGB", (w, h), bg)
    draw = ImageDraw.Draw(img)

    # Subtle gradient simulation (top darker)
    for y in range(0, h // 3):
        alpha = y / (h // 3)
        shade = tuple(max(0, int(c * (0.6 + 0.4 * alpha))) for c in bg)
        draw.line([(0, y), (w, y)], fill=shade)

    # Top brand bar
    draw.rectangle([0, 0, w, 48], fill=CD_BLACK)
    font_sm = _load_font(18)
    draw.text((24, 14), brand, fill=CD_PLATINUM, font=font_sm)

    # Scene number badge
    badge = f"SCENE {scene.index:02d}"
    draw.rectangle([w - 160, 12, w - 24, 36], outline=CD_GOLD, width=1)
    draw.text((w - 148, 14), badge, fill=CD_GOLD, font=font_sm)

    # Main title
    font_lg = _load_font(42)
    title = scene.title[:55]
    # Center roughly
    bbox = draw.textbbox((0, 0), title, font=font_lg)
    tw = bbox[2] - bbox[0]
    draw.text(((w - tw) // 2, h // 2 - 80), title, fill=CD_IVORY, font=font_lg)

    # Description snippet
    font_md = _load_font(22)
    desc = scene.description[:110] + ("…" if len(scene.description) > 110 else "")
    # Word wrap simple
    words = desc.split()
    lines = []
    current = ""
    for word in words:
        test = (current + " " + word).strip()
        if draw.textbbox((0, 0), test, font=font_md)[2] < w - 120:
            current = test
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    y = h // 2 - 20
    for line in lines[:3]:
        bbox = draw.textbbox((0, 0), line, font=font_md)
        lw = bbox[2] - bbox[0]
        draw.text(((w - lw) // 2, y), line, fill=CD_SILVER, font=font_md)
        y += 32

    # Mood + duration footer
    font_xs = _load_font(16)
    footer = f"{scene.mood.upper()}  ·  {scene.duration_sec:.1f}s  ·  AETHER PROTOCOL"
    draw.text((24, h - 36), footer, fill=CD_PLATINUM, font=font_xs)

    # Thin gold accent line
    draw.line([(80, h // 2 + 90), (w - 80, h // 2 + 90)], fill=CD_GOLD, width=1)

    # Subtle vignette corners
    for i in range(40):
        alpha = int(40 - i)
        # approximate with darker edges
        pass  # keep simple for speed

    output_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(output_path, quality=92)
    return output_path


def generate_all_frames(
    scenes: List[Scene],
    out_dir: Path,
    size: Tuple[int, int] = (1280, 720),
) -> List[Path]:
    paths: List[Path] = []
    for scene in scenes:
        path = out_dir / f"scene_{scene.index:02d}.jpg"
        generate_frame(scene, path, size=size)
        paths.append(path)
    return paths
