#!/bin/zsh
# Local, ad hoc arm64 candidate only. No signing keys or publication.
set -euo pipefail
[[ $# == 2 ]] || { echo 'Usage: local-image026.zsh VardoAI-darwin-arm64 empty-output-directory'; exit 1; }
input=${1:A}
out=${2:A}
cd "${0:A:h}/.."
version=$(node -p "require('./package.json').version")
[[ ($version == 0.2.6 || $version == 0.2.6-rc.<-> || $version == 0.2.7 || $version == 0.2.7-rc.<-> || $version == 0.2.8 || $version == 0.2.8-rc.<->) && -d "$input/VardoAI.app" && ! -L "$input/VardoAI.app" ]]
mkdir -p "$out"
[[ -z "$(ls -A "$out")" ]]
work=$(mktemp -d /private/tmp/vardo-image.XXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
name="VardoAI-$version-arm64"
ditto --noextattr --norsrc "$input" "$work/src"
app="$work/src/VardoAI.app"
[[ "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" == "$version" ]]
codesign --verify --deep --strict "$app"
if [[ $version == 0.2.8 || $version == 0.2.8-rc.<-> ]]; then node scripts/rc028.mjs "$app"; fi
ln -s /Applications "$work/src/Applications"
hdiutil makehybrid -hfs -hfs-volume-name "VardoAI $version" -o "$work/raw.dmg" "$work/src"
python3 scripts/verify-hybrid026.py --normalize "$work/raw.dmg" "$work/src"
hdiutil convert "$work/raw.dmg" -format UDZO -o "$work/$name.dmg"
hdiutil verify "$work/$name.dmg"
hdiutil convert "$work/$name.dmg" -format UDTO -o "$work/check"
python3 scripts/verify-hybrid026.py "$work/check.cdr" "$work/src"
ditto -c -k --keepParent --norsrc --noextattr "$app" "$work/$name.zip"
ditto -x -k "$work/$name.zip" "$work/fresh"
codesign --verify --deep --strict "$work/fresh/VardoAI.app"
(cd "$work"; shasum -a 256 "$name.dmg" "$name.zip" >SHA256SUMS.txt)
mv -n "$work/$name.dmg" "$work/$name.zip" "$work/SHA256SUMS.txt" "$out/"
(cd "$out"; shasum -a 256 -c SHA256SUMS.txt)
if [[ $version == 0.2.7 || $version == 0.2.7-rc.<-> || $version == 0.2.8 || $version == 0.2.8-rc.<-> ]]; then
 zsh scripts/check-mounted027.zsh "$out/$name.dmg"
fi
