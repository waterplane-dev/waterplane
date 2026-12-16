#!/usr/bin/env bash
# Drive the demo flow on a real iPhone (AppUITests/DemoFlowUITests), for an App Review screen
# recording (Guideline 2.1: the recording starts by launching the app). Start the phone's own
# screen recording first; the test launches the app, taps "Try the demo" and walks it, ~60–90 s.
# For the film itself prefer ios-demo-film.sh: no UI test, so no XCTest passcode on the phone.
#
#   packages/app/scripts/ios-demo-flow.sh <udid>     # or IOS_UDID=<udid> …
#   IOS_DEMO_SELF_RECORD=1 …                        # the test starts/stops the phone's recording itself
#   IOS_DEMO_SKIP_WEB=1 …                            # reuse the last web bundle + cap sync
#
# Find the UDID with `xcrun devicectl list devices` (or `xcrun xctrace list devices`).
# Signing: automatic, team D3P82V7B55 (override with TEAM_ID), with the Apple Account signed in
# to Xcode; the phone needs Developer Mode on and must trust this Mac.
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
say() { printf '[ios-demo-flow] %s\n' "$*"; }
[ -n "$udid" ] || { say "usage: $0 <device udid>   (or IOS_UDID=…)"; exit 2; }
mkdir -p "$build_dir"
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

say "running DemoFlowUITests on $udid (team $team)"
# The test taps the app's home-screen icon, found by its display name (read here, never spelled twice).
TEST_RUNNER_DEMO_SELF_RECORD="${IOS_DEMO_SELF_RECORD:-0}" \
TEST_RUNNER_DEMO_ICON_NAME="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleDisplayName' "$app_dir/ios/App/App/Info.plist")" \
xcodebuild test -project "$app_dir/ios/App/App.xcodeproj" -scheme App -configuration Debug \
  -destination "id=$udid" -derivedDataPath "$build_dir/dd-uitest" \
  -only-testing:AppUITests/DemoFlowUITests -allowProvisioningUpdates \
  CODE_SIGN_STYLE=Automatic DEVELOPMENT_TEAM="$team" CURRENT_PROJECT_VERSION="$build_no"
