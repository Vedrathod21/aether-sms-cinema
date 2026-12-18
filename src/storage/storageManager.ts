/**
 * Cloud Dynasty · Aether Director
 * Secure Local Storage Manager with strict path confinement and usage tracking.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config/env.js";
import { isSafeFilename, isValidId } from "../security/guard.js";

export function assertInsideBase(baseDir: string, targetPath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error("Blocked path access outside allowed storage directory");
  }
  return resolvedTarget;
}

export class StorageManager {
  public readonly outputRoot: string;
  public readonly demoRoot: string;

  constructor(outputRoot = config.outputRoot, demoRoot = config.demoRoot) {
    this.outputRoot = path.resolve(outputRoot);
    this.demoRoot = path.resolve(demoRoot);
  }

  async ensureDirs(): Promise<void> {
    await fs.mkdir(this.outputRoot, { recursive: true });
  }

  getJobDir(jobId: string): string {
    if (!isValidId(jobId)) throw new Error("Invalid job ID");
    return assertInsideBase(this.outputRoot, path.join(this.outputRoot, jobId));
  }

  getFramesDir(jobId: string): string {
    return assertInsideBase(this.outputRoot, path.join(this.getJobDir(jobId), "frames"));
  }

  async resolveJobDir(jobId: string): Promise<{ dir: string; isDemo: boolean } | null> {
    if (!isValidId(jobId)) return null;

    const runtimeDir = assertInsideBase(this.outputRoot, path.join(this.outputRoot, jobId));
    try {
      const stat = await fs.stat(runtimeDir);
      if (stat.isDirectory()) return { dir: runtimeDir, isDemo: false };
    } catch {
      // check demo root next
    }

    const demoDir = assertInsideBase(this.demoRoot, path.join(this.demoRoot, jobId));
    try {
      const stat = await fs.stat(demoDir);
      if (stat.isDirectory()) return { dir: demoDir, isDemo: true };
    } catch {
      // not found
    }

    return null;
  }

  async resolveAssetFile(
    jobId: string,
    relativeParts: string[]
  ): Promise<string | null> {
    const resolved = await this.resolveJobDir(jobId);
    if (!resolved) return null;
    for (const part of relativeParts) {
      if (!isSafeFilename(part)) return null;
    }
    const candidate = assertInsideBase(resolved.dir, path.join(resolved.dir, ...relativeParts));
    try {
      const stat = await fs.stat(candidate);
      return stat.isFile() ? candidate : null;
    } catch {
      return null;
    }
  }

  async removeJobAssets(jobId: string): Promise<void> {
    if (!isValidId(jobId)) return;
    const jobDir = this.getJobDir(jobId);
    await fs.rm(jobDir, { recursive: true, force: true });
  }

  private async dirSizeBytes(dir: string): Promise<number> {
    let total = 0;
    let entries: string[];
    try {
      entries = await fs.readdir(dir);
    } catch {
      return 0;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry);
      try {
        const stat = await fs.stat(full);
        if (stat.isDirectory()) total += await this.dirSizeBytes(full);
        else if (stat.isFile()) total += stat.size;
      } catch {
        // skip unreadable entry
      }
    }
    return total;
  }

  async getUsageStats(): Promise<{
    outputBytes: number;
    demoBytes: number;
    totalBytes: number;
    limitBytes: number;
  }> {
    const [outputBytes, demoBytes] = await Promise.all([
      this.dirSizeBytes(this.outputRoot),
      this.dirSizeBytes(this.demoRoot),
    ]);
    return {
      outputBytes,
      demoBytes,
      totalBytes: outputBytes + demoBytes,
      limitBytes: config.storageLimitMB * 1024 * 1024,
    };
  }
}
