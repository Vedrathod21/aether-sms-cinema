/**
 * Cloud Dynasty · Aether Director
 * Interactive USSD (*888#) Session Engine for Feature Phones
 * Standard GSM CON/END response style for zero-data menu navigation.
 */

import type { AetherDirector, JobMeta } from "./aetherDirector.js";

interface UssdSession {
  step: "root" | "genre" | "mood" | "status_input";
  genre?: string;
  updatedAt: number;
}

const sessions = new Map<string, UssdSession>();

const GENRE_PROMPTS: Record<string, { label: string; script: string }> = {
  "1": {
    label: "Monsoon Rooftop",
    script:
      "Scene 1: Baarish falls on a dark Mumbai rooftop under neon clouds. " +
      "Scene 2: Lightning flashes over the city skyline. " +
      "Scene 3: A lone hero raises a Nokia 110 glowing with starlight.",
  },
  "2": {
    label: "Chai Stall Dawn",
    script:
      "Scene 1: Morning mist over a quiet gaon station with warm chai lanterns. " +
      "Scene 2: A golden sunrise rises behind the hills. " +
      "Scene 3: A child smiles looking at a glowing phone screen.",
  },
  "3": {
    label: "Night Express",
    script:
      "Scene 1: Headlight cuts through dark rain on an empty rail track. " +
      "Scene 2: Moonlit river ripples beside the quiet village bridge. " +
      "Scene 3: A signal tower pulses across the night sky.",
  },
  "4": {
    label: "Ocean Signal",
    script:
      "Scene 1: Waves shimmer under a silver moon and quiet stars. " +
      "Scene 2: A lone silhouette holds a phone on the shore. " +
      "Scene 3: Dawn breaks gold across the ocean horizon.",
  },
};

export interface UssdResponse {
  prefix: "CON" | "END";
  text: string;
  sessionId: string;
  job?: JobMeta;
}

function cleanupStaleSessions() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [key, val] of sessions.entries()) {
    if (val.updatedAt < cutoff) sessions.delete(key);
  }
}

export async function handleUssdInput(
  sessionId: string,
  fromNumber: string,
  rawInput: string,
  director: AetherDirector
): Promise<UssdResponse> {
  cleanupStaleSessions();
  const id = (sessionId || "default").slice(0, 64);
  const input = rawInput.trim();

  // Dialing *888# or reset always shows the root menu
  if (!input || input === "*888#" || input === "0") {
    sessions.set(id, { step: "root", updatedAt: Date.now() });
    return {
      sessionId: id,
      prefix: "CON",
      text:
        "AETHER DIRECTOR (*888#)\n" +
        "1. New Film (Preset)\n" +
        "2. Check Film Status\n" +
        "3. Recent Films\n" +
        "4. SMS Format Help",
    };
  }

  const session = sessions.get(id) ?? { step: "root", updatedAt: Date.now() };
  session.updatedAt = Date.now();

  if (session.step === "root") {
    if (input === "1") {
      session.step = "genre";
      sessions.set(id, session);
      return {
        sessionId: id,
        prefix: "CON",
        text:
          "Choose Story:\n" +
          "1. Monsoon Rooftop\n" +
          "2. Chai Stall Dawn\n" +
          "3. Night Express\n" +
          "4. Ocean Signal\n" +
          "0. Back",
      };
    }
    if (input === "2") {
      session.step = "status_input";
      sessions.set(id, session);
      return {
        sessionId: id,
        prefix: "CON",
        text: "Enter Job ID\n(e.g. demo001):",
      };
    }
    if (input === "3") {
      const jobs = (await director.listJobs()).slice(0, 4);
      sessions.delete(id);
      if (jobs.length === 0) {
        return { sessionId: id, prefix: "END", text: "No films yet.\nDial *888# -> 1" };
      }
      const lines = jobs.map(
        (j, i) => `${i + 1}. ${j.job_id} (${j.scene_count}sc · ${j.download_token})`
      );
      return {
        sessionId: id,
        prefix: "END",
        text: "Recent Films:\n" + lines.join("\n"),
      };
    }
    if (input === "4") {
      sessions.delete(id);
      return {
        sessionId: id,
        prefix: "END",
        text:
          "SMS Script Format:\n" +
          "Send: Scene 1: ... Scene 2: ...\n" +
          "Cmds: HELP, LIST, STATUS <id>",
      };
    }
    return {
      sessionId: id,
      prefix: "CON",
      text: "Invalid option.\n1. New Film\n2. Status\n3. Recent\n4. Help",
    };
  }

  if (session.step === "genre") {
    const preset = GENRE_PROMPTS[input];
    if (!preset) {
      return {
        sessionId: id,
        prefix: "CON",
        text: "Pick 1-4 or 0 Back:\n1. Monsoon\n2. Chai Dawn\n3. Express\n4. Ocean",
      };
    }
    sessions.delete(id);
    const job = await director.processScript(preset.script, {
      maxScenes: 3,
      channel: "ussd",
      fromNumber,
    });
    return {
      sessionId: id,
      prefix: "END",
      job,
      text:
        `DONE: ${preset.label}\n` +
        `ID: ${job.job_id}\n` +
        `Link: aether://${job.download_token}\n` +
        `2G: ${job.preview_2g_size_bytes ? Math.round(job.preview_2g_size_bytes / 1024) + "KB" : "MP4"}`,
    };
  }

  if (session.step === "status_input") {
    sessions.delete(id);
    const meta = await director.readJobMeta(input);
    if (!meta) {
      return {
        sessionId: id,
        prefix: "END",
        text: `Job '${input}' not found.\nDial *888# to retry.`,
      };
    }
    return {
      sessionId: id,
      prefix: "END",
      job: meta,
      text: meta.sms_reply,
    };
  }

  sessions.delete(id);
  return {
    sessionId: id,
    prefix: "END",
    text: "Session ended. Dial *888#",
  };
}
