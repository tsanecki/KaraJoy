# KaraJoy 0.10.0

Linux-first, offline, native Electron desktop karaoke player; **only KJ is played**. KFN/CDG import writes a new .kj and reads it back before playback. No Python or HTTP server. Source prototype, not yet a distributable binary. Format KJ 1.3 draft: [specification](docs/KJ-1.0.md).

## 0.2: mixed-encoding KFN and video import

KFN Song.ini is decoded line by line (strict UTF-8, Windows-1250 fallback; UTF-16 BOM also supported). The original INI is preserved. VideoFile effects are mapped to KJ background video layers. Non-WebM sources are converted to silent VP8/WebM using local FFmpeg; the original resource is preserved. Video follows audio playback, pause, seek and rate, including in the audience window. FFmpeg is only required when importing non-WebM video, not for playing an already converted KJ. If conversion fails, the importer warns and preserves the source asset; the video layer is omitted. Video zoom/offset and source timing are approximate mappings; RGB filters are not mapped; see 0.4 for opacity animations. Import existing KFN files again to repair KJ files created with 0.1.

Install FFmpeg with libvpx support on Debian/Ubuntu: `sudo apt install ffmpeg`. On other platforms put FFmpeg on PATH, or set `KARAJOY_FFMPEG` to its executable path. The default build does not bundle FFmpeg. Use an up-to-date trusted FFmpeg build.

## Linux

Requires Node.js 22+ and npm for development/build, desktop Linux and internet for initial dependency installation. Electron 45.7.0 pinned (stable 2026-12-09); builder 26.x. No lockfile: npm registry unavailable in the creation environment; generate and commit one on the first successful install. On your computer:

```sh
npm install
npm test
npm start
npm run build   # AppImage, Linux by default
```

`npm run build:deb` additionally requires setting actual package maintainer/author metadata before packaging; `npm run build:win` and `npm run build:mac` are configured but untested and may require native hosts/toolchains/signing. No runtime network access is required. Do not disable Chromium sandbox to run this app. If AppImage FUSE or system sandbox issues occur, diagnose for the target distro. Build requires network access to download Electron and build tools.

## CLI (no dependencies, Node 22+)

```sh
node src/cli.cjs kfn input.kfn output.kj
node src/cli.cjs cdg input.cdg input.mp3 output.kj
node src/cli.cjs inspect output.kj
```

CLI won't overwrite existing outputs. GUI asks for destination. Open `examples/animation.kj` to see native text animation, `examples/cdg-demo.kj` for synthetic CDG graphics, and `examples/kfn-demo.kj` for synthetic KFN import. The sound is generated test tone, not a commercial song.

## Implemented and caveats

ZIP store/deflate reader with bounds, CRC and asset SHA-256; KFN KFNB/ZIP, local embedded AES key, all resources preserved, approximate syllable/line times, first image or declared video background; CDG+audio conversion and packet rendering; native KJ Canvas renderer, multiple lyric layers, keyframes for layer/segment transform and opacity, image/video layers, embedded fonts, track selection, playback speed, seek, volume and separate audience window. Video rendering is experimental; WebM VP8 is the import compatibility target. GUI playback has not yet been verified in Electron. Partial KFN animation import (media opacity and text effects; see 0.9); no verified exact fidelity. No audio mix, no editor, no KFN3. No claim of full KaraFun parity. No license selected for the project by its owner yet. No dependency bundle or AppImage included. Original source code is JavaScript to avoid an extra transpiler/dependency in this first iteration; TS/React can be added later without changing KJ. Tests are Node core tests only, not Electron runtime tests. KFN conversion now runs in a worker thread; the 256 MiB archive limit remains. Other parsing and integrity checks still run in the main process. Context isolation, sandbox, CSP, scoped media protocol and narrow IPC are configured but not audited. Never use untrusted files in production until hardening and real corpus testing.

## 0.3 - duet and visual style

Reimport KFN files to use KJ 1.1 visual-style-v1: source colors, system fonts (fallback if unavailable), approximate row fade/trajectory, outline, image opacity and aspect ratio. Existing KJ 1.0 remains readable. Mismatched synchronization is reported and unmatched lyrics are retained in extensions.timingIssues, not assigned fabricated timestamps. No exact KaraFun visual parity is claimed. GUI remains untested in this environment.

