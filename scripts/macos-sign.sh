#!/bin/sh
# Sign Talkie.app with a stable, local self-signed certificate.
#
# macOS ties Accessibility and Microphone permissions to an app's code signature.
# Unsigned (ad-hoc) builds get a new identity on every build, so permissions are lost.
# Signing with the same local certificate keeps them across rebuilds.
#
# The certificate lives in its own keychain under ~/Library/Application Support/VoxScribe-signing
# and is created on first run. It is not trusted by Gatekeeper; it only keeps the identity stable.
set -eu

APP="${1:-src-tauri/target/release/bundle/macos/Talkie.app}"
# Pre-rename paths and names below keep reusing the existing certificate, so macOS keeps permissions.
DIR="$HOME/Library/Application Support/VoxScribe-signing"
KC="$DIR/signing.keychain-db"
PW_FILE="$DIR/keychain-password"
NAME="VoxScribe Local Signing"

[ "$(uname)" = "Darwin" ] || exit 0
[ -d "$APP" ] || { echo "macos-sign: $APP not found" >&2; exit 1; }

if [ ! -f "$KC" ]; then
  echo "macos-sign: creating local signing certificate (one time)"
  mkdir -p "$DIR" && chmod 700 "$DIR"
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT
  openssl rand -hex 24 > "$PW_FILE" && chmod 600 "$PW_FILE"
  cat > "$TMP/cert.cnf" <<CNF
[req]
distinguished_name=dn
x509_extensions=ext
prompt=no
[dn]
CN=$NAME
[ext]
basicConstraints=critical,CA:false
keyUsage=critical,digitalSignature
extendedKeyUsage=critical,codeSigning
CNF
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -config "$TMP/cert.cnf" \
    -keyout "$TMP/key.pem" -out "$TMP/cert.pem" 2>/dev/null
  openssl pkcs12 -export -legacy -inkey "$TMP/key.pem" -in "$TMP/cert.pem" -out "$TMP/id.p12" -passout pass:voxscribe 2>/dev/null \
    || openssl pkcs12 -export -inkey "$TMP/key.pem" -in "$TMP/cert.pem" -out "$TMP/id.p12" -passout pass:voxscribe
  security create-keychain -p "$(cat "$PW_FILE")" "$KC"
  security set-keychain-settings "$KC"
  security unlock-keychain -p "$(cat "$PW_FILE")" "$KC"
  security import "$TMP/id.p12" -k "$KC" -P voxscribe -T /usr/bin/codesign >/dev/null
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$(cat "$PW_FILE")" "$KC" >/dev/null
fi

security unlock-keychain -p "$(cat "$PW_FILE")" "$KC"
HASH="$(security find-certificate -c "$NAME" -Z "$KC" | awk '/SHA-1/{print $3}')"
codesign --force --deep --keychain "$KC" --sign "$HASH" --identifier app.voxscribe "$APP"
echo "macos-sign: signed $APP"
