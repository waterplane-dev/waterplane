#!/usr/bin/env bash
# Archive the iOS shell (Release, signed) and export an ad hoc .ipa for registered devices.
# Own build: compiled with WP_OTA, so it keeps over-the-air updates (an App Store archive from
# ios-testflight.sh has none). Nothing is uploaded: the .ipa lands in ios/App/build/adhoc-export/ for the owner to install.
#
#   packages/app/scripts/ios-adhoc.sh
#
# Same archive as ios-testflight.sh (team D3P82V7B55, override with TEAM_ID; auth is the Apple
# Account signed in to Xcode, or ASC_KEY_PATH + ASC_KEY_ID + ASC_ISSUER_ID), exported with
# method release-testing (Xcode's name for ad hoc). The device must be in the provisioning
# profile; -allowProvisioningUpdates lets Xcode add it.
# The build number is UTC yymmddHHMM from tools/apple-build-number.sh, like every other build.
#
# Like ios-sim.sh, the web bundle goes to ios/App/build/web, NEVER packages/web/dist (live OTA).
set -euo pipefail
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
app_dir="$(cd "$(dirname "$0")/.." && pwd)"
root="$(cd "$app_dir/../.." && pwd)"
build_dir="$app_dir/ios/App/build"
web_out="$build_dir/web"
archive="$build_dir/App-adhoc.xcarchive"
export_dir="$build_dir/adhoc-export"
log="$build_dir/adhoc.log"
team="${TEAM_ID:-D3P82V7B55}"
build_no="$("$root/tools/apple-build-number.sh")"
sha="$(git -C "$root" rev-parse --short HEAD)"
mkdir -p "$build_dir"
say() { printf '[ios-adhoc] %s\n' "$*"; }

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
  CODE_SIGN_STYLE=Automatic DEVELOPMENT_TEAM="$team" CURRENT_PROJECT_VERSION="$build_no" \
  SWIFT_ACTIVE_COMPILATION_CONDITIONS='$(inherited) WP_OTA' > "$log" 2>&1
rc=$?; set -e
grep -E "error:|\*\* ARCHIVE|rovisioning" "$log" | tail -20
[ $rc -eq 0 ] || { say "archive failed (rc=$rc), log: $log"; exit $rc; }

opts="$build_dir/ExportOptionsAdhoc.plist"
cat > "$opts" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>release-testing</string>
  <key>destination</key><string>export</string>
  <key>teamID</key><string>$team</string>
  <key>signingStyle</key><string>automatic</string>
  <key>thinning</key><string>&lt;none&gt;</string>
</dict></plist>
PLIST
rm -rf "$export_dir"
say "exporting ad hoc"
set +e
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$opts" -exportPath "$export_dir" \
  -allowProvisioningUpdates ${auth[@]+"${auth[@]}"} >> "$log" 2>&1
rc=$?; set -e
grep -E "error:|EXPORT" "$log" | tail -20
[ $rc -eq 0 ] || { say "export failed (rc=$rc), log: $log"; exit $rc; }
say "exported build $build_no ($sha): $(ls "$export_dir"/*.ipa 2>/dev/null | head -1)"
