/**
 * Cloud Dynasty · Aether Director
 * Centralized Server Configuration & Provider Availability
 * Automatically uses writable /tmp/aether paths when running on Vercel serverless.
 */

import crypto from "node:crypto";
import path from "node:path";

export const APP_VERSION = "1.0.0";
export const APP_BRAND = "Cloud Dynasty · Aether Director";
export const IS_VERCEL = Boolean(process.env.VERCEL);

const WRITABLE_BASE = IS_VERCEL ? path.join("/tmp", "aether") : process.cwd();
const inMemorySigningSecret = crypto.randomBytes(32).toString("hex");

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || "0.0.0.0",
  isVercel: IS_VERCEL,
  dbPath: path.resolve(
    process.env.AETHER_DB_PATH || path.join(WRITABLE_BASE, "data", "aether.sqlite")
  ),
  outputRoot: path.resolve(
    process.env.AETHER_OUTPUT || path.join(WRITABLE_BASE, "output")
  ),
  demoRoot: path.resolve(process.cwd(), "demo", "output"),
  outboxDir: path.resolve(
    process.env.AETHER_OUTBOX || path.join(WRITABLE_BASE, "outbox")
  ),
  storageLimitMB: Number(process.env.AETHER_STORAGE_LIMIT_MB || 1024),
  maxConcurrentJobs: Math.max(1, Math.min(4, Number(process.env.AETHER_CONCURRENCY || 1))),
  maxScriptChars: Number(process.env.AETHER_MAX_SCRIPT_CHARS || 4000),
  rateLimitPerMin: Number(process.env.AETHER_RATE_LIMIT_PER_MIN || 60),
  signingSecret: process.env.AETHER_SIGNING_SECRET?.trim() || inMemorySigningSecret,
  optionalApiKey: process.env.AETHER_API_KEY?.trim() || "",
  // Optional external provider credentials (server-side env only)
  externalImageUrl: process.env.AETHER_IMAGE_PROVIDER_URL?.trim() || "",
  externalImageKey: process.env.AETHER_IMAGE_PROVIDER_KEY?.trim() || "",
  externalVideoUrl: process.env.AETHER_VIDEO_PROVIDER_URL?.trim() || "",
  externalVideoKey: process.env.AETHER_VIDEO_PROVIDER_KEY?.trim() || "",
  externalTtsUrl: process.env.AETHER_TTS_PROVIDER_URL?.trim() || "",
  externalTtsKey: process.env.AETHER_TTS_PROVIDER_KEY?.trim() || "",
  externalSmsWebhookUrl: process.env.AETHER_SMS_OUTBOUND_URL?.trim() || "",
  externalSmsWebhookKey: process.env.AETHER_SMS_OUTBOUND_KEY?.trim() || "",
};
