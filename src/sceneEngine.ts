/**
 * Cloud Dynasty · Aether Director
 * Advanced Story Director & Scene Decomposition Engine
 * Supports English, Hindi & Hinglish with structured cinematic metadata,
 * automatic character extraction & cross-scene consistency, locations,
 * lighting, camera angles, dialogue/voiceover, SFX, and transitions.
 *
 * Preserves backward-compatible decomposeScript() and scenesToSummary() exports.
 */

export type CameraMove = "push_in" | "pull_out" | "pan_right" | "pan_left";
export type VisualStyle =
  | "cinematic"
  | "photoreal"
  | "anime"
  | "3d"
  | "fantasy"
  | "scifi"
  | "horror"
  | "documentary"
  | "historical"
  | "commercial";

export interface CharacterProfile {
  name: string;
  role: string;
  appearance: string;
  wardrobe: string;
  voice_profile: string;
}

export interface Scene {
  index: number;
  title: string;
  description: string;
  characters: string[];
  location: string;
  environment: string;
  mood: string;
  camera_angle: string;
  camera: CameraMove;
  lighting: string;
  visual_prompt: string;
  negative_prompt: string;
  duration_sec: number;
  dialogue: string;
  voiceover: string;
  sfx: string;
  transition: string;
  motifs: string[];
  style: VisualStyle;
  status: string;
}

export interface StoryBlueprint {
  title: string;
  enhanced_script: string;
  characters: CharacterProfile[];
  locations: string[];
  scenes: Scene[];
  estimated_duration_sec: number;
}

const MOODS = ["cinematic", "dramatic", "ethereal", "tense", "warm", "mysterious"];
const CAMERAS: CameraMove[] = ["push_in", "pan_right", "pull_out", "pan_left"];
const CAMERA_ANGLES = [
  "Wide establishing shot",
  "Low-angle heroic frame",
  "Over-the-shoulder medium",
  "Slow aerial reveal",
  "Intimate close-up",
  "Silhouette backlight wide",
];
const TRANSITIONS = ["fade", "crossfade", "cut_black", "fade"];

export const STYLE_DESCRIPTORS: Record<VisualStyle, string> = {
  cinematic: "anamorphic 35mm cinema still, subtle film grain, deep contrast",
  photoreal: "photorealistic raw DSLR film photography, natural lens depth",
  anime: "hand-painted anime feature film frame, atmospheric cel shading",
  "3d": "stylized 3D animated cinema frame, soft volumetric global illumination",
  fantasy: "mythic cinematic fantasy art, towering ethereal vistas",
  scifi: "futuristic sci-fi cinema frame, clean geometric monoliths, atmospheric haze",
  horror: "moody shadow-heavy thriller frame, low-key rim lighting, fog",
  documentary: "intimate documentary cinema frame, candid natural light",
  historical: "period film cinematography, aged sepia-tinted shadows",
  commercial: "high-polish commercial cinematography, crisp subject separation",
};

const MOTIF_RULES: Array<{ motif: string; pattern: RegExp }> = [
  { motif: "rain", pattern: /\b(rain|barish|baarish|monsoon|drizzle|storm|toofan|wet|cloud|badal)\b/i },
  { motif: "lightning", pattern: /\b(lightning|thunder|bijli|flash|bolt|garaj)\b/i },
  { motif: "city", pattern: /\b(city|rooftop|neon|street|building|skyscraper|metro|market|bazaar|shahar|mumbai|delhi|gali|rickshaw)\b/i },
  { motif: "phone", pattern: /\b(phone|nokia|screen|sms|ussd|signal|network|antenna|mobile|tower|button|keypad)\b/i },
  { motif: "stars", pattern: /\b(star|stars|night|raat|sky|moon|chand|space|galaxy|constellation|celestial|taare)\b/i },
  { motif: "ocean", pattern: /\b(ocean|sea|wave|waves|river|lake|water|pani|samandar|shore|boat|beach|bridge)\b/i },
  { motif: "train", pattern: /\b(train|rail|track|station|express|road|highway|sadak|headlight|journey|bus|bike)\b/i },
  { motif: "village", pattern: /\b(village|gaon|field|khet|mountain|hill|pahad|forest|jungle|tree|mist|valley)\b/i },
  { motif: "lantern", pattern: /\b(chai|tea|stall|lamp|lantern|diya|fire|aag|candle|glow|warm|hearth|shop|dukan)\b/i },
  { motif: "sun", pattern: /\b(sun|sunrise|sunset|dawn|dusk|morning|subah|shaam|gold|golden|horizon|dhoop)\b/i },
  { motif: "figure", pattern: /\b(figure|hero|lone|person|man|woman|child|boy|girl|ladka|ladki|baccha|traveller|rider|silhouette|crowd|people|log|eyes|stands|walks|looks|raises|runs|holds)\b/i },
];

