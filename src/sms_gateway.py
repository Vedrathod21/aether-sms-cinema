#!/usr/bin/env python3
"""
Cloud Dynasty · Aether Director
SMS Gateway Simulator + Termux helper

In production on Android:
  - Use Termux:API or a lightweight SMS receiver (e.g. via intent / content observer)
  - Or run a local HTTP endpoint that a companion SMS-forwarding app posts to
  - Kannel / Gammu can also feed this process

This PoC provides:
  1. File-drop inbox (drop .sms files into inbox/)
  2. CLI interactive mode
  3. Simple HTTP receive endpoint (stdlib only)
"""

from __future__ import annotations
import argparse
import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parent))
from aether_director import AetherDirector, BRAND, VERSION


INBOX = Path(os.environ.get("AETHER_INBOX", "inbox"))
OUTBOX = Path(os.environ.get("AETHER_OUTBOX", "outbox"))
OUTPUT = Path(os.environ.get("AETHER_OUTPUT", "output"))


def process_incoming(from_number: str, body: str, director: AetherDirector) -> str:
    """Process one SMS body and return reply text."""
    body = body.strip()
    if not body:
        return "AETHER: Empty script. Send your scene text."

    # Simple commands
    lower = body.lower()
    if lower in ("help", "?", "info"):
        return (
            f"{BRAND} v{VERSION}\n"
            "Send a short script (max ~400 chars recommended).\n"
            "Example: A hero walks into rain. Neon signs flicker. Cut to black."
        )
    if lower.startswith("status "):
        job_id = body.split(None, 1)[1].strip()
        meta_path = OUTPUT / job_id / "meta.json"
        if meta_path.exists():
            meta = json.loads(meta_path.read_text())
            return meta.get("sms_reply", f"Job {job_id} found.")
        return f"AETHER: Job {job_id} not found."

    # Treat as script
    result = director.process_script(body, max_scenes=4)
    reply = result["sms_reply"]

    # Log to outbox
    OUTBOX.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d_%H%M%S")
    log = {
        "from": from_number,
        "received": body[:500],
        "reply": reply,
        "job_id": result["job_id"],
        "ts": stamp,
    }
    (OUTBOX / f"{stamp}_{result['job_id']}.json").write_text(
        json.dumps(log, indent=2), encoding="utf-8"
    )
    return reply


class SMSHandler(BaseHTTPRequestHandler):
    director = AetherDirector(output_root=OUTPUT)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length).decode("utf-8", errors="replace")
        # Support form or JSON
        from_number = "unknown"
        body = raw
        if self.headers.get("Content-Type", "").startswith("application/json"):
            try:
                data = json.loads(raw)
                from_number = str(data.get("from", data.get("sender", "unknown")))
                body = str(data.get("body", data.get("text", data.get("message", ""))))
            except Exception:
                pass
        else:
            qs = parse_qs(raw)
            from_number = qs.get("from", ["unknown"])[0]
            body = qs.get("body", qs.get("text", [raw]))[0]

        reply = process_incoming(from_number, body, self.director)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"reply": reply}).encode("utf-8"))

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"status":"ok","service":"aether-sms"}')
            return
        self.send_response(404)
        self.end_headers()

    def log_message(self, format, *args):
        print(f"[SMS-GW] {args[0]}")


def watch_inbox(director: AetherDirector, poll_sec: float = 2.0):
    """Poll inbox/ for *.sms or *.txt files."""
    INBOX.mkdir(parents=True, exist_ok=True)
    print(f"Watching inbox: {INBOX.resolve()}")
    seen = set()
    while True:
        for path in sorted(INBOX.glob("*")):
            if path.suffix.lower() not in {".sms", ".txt"}:
                continue
            if path.name in seen:
                continue
            seen.add(path.name)
            try:
                content = path.read_text(encoding="utf-8")
                # Optional first line: FROM:+91...
                lines = content.splitlines()
                from_number = "file"
                body = content
                if lines and lines[0].upper().startswith("FROM:"):
                    from_number = lines[0].split(":", 1)[1].strip()
                    body = "\n".join(lines[1:])
                reply = process_incoming(from_number, body, director)
                print(f"Processed {path.name} →\n{reply}\n")
                # Move to processed
                done = INBOX / "processed"
                done.mkdir(exist_ok=True)
                path.rename(done / path.name)
            except Exception as e:
                print(f"Error on {path}: {e}")
        time.sleep(poll_sec)


def main():
    parser = argparse.ArgumentParser(description=f"{BRAND} SMS Gateway")
    parser.add_argument("--mode", choices=["http", "watch", "once"], default="once")
    parser.add_argument("--port", type=int, default=8088)
    parser.add_argument("--from", dest="from_number", default="+0000")
    parser.add_argument("--body", type=str, default=None)
    parser.add_argument("--file", type=str, default=None)
    args = parser.parse_args()

    director = AetherDirector(output_root=OUTPUT)

    if args.mode == "http":
        server = HTTPServer(("0.0.0.0", args.port), SMSHandler)
        print(f"{BRAND} SMS HTTP gateway on :{args.port}")
        server.serve_forever()
    elif args.mode == "watch":
        watch_inbox(director)
    else:
        if args.file:
            body = Path(args.file).read_text(encoding="utf-8")
        elif args.body:
            body = args.body
        else:
            body = (
                "A child looks up at monsoon clouds. "
                "A silver phone lights up with stars. "
                "The first frame of a new dynasty is born."
            )
        reply = process_incoming(args.from_number, body, director)
        print(reply)


if __name__ == "__main__":
    main()
