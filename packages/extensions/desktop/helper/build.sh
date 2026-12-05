#!/bin/bash
# Build wp-desktop. Usage:
#   build.sh [OUT]     compile to OUT (default: $OUT, else $TMPDIR/wp-desktop/wp-desktop) and sign
#   build.sh --hash    print the source hash only (the host rebuilds only when it changes)
#
# A TCC grant is bound to the binary's designated requirement. An ad-hoc
# signature's requirement is its cdhash, so every ad-hoc rebuild means granting
# Screen Recording and Accessibility again. So the build signs with a local,
# self-signed code-signing certificate made once on this Mac and kept in a
# keychain of its own beside the binary ("<id> local code signing"): the requirement is then
# `identifier <id> and certificate leaf = H"<sha1>"`, the same for every
# rebuild, and the grants survive. The certificate is trusted by nothing and
# signs nothing else; its key never leaves the keychain. Codesign refuses an
# untrusted identity by name but takes it by SHA-1, which is how it is named.
# When anything here fails, the build falls back to
# ad-hoc and says so. OUT.signing records which: "cert <sha1>" or "adhoc" (the
# host reads it to say whether a rebuild kept the grants).
# WP_DESKTOP_ADHOC=1 skips the certificate (selftest, CI).
# Still rebuild only when --hash changes. The identifier is stable and the
# Info.plist is embedded so the System Settings row reads "wp-desktop", not a hash.
#
# The product's name is not spelled here: the host (helperbin.mts) reads it from
# the brand table and passes it in the environment, for --hash and for a build
# alike (the identifier is part of the hash):
#   WP_DESKTOP_ID    the code-signing identifier / CFBundleIdentifier (TCC keys the grant on it)
#   WP_DESKTOP_NAME  CFBundleDisplayName
# A hand build (selftest.sh) gets a neutral local identifier; the host then sees
# a different hash and builds its own.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SOURCES=(main.swift Protocol.swift Params.swift Server.swift Capture.swift Synthetic.swift H264.swift Jpeg.swift Input.swift Probe.swift Request.swift Responsibility.swift)

# The target follows the machine (Apple silicon: arm64, Intel: x86_64); WP_DESKTOP_ARCH overrides.
# Not `uname -m`: it reports the calling process, so an x64 node (Rosetta) on Apple silicon would
# build x86_64. hw.optional.arm64 is 1 on Apple silicon whatever runs us; uname -m only if sysctl fails.
if [ -z "${WP_DESKTOP_ARCH:-}" ]; then
  case "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" in
    1) WP_DESKTOP_ARCH=arm64 ;;
    0) WP_DESKTOP_ARCH=x86_64 ;;
    *) WP_DESKTOP_ARCH="$(uname -m)" ;;
  esac
fi
ARCH="$WP_DESKTOP_ARCH"
case "$ARCH" in arm64|aarch64) ARCH=arm64 ;; esac
ID="${WP_DESKTOP_ID:-local.wp-desktop}"
NAME="${WP_DESKTOP_NAME:-wp-desktop helper}"

srchash() {
  { (cd "$HERE" && cat "${SOURCES[@]}" Info.plist build.sh); printf '%s\n%s\n%s\n' "$ID" "$NAME" "$ARCH"; } | shasum -a 256 | cut -c1-16
}

if [ "${1:-}" = "--hash" ]; then
  srchash
  exit 0
fi

OUT="${1:-${OUT:-${TMPDIR:-/tmp}/wp-desktop/wp-desktop}}"
SWIFTC="${SWIFTC:-$(command -v swiftc || true)}"
SDK="$(xcrun --sdk macosx --show-sdk-path 2>/dev/null || true)"
if [ -z "$SWIFTC" ] || [ -z "$SDK" ]; then
  echo "build.sh: no swiftc or macOS SDK. Install the command line tools: xcode-select --install" >&2
  exit 3
