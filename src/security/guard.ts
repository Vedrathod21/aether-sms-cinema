/**
 * Cloud Dynasty · Aether Director
 * Security, Privacy, Validation & Rate Limiting Utilities
 */

import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "../config/env.js";

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._-]{1,80}$/;

export function isValidId(value: string): boolean {
  return SAFE_ID_REGEX.test(value);
}

export function isSafeFilename(value: string): boolean {
  return (
    SAFE_FILENAME_REGEX.test(value) &&
    !value.includes("..") &&
    !value.includes("/") &&
    !value.includes("\\")
  );
}

export function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? "")
    .replace(/\0/g, "")
    .trim()
    .slice(0, maxLen);
}

export function maskPhoneNumber(phone: string): string {
  const cleaned = String(phone || "").trim();
  if (!cleaned || cleaned === "unknown" || cleaned === "studio" || cleaned === "file") {
    return cleaned || "unknown";
  }
  const digits = cleaned.replace(/[^\d+]/g, "");
  if (digits.length <= 4) return "••••";
  return `${digits.slice(0, Math.min(3, digits.length - 4))}${"•".repeat(
    Math.max(4, digits.length - 7)
  )}${digits.slice(-4)}`;
}

export function hashForDedupe(sender: string, body: string): string {
  const normalized = `${sender.trim().toLowerCase()}|${body.trim().toLowerCase().replace(/\s+/g, " ")}`;
  return crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 24);
}

export function signDownloadToken(jobId: string, variant: "hd" | "2g" | "thumb", ttlSeconds = 3600): {
  token: string;
  expiresAt: number;
} {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = Buffer.from(JSON.stringify({ j: jobId, v: variant, e: expiresAt })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", config.signingSecret)
    .update(payload)
    .digest("base64url");
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyDownloadToken(
  token: string
): { jobId: string; variant: "hd" | "2g" | "thumb"; expiresAt: number } | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", config.signingSecret)
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as {
      j?: string;
      v?: string;
      e?: number;
    };
    if (!parsed.j || !isValidId(parsed.j)) return null;
    if (parsed.v !== "hd" && parsed.v !== "2g" && parsed.v !== "thumb") return null;
    if (!parsed.e || parsed.e < Math.floor(Date.now() / 1000)) return null;
    return { jobId: parsed.j, variant: parsed.v, expiresAt: parsed.e };
  } catch {
    return null;
  }
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-XSS-Protection", "0");
  next();
}

export function optionalApiKeyGuard(req: Request, res: Response, next: NextFunction): void {
  if (!config.optionalApiKey) {
    next();
    return;
  }
  // Allow read-only health check and static files without API key
  if (req.path === "/health" || req.path === "/api/health") {
    next();
    return;
  }
  const supplied = req.header("x-api-key") || req.header("authorization")?.replace(/^Bearer\s+/i, "") || "";
  const a = Buffer.from(supplied);
  const b = Buffer.from(config.optionalApiKey);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    next();
    return;
  }
  res.status(401).json({ error: "Unauthorized: valid API key required" });
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, BucketEntry>();

export function createRateLimiter(maxPerMinute = config.rateLimitPerMin) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || "local";
    const key = `${ip}:${req.path}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);

    if (!entry || entry.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }

    if (entry.count >= maxPerMinute) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      res.status(429).json({
        error: "Rate limit exceeded. Please try again shortly.",
        retry_after_sec: retryAfter,
      });
      return;
    }

    entry.count += 1;
    next();
  };
}
