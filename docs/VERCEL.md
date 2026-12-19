# Deploying Cloud Dynasty · Aether Director on Vercel

## Setup
1. Push this repository to GitHub (or connect it directly in Vercel).
2. Import the project in **Vercel → Add New → Project**.
3. Set **Environment Variables** in Vercel Project Settings:
   - `AETHER_SIGNING_SECRET` — strong random secret for HMAC download tokens (required for consistent links across instances).
   - `AETHER_API_KEY` — optional key to protect mutating `/api/*` endpoints.
   - Optional external adapters: `AETHER_IMAGE_PROVIDER_URL`/`KEY`, `AETHER_VIDEO_PROVIDER_URL`/`KEY`, `AETHER_TTS_PROVIDER_URL`/`KEY`, `AETHER_SMS_OUTBOUND_URL`/`KEY`, `AETHER_SMS_FORMAT`.
4. Make sure your Vercel project uses **Node.js 22.x** (required for built-in `node:sqlite`).
5. Click **Deploy**.

## How Vercel Runs This App
- `vercel.json` uses explicit `@vercel/node` `builds` and `routes` pointing directly at `server.ts` (avoiding auto-detection issues like `No entrypoint found which imports express`).
- The client script is named `public/studio.js` (not `app.js`) so it never collides with reserved Express entrypoint filenames.
- `public/**` and `demo/output/**` are bundled via `includeFiles`, and security headers are applied by Express (`securityHeaders` middleware).
- On cold start, Express middleware lazily runs `ensureInitialized()` once per warm instance without calling `app.listen()`.
- Writable paths (`data/`, `output/`, `outbox/`) automatically switch to `/tmp/aether/*` when `process.env.VERCEL` is set, preventing read-only filesystem errors.

## Important Serverless Limitations (Honest Notes)
Standard Vercel serverless functions have three platform constraints:
1. **No pre-installed `ffmpeg` / `ffprobe` binary**: The dashboard, Story Director, character extraction, procedural JPEG frames, USSD menus, SMS commands (`HELP`/`LIST`/`STATUS`), and bundled `demo001` video playback work cleanly. However, **rendering new MP4 videos or synthesizing FFmpeg audio** fails unless `ffmpeg` is available (check `ffmpeg_available` in `/api/health`).
2. **Ephemeral `/tmp` storage**: SQLite records, uploaded/generated frames, and outbox logs written to `/tmp/aether` reset on cold starts or across separate instances.
3. **Background queue lifetime**: Serverless instances pause after returning an HTTP response, so long async render jobs should run on a persistent server rather than relying on in-process background timers.

## Recommended Option for Full Video Rendering + Persistence
For **full offline FFmpeg rendering, 2G compression, ambient score mixing, and persistent SQLite**, deploy the included [`Dockerfile`](../Dockerfile) on a container host such as **Google Cloud Run, Railway, Render, Fly.io, or a VPS** with persistent volumes mounted at `/app/data`, `/app/output`, and `/app/outbox`.
