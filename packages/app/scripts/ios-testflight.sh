#!/usr/bin/env bash
# Archive the iOS shell (Release, signed) and upload it to App Store Connect → TestFlight.
#
#   packages/app/scripts/ios-testflight.sh archive   # signed archive only
#   packages/app/scripts/ios-testflight.sh upload    # archive + upload (build no. from tools/apple-build-number.sh)
#
# Paid team D3P82V7B55 (same as the Garmin watch apps; override with TEAM_ID). Auth is the
# Apple Account signed in to Xcode, or ASC_KEY_PATH + ASC_KEY_ID + ASC_ISSUER_ID.
# The App Store Connect record for dev.waterplane.app must exist before the first upload;
# Apple's API cannot create it.
#
# No WP_OTA here: the store build carries no over-the-air updates (guideline 2.5.2); ios-adhoc.sh
# builds the owner's own copy with them.
#
# Like ios-sim.sh, the web bundle goes to ios/App/build/web, NEVER packages/web/dist (live OTA).
set -euo pipefail
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
app_dir="$(cd "$(dirname "$0")/.." && pwd)"
root="$(cd "$app_dir/../.." && pwd)"
build_dir="$app_dir/ios/App/build"
web_out="$build_dir/web"
archive="$build_dir/App.xcarchive"
export_dir="$build_dir/testflight-export"
log="$build_dir/testflight.log"
team="${TEAM_ID:-D3P82V7B55}"
cmd="${1:-upload}"
build_no="$("$root/tools/apple-build-number.sh")"
sha="$(git -C "$root" rev-parse --short HEAD)"
mkdir -p "$build_dir"
say() { printf '[ios-testflight] %s\n' "$*"; }

auth=()
[ -n "${ASC_KEY_PATH:-}" ] && auth=(-authenticationKeyPath "$ASC_KEY_PATH"
  -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")

say "team=$team build=$build_no commit=$sha"
(cd "$root" && npm run --silent build:shared)
(cd "$root/packages/web" && npx vite build --outDir "$web_out" --emptyOutDir --logLevel warn)
[ -f "$web_out/index.html" ] || { say "web build produced no index.html"; exit 1; }
(cd "$app_dir" && WATERPLANE_APP_WEBDIR="$web_out" npx cap sync ios)

rm -rf "$archive"
say "archiving (log: $log)"
set +e
xcodebuild archive -project "$app_dir/ios/App/App.xcodeproj" -scheme App -configuration Release \
  -destination "generic/platform=iOS" -archivePath "$archive" -derivedDataPath "$build_dir/dd-release" -clonedSourcePackagesDirPath "$build_dir/dd/SourcePackages" -packageAuthorizationProvider netrc \
  -allowProvisioningUpdates ${auth[@]+"${auth[@]}"} \
  CODE_SIGN_STYLE=Automatic DEVELOPMENT_TEAM="$team" CURRENT_PROJECT_VERSION="$build_no" > "$log" 2>&1
rc=$?; set -e
grep -E "error:|\*\* ARCHIVE|rovisioning" "$log" | tail -20
[ $rc -eq 0 ] || { say "archive failed (rc=$rc), log: $log"; exit $rc; }
[ "$cmd" = archive ] && exit 0

opts="$build_dir/ExportOptions.plist"
cat > "$opts" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>$team</string>
  <key>signingStyle</key><string>automatic</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
  <key>uploadSymbols</key><true/>
</dict></plist>
PLIST
rm -rf "$export_dir"
say "uploading"
set +e
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$opts" -exportPath "$export_dir" \
  -allowProvisioningUpdates ${auth[@]+"${auth[@]}"} >> "$log" 2>&1
rc=$?; set -e
grep -E "error:|Upload|EXPORT|uploaded|No suitable application records" "$log" | tail -20
[ $rc -eq 0 ] || { say "upload failed (rc=$rc), log: $log"; exit $rc; }
say "uploaded build $build_no ($sha). App Store Connect processes it (~10-30 min), then TestFlight."