## 0.4 - animated media layers

Reimport KFN files to map white RGB `ChgColFilter` and `ChgColImageColor` alpha changes into existing KJ `opacity` keyframes. Initial video Filter alpha is also applied. Layers are ordered by source section order (bottom to top, provisional); previously still images were placed underneath all video layers. Event positions are interpreted as centiseconds and FadeTime is provisionally interpreted as seconds, with linear ramps. A later event interrupts an unfinished ramp from its evaluated current value; zero fade is a step at the event time (integer ms). Non-white RGB tint and unsupported animation commands remain diagnostic warnings. No change to KJ schema: KJ 1.1 and timeline-v1 are sufficient. Existing KJ files still open but must be reimported to recover newly mapped effects. Original source INI/assets are retained. The source effect timings and stacking need comparison with KaraFun 2 reference playback. No Electron GUI or AppImage tested in this environment.

## 0.5 - independent vocal line endings

KFN `ID=1` moving lyric layers no longer extend a final syllable across long gaps to the next line. For a gap of at least 6 s (3 s if an empty source row separates the lines), infer a 1.5 s final syllable, followed by the existing 200 ms hold/fade. No onset timestamps change. Static `Still` title layers, credits (`ID=2`), intra-line timings, ordinary gaps, and native KJ are unchanged. This is a conservative import heuristic, not verified KaraFun note-off semantics. Genuine long sustained last notes may need manual correction. Original durations and inferred endpoints are recorded in `extensions.inferredLineEnds`, and the original INI is retained. Reimport older KFN-derived KJ files; the player does not override explicit native KJ durations. No schema change.

## 0.6 - conversion progress

The operator window displays an import progress panel for KFN and CDG, after selecting the source and KJ destination. Both imports run in a worker. Source reading, asset processing, lyric/animation conversion, KJ packaging, verification, writing and loading report phases. The overall percentage is an approximate phase-weighted estimate, not an elapsed-time or ETA calculation. For video, FFmpeg sends real output timestamps through `-progress pipe:1`; ffprobe supplies the input video duration when available. Multiple videos divide the video phase equally. If ffprobe is unavailable or duration is unknown, the progress bar is indeterminate and displays processed media time when available. Set `KARAJOY_FFPROBE` to a custom ffprobe executable if necessary. A failed video conversion is shown as a skipped stage, with the original retained and warning in the output as before. 100% is emitted only after successful writing and loading; errors show failure instead. The completion panel stays visible until opening another file. No KJ schema change or reimport of existing songs is needed. The CLI remains synchronous and unchanged. Node tests cover progress records, real FFmpeg, worker messages, and error states; Electron GUI and AppImage have not been tested here.

## 0.7 - imported text fitting and timing diagnostics

KFN-derived lyric rows wider than the safe canvas area are reduced uniformly in font size, using measured Canvas text width and the layer anchor. This is a playback safeguard, not exact KaraFun layout; native KJ rows are unchanged. Existing imported KJ files benefit without reimport. A separate Polish warning reports unmatched segments and marker counts and remains visible if playback status changes. No missing timestamps are fabricated. New imports preserve available album/year/track and related metadata in `extensions.kfnMetadata`. No schema change. Electron GUI not tested here.

## 0.8 - live key adjustment

The operator can transpose the playing audio from -6 to +6 semitones, one semitone per step, with the Tonacja buttons or Ctrl+Up / Ctrl+Down. Reset restores the original key; opening a new song resets the key, switching audio tracks keeps it. The selected playback rate is independent (HTML media preservesPitch). No KJ schema changes, no song reimport, no FFmpeg required for pitch. Changes are playback-only and are not persisted to a song or playlist.

