# 🚀 Cloud Dynasty · Aether Director

*Beyond Boundaries, Beyond Time. — Built on Vision, United by Purpose, Defined by Infinity.*

## 📌 What is this project?

**Cloud Dynasty · Aether Director** is an **SMS/USSD-first AI Cinematic Automation Platform** built for ₹1,500 feature phones (Nokia 110 class) as well as modern desktop and mobile browsers. It helps developers, filmmakers, and creators turn a short text message, script, or `*888#` USSD menu selection into a structured storyboard, procedural anamorphic frames, ambient score and SFX bed, synchronized SRT subtitles, HD/4K MP4 video, and an ultra-compressed 2G preview.

## 🎯 Problem Statement

Many users and developers face challenges such as:

- **Feature-phone exclusion**: Billions of people still use basic 2G feature phones without smartphones, app stores, or high-speed data plans.
- **Bandwidth barriers**: Standard AI-generated HD videos are too heavy to download over constrained 2G networks.
- **Paid API lock-in**: Most creative video pipelines require expensive external API keys before anything can run locally.
- **Fragmented workflows**: Combining script breakdown, visuals, audio, subtitles, rendering, queuing, and SMS delivery usually requires gluing together unrelated tools manually.

## ✨ Features

- **SMS & USSD (`*888#`) Gateway**: Supports `HELP`, `LIST`, `STATUS <jobId>`, and direct story scripts with sender phone masking, 30-second duplicate suppression, rate limiting, and Termux/Android webhook compatibility.
- **Story Director & Scene Intelligence**: Deterministic English, Hindi, and Hinglish script breakdown with character consistency profiles, locations, moods, camera angles/moves, lighting, SFX notes, transitions, and visual/negative prompts.
- **10-Style Procedural Cinema Engine**: Offline frame generation (`cinematic`, `photoreal`, `anime`, `3d`, `fantasy`, `scifi`, `horror`, `documentary`, `historical`, `commercial`), single-scene regeneration, and multi-seed style variations.
- **Modular Audio & Subtitles**: Offline FFmpeg ambient score synthesis, motif-matched atmospheric SFX pulses, multi-track `amix` loudness normalization, and intro-offset `.srt` subtitle generation.
- **Advanced FFmpeg Video Production**: Exports `480p`, `720p`, `1080p`, and `2160p (4K)` in `16:9`, `9:16`, or `1:1` with 4 render presets (`web_hd`, `social_vertical`, `cinema_4k`, `sms_2g`), Ken Burns motion, `xfade` dissolve/wipe transitions, 5 color grades, Sharp SVG intro/outro slate cards, custom watermark overlays, `ffprobe` validation, auto-thumbnails, and ultra-compressed 2G 180p previews.
- **Persistent Database & Background Queue**: Built-in Node.js 22 SQLite (`node:sqlite`, WAL mode) storing projects, characters, scenes, jobs, execution logs, and masked SMS messages with priorities, retries, and cancellation.
- **Cloud Dynasty Studio Dashboard**: Five live views (**Simulator**, **Overview**, **Director**, **Queue**, and **Library**) styled with the Celestial Sovereignty design system, Seven Pillars architecture, and Eternal Ivory Light Realm.
- **Security & Opt-In Cloud Adapters**: Parameterized SQLite queries, strict directory confinement, expiring HMAC-SHA256 signed download links, privacy-safe request logs, non-root `Dockerfile`, and opt-in server-env HTTP adapters for external image, video, TTS, and outbound SMS (`json` / `twilio`) providers.

## 🛠️ Tech Stack

- **Runtime**: Node.js 22+ (`type: module`, built-in `node:sqlite`, `node:test`)
- **Language**: TypeScript 5.7+
- **Backend**: Express, HMAC-SHA256 security guard, sliding-window rate limiter
- **Imaging & Video**: `sharp` (procedural SVG → JPEG frames, slate cards, watermarks), `ffmpeg` & `ffprobe`
- **Frontend**: Vanilla HTML5, CSS3 (Cloud Dynasty design tokens), JavaScript (zero build step)
- **Fonts**: Cormorant Garamond, Instrument Serif, Manrope, Space Grotesk, IBM Plex Mono
- **Deployment**: Multi-stage `Dockerfile` (Node 22 slim + FFmpeg, non-root `node` user)

## 📥 Installation

### Prerequisites
- **Node.js 22+**
- **FFmpeg & FFprobe** installed and available on `PATH`

### Local Setup
```bash
git clone https://github.com/Vedrathod21/aether-sms-cinema.git
cd aether-sms-cinema
npm install
cp .env.example .env
```

Verify everything with the automated test suite and TypeScript build:
```bash
npm test
npm run build
```

## 🚀 How to Use

### Start Development Server
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### Use the Studio Dashboard
1. **Simulator**: Type an SMS script (or pick a preset like *Monsoon Rooftop*) or switch to **USSD `*888#`** mode to navigate the feature-phone menu and preview HD vs 2G video outputs.
2. **Director**: Create persistent projects, analyze scenes and extracted characters, choose presets (`web_hd`, `social_vertical`, `cinema_4k`, `sms_2g`), transitions, color grade, watermark, SFX bed, intro/outro cards, and dispatch renders to the background queue.
3. **Queue**: Monitor real-time worker progress, cancel active jobs, and inspect structured execution logs.
4. **Library**: Browse completed films (`demo001`, `monsoon01`, and new renders), generate expiring signed download links, download `.srt` subtitles, and review masked SMS outbox history.
5. **Overview**: View live SQLite analytics, storage usage, provider adapter readiness, health JSON, cURL test commands, and Termux Android gateway setup.

