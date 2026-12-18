# 🧑‍🔬 Frequently Asked Questions (FAQ) — Cloud Dynasty · Aether Director

---

## General Questions

### What is Cloud Dynasty · Aether Director?
Cloud Dynasty · Aether Director is an SMS/USSD-first AI Cinematic Automation Platform that transforms short text scripts—sent from a ₹1,500 feature phone (Nokia 110 class) or from the web studio—into structured storyboards, procedural anamorphic frames, ambient soundtracks with SFX, synchronized `.srt` subtitles, HD/4K MP4 videos, and ultra-compressed 2G previews.

### Why was this project created?
Billions of people around the world still rely on basic feature phones and constrained 2G networks. Existing SMS AI tools are mostly limited to plain text replies. Aether Director was created to prove that cinematic video creation can be **SMS-first**, accessible, modular, and offline-capable through an open orchestration protocol.

### Who can use this project?
- **Independent developers & learners** exploring SMS/USSD orchestration, FFmpeg automation, and modular TypeScript architecture.
- **Creators & filmmakers** prototyping quick storyboards, animatics, and vertical/landscape renders without paid cloud lock-in.
- **Researchers & open-source contributors** building low-bandwidth creative tools or connecting Android Termux gateways.

---

## Installation Questions

### How do I install this project?
1. Clone the repository: `git clone https://github.com/Vedrathod21/aether-sms-cinema.git`
2. Enter the directory: `cd aether-sms-cinema`
3. Install dependencies: `npm install`
4. Optional: copy `.env.example` to `.env` to customize ports, storage limits, or signing secrets.
5. Start the server: `npm run dev` (or run `npm run build && npm start` for production).

You can also run it via Docker using the included `Dockerfile`.

### What are the requirements?
- **Node.js 22+** (required for built-in `node:sqlite`)
- **FFmpeg & FFprobe** installed on your system `PATH`
- **No paid API keys required** for the core local workflow
- Optional: an Android phone with **Termux + Termux:API** if you want to bridge real incoming SMS messages

---

## Technical Questions

### Which technologies are used?
- **Backend & Core**: Node.js 22, TypeScript, Express, built-in `node:sqlite` (WAL mode)
- **Imaging & Rendering**: `sharp` (procedural SVG-to-JPEG frames, intro/outro slate cards, watermark overlays), `ffmpeg` and `ffprobe`
- **Frontend**: HTML5, CSS3 (Cloud Dynasty Celestial Sovereignty design system), and zero-build vanilla JavaScript
- **Security & Testing**: HMAC-SHA256 expiring signed download URLs, phone masking, duplicate SMS suppression, sliding-window rate limiting, and `node:test` (17 automated tests)

### Can I modify the source code?
Yes. The codebase is organized cleanly into modular folders (`src/config`, `src/security`, `src/storage`, `src/db`, `src/providers`, `src/queue`, and `public/`), making it straightforward to customize visual styles, presets, Story Director rules, or studio UI.

### Does it support APIs?
Yes. It exposes a full REST API including:
- SMS & USSD webhooks (`POST /`, `POST /api/sms`, `POST /api/ussd`)
- Project & Story Director routes (`GET/POST /api/projects`, `POST /api/scenes/preview`, `POST /api/projects/:id/generate`)
- Async queue & scene variation routes (`GET /api/jobs`, `POST /api/jobs/:id/cancel`, `POST /api/jobs/:id/scenes/:idx/variations`)
- Render presets, media streaming, subtitles, and expiring HMAC signed downloads (`GET /api/render-presets`, `GET /api/jobs/:id/subtitles`, `GET /api/videos/:id/signed-url`)

It also includes **opt-in external HTTP adapters** for diffusion images, video generation, TTS voice synthesis, and outbound SMS webhooks (`json` or `twilio`), configured strictly via server-side environment variables. See [docs/API.md](docs/API.md).

---

## Contribution Questions

### How can I contribute?
1. Fork the repository and create a feature branch.
2. Make clean, tested changes following existing TypeScript conventions.
3. Run `npm test` and `npm run lint` to verify nothing breaks.
4. Open a Pull Request describing your changes clearly.

Read the full guide in [CONTRIBUTING.md](CONTRIBUTING.md).

### How can I report bugs?
Open a GitHub Issue using the structured template at [.github/ISSUE_TEMPLATE/bug_report.md](.github/ISSUE_TEMPLATE/bug_report.md), including reproduction steps, environment details, and any relevant logs (never share private phone numbers or API secrets).

---

## Support

- **Documentation**: Check [README.md](README.md), [docs/AUDIT.md](docs/AUDIT.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/API.md](docs/API.md), and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- **Author & Contact**: Connect with **Rathod Ved Manishkumar** via the links in [AUTHOR/ABOUT.md](AUTHOR/ABOUT.md).
- **Community**: Star the repository or share feedback and ideas through GitHub Issues.
