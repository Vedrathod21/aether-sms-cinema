# AETHER v1.0 Deployment Guide

## Prerequisites
- **Node.js 22+** (uses built-in `node:sqlite`)
- **FFmpeg & FFprobe** on `PATH`

## Local / Development
```bash
npm install
npm test
npm run build
npm run dev
```
The server listens on `http://0.0.0.0:3000`.

## Production (Node.js)
```bash
cp .env.example .env
# Set a strong AETHER_SIGNING_SECRET (and optional AETHER_API_KEY)
npm run build
npm start
```

## Docker
```bash
docker build -t aether-director:1.0 .
docker run -d \
  -p 3000:3000 \
  -e AETHER_SIGNING_SECRET="replace-with-strong-random-secret" \
  -v $(pwd)/data:/app/data \
  -v $(pwd)/output:/app/output \
  -v $(pwd)/outbox:/app/outbox \
  aether-director:1.0
```
The container runs as the non-root `node` user and exposes a `/health` check.

## Optional External Providers
All external providers remain **inactive** until configured on the server:
- Images: `AETHER_IMAGE_PROVIDER_URL`, `AETHER_IMAGE_PROVIDER_KEY`
- Video: `AETHER_VIDEO_PROVIDER_URL`, `AETHER_VIDEO_PROVIDER_KEY`
- TTS Audio: `AETHER_TTS_PROVIDER_URL`, `AETHER_TTS_PROVIDER_KEY`
- Outbound SMS: `AETHER_SMS_OUTBOUND_URL`, `AETHER_SMS_OUTBOUND_KEY`, `AETHER_SMS_FORMAT` (`json` or `twilio`)

Never expose provider credentials in client code or browser forms.

## Vercel Serverless
See [VERCEL.md](VERCEL.md) for Vercel zero-config Express setup (`server.ts` + `vercel.json`), writable `/tmp` handling, and important serverless limitations (no built-in `ffmpeg`, ephemeral `/tmp`).