### Test SMS Webhook via cURL
```bash
curl -X POST http://localhost:3000/api/sms \
  -H "Content-Type: application/json" \
  -d '{"from":"+919876543210","body":"Scene 1: Baarish on rooftop. Scene 2: Nokia glows under stars."}'
```

### Run with Docker
```bash
docker build -t aether-director:1.0 .
docker run -d -p 3000:3000 \
  -e AETHER_SIGNING_SECRET="replace-with-strong-random-secret" \
  -v $(pwd)/data:/app/data \
  -v $(pwd)/output:/app/output \
  -v $(pwd)/outbox:/app/outbox \
  aether-director:1.0
```

## 🏗️ Project Architecture

The project follows a modular architecture:

- **Input Layer**: Feature-phone SMS webhooks (`POST /`, `POST /api/sms`), stateful `*888#` USSD sessions (`POST /api/ussd`), Termux Android gateway bridge, REST API (`server.ts`), and the Cloud Dynasty studio UI (`public/`).
- **Processing Layer**: Security guard (`src/security/guard.ts`), SMS command parser with phone masking & deduplication (`src/smsGateway.ts`), Story Director scene intelligence (`src/sceneEngine.ts`), and SQLite-backed background job queue (`src/queue/jobQueue.ts`).
- **Logic Layer**: Core orchestrator (`src/aetherDirector.ts`), modular provider adapters (`src/providers/imageProvider.ts`, `videoProvider.ts`, `audioProvider.ts`, `smsProvider.ts`), storage confinement (`src/storage/storageManager.ts`), and persistent SQLite database (`src/db/database.ts`).
- **Output Layer**: Procedural JPEG frames and style variations, synthesized ambient scores & SFX tracks, synchronized `.srt` subtitles, validated HD/4K MP4 masters, thumbnails, ultra-compressed 2G 180p previews, expiring HMAC signed downloads, and SMS reply receipts.

Additional technical docs:
- [Existing Project Audit](docs/AUDIT.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API.md)
- [Deployment Guide](docs/DEPLOYMENT.md)

## 💡 Why use this project?

- **Runs 100% locally offline** without requiring paid external AI API keys.
- **Built for real-world accessibility**, bridging feature phones and modern video orchestration through one open protocol.
- **Production-ready structure** with SQLite persistence, automated tests (17/17 passing), security hardening, Docker support, and clean adapter boundaries for future cloud expansion.
- **Preserves backward compatibility** with existing `demo001` and `monsoon01` outputs, SMS payloads, and USSD menus.

## ❓ Frequently Asked Questions (FAQ)

### What is this project?
Cloud Dynasty · Aether Director is an SMS/USSD-first cinematic production platform that turns short scripts into storyboards, frames, audio beds, subtitles, HD/4K MP4 videos, and lightweight 2G previews.

### Is this project free?
Yes. The core local platform runs entirely offline using free, open-source tools (Node.js, SQLite, Sharp, FFmpeg). Optional external cloud adapters only incur cost if you connect your own provider credentials via server environment variables.

### How can I install it?
Install Node.js 22+ and FFmpeg, clone the repository, run `npm install`, optionally copy `.env.example` to `.env`, and run `npm run dev`. See the [Installation](#-installation) section above.

### Can developers contribute?
Yes! Contributions, bug reports, adapter improvements, and documentation updates are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) to get started.

### Is it suitable for beginners?
Yes. The core runs with zero API key setup, includes a built-in Nokia 110 browser simulator, sample projects (`Monsoon Rooftop Signal`), clear modular folders, and automated tests.

For more answers, see [FAQ.md](FAQ.md).

## 🤝 Contributing

Contributions are warmly welcomed! Please review [CONTRIBUTING.md](CONTRIBUTING.md) before opening a Pull Request.

## 🐛 Issues and Feedback

Found a bug or have an idea for improvement? Please open an issue using the [Bug Report Template](.github/ISSUE_TEMPLATE/bug_report.md).

## 📄 License

No `LICENSE` file is currently included in the repository root. Please check with the maintainer (**Rathod Ved Manishkumar**) before commercial redistribution or consider adding an open-source license such as MIT.

## ⭐ Support

If you find this project inspiring or useful, please consider starring the repository, sharing feedback, or connecting with the author — see [AUTHOR/ABOUT.md](AUTHOR/ABOUT.md).

---

### 🏷️ GitHub Profile / Repository Keywords

`aether-director` · `cloud-dynasty` · `sms-cinema` · `ussd-gateway` · `feature-phone-ai` · `nokia-110` · `ffmpeg` · `nodejs` · `typescript` · `sqlite` · `sharp` · `generative-video` · `storyboard-engine` · `termux` · `open-protocol` · `offline-first` · `ai-automation` · `cinematic-pipeline` · `2g-compression` · `digital-sovereignty`
