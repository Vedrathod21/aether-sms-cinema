# AETHER v1.0 REST API Reference

If `AETHER_API_KEY` is configured on the server, pass `X-API-Key: <key>` (or `Authorization: Bearer <key>`) on `/api/*` requests.

## Health & Metadata
- `GET /health` or `GET /api/health` — Service, SQLite status, active workers, and storage usage.
- `GET /api/analytics` — Real SQLite project/scene/character/SMS/job counts and 2G bandwidth savings.
- `GET /api/providers` — Configured status of local and external Image, Video, Audio, and SMS adapters.
- `GET /api/render-presets` — Available FFmpeg render presets (`web_hd`, `social_vertical`, `cinema_4k`, `sms_2g`).
- `GET /api/protocol` — SMS/USSD protocol summary, cURL test snippet, and Termux setup snippet.

## SMS & USSD Gateway (Backward Compatible)
- `POST /` or `POST /api/sms` — Incoming SMS payload `{ from, body }` (supports `HELP`, `LIST`, `STATUS <jobId>`, or a story script). Masks sender phone numbers and suppresses duplicate retries for 30s.
- `POST /api/ussd` — Stateful `*888#` USSD session handler `{ sessionId, from, text }` returning `CON` or `END` responses.
- `GET /api/outbox` — Recent masked SMS gateway logs.

## Projects & Story Director
- `GET /api/projects` — List saved SQLite projects with scene & character counts.
- `POST /api/projects` — Create a project and run Story Director analysis.
- `GET /api/projects/:id` — Retrieve project details, characters, and scenes.
- `DELETE /api/projects/:id` — Delete a project (cascades scenes/characters).
- `POST /api/projects/:id/director` — Re-run Story Director breakdown.
- `PATCH /api/projects/:id/scenes/:sceneId` — Update a single scene's metadata.
- `POST /api/projects/:id/characters` — Add a character consistency profile.
- `POST /api/projects/:id/generate` — Enqueue an async background render job. Optional body fields: `max_scenes`, `style`, `preset`, `resolution` (`480p`/`720p`/`1080p`/`2160p`), `aspect_ratio` (`16:9`/`9:16`/`1:1`), `color_grade`, `transition` (`fade`/`xfade_dissolve`/`xfade_wipe`/`hard_cut`), `watermark_text`, `include_intro_outro`, `enable_audio`, `enable_sfx`, `enable_subtitles`.
- `POST /api/scenes/preview` — Stateless Story Director blueprint preview.

## Jobs, Variations & Direct Rendering
- `POST /api/direct` — Synchronous render from script (same render options as `/generate`).
- `POST /api/jobs/enqueue` — Enqueue async render directly from a script.
- `GET /api/jobs` — Combined disk + SQLite job list.
- `GET /api/jobs/:jobId` — Job metadata, scene list, frames, logs, and media URLs (`video_url`, `video_2g_url`, `thumb_url`, `subtitles_url`).
- `POST /api/jobs/:jobId/cancel` — Request cancellation of a pending or active job.
- `GET /api/jobs/:jobId/logs` — Structured execution logs for a job.
- `POST /api/jobs/:jobId/scenes/:sceneIndex/regenerate` — Regenerate one scene frame with a fresh seed.
- `POST /api/jobs/:jobId/scenes/:sceneIndex/variations` — Generate 2–4 style variations saved under `frames/variations/`.

## Media & Signed Downloads
- `GET /api/videos` — Completed videos catalog.
- `GET /api/videos/:id/signed-url?variant=hd|2g|thumb` — Generate an expiring HMAC-SHA256 download link.
- `GET /api/download/:token` — Download asset after verifying token signature and expiry.
- `GET /api/jobs/:jobId/video` — Stream HD MP4 (`Cache-Control: public, max-age=3600`).
- `GET /api/jobs/:jobId/video-2g` — Stream 2G 180p preview MP4.
- `GET /api/jobs/:jobId/thumb` — Serve generated JPEG thumbnail.
- `GET /api/jobs/:jobId/subtitles` — Download synchronized `.srt` subtitles.
- `GET /api/jobs/:jobId/frames/:filename` — Serve storyboard JPEG frame (`scene_XX.jpg`).
- `GET /api/jobs/:jobId/variations/:filename` — Serve variation JPEG (`scene_XX_vN.jpg`).
