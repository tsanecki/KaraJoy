#!/usr/bin/env bash
# Build KaraJoy Windows x64 on Linux. Run as your normal user.
# --zip builds an unpack-and-run Windows bundle without Wine (electron-builder 26).
set -Eeuo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
trap 'printf "\nBuild failed at line %s (exit %s).\n" "$LINENO" "$?" >&2' ERR
fail() { printf 'Error: %s\n' "$*" >&2; exit 1; }
step() { printf '\n== %s ==\n' "$*"; }
[[ $(uname -s) == Linux && $(uname -m) == x86_64 ]] || fail 'Linux x86_64 required.'
[[ -f package.json && -f src/main.cjs ]] || fail 'Put this script in the KaraJoy project root.'
mode=${1:---exe}
if [[ $mode == --help || $mode == -h ]]; then
  echo 'Usage: ./build-windows.sh [--exe|--zip|--release]'
  exit 0
fi
[[ $# -le 1 && ( $mode == --release || $mode == --exe || $mode == --zip ) ]] || fail 'Usage: ./build-windows.sh [--exe|--zip|--release]'
for cmd in node npm curl python3 ffmpeg ffprobe sha256sum; do
  command -v "$cmd" >/dev/null || fail "Missing dependency: $cmd"
done
node -e 'if (+process.versions.node.split(".")[0] < 22) process.exit(1)' || fail 'Node.js 22+ required.'
version=$(node -p 'require("./package.json").version')
node -e 'const p=require("./package.json"); if (!p.scripts["build:win"] || !p.build.win.extraResources?.some(r=>r.from==="vendor/ffmpeg" && r.to==="ffmpeg")) process.exit(1)' || fail 'Use the Windows Build Kit (not the original Linux-only source).'
if [[ $mode != --zip ]]; then
  for cmd in wine wineboot timeout; do
    command -v "$cmd" >/dev/null || fail "Missing dependency: $cmd (or use --zip)"
  done
  step 'Check Wine and 32-bit WoW64 support'
  wine --version
  # Separate prefix by default; never delete or modify the user's ~/.wine.
  export WINEPREFIX="${WINEPREFIX:-${XDG_CACHE_HOME:-$HOME/.cache}/karajoy/wine-build-v1}"
  [[ $WINEPREFIX == /* ]] || fail 'WINEPREFIX must be an absolute path.'
  mkdir -p -- "$WINEPREFIX"
  echo "Wine prefix: $WINEPREFIX"
  if [[ ! -f "$WINEPREFIX/system.reg" ]]; then
    timeout 180 wineboot --init || fail 'Wine initialization failed; fix Wine or use --zip.'
  fi
  timeout 60 wine 'C:\windows\syswow64\cmd.exe' /c 'exit /b 0' || fail '32-bit Wine test failed. Repair Wine/WoW64, try a fresh prefix, or use --zip.'
fi
# The Windows runtime gets Windows executables; the host tests use Linux ones.
export KARAJOY_FFMPEG="$(command -v ffmpeg)"
export KARAJOY_FFPROBE="$(command -v ffprobe)"
export CSC_IDENTITY_AUTO_DISCOVERY=false
export ELECTRON_SKIP_BINARY_DOWNLOAD=1
export WINEDEBUG="${WINEDEBUG:--all}"

step 'Prepare Windows FFmpeg and FFprobe'
vendor="$PWD/vendor/ffmpeg"
base='https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
# Override with a fixed release URL and optionally a trusted pinned SHA-256.
url=${KARAJOY_FFMPEG_URL:-$base}
expected=${KARAJOY_FFMPEG_SHA256:-}
# Reuse a previously verified archive extraction only if its file hashes match.
if [[ ${KARAJOY_REFRESH_FFMPEG:-0} != 1 && -z $expected && -f "$vendor/SHA256SUMS" && -f "$vendor/ffmpeg.exe" && -f "$vendor/ffprobe.exe" ]] && (cd "$vendor" && sha256sum --quiet -c SHA256SUMS); then
  echo 'Reusing cached Windows tools.'
else
  tmp=$(mktemp -d)
  trap 'rm -rf -- "$tmp"' EXIT
  download() { curl --fail --location --retry 3 --connect-timeout 20 --proto '=https' --proto-redir '=https' --output "$2" "$1"; }
  if [[ -z $expected ]]; then
    download "${url}.sha256" "$tmp/archive.sha256"
    expected=$(awk 'NR==1 {print $1}' "$tmp/archive.sha256")
  fi
  [[ $expected =~ ^[[:xdigit:]]{64}$ ]] || fail 'Invalid FFmpeg SHA-256.'
  download "$url" "$tmp/ffmpeg.zip"
  printf '%s  %s\n' "$expected" "$tmp/ffmpeg.zip" | sha256sum -c -
  mkdir -p "$tmp/vendor"
  python3 - "$tmp/ffmpeg.zip" "$tmp/vendor" <<'PY'
import pathlib, shutil, struct, sys, zipfile
out=pathlib.Path(sys.argv[2])
with zipfile.ZipFile(sys.argv[1]) as z:
    for tool in ('ffmpeg.exe','ffprobe.exe'):
        matches=[n for n in z.namelist() if n.endswith('/bin/'+tool)]
        if len(matches)!=1: raise SystemExit('Missing or ambiguous '+tool)
        with z.open(matches[0]) as src, (out/tool).open('wb') as dst: shutil.copyfileobj(src,dst)
    for n in z.namelist():
        p=pathlib.PurePosixPath(n)
        if len(p.parts)==2 and not n.endswith('/') and p.name.lower().startswith(('license','copying','readme')):
            with z.open(n) as src, (out/p.name).open('wb') as dst: shutil.copyfileobj(src,dst)
for tool in ('ffmpeg.exe','ffprobe.exe'):
    with (out/tool).open('rb') as f:
        if f.read(2)!=b'MZ': raise SystemExit('Not a PE executable: '+tool)
        f.seek(60); off=struct.unpack('<I',f.read(4))[0]; f.seek(off)
        if f.read(6)!=b'PE\x00\x00\x64\x86': raise SystemExit('Not a Windows x64 executable: '+tool)
if not any(p.name.lower().startswith(('license','copying')) for p in out.iterdir()):
    raise SystemExit('FFmpeg license missing from archive')
PY
  printf 'Archive URL: %s\nArchive SHA-256: %s\nSource: https://www.gyan.dev/ffmpeg/builds/\n' "$url" "$expected" > "$tmp/vendor/BUILD-SOURCE.txt"
  (cd "$tmp/vendor" && sha256sum -- ffmpeg.exe ffprobe.exe > SHA256SUMS)
  mkdir -p "$vendor"
  cp -a "$tmp/vendor/." "$vendor/"
fi

# --exe prepares the same files via npm run build:win.
if [[ $mode != --exe ]]; then
  step 'Prepare Windows FluidSynth, yt-dlp and Deno'
  node scripts/prepare-fluidsynth.cjs
  node scripts/prepare-youtube.cjs
fi

step 'Install Node dependencies'
if [[ -f package-lock.json ]]; then npm ci --include=dev; else npm install --include=dev; fi
step 'Run host regression tests'
ffmpeg -version >/dev/null
ffprobe -version >/dev/null
npm test
if [[ $mode == --release ]]; then
  step 'Build NSIS x64 for signed differential updates'
  node release.cjs prepare
  ./node_modules/.bin/electron-builder --config release-config.cjs --win nsis --x64 --publish never
  node scripts/prepare-youtube.cjs --check dist/windows-release/win-unpacked
  node scripts/prepare-fluidsynth.cjs --check dist/windows-release/win-unpacked
  node release.cjs sign
  echo 'Ready in dist/windows-release. Run bash publish-windows.sh SSH_ALIAS separately.'
  exit 0
fi
if [[ $mode == --zip ]]; then
  step 'Package Windows x64 (unpacked application, no NSIS)'
  output='dist/windows-x64-zip'
  mkdir -p "$output"
  # The v26 option also disables executable resource editing (icon/version metadata).
  ./node_modules/.bin/electron-builder --win --x64 --dir --publish never \
    --config.win.signAndEditExecutable=false --config.directories.output="$output"
  step 'Validate package and create ZIP'
  node scripts/prepare-youtube.cjs --check "$output/win-unpacked"
  node scripts/prepare-fluidsynth.cjs --check "$output/win-unpacked"
  python3 - "$output" "$version" <<'PYZIP'
import pathlib, sys, zipfile
out=pathlib.Path(sys.argv[1]); version=sys.argv[2]; app=out/'win-unpacked'
for name in ('KaraJoy.exe','resources/app.asar','resources/ffmpeg/ffmpeg.exe','resources/ffmpeg/ffprobe.exe'):
    p=app/name
    if not p.is_file() or not p.stat().st_size: raise SystemExit('Missing '+str(p))
    if name.endswith('.exe'):
        with p.open('rb') as f:
            if f.read(2)!=b'MZ': raise SystemExit('Not a PE executable: '+str(p))
archive=out/f'KaraJoy-{version}-Windows-x64.zip'
temp=archive.with_suffix('.tmp')
with zipfile.ZipFile(temp,'w',zipfile.ZIP_DEFLATED,compresslevel=5,allowZip64=True) as z:
    for p in sorted(app.rglob('*')):
        if p.is_file(): z.write(p,pathlib.Path('KaraJoy')/p.relative_to(app))
with zipfile.ZipFile(temp) as z:
    if z.testzip() is not None: raise SystemExit('ZIP integrity check failed')
temp.replace(archive)
PYZIP
  (cd "$output" && sha256sum -- "KaraJoy-$version-Windows-x64.zip" > SHA256SUMS.txt)
  printf '\nDone: %s/%s\n' "$PWD" "$output"
  exit 0
fi
step 'Package Windows x64 (NSIS + Portable)' 
# Windows Electron is downloaded by electron-builder, not npm postinstall.
# No cross-platform native dependencies in KaraJoy 0.13.
output='dist/windows-x64'
# Prevent stale artifacts from being reported as newly built.
mkdir -p "$output"
for name in Setup Portable; do
  rm -f -- "$output/KaraJoy-$version-$name-x64.exe"
done
npm run build:win -- --publish never --config.directories.output="$output"
step 'Check output files and generate checksums'
node scripts/prepare-youtube.cjs --check "$output/win-unpacked"
node scripts/prepare-fluidsynth.cjs --check "$output/win-unpacked"
(
  cd "$output"
  for name in Setup Portable; do
    exe="KaraJoy-$version-$name-x64.exe"
    [[ -s "$exe" ]] || fail "Missing $exe"
    [[ $(head -c 2 "$exe") == MZ ]] || fail "Not a Windows executable: $exe"
  done
  sha256sum -- "KaraJoy-$version-Setup-x64.exe" "KaraJoy-$version-Portable-x64.exe" > SHA256SUMS.txt
  cat SHA256SUMS.txt
)
printf '\nDone: %s/%s\n' "$PWD" "$output"
