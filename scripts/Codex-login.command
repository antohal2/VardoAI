#!/bin/sh
# Only the user opens this file in Terminal. Never pass account data through Electron.
exec "$(/usr/bin/dirname "$0")/vardo-codex" login
