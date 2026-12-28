#!/bin/bash
# Installs the packages, checks what the launcher opens, then uninstalls. Changes the system: meant for a test machine.
set -euo pipefail
OUT=$(realpath "$1"); T=$(mktemp -d); SUDO=$(command -v sudo || true)
fail() { echo "FAILED: $1"; exit 1; }
# Runs pixel-edit with a pretend browser that prints how it was started.
run() { local bin; bin=$(mktemp -d "$T/bin.XXXX"); printf '#!/bin/sh\necho "%s $*"\n' "$1" > "$bin/$1"; chmod +x "$bin/$1"; PATH="$bin:/usr/local/bin:/usr/bin:/bin" pixel-edit; }

$SUDO apt-get install -y "$OUT/pixel-edit.deb"
[ "$(command -v pixel-edit)" = /usr/bin/pixel-edit ] || fail "command not on PATH"
got=$(run google-chrome-stable)
[[ "$got" == "google-chrome-stable --app=file:///usr/share/pixel-edit/pixel-edit.html "* ]] || fail "Chrome: $got"
if ! command -v google-chrome-stable google-chrome microsoft-edge-stable microsoft-edge chromium >/dev/null; then
    # a snap browser needs its own copy, even when the home folder has a space in its name
    mkdir -p "$T/snap" "$T/my home"; touch "$T/snap/chromium"
    got=$(HOME="$T/my home" SNAP_BIN="$T/snap" run chromium)
    [[ "$got" == "chromium --app=file://$T/my%20home/snap/chromium/common/pixel-edit.html "* ]] || fail "snap: $got"
    cmp "$T/my home/snap/chromium/common/pixel-edit.html" /usr/share/pixel-edit/pixel-edit.html
    got=$(SNAP_BIN="$T/none" run firefox)
    [ "$got" = "firefox file:///usr/share/pixel-edit/pixel-edit.html" ] || fail "Firefox: $got"
fi
if command -v desktop-file-validate >/dev/null; then desktop-file-validate /usr/share/applications/pixel-edit.desktop; fi
$SUDO apt-get remove -y pixel-edit
[ ! -e /usr/share/pixel-edit ] || fail "files left behind"
hash -r

$SUDO tar -xzf "$OUT/pixel-edit-linux.tar.gz" -C /usr/local
got=$(run google-chrome-stable)
[[ "$got" == *"file:///usr/local/share/pixel-edit/pixel-edit.html "* ]] || fail "tar install: $got"
echo "Linux packages OK"