The operator uses a local Web Audio AudioWorklet with an original stereo-linked overlap-add granular DSP. A fixed nominal 65 ms buffering delay is compensated in the operator and audience lyric/video clock during active playback; device latency, grain offsets and pause/seek transitions are not sample-accurately compensated. Unity pitch is a delayed pass-through; the pitch shifter retains the input sample count. It resets its history on seek, pause and track change. Non-unity shifts may cause audible artifacts on complex music, sustained voices or percussion; no equivalence to the proprietary KaraFun algorithm is claimed. If worklet initialization fails, direct playback is retained where possible and the pitch controls are disabled with a diagnostic. The fixed module route is local and the renderer retains context isolation, sandboxing and CSP.

Tests measure synthetic pitch, sample count, stereo coherence, unity passthrough, reset and key changes in the actual DSP class at 44.1/48 kHz. Electron custom-protocol AudioWorklet loading, interactive GUI, real music listening quality and AppImage have not been tested in the creation environment.

## 0.9 - native text effects / KJ 1.2

Reimport original KFN to get the new text effects. Older KJ files continue to play with their original data. In 0.9 new KJ conversions used 1.2. The new text-effects-v1 profile stores sampled curves, not source expressions, plus typed style events. All 12 Studio text trajectory IDs and 17 active effect IDs map to native curves. Supports depth-based 2D perspective, aspect ratio, wipe/block highlighting, shadow/glow, color transitions and dynamic preset switching for recognized event syntax. Source units, projection, trajectory parameter meanings, transition duration and visual fidelity are approximate; At 0.9 Preview/Fixed pagination, sprite effects and real 3D were unimplemented. See 0.10 below for the first two. See the KJ spec for limits.

`test/effect-fixtures/` contains 29 synthetic KFN files from the supplied Effect Lab (test tone and invented text, not Studio-generated files). The generator is in `test/effect-lab/generate.cjs`; its missing eighth marker was corrected for this release. `npm test` includes all 29 conversions, deterministic arbitrary-time sampling, validation, style event and mock-canvas renderer checks. `examples/advanced-text.kj` is an example of a converted native curve. No full Electron or reference KaraFun playback tested; no AppImage included.


## 0.10 - Sprites & Text Pagination / KJ 1.3

New files use KJ 1.3; KJ 1.0/1.1/1.2 are still readable. Reimport original KFN for the new features. No new runtime dependency.

- `sprites-v1`: native image layers with start/end, independent entry/motion/exit sampled curves, opacity fades, color key, loop and overlap controls. All seven entry/exit and fourteen motion IDs found in supplied KaraFun Studio 1.20 map to numerical data. No external preset files or code evaluation during playback. RandomShake uses seeded, sampled noise; repeated loops intentionally repeat the same noise pattern. `MoveSprite` uses actual field names observed in the installer demo and English language definitions. Multiple actions at one timestamp are supported. Missing images and unknown presets produce warnings. The original source is preserved.
- `pagination-v1`: per-layer LineCount, Fixed (reserved slots), Preview (two alternating blocks within the configured total row budget), and timed changes. The layout is a pure function of song time; completed rows are removed after their own hold, and empty gaps do not keep text visible. Upcoming rows are shown unhighlighted on the current/preview page. The selected page is anchored to a singing row or the earliest visible upcoming row. Older layers without pagination retain the rolling layout.
- `examples/sprites-pagination.kj` is an 18-second synthetic native KJ demo with no commercial music. Open it directly or run `node examples/generate-sprites.cjs` to regenerate it. The layout changes from Fixed to Preview at 8 seconds.

The format is independent of KFN. The KFN importer's sprite coordinate mapping (assumed 640x480 reference scaled to 1280x720), time conversion (seconds for durations; centiseconds for event timestamps), four preset multipliers, motion/exit combination and pagination rules are provisional. Exact original visual behavior has not been verified. AntiAliasColor, arbitrary original image transitions, MilkDrop and true 3D are not implemented. Original installer sample was inspected and imported locally, not redistributed in this package. The 7 earlier real KJ files loaded; pagination settings extracted from all 5 uploaded KFN, 3 audio/image-only files fully reimported, and the installer sample roundtripped. Full video transcodes for the other 2 real songs were not repeated this release (FFmpeg synthetic regressions pass). See `test/real-compat-0.10.txt` and `test/results.txt`. No Electron GUI or AppImage tested here.
