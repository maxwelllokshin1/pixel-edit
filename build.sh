#!/bin/bash
# Builds everything and installs the Mac app in /Applications. Also writes, in dist/:
#   Pixel Edit for Mac.zip   the app, for Intel and Apple chips, macOS 11.3 or newer
#   Pixel Edit.html          the same editor as one file, for any modern browser on any system
# Built in a temp folder because macOS tags files on the Desktop in a way that breaks signing.
set -euo pipefail
cd "$(dirname "$0")"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
APP="$TMP/Pixel Edit.app"; ICONS="$TMP/AppIcon.iconset"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" "$ICONS" dist
swiftc -O -target arm64-apple-macosx11.3 native/main.swift -o "$TMP/arm64" & A=$!
swiftc -O -target x86_64-apple-macosx11.3 native/main.swift -o "$TMP/x86_64" & B=$!
wait $A; wait $B
lipo -create "$TMP/arm64" "$TMP/x86_64" -output "$APP/Contents/MacOS/PixelEdit"
node native/icon.js "$TMP/icon.png"
for s in 16 32 128 256 512; do
  sips -z $s $s "$TMP/icon.png" --out "$ICONS/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$TMP/icon.png" --out "$ICONS/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONS" -o "$APP/Contents/Resources/AppIcon.icns"
cp native/Info.plist "$APP/Contents/"; cp -R web "$APP/Contents/Resources/web"
xattr -cr "$APP"; codesign --force --sign - "$APP"; codesign --verify --strict "$APP"
ditto -c -k --keepParent "$APP" "dist/Pixel Edit for Mac.zip"
node native/single-file.js web "dist/Pixel Edit.html"
DEST="/Applications/Pixel Edit.app"
rm -rf "$DEST"; ditto "$APP" "$DEST"; echo "Installed: $DEST"; ls -lh dist
