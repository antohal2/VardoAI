#!/bin/sh
# Only the user opens this file in Terminal. Never pass account data through Electron.
set -eu
bin="$(/usr/bin/dirname "$0")/vardo-codex"
"$bin" bootstrap
exec "$bin" login
