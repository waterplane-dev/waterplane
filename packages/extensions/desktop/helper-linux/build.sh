#!/bin/bash
# Builds wp-desktop for Linux: ./build.sh OUT. Contract: ../helper/PROTOCOL.md ("Linux"). One executable
# file, a Python zip application made of src/*.py. Nothing is compiled and nothing is downloaded: it runs on
# what the desktop has (python3-gi, GStreamer, PipeWire). `--hash` prints the source hash, anywhere.
# Exit 3: python3 or the bindings are missing.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

sha() { if command -v sha256sum >/dev/null 2>&1; then sha256sum; else shasum -a 256; fi | cut -c1-16; }
SRC=(src/*.py)
HASH="$(cat build.sh "${SRC[@]}" | sha)"
if [ "${1:-}" = "--hash" ]; then echo "$HASH"; exit 0; fi

OUT="${1:?usage: build.sh OUT | build.sh --hash}"
PY=/usr/bin/python3
if ! "$PY" -I -c 'import gi, zipapp; gi.require_version("Gst", "1.0"); from gi.repository import Gst' 2>/dev/null; then
  echo "build.sh: python3-gi and GStreamer's bindings are needed: sudo apt install python3-gi gir1.2-gstreamer-1.0" >&2
  exit 3
fi
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/app" "$(dirname "$OUT")"
cp "${SRC[@]}" "$TMP/app/"
# -I: nothing from the environment, the user's own site-packages or the working directory is imported.
"$PY" -I -m zipapp "$TMP/app" -p "$PY -I" -o "$OUT.build.$$"
chmod 755 "$OUT.build.$$"
mv -f "$OUT.build.$$" "$OUT"
echo "$HASH" > "$OUT.srchash"
