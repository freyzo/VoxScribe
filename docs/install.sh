#!/bin/sh
# Install Talkie: curl -fsSL https://freyzo.github.io/talkie/install.sh | sh
# curl downloads aren't quarantined, so macOS opens the app without a Gatekeeper warning.
set -eu

URL="https://github.com/freyzo/talkie/releases/latest/download/Talkie.zip"

[ "$(uname)" = "Darwin" ] || { echo "Talkie runs on macOS only." >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Downloading Talkie..."
curl -fL --progress-bar "$URL" -o "$TMP/Talkie.zip"
ditto -x -k "$TMP/Talkie.zip" "$TMP"

DEST="/Applications"
if [ ! -w "$DEST" ]; then
  DEST="$HOME/Applications"
  mkdir -p "$DEST"
fi

pkill -f "Talkie.app/Contents/MacOS/" 2>/dev/null || true
rm -rf "$DEST/Talkie.app"
mv "$TMP/Talkie.app" "$DEST/"
xattr -dr com.apple.quarantine "$DEST/Talkie.app" 2>/dev/null || true

echo "Installed $DEST/Talkie.app"
echo "Look for the Talkie icon in your menu bar, then hold Control+D to dictate."
# A just-copied app may not be registered with Launch Services yet (open fails with -600).
for _ in 1 2 3 4 5; do
  open "$DEST/Talkie.app" 2>/dev/null && exit 0
  sleep 1
done
echo "Open Talkie from your Applications folder to finish." >&2
