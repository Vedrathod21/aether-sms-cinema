/**
 * Vercel Serverless Entry Point for Cloud Dynasty · Aether Director v1.0
 * Initializes writable /tmp/aether storage & SQLite once per warm instance
 * and delegates HTTP requests to the Express app without calling app.listen().
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { app, ensureInitialized } from "../server.js";

export default async function handler(
  req: IncomingMessage & { url?: string },
  res: ServerResponse
): Promise<void> {
  await ensureInitialized();
  await new Promise<void>((resolve, reject) => {
    res.on("finish", resolve);
    res.on("close", resolve);
    res.on("error", reject);
    app(
      req as Parameters<typeof app>[0],
      res as Parameters<typeof app>[1],
      (err?: unknown) => {
        if (err) reject(err);
        else resolve();
      }
    );
  });
}
