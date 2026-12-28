#!/bin/bash
# Builds the Windows and Linux packages into out/. Runs on Linux; needs node, makensis and dpkg-deb.
# Usage: packaging/build.sh 1.0.0
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=${1:?give a version, such as 1.0.0}
[[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "The version must look like 1.0.0"; exit 1; }
TMP=$(mktemp -d)
OUT=$PWD/out
mkdir -p "$OUT/winget" "$TMP/files"
node native/single-file.js web "$TMP/files/pixel-edit.html"
node native/icon.js "$TMP/files/pixel-edit.ico"

# Windows
makensis -V2 -DVERSION="$VERSION" -DFILES="$TMP/files" -DOUT="$OUT/PixelEdit-Setup.exe" packaging/windows/installer.nsi

# Linux: the same files as a .deb (for apt) and a .tar.gz (for everything else)
root() {
    install -Dm755 packaging/linux/pixel-edit "$1/bin/pixel-edit"
    install -Dm644 "$TMP/files/pixel-edit.html" "$1/share/pixel-edit/pixel-edit.html"
    install -Dm644 packaging/linux/pixel-edit.desktop "$1/share/applications/pixel-edit.desktop"
    for s in 48 128 256; do
        mkdir -p "$1/share/icons/hicolor/${s}x$s/apps"
        node native/icon.js "$1/share/icons/hicolor/${s}x$s/apps/pixel-edit.png" $s
        chmod 644 "$1/share/icons/hicolor/${s}x$s/apps/pixel-edit.png"
    done
}
umask 022
root "$TMP/deb/usr"
mkdir -p "$TMP/deb/DEBIAN"
chmod 755 "$TMP/deb"
cat > "$TMP/deb/DEBIAN/control" <<CONTROL
Package: pixel-edit
Version: $VERSION
Architecture: all
Maintainer: maxwelllokshin1 <maxwelllokshin1@users.noreply.github.com>
Section: graphics
Priority: optional
Depends: xdg-utils
Recommends: google-chrome-stable | microsoft-edge-stable | brave-browser | chromium | firefox | firefox-esr | www-browser
Homepage: https://github.com/maxwelllokshin1/pixel-edit
Description: Pixel art editor with layers, animation and matching colors
 Draw, animate and export pixel art. Opens in its own window using an
 installed browser, and works offline.
CONTROL
dpkg-deb --build --root-owner-group "$TMP/deb" "$OUT/pixel-edit.deb" >/dev/null
root "$TMP/tar"
(cd "$TMP/tar" && find . -type f -printf '%P\n' | sort | tar --owner=0 --group=0 -czf "$OUT/pixel-edit-linux.tar.gz" -T -)

# winget: the three files Microsoft's catalog asks for
HASH=$(sha256sum "$OUT/PixelEdit-Setup.exe" | cut -d' ' -f1 | tr a-f A-F)
for f in packaging/winget/*.yaml; do sed "s/@VERSION@/$VERSION/g; s/@HASH@/$HASH/g" "$f" > "$OUT/winget/$(basename "$f")"; done
ls -l "$OUT" "$OUT/winget"
