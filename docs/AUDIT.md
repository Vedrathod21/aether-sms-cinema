# Existing Project Audit — AETHER (Cloud Dynasty)

## Initial Repository Snapshot (`Vedrathod21/aether-sms-cinema`)
- **Original stack**: Python CLI (`src/aether_director.py`, `scene_engine.py`, `frame_generator.py`, `video_builder.py`, `sms_gateway.py`), Pillow, pytest, and a Termux setup script.
- **Working baseline preserved**:
  - SMS-to-film orchestration concept for ₹1,500 feature phones (Nokia 110).
  - Demo output preserved at `demo/output/demo001/` (`aether_demo001.mp4`, 4 JPEG frames, `meta.json`, `scenes.txt`, `script.txt`).
  - Generated v0.2 reference render preserved at `output/monsoon01/`.

## Gaps Identified
1. **Runtime compatibility**: No Node.js web server or interactive studio existed for browser preview.
2. **Persistence**: File-only job directories without relational querying, project history, or analytics.
3. **Scene intelligence**: Basic line splitting with no character consistency, location, camera angle, lighting, SFX, or prompt generation.
4. **Provider coupling**: Hardcoded frame drawing and video logic with no adapter boundaries for optional cloud models or external SMS carriers.
5. **Rendering options**: Single resolution/aspect ratio, no transitions, no color grading, no intro/outro cards, no watermark overlay, no audio/SFX track mixing.
6. **Job execution**: Synchronous request-thread rendering without background queue, retries, cancellation, or execution logs.
7. **Security & privacy**: Needed strict path confinement, phone masking, duplicate SMS suppression, HMAC signed download links, rate limiting, and non-absolute metadata paths.

## Upgrade Decisions
- Migrated cleanly to **Node.js 22 + TypeScript + Express + Sharp + FFmpeg + built-in `node:sqlite`** (zero native addon builds required).
- Preserved backward compatibility for `POST /`, `POST /api/sms`, `POST /api/ussd`, and existing disk outputs.
- Kept external AI image, video, TTS, and SMS webhook providers strictly **opt-in via server environment variables**—no hardcoded keys, no API-key inputs in the UI, and no mocked external calls.
