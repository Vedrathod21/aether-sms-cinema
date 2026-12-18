#!/usr/bin/env python3
"""
Cloud Dynasty · Aether Director
Scene Decomposition Engine
Breaks a short cinematic script into ordered scenes with generation prompts.
"""

from __future__ import annotations
import re
from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class Scene:
    index: int
    title: str
    description: str
    visual_prompt: str
    duration_sec: float = 3.0
    mood: str = "cinematic"


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip())


def decompose_script(script: str, max_scenes: int = 6) -> List[Scene]:
    """
    Lightweight, deterministic scene breaker suitable for feature-phone constraints.
    Prefers explicit scene markers, then sentence clustering.
    """
    script = _clean(script)
    if not script:
        return [
            Scene(
                index=1,
                title="Empty Frame",
                description="No script provided.",
                visual_prompt="empty black cinema frame, subtle dust particles, cinematic lighting",
                duration_sec=2.0,
                mood="void",
            )
        ]

    # Explicit markers: SCENE 1:, Scene 1 -, 1., etc.
    explicit = re.split(
        r"(?i)(?:scene\s*\d+\s*[:.\-–—]|^\d+[\.\)]\s+)",
        script,
        flags=re.MULTILINE,
    )
    parts = [p.strip() for p in explicit if p.strip()]

    if len(parts) <= 1:
        # Fallback: split by periods / newlines into logical beats
        sentences = re.split(r"(?<=[.!?])\s+|\n+", script)
        sentences = [s.strip() for s in sentences if len(s.strip()) > 8]
        if not sentences:
            sentences = [script]
        # Cluster into max_scenes
        chunk_size = max(1, len(sentences) // max_scenes + (1 if len(sentences) % max_scenes else 0))
        parts = []
        for i in range(0, len(sentences), chunk_size):
            chunk = " ".join(sentences[i : i + chunk_size])
            if chunk:
                parts.append(chunk)
        parts = parts[:max_scenes]

    scenes: List[Scene] = []
    moods = ["cinematic", "dramatic", "ethereal", "tense", "warm", "mysterious"]
    for i, part in enumerate(parts[:max_scenes], start=1):
        title = f"Scene {i}"
        # Extract a short title if possible
        first_sentence = re.split(r"[.!?]", part)[0][:48].strip()
        if first_sentence:
            title = first_sentence if len(first_sentence) > 4 else title

        visual = (
            f"cinematic still, {part[:180]}, film grain, anamorphic lens, "
            f"dramatic lighting, high detail, 24mm, Cloud Dynasty aesthetic, "
            f"celestial atmosphere, midnight navy and platinum tones"
        )
        scenes.append(
            Scene(
                index=i,
                title=title[:60],
                description=part[:400],
                visual_prompt=visual,
                duration_sec=3.0 + (0.5 if i % 2 == 0 else 0),
                mood=moods[(i - 1) % len(moods)],
            )
        )
    return scenes


def scenes_to_summary(scenes: List[Scene]) -> str:
    lines = [f"[{s.index}] {s.title} ({s.duration_sec}s) — {s.mood}" for s in scenes]
    return "\n".join(lines)
