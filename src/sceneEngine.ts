/**
 * Cloud Dynasty · Aether Director
 * Scene Decomposition Engine (Node.js/TypeScript port)
 * Breaks a short cinematic script into ordered scenes with generation prompts.
 */

export interface Scene {
  index: number;
  title: string;
  description: string;
  visual_prompt: string;
  duration_sec: number;
  mood: string;
}

const MOODS = ["cinematic", "dramatic", "ethereal", "tense", "warm", "mysterious"];

function clean(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

/**
 * Lightweight, deterministic scene breaker suitable for feature-phone constraints.
 * Prefers explicit scene markers, then sentence clustering.
 */
export function decomposeScript(script: string, maxScenes = 6): Scene[] {
  const cleaned = clean(script);
  const safeMax = Math.max(1, Math.min(20, Math.floor(maxScenes || 6)));

  if (!cleaned) {
    return [
      {
        index: 1,
        title: "Empty Frame",
        description: "No script provided.",
        visual_prompt:
          "empty black cinema frame, subtle dust particles, cinematic lighting",
        duration_sec: 2.0,
        mood: "void",
      },
    ];
  }

  // Explicit markers: SCENE 1:, Scene 1 -, 1., etc.
  const explicit = cleaned.split(/(?:scene\s*\d+\s*[:.\-–—]|^\d+[.)]\s+)/gim);
  let parts = explicit.map((p) => p.trim()).filter((p) => p.length > 0);

  if (parts.length <= 1) {
    // Fallback: split by periods / newlines into logical beats
    let sentences = cleaned
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 8);

    if (sentences.length === 0) {
      sentences = [cleaned];
    }

    const chunkSize = Math.max(
      1,
      Math.floor(sentences.length / safeMax) + (sentences.length % safeMax ? 1 : 0)
    );
    parts = [];
    for (let i = 0; i < sentences.length; i += chunkSize) {
      const chunk = sentences.slice(i, i + chunkSize).join(" ").trim();
      if (chunk) {
        parts.push(chunk);
      }
    }
    parts = parts.slice(0, safeMax);
  }

  const scenes: Scene[] = [];
  const limited = parts.slice(0, safeMax);

  for (let idx = 0; idx < limited.length; idx++) {
    const i = idx + 1;
    const part = limited[idx];
    let title = `Scene ${i}`;
    const firstSentence = part.split(/[.!?]/)[0].slice(0, 48).trim();
    if (firstSentence.length > 4) {
      title = firstSentence;
    }

    const visualPrompt =
      `cinematic still, ${part.slice(0, 180)}, film grain, anamorphic lens, ` +
      `dramatic lighting, high detail, 24mm, Cloud Dynasty aesthetic, ` +
      `celestial atmosphere, midnight navy and platinum tones`;

    scenes.push({
      index: i,
      title: title.slice(0, 60),
      description: part.slice(0, 400),
      visual_prompt: visualPrompt,
      duration_sec: 3.0 + (i % 2 === 0 ? 0.5 : 0),
      mood: MOODS[(i - 1) % MOODS.length],
    });
  }

  return scenes;
}

export function scenesToSummary(scenes: Scene[]): string {
  return scenes
    .map((s) => `[${s.index}] ${s.title} (${s.duration_sec}s) — ${s.mood}`)
    .join("\n");
}
