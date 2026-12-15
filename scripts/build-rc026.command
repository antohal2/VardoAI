#!/bin/zsh
set -euo pipefail
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "${0:A:h}/.."
Q="$HOME/VardoAI-QA-evidence"
export VARDO_CODEX_CLI_ARCHIVE="$Q/v021-review/openai-codex-0.173.0-darwin-arm64.tgz"
export VARDO_CODEX_BUILD="$Q/b040-ui09/codex-prod/build-32-subscription/receipt.json"
export VARDO_ELECTRON_ZIP_DIR="$HOME/Library/Caches/electron/9197c7fdd9303b7f3d5692b44665ce5f9d22c1fc811f41cddfc7084c13046537"
for input in "$VARDO_CODEX_CLI_ARCHIVE" "$VARDO_CODEX_BUILD" "$VARDO_ELECTRON_ZIP_DIR/electron-v45.6.0-darwin-arm64.zip"; do
  [[ -f "$input" ]] || { echo "Не найден файл $input"; exit 1; }
done
[[ "$(node -p "require('./package.json').version")" = 0.2.6-rc.1 ]]
out="${PWD:h}/Releases/0.2.6-rc.1"
mkdir -p "$out" "$HOME/.hermes/cache/scratch"
[[ -z "$(ls -A "$out")" ]] || { echo "В $out уже есть файлы. Ничего не заменено."; exit 1; }
base="$HOME/Library/Application Support/VardoAI Publisher"
mkdir -p -m 700 "$base"
[[ ! -L "$base" && -O "$base" ]]
work="$(mktemp -d "${out:h}/.build-rc1.XXXXXXXX")"
mounted=0
cleanup_rc026(){
 if [[ $mounted = 1 ]]; then
   hdiutil detach "$work/mount" || { echo "Не удалось отключить образ. Сохранена папка $work"; return 1; }
 fi
 if ! mount | grep -Fq " on $work/mount "; then rm -rf -- "$work"; fi
}
trap cleanup_rc026 EXIT
mkdir "$work/release" "$work/mount"
signer="$base/publisher"
if [[ ! -e "$signer" ]]; then
  swiftc -module-cache-path "$work/swift" scripts/publisher026.swift -o "$work/publisher"
  codesign --force --sign - --identifier antohal2.VardoAI.publisher "$work/publisher"
  mv -n "$work/publisher" "$signer"
fi
[[ ! -L "$signer" && -O "$signer" ]]
codesign --verify --strict "$signer"
export VARDO_PUBLISHER_PUBLIC_KEY="$work/publisher.pem"
if [[ -f "$base/publisher.pem" ]]; then
 "$signer" public > "$work/publisher.pem"
 cmp "$work/publisher.pem" "$base/publisher.pem"
else
 echo 'Будет создан ключ Ed25519 в связке ключей macOS. Закрытая часть не экспортируется.'
 if ! "$signer" initialize > "$work/publisher.pem"; then
   echo 'Проверяю наличие ранее созданного ключа.'
   "$signer" public > "$work/publisher.pem"
 fi
 cp -n "$work/publisher.pem" "$base/publisher.pem"
 cmp "$work/publisher.pem" "$base/publisher.pem"
fi
echo 'Собираю VardoAI с Codex и открытым ключом издателя…'
npm run package -- --out "$work/build"
P="$work/build/VardoAI-darwin-arm64"
ln -s /Applications "$P/Applications"
image="$work/release/VardoAI-0.2.6-rc.1-arm64.dmg"
hdiutil create -volname 'VardoAI 0.2.6-rc.1' -format UDZO -srcfolder "$P" "$image"
hdiutil verify "$image"
hdiutil attach -readonly -nobrowse -noautoopen -mountpoint "$work/mount" "$image"
mounted=1
app="$work/mount/VardoAI.app"
codesign --verify --deep --strict "$app"
[[ "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = 0.2.6-rc.1 ]]
[[ -x "$app/Contents/Resources/vardo-codex/vardo-codex-subscription" ]]
cmp "$app/Contents/Resources/app.asar" "$P/VardoAI.app/Contents/Resources/app.asar"
node --input-type=module -e 'import {finalize} from "./scripts/rc026.mjs";await finalize(...process.argv.slice(1))' "$image" "$app/Contents/Resources/app.asar" "$work/publisher.pem" "$signer" "$work/release"
hdiutil detach "$work/mount"
mounted=0
(cd "$work/release" && shasum -a 256 -c SHA256SUMS.txt)
for file in "$work/release/"*; do mv -n "$file" "$out/"; done
(cd "$out" && shasum -a 256 -c SHA256SUMS.txt)
echo "Готово. Файлы в $out. На GitHub ничего не опубликовано."
