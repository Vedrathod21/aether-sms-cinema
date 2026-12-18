#!/data/data/com.termux/files/usr/bin/bash
# Cloud Dynasty · Aether Director — Termux bootstrap
set -e
echo "=== Cloud Dynasty Aether Director · Termux Setup ==="
pkg update -y
pkg install -y python ffmpeg git
pip install --upgrade pip
pip install Pillow pytest
echo "Setup complete. Run:"
echo "  PYTHONPATH=src python src/aether_director.py --help"
echo "  PYTHONPATH=src python src/sms_gateway.py --mode watch"
