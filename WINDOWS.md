# Windows x64 build

Requires Windows, Node.js 22+, npm and internet access on the build machine.
Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\build-windows.ps1`.
The script downloads FFmpeg essentials from Gyan, runs tests and builds NSIS and portable targets in dist/. Windows builds also stage and bundle the official FluidSynth 2.5.7 x64 distribution (pinned SHA-256, all runtime libraries and licenses). It is used for offline KAR conversion; no SoundFont is redistributed. Automatic mode tries the Windows GM DLS bank and other available defaults. A custom SF2/SF3/DLS may be selected under MIDI / KAR. Before redistribution review FluidSynth and third-party LGPL/license requirements. For an offline build, point KARAJOY_FLUIDSYNTH_ZIP at the exact pinned official ZIP; the build still verifies its digest. Existing vendor/ffmpeg binaries are reused. Keep their license and corresponding source information when redistributing; review FFmpeg GPL obligations before public distribution. Downloads are not pinned or checksum-verified. Builds are unsigned; SmartScreen may warn. Windows packaging and GUI have not been tested in the Linux preparation environment. Linux build remains unchanged.

## Cross-build on Linux x86_64

Install Node.js 22+ (and npm), Wine with 32-bit support, curl, Python 3, FFmpeg and FFprobe. On Debian/Ubuntu, for example:

```bash
sudo dpkg --add-architecture i386
sudo apt update
sudo apt install wine wine64 wine32:i386 curl python3 ffmpeg libopenjp2-tools
```

Run from the extracted Windows Build Kit as a normal user:

```bash
chmod +x build-windows.sh
./build-windows.sh
```

The script downloads Windows FFmpeg/FFprobe from Gyan and checks the published SHA-256 before extraction. It retains license/readme files and checks the PE architecture. Linux FFmpeg/FFprobe are used for regression tests, not included in the Windows package. Downloads are reused after checking their locally recorded hashes; set `KARAJOY_REFRESH_FFMPEG=1` to refresh them. To pin the archive, set `KARAJOY_FFMPEG_URL` and `KARAJOY_FFMPEG_SHA256` together to a trusted release and hash. Without a pin, the archive and npm dependency ranges may change over time. A checksum downloaded from the same server checks integrity but is not independent publisher authentication.

Outputs: `dist/windows-x64/KaraJoy-0.32.0-Setup-x64.exe`, `KaraJoy-0.32.0-Portable-x64.exe`, and `SHA256SUMS.txt`. Linux `npm run build` remains unchanged. Windows packages are unsigned; review FFmpeg GPLv3 and corresponding-source obligations before redistribution. Linux host tests passed; the actual cross-build was not run because Wine and npm registry access were unavailable in the preparation environment.

The Linux script honors an existing `WINEPREFIX` and tests 32-bit CMD before the build. `./build-windows.sh --zip` produces a complete unpack-and-run Windows x64 archive without Wine; extract all files before running KaraJoy.exe.
