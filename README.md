# Cloud Dynasty · Aether Director

**Cinematic AI on a ₹1,500 Feature Phone (SMS/USSD Director)**

> Beyond Boundaries. Beyond Time.  
> Cinema from the edge of the network.

**Version:** 0.1.0-PoC  
**Brand:** Cloud Dynasty  
**Status:** Verified Proof-of-Concept (tests + demo video generated)

---

## What It Does

1. User sends a short script via **SMS** (or USSD) from any feature phone (Nokia 110 class).
2. An idle **Android phone** running Termux acts as SMS gateway + compute node.
3. Script is decomposed into cinematic scenes.
4. Branded frames are generated (PoC uses deterministic Cloud Dynasty styled stills; production swaps in diffusion / video models).
5. Frames are concatenated into an MP4 with **ffmpeg**.
6. A short reply SMS returns a download token / link.

This PoC proves the full orchestration path offline, without cloud GPU dependency for the core loop.

---

## Quick Start (Desktop / CI)

```bash
cd aether-sms-cinema
python3 -m venv .venv && source .venv/bin/activate   # optional
pip install -r requirements.txt

# Run tests (must pass)
PYTHONPATH=src python3 -m pytest tests/ -v

# Generate a demo film
PYTHONPATH=src python3 src/aether_director.py \
  --script "Scene 1: Rain on neon streets. Scene 2: A phone lights up with stars." \
  --job-id demo --output output
```

Video appears under `output/<job_id>/aether_<job_id>.mp4`.

---

## SMS Gateway Modes

```bash
# One-shot (CLI)
PYTHONPATH=src python3 src/sms_gateway.py --mode once --body "Your script here"

# File-drop inbox (drop .sms / .txt into inbox/)
PYTHONPATH=src python3 src/sms_gateway.py --mode watch

# Lightweight HTTP receiver (for SMS-forwarding apps)
PYTHONPATH=src python3 src/sms_gateway.py --mode http --port 8088
# POST JSON: {"from":"+91...", "body":"script text"}
```

---

## Termux on Android (Gateway Phone)

1. Install Termux + Termux:API (optional for real SMS).
2. `pkg install python ffmpeg`
3. `pip install Pillow`
4. Copy this project to device storage / Termux home.
5. Run the watch or HTTP mode.
6. Forward incoming SMS to the process (via Tasker, Termux:API, or a simple content-observer script).

Production path can replace the frame generator with calls to a local or remote diffusion endpoint while keeping the same SMS → scene → video → reply contract.

---

## Project Layout

```
aether-sms-cinema/
├── src/
│   ├── scene_engine.py      # Script → scenes
│   ├── frame_generator.py   # Branded cinematic frames (Cloud Dynasty palette)
│   ├── video_builder.py     # ffmpeg concatenation
│   ├── aether_director.py   # Orchestrator CLI
│   └── sms_gateway.py       # Inbox / HTTP / once modes
├── tests/
│   └── test_aether.py       # 6 passing tests
├── demo/                    # Generated demo artifacts
├── requirements.txt
└── README.md
```

---

## Design Tokens (Cloud Dynasty)

| Token            | Value     |
|------------------|-----------|
| Infinite Black   | `#030509` |
| Midnight Navy    | `#080F1D` |
| Cloud Silver     | `#D9E0E8` |
| Dynasty Gold     | `#C8A96B` |
| Cosmic Blue      | `#315D91` |
| Nebula Violet    | `#6550A0` |

---

## Limitations of this PoC

- Frame generation is deterministic / branded placeholder (not full diffusion).
- Real SMS reception requires device-side permissions / Termux:API or a companion forwarder.
- Video is short still-hold style; production can inject image-to-video or frame interpolation.
- No public internet hosting of the MP4 is included (local path + token only).

---

## License / Intent

Open proof-of-concept under Cloud Dynasty branding for research and educational use.  
Mission: make cinematic AI reachable from the cheapest phones on Earth via SMS-first protocols.

**CLOUD DYNASTY — BEYOND BOUNDARIES. BEYOND TIME.**
