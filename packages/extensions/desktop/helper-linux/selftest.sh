#!/bin/bash
# Selftest for the Linux wp-desktop: build into a temp dir, probe, then serve the SYNTHETIC source (never the
# screen) with dry input as stills, as video, and as video on a desktop without an encoder. Presses no key,
# reads no pixel of the screen. Needs what the helper needs (a desktop with python3-gi and GStreamer).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
./build.sh "$TMP/wp-desktop"
echo "== probe"; PROBE="$("$TMP/wp-desktop" probe)"; echo "$PROBE"
echo "== layouts"
/usr/bin/python3 -I - "$PWD/src" <<'EOF'
import sys

sys.path.insert(0, sys.argv[1])
sys.dont_write_bytecode = True
from keys import read

ascii = set(map(chr, range(0x20, 0x7F)))
bad = ["%s lacks %s" % (name, "".join(sorted(gone))) for name in ("us", "gb", "de", "fr", "es", "it", "pt", "ch", "br", "se", "pl", "cz")
       for gone in [ascii - set(read(name).typeable)] if gone]
if read("gb").chars["<"][0] != 3:  # on AltGr+Shift+Z before it is on Shift+comma, and the desktop presses the first
    bad.append("a symbol on two keys is not taken from the first")
if len(read("de").strokes("^")) != 2 or read("de").strokes("\u6f22") is not None:
    bad.append("a dead key standing alone, or a character the layout does not have")
if bad:
    sys.exit("FAIL " + "; ".join(bad))
print("ok")
EOF
# The same plugins without any H.264 encoder, for the last run.
mkdir "$TMP/plugins"
for d in /usr/lib/*/gstreamer-1.0 /usr/lib64/gstreamer-1.0; do
  for f in "$d"/libgst*.so; do case "$f" in *x264*|*openh264*|*libgstva.so|*'*'*) ;; *) ln -s "$f" "$TMP/plugins/";; esac; done
done
cat > "$TMP/check.py" <<'EOF'
import json, os, re, struct, subprocess, sys, time

helper, codec, env = sys.argv[1], sys.argv[2], dict(os.environ)
bare = codec == "none"
if bare:
    env.update(GST_PLUGIN_SYSTEM_PATH_1_0=sys.argv[3], GST_REGISTRY=sys.argv[3] + "/registry")
view = {"t": "config", "codec": "jpeg" if codec == "jpeg" else "h264", "maxWidth": 1280, "fps": 15, "bitrateKbps": 800, "source": {"kind": "synthetic"}}
out, err = open(helper + ".out", "wb"), open(helper + ".err", "w")
child = subprocess.Popen([helper, "serve", "--source", "synthetic", "--dry-input"], stdin=subprocess.PIPE, stdout=out, stderr=err, env=env)


def tell(*messages):
    for m in messages:
        child.stdin.write(json.dumps(m).encode() + b"\n")
    child.stdin.flush()


tell(view)
time.sleep(2.5)
tell({**view, "crop": {"x": 0.5, "y": 0.5, "w": 0.5, "h": 0.5}}, {"t": "bitrate", "kbps": 300},
     {"t": "input", "ev": {"k": "click", "x": 0.5, "y": 0.5, "n": 2}}, {"t": "input", "ev": {"k": "text", "s": "hi"}},
     {"t": "input", "ev": {"k": "key", "key": "s", "mods": ["cmd"]}}, {"t": "input", "ev": {"k": "click", "x": 3, "y": 0}}, {"t": "nope"})
time.sleep(2.5)
child.stdin.close()
bad = [] if child.wait(2) == 0 else ["exit %s" % child.returncode]
data, at, frames, keys, last, status, fresh = open(helper + ".out", "rb").read(), 0, 0, 0, 0, {}, None
while at + 14 <= len(data):
    size, kind, key, pts = struct.unpack_from("<IBBQ", data, at)
    body = data[at + 14:at + 4 + size]
    if pts <= last:
        bad.append("time went back")
    last = pts
    if kind == 4:
        o = json.loads(body)
        if o["t"] == "status":
            fresh = o.get("regionSeq") != status.get("regionSeq")
            status = o
    else:
        frames, keys = frames + 1, keys + (key & 1)
        if fresh and not key & 1:
            bad.append("a region that does not start with a key")
        fresh = False
        if kind == 1 and key & 1 and not re.match(rb"\x00\x00\x00\x01[\x67\x27].*\x00\x00\x01[\x68\x28]", body, re.S):
            bad.append("a key without SPS and PPS")
        if kind != (1 if codec == "h264" else 2):
            bad.append("kind %d" % kind)
    at += 4 + size
log = open(helper + ".err").read()
for want in ("activity: held", "dry-input: leftMouseDown x=1280.0 y=800.0 flags=0x0 button=l clicks=2", 'text="hi" units=2',
             "flags=0x100000 key=0x73", "input ignored: click", "ignored: unknown command nope", "stdin closed, exiting", "activity: released"):
    if want not in log:
        bad.append("the log lacks: " + want)
if status.get("regionSeq") != 2 or status.get("codec") != ("h264" if codec == "h264" else "jpeg") or bool(status.get("reason")) != bare:
    bad.append("status")
print("%d frames, %d keys, %d kbit, %sx%s %s %s" % (frames, keys, len(data) / 125, status.get("width"), status.get("height"), status.get("codec"), status.get("reason", "")))
if frames < (3 if bare else 40) or bad:
    sys.exit("FAIL " + "; ".join(dict.fromkeys(bad)) + "\n" + log)
print("ok")
EOF
for codec in jpeg h264 none; do
  if [ "$codec" = h264 ] && [[ "$PROBE" == *noVideo* ]]; then echo "== serve synthetic h264: skipped, no encoder here"; continue; fi
  echo "== serve synthetic $codec"
  /usr/bin/python3 -I "$TMP/check.py" "$TMP/wp-desktop" "$codec" "$TMP/plugins"
done
echo "== zooming leaves no file open"
/usr/bin/python3 -I - "$TMP/wp-desktop" <<'EOF'
import json, os, subprocess, sys, time

child = subprocess.Popen([sys.argv[1], "serve", "--source", "synthetic", "--dry-input"], stdin=subprocess.PIPE,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def files_after(widths):
    for w in widths:
        child.stdin.write(json.dumps({"t": "config", "codec": "jpeg", "maxWidth": w, "fps": 15, "source": {"kind": "synthetic"}}).encode() + b"\n")
        child.stdin.flush()
        time.sleep(0.1)
    time.sleep(0.4)
    return len(os.listdir("/proc/%d/fd" % child.pid))


first = files_after([640, 800, 960])
more = files_after([640, 800] * 15) - first
child.stdin.close()
if child.wait(2) or more > 4:
    sys.exit("FAIL 30 changes of the size left %d files open" % more)
print("ok")
EOF
