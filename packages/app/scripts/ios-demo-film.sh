#!/usr/bin/env bash
# Film the App Review demo on a real iPhone with nobody at the phone: no UI test runs, so iOS never
# asks for the XCTest passcode. Builds the Debug app, installs it over USB, records the screen from
# the Mac (`appledev record-iphone`), and launches the app with WP_AUTOPLAY=1, which makes the page
# walk the built-in demo by itself (ShellViewController.swift, DemoAutoplay; Xcode builds only).
#
#   packages/app/scripts/ios-demo-film.sh <udid> [out.mp4]     # or IOS_UDID=<udid> …
#   IOS_DEMO_SKIP_WEB=1 …        reuse the last web bundle + cap sync
#   IOS_FILM_SECONDS=85 …        recording length (the walk ends about 65 s after the launch)
#
# The phone must be unlocked (Auto-Lock off helps) and trust this Mac. Output defaults to
# .claude/outbox/app-review/waterplane-review-<date>.mp4. The app's pairing is left alone: the
# demo runs by URL in its own storage corner.
#
# Like ios-sim.sh, the web bundle goes to ios/App/build/web, NEVER packages/web/dist (live OTA).
set -euo pipefail
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
app_dir="$(cd "$(dirname "$0")/.." && pwd)"
root="$(cd "$app_dir/../.." && pwd)"
build_dir="$app_dir/ios/App/build"
web_out="$build_dir/web"
team="${TEAM_ID:-D3P82V7B55}"
udid="${1:-${IOS_UDID:-}}"
out="${2:-$root/.claude/outbox/app-review/waterplane-review-$(date +%Y-%m-%d).mp4}"
secs="${IOS_FILM_SECONDS:-85}"
bundle="dev.waterplane.app"
say() { printf '[ios-demo-film] %s\n' "$*"; }
[ -n "$udid" ] || { say "usage: $0 <device udid> [out.mp4]   (or IOS_UDID=…)"; exit 2; }
command -v appledev >/dev/null || { say "appledev not on PATH (~/.local/bin/appledev records the iPhone)"; exit 1; }
mkdir -p "$build_dir" "$(dirname "$out")"
build_no="$("$root/tools/apple-build-number.sh")"
say "build number $build_no"

if [ "${IOS_DEMO_SKIP_WEB:-0}" != 1 ]; then
  say "building @waterplane/shared"
  (cd "$root" && npm run --silent build:shared)
  say "building packages/web → $web_out"
  (cd "$root/packages/web" && npx vite build --outDir "$web_out" --emptyOutDir --logLevel warn)
  [ -f "$web_out/index.html" ] || { say "web build produced no index.html"; exit 1; }
  (cd "$app_dir" && WATERPLANE_APP_WEBDIR="$web_out" npx cap sync ios)
fi

say "building the Debug app"
xcodebuild build -project "$app_dir/ios/App/App.xcodeproj" -scheme App -configuration Debug \
  -destination "id=$udid" -derivedDataPath "$build_dir/dd-film" -allowProvisioningUpdates \
  CODE_SIGN_STYLE=Automatic DEVELOPMENT_TEAM="$team" CURRENT_PROJECT_VERSION="$build_no" -quiet
app="$build_dir/dd-film/Build/Products/Debug-iphoneos/App.app"
[ -d "$app" ] || { say "no $app after the build"; exit 1; }

say "installing on $udid"
xcrun devicectl device install app --device "$udid" "$app" >/dev/null

# Start from the home screen: end a running copy first (no error when none runs). Matched by
# waterplane's install folder: the Garmin iPhone shells are App.app too.
tmp="$(mktemp -d)"
xcrun devicectl device info apps --device "$udid" --bundle-id "$bundle" --json-output "$tmp/apps.json" >/dev/null 2>&1 || true
dir="$(python3 -c "import json,sys;a=json.load(open(sys.argv[1]))['result']['apps'];print(a[0]['url'].replace('file://','').rstrip('/') if a else '')" "$tmp/apps.json" 2>/dev/null || true)"
pid=""
[ -n "$dir" ] && pid="$(xcrun devicectl device info processes --device "$udid" 2>/dev/null | awk -v d="$dir/App" '$2 == d {print $1; exit}')"
[ -n "$pid" ] && xcrun devicectl device process terminate --device "$udid" --pid "$pid" >/dev/null 2>&1 || true
sleep 2

say "recording ${secs}s"
touch "$tmp/mark"
(cd "$tmp" && appledev record-iphone "$secs" > rec.out 2>&1) &
rec=$!
# appledev sometimes needs 10 s and more to connect (12-13: a film lost its first 12 s), and App
# Review wants the film to start before the app does: wait until its .mov grows, then show a few
# seconds of home screen.
caches="$HOME/Library/Caches/appledev"
for _ in $(seq 1 60); do
  f="$(find "$caches" -maxdepth 1 -name 'rec-*.mov' -newer "$tmp/mark" 2>/dev/null | head -1)"
  [ -n "$f" ] && [ "$(stat -f %z "$f")" -gt 200000 ] && break
  sleep 1
done
[ -n "${f:-}" ] || say "the recording file never appeared; launching anyway"
sleep 4
say "launching with autoplay"
DEVICECTL_CHILD_WP_AUTOPLAY=1 xcrun devicectl device process launch --device "$udid" "$bundle" >/dev/null
wait "$rec"
mov="$(tail -1 "$tmp/rec.out")"
[ -f "$mov" ] || { say "the recorder left no file: $(cat "$tmp/rec.out")"; exit 1; }
ffmpeg -v error -y -i "$mov" -c:v libx264 -crf 26 -preset medium -pix_fmt yuv420p -movflags +faststart -an "$out"
say "film: $out ($(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out" | cut -d. -f1) s)"
