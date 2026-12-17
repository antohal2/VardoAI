#!/bin/zsh
set -euo pipefail
[[ $# == 1 && -f "$1" ]] || exit 2
work=$(mktemp -d /private/tmp/vardo-mount.XXXXXXXX)
mkdir "$work/volume"
mounted=0
cleanup() {
 if (( mounted )); then
  hdiutil detach "$work/volume" || return 1
 fi
 rm -rf -- "$work"
}
trap cleanup EXIT
hdiutil attach -nobrowse -readonly -mountpoint "$work/volume" "$1"
mounted=1
app="$work/volume/VardoAI.app"
[[ -d "$app" && ! -L "$app" ]]
codesign --verify --deep --strict --verbose=2 "$app"
ditto "$app" "$work/VardoAI.app"
codesign --verify --deep --strict --verbose=2 "$work/VardoAI.app"
version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
if [[ $version == 0.2.8 || $version == 0.2.8-rc.<-> || ${1:t} == VardoAI-0.2.8-arm64.dmg || ${1:t} == VardoAI-0.2.8-rc.<->-arm64.dmg ]]; then
 [[ ${1:t} == "VardoAI-$version-arm64.dmg" ]]
 node scripts/rc028.mjs "$app" > "$work/mounted.json"
 node scripts/rc028.mjs "$work/VardoAI.app" > "$work/copied.json"
 cmp "$work/mounted.json" "$work/copied.json"
fi