const MOOD_KEYWORDS: Array<{ mood: string; pattern: RegExp }> = [
  { mood: "warm", pattern: /\b(chai|tea|sun|sunrise|sunset|golden|gold|morning|subah|diya|lamp|lantern|smile|hope|home|gaon|village)\b/i },
  { mood: "tense", pattern: /\b(thunder|lightning|bijli|storm|toofan|run|escape|dark|danger|chase|alarm|fear|shadow|awaken|horror)\b/i },
  { mood: "ethereal", pattern: /\b(star|stars|moon|chand|celestial|dream|sky|float|space|light|roshni|glow|pulse|magic|silence)\b/i },
  { mood: "dramatic", pattern: /\b(rooftop|ancient|symbol|dynasty|rise|empire|clash|crash|city|night|raat|rain|barish|monsoon)\b/i },
  { mood: "mysterious", pattern: /\b(mist|fog|secret|signal|whisper|door|echo|forest|jungle|unknown|lost|midnight)\b/i },
];

const LIGHTING_BY_MOOD: Record<string, string> = {
  cinematic: "Cool midnight key light with warm gold rim edge",
  dramatic: "High-contrast chiaroscuro with storm flash backlight",
  ethereal: "Soft diffused silver moonlight and atmospheric bloom",
  tense: "Low-key crimson horizon spill with deep crushed shadows",
  warm: "Golden-hour low sun flare and soft lantern pools",
  mysterious: "Teal mist backlight with isolated pools of contrast",
  void: "Minimal single top spotlight fading into deep shadow",
};

const SFX_BY_MOTIF: Record<string, string> = {
  rain: "Heavy monsoon rain pattering on concrete",
  lightning: "Rolling distant thunderclap",
  city: "Muted nocturnal city hum and wet traffic",
  phone: "Soft keypad click and subtle GSM signal chime",
  stars: "Airy night wind and quiet celestial drone",
  ocean: "Gentle surf rolling onto wet sand",
  train: "Rhythmic rail clatter and far-off horn",
  village: "Night crickets and distant breeze through hills",
  lantern: "Crackling lamp warmth and hushed evening chatter",
  sun: "Early morning breeze and soft birdsong",
};

const LOCATION_RULES: Array<{ location: string; pattern: RegExp }> = [
  { location: "Mumbai Rooftop", pattern: /\b(mumbai|rooftop|terrace|chhat)\b/i },
  { location: "Rural Train Station", pattern: /\b(station|rail|train|track|express)\b/i },
  { location: "Village Hills", pattern: /\b(village|gaon|khet|hill|pahad|valley)\b/i },
  { location: "City Street", pattern: /\b(city|street|bazaar|market|shahar|gali|neon)\b/i },
  { location: "Ocean Shore", pattern: /\b(ocean|sea|shore|beach|waves|samandar)\b/i },
  { location: "Chai Stall", pattern: /\b(chai|tea|stall|dukan)\b/i },
  { location: "Forest Clearing", pattern: /\b(forest|jungle|tree|mist)\b/i },
];

const CHARACTER_TEMPLATES: Array<{ pattern: RegExp; profile: CharacterProfile }> = [
  {
    pattern: /\b(lone figure|hero|traveller|rider|man|boy|ladka)\b/i,
    profile: {
      name: "The Traveller",
      role: "Lead",
      appearance: "Dark silhouette, weathered rain coat, determined posture",
      wardrobe: "Long charcoal jacket, pocket feature phone",
      voice_profile: "narrator_deep",
    },
  },
  {
    pattern: /\b(child|kid|baccha|young)\b/i,
    profile: {
      name: "The Child",
      role: "Co-Lead",
      appearance: "Wide curious eyes catching phone starlight",
      wardrobe: "Simple cotton kurta and shawl",
      voice_profile: "narrator_warm",
    },
  },
  {
    pattern: /\b(woman|girl|ladki|mother|maa)\b/i,
    profile: {
      name: "The Signal Keeper",
      role: "Lead",
      appearance: "Calm resolute expression, rim-lit by horizon glow",
      wardrobe: "Layered indigo shawl and scarf",
      voice_profile: "narrator_female",
    },
  },
];

