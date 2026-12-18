# AETHER v1.0 Architecture

```
Feature Phone (SMS / USSD *888#)  |  Web Studio Dashboard (public/)
                 \                 |                 /
                  v                v                v
            Express HTTP API (server.ts) + Security Guard
       (headers, rate limiter, optional API key, HMAC tokens)
                               |
     +-------------------------+-------------------------+
     |                         |                         |
 SMS Gateway             Story Director            Job Queue (SQLite)
 (masking, dedupe,       (characters, moods,       (priorities, retries,
  HELP/LIST/STATUS)       camera, lighting, SFX)    cancel, live logs)
     |                         |                         |
     +-------------------------+-------------------------+
                               |
                      AetherDirector Core
     +-----------+-------------+-------------+-----------+
     |           |                           |           |
Image Adapter  Audio/SFX Adapter        Video Adapter   Storage Manager
(local 10-     (FFmpeg ambient score,   (FFmpeg HD/4K,  (confined output/
 style + seed   SFX pulses, amix, SRT,   xfade, slate,   & demo/ paths,
 variations;    opt-in External TTS)     watermark, 2G)  usage stats)
 opt-in HTTP)
```

## Key Directories
- `server.ts` — Express API, static studio serving, privacy-safe request logging, graceful shutdown.
- `src/config/env.ts` — Centralized environment config and provider flags.
- `src/security/guard.ts` — Input sanitization, phone masking, dedupe hashing, HMAC tokens, rate limiting, security headers.
- `src/storage/storageManager.ts` — Directory confinement and usage metrics.
- `src/db/database.ts` — Built-in Node 22 `node:sqlite` (WAL mode, foreign keys, parameterized statements).
- `src/sceneEngine.ts` — Deterministic English/Hindi/Hinglish Story Director & character consistency engine.
- `src/providers/` — Modular adapters for Image, Video, Audio/SFX/SRT, and SMS providers.
- `src/videoBuilder.ts` — FFmpeg rendering engine (`480p`–`2160p`, `16:9`/`9:16`/`1:1`, presets, `xfade`, Sharp SVG intro/outro & watermark, color grading, `ffprobe` validation, 2G compression).
- `src/queue/jobQueue.ts` — SQLite-backed background worker queue.
- `public/` — Zero-build vanilla studio UI (Simulator, Overview, Director, Queue, Library).
- `tests/aether.test.ts` — Unit and integration test suite via `node:test`.
