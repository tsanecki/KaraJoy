#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
[[ $# == 1 && $1 =~ ^[a-zA-Z0-9_][a-zA-Z0-9._@-]*$ ]] || { echo 'Usage: bash publish-windows.sh SSH_ALIAS' >&2; exit 1; }
host=$1
remote=/data/www/karajoy.napisz.se/www/updates/stable
base=https://karajoy.napisz.se/updates/stable
node release.cjs verify
version=$(node -p 'require("./package.json").version')
exe="KaraJoy-$version-Setup-x64.exe"
cd dist/windows-release
ssh "$host" "mkdir -p '$remote' && mkdir '$remote/.publish-lock'"
cleanup() { ssh "$host" "rmdir '$remote/.publish-lock'" || true; }
trap cleanup EXIT
ssh "$host" "cd '$remote' && if test -f latest.yml; then cat latest.yml; else echo FIRST; fi" | (
  read -r line
  if [[ $line != FIRST ]]; then
    { printf '%s\n' "$line"; cat; } | (cd ../.. && node release.cjs previous)
  fi
)
rsync -e ssh --chmod=F644 -pt --ignore-existing "$exe" "$exe.blockmap" "$host:$remote/"
sha256sum "$exe" "$exe.blockmap" | ssh "$host" "cd '$remote' && sha256sum -c -"
code=$(curl -fsS --max-time 25 --max-filesize 2 --range 0-1 -o /dev/null -w '%{http_code}' "$base/$exe")
[[ $code == 206 ]] || { echo 'Apache must return HTTP 206' >&2; exit 1; }
rsync -e ssh --chmod=F644 -p --ignore-times latest.yml "$host:$remote/"
curl -fsS --max-time 25 "$base/latest.yml?v=$version" | cmp - latest.yml
echo "Published $base/$exe"