function clean(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

export function detectMotifs(text: string): string[] {
  const matched = MOTIF_RULES.filter((r) => r.pattern.test(text)).map((r) => r.motif);
  return matched.length > 0 ? matched : ["stars", "village"];
}

function detectMood(text: string, index: number, style?: VisualStyle): string {
  if (style === "horror") return "tense";
  if (style === "historical") return "warm";
  for (const rule of MOOD_KEYWORDS) {
    if (rule.pattern.test(text)) return rule.mood;
  }
  return MOODS[index % MOODS.length];
}

function detectLocation(text: string): string {
  for (const rule of LOCATION_RULES) {
    if (rule.pattern.test(text)) return rule.location;
  }
  return "Open Horizon";
}

function detectEnvironment(motifs: string[], mood: string): string {
  if (motifs.includes("rain")) return "Monsoon night, wet reflective surfaces";
  if (motifs.includes("ocean")) return "Coastal twilight, misty salt air";
  if (motifs.includes("sun")) return "Golden hour atmosphere, soft dust haze";
  if (motifs.includes("city")) return "Nocturnal urban skyline, distant lit windows";
  if (motifs.includes("train")) return "Isolated night corridor, fog and beam light";
  return `${mood[0].toUpperCase()}${mood.slice(1)} outdoor atmosphere`;
}

export function extractCharacters(script: string): CharacterProfile[] {
  const found: CharacterProfile[] = [];
  const seen = new Set<string>();
  for (const tpl of CHARACTER_TEMPLATES) {
    if (tpl.pattern.test(script) && !seen.has(tpl.profile.name)) {
      seen.add(tpl.profile.name);
      found.push({ ...tpl.profile });
    }
  }
  if (found.length === 0) {
    found.push({
      name: "The Storyteller",
      role: "Narrator",
      appearance: "Seen only in silhouette against celestial horizon",
      wardrobe: "Minimal dark coat",
      voice_profile: "narrator_neutral",
    });
  }
  return found;
}

export function enhanceScript(script: string): string {
  const base = clean(script);
  if (!base) return "";
  if (/(?:scene|shot)\s*\d+\s*[:.\-–—]/i.test(base)) return base;
  const beats = base
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (beats.length <= 1) {
    return `Scene 1: ${base} Scene 2: A quiet feature-phone signal pulses across the horizon as the story lingers.`;
  }
  return beats.map((b, i) => `Scene ${i + 1}: ${b}`).join(" ");
}

function inferTitle(script: string, scenes: Scene[]): string {
  const first = scenes[0]?.title;
  if (first && first !== "Empty Frame") return first.slice(0, 48);
  const words = clean(script).split(" ").slice(0, 5).join(" ");
  return words || "Untitled Film";
}

export function buildStoryBlueprint(
  script: string,
  options: { maxScenes?: number; style?: VisualStyle } = {}
): StoryBlueprint {
  const style: VisualStyle = options.style && STYLE_DESCRIPTORS[options.style] ? options.style : "cinematic";
  const maxScenes = Math.max(1, Math.min(8, Math.floor(options.maxScenes ?? 4)));
  const cleaned = clean(script);
  const characters = extractCharacters(cleaned);
  const scenes = decomposeScript(cleaned, maxScenes, style, characters);
  const locations = Array.from(new Set(scenes.map((s) => s.location)));
  const estimated_duration_sec = Number(
    scenes.reduce((acc, s) => acc + s.duration_sec, 0).toFixed(1)
  );
  return {
    title: inferTitle(cleaned, scenes),
    enhanced_script: enhanceScript(cleaned),
    characters,
    locations,
    scenes,
    estimated_duration_sec,
  };
}

/**
 * Deterministic scene breaker with rich structured cinematic metadata.
 */
export function decomposeScript(
  script: string,
  maxScenes = 6,
  style: VisualStyle = "cinematic",
  characters?: CharacterProfile[]
): Scene[] {
  const cleaned = clean(script);
  const safeMax = Math.max(1, Math.min(8, Math.floor(maxScenes || 6)));
  const validStyle: VisualStyle = STYLE_DESCRIPTORS[style] ? style : "cinematic";
  const cast = characters ?? extractCharacters(cleaned);

  if (!cleaned) {
    return [
      {
        index: 1,
        title: "Empty Frame",
        description: "No script provided.",
        characters: [],
        location: "Void Stage",
        environment: "Minimal dark silence",
        mood: "void",
        camera_angle: "Wide establishing shot",
        camera: "push_in",
        lighting: LIGHTING_BY_MOOD.void,
        visual_prompt: "empty black cinema frame, subtle dust particles, cinematic lighting",
        negative_prompt: "text watermark blurry low-quality artifacts",
        duration_sec: 2.0,
        dialogue: "",
        voiceover: "",
        sfx: "Low ambient room tone",
        transition: "fade",
        motifs: ["stars"],
        style: validStyle,
        status: "READY",
      },
    ];
  }

  const explicit = cleaned.split(
    /(?:(?:scene|shot)\s*\d+\s*[:.\-–—]|\bs\d+\s*[:\-–—]|^\d+[.)]\s+)/gim
  );
  let parts = explicit.map((p) => p.trim()).filter((p) => p.length > 0);

  if (parts.length <= 1) {
    let sentences = cleaned
      .split(/(?<=[.!?।])\s+|\n+|\s*;\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length > 6);
    if (sentences.length === 0) sentences = [cleaned];
    const chunkSize = Math.max(1, Math.ceil(sentences.length / safeMax));
    parts = [];
    for (let i = 0; i < sentences.length; i += chunkSize) {
      const chunk = sentences.slice(i, i + chunkSize).join(" ").trim();
      if (chunk) parts.push(chunk);
    }
    parts = parts.slice(0, safeMax);
  }

  const limited = parts.slice(0, safeMax);
  return limited.map((part, idx) => {
    const i = idx + 1;
    let title = `Scene ${i}`;
    const firstSentence = part.split(/[.!?।]/)[0].trim();
    if (firstSentence.length > 4) {
      title =
        firstSentence.length > 46
          ? firstSentence.slice(0, 44).replace(/\s+\S*$/, "") + "…"
          : firstSentence;
    }

    const mood = detectMood(part, idx, validStyle);
    const motifs = detectMotifs(part);
    const location = detectLocation(part);
    const environment = detectEnvironment(motifs, mood);
    const camera = CAMERAS[idx % CAMERAS.length];
    const cameraAngle = CAMERA_ANGLES[idx % CAMERA_ANGLES.length];
    const lighting = LIGHTING_BY_MOOD[mood] ?? LIGHTING_BY_MOOD.cinematic;
    const sfx = motifs.map((m) => SFX_BY_MOTIF[m]).filter(Boolean)[0] ?? "Subtle atmospheric wind";
    const sceneChars = cast
      .filter((c) => c.name === "The Storyteller" || motifs.includes("figure") || motifs.includes("phone"))
      .map((c) => c.name);
    const charTrait = sceneChars.length > 0 ? `characters: ${sceneChars.join(", ")}` : "";

    const visualPrompt =
      `${STYLE_DESCRIPTORS[validStyle]}, ${part.slice(0, 180)}, location: ${location}, ` +
      `mood: ${mood}, ${cameraAngle}, ${lighting}, ${charTrait}, Cloud Dynasty color grading`;

    return {
      index: i,
      title: title.slice(0, 60),
      description: part.slice(0, 400),
      characters: sceneChars,
      location,
      environment,
      mood,
      camera_angle: cameraAngle,
      camera,
      lighting,
      visual_prompt: visualPrompt,
      negative_prompt: "blurry, distorted anatomy, embedded gibberish text, watermark, overexposed",
      duration_sec: 3.0 + (i % 2 === 0 ? 0.5 : 0),
      dialogue: "",
      voiceover: part.slice(0, 140),
      sfx,
      transition: TRANSITIONS[idx % TRANSITIONS.length],
      motifs,
      style: validStyle,
      status: "READY",
    };
  });
}

export function scenesToSummary(scenes: Scene[]): string {
  return scenes
    .map(
      (s) =>
        `[${s.index}] ${s.title} (${s.duration_sec}s · ${s.mood} · ${s.location} · ${s.camera.replace("_", " ")})`
    )
    .join("\n");
}