fi
mkdir -p "$(dirname "$OUT")"
TMP_OUT="$OUT.build.$$"
PLIST="$OUT.plist.$$"
trap 'rm -f "$TMP_OUT" "$PLIST"' EXIT
sed -e "s|@WP_DESKTOP_ID@|$ID|" -e "s|@WP_DESKTOP_NAME@|$NAME|" "$HERE/Info.plist" > "$PLIST"
(cd "$HERE" && "$SWIFTC" -O -swift-version 5 -target "$ARCH-apple-macos14" -sdk "$SDK" \
  -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$PLIST" \
  "${SOURCES[@]}" -o "$TMP_OUT")
# The SHA-1 of this Mac's signing identity, made on first use; empty when there is none and none
# could be made. It lives in its own keychain beside the binary (KC, password in KC.pw, both 0600),
# never the login keychain: there, codesign's first use of the key raises a SecurityAgent dialog
# that an unattended build would wait on. This keychain the build unlocks itself and its key's
# partition list admits codesign, so nothing ever asks. /usr/bin/openssl (LibreSSL) because a
# Homebrew OpenSSL 3+ writes a PKCS#12 that `security import` cannot read.
KC="${WP_DESKTOP_KEYCHAIN:-$(dirname "$OUT")/wp-desktop-signing.keychain-db}"
find_sha() { security find-identity -p codesigning "$KC" 2>/dev/null | awk -v cn="\"$ID local code signing\"" 'index($0, cn) { print $2; exit }'; }
signing_sha1() {
  local cn="$ID local code signing" tmp pw sha
  if [ ! -f "$KC" ] || [ ! -s "$KC.pw" ]; then
    rm -f "$KC" "$KC.pw"
    tmp="$(mktemp -d)" || return 0
    pw="$(/usr/bin/openssl rand -hex 24)" || { rm -rf "$tmp"; return 0; }
    (umask 077; printf '%s' "$pw" > "$KC.pw")
    printf '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=%s\n[ext]\nbasicConstraints=critical,CA:false\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=critical,codeSigning\n' "$cn" > "$tmp/cfg"
    if security create-keychain -p "$pw" "$KC" >/dev/null 2>&1 \
      && security set-keychain-settings "$KC" >/dev/null 2>&1 \
      && /usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -keyout "$tmp/k.pem" -out "$tmp/c.pem" -days 36500 -config "$tmp/cfg" >/dev/null 2>&1 \
      && /usr/bin/openssl pkcs12 -export -inkey "$tmp/k.pem" -in "$tmp/c.pem" -out "$tmp/id.p12" -passout "pass:$pw" >/dev/null 2>&1 \
      && security import "$tmp/id.p12" -k "$KC" -P "$pw" -T /usr/bin/codesign >/dev/null 2>&1 \
      && security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pw" "$KC" >/dev/null 2>&1; then
      chmod 600 "$KC"
      echo "build.sh: made the code-signing certificate \"$cn\" in $KC" >&2
    else
      rm -f "$KC" "$KC.pw"
    fi
    rm -rf "$tmp"
  fi
  [ -f "$KC" ] || return 0
  security unlock-keychain -p "$(cat "$KC.pw")" "$KC" >/dev/null 2>&1 || return 0
  find_sha
}

# codesign finds an identity only in a keychain on the user's search list (--keychain alone is not
# enough), so KC is put on it for the one call and the list is put back as it was.
sign_with() {
  local sha="$1" was rc
  was="$(security list-keychains -d user | tr -d '"' | sed 's/^ *//')"
  if printf '%s\n' "$was" | grep -qxF "$KC"; then
    codesign -s "$sha" --keychain "$KC" --force --identifier "$ID" "$TMP_OUT"; return
  fi
  local list=(); while IFS= read -r l; do [ -n "$l" ] && list+=("$l"); done <<< "$was"
  security list-keychains -d user -s "${list[@]}" "$KC"
  rc=0; codesign -s "$sha" --keychain "$KC" --force --identifier "$ID" "$TMP_OUT" || rc=$?
  security list-keychains -d user -s "${list[@]}"
  return $rc
}

SIGNING=adhoc
SHA=""
[ "${WP_DESKTOP_ADHOC:-}" = 1 ] || SHA="$(signing_sha1 || true)"
if [ -n "$SHA" ] && sign_with "$SHA" 2>"$OUT.sign.$$"; then
  SIGNING="cert $SHA"
else
  [ -n "$SHA" ] && echo "build.sh: signing with $SHA failed ($(tail -1 "$OUT.sign.$$")); signing ad-hoc, so a rebuild forgets the grants" >&2
  [ -z "$SHA" ] && [ "${WP_DESKTOP_ADHOC:-}" != 1 ] && echo "build.sh: no code-signing certificate (see the lines above); signing ad-hoc, so a rebuild forgets the grants" >&2
  codesign -s - --force --identifier "$ID" "$TMP_OUT"
fi
rm -f "$OUT.sign.$$"
mv -f "$TMP_OUT" "$OUT"
printf '%s\n' "$SIGNING" > "$OUT.signing"
srchash > "$OUT.srchash"
echo "built $OUT ($(cat "$OUT.srchash"))" >&2
