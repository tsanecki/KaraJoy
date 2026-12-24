# KaraJoy

A Linux-first Electron desktop karaoke player with a local library, DJ controls and a separate audience screen. Local songs work offline; optional YouTube downloads and software updates require network access. No application HTTP server or Python runtime is required for local playback.

## Contents

- [Implemented features](#implemented-features)
- [Formats and conversion](#formats-and-conversion)
- [KaraJoy extensions and the KaraFun 2.3 baseline](#karajoy-extensions-and-the-karafun-23-baseline)
- [Limitations and remaining work](#limitations-and-remaining-work)
- [Run and build](#run-and-build)
- [Command-line tools](#command-line-tools)
- [Verification](#verification)
- [Ordered release history](#ordered-release-history)
- [Why?](#why)
- [Legal & Disclaimer](#legal--disclaimer)

## Implemented features

### Library and performance queue

- Configurable local library directories, format detection, alphabetical grouping and live search. Search matches every space-separated fragment across artist, title or format, regardless of order, case or Polish diacritics; explicit path fragments can match paths.
- Add songs to the queue with library controls or drag and drop. The default library double-click action queues a performance; direct playback is an optional preference.
- Each performance has a singer name, tempo and key. Pending performances can be reordered, edited or removed. Postponing an active performance swaps it with the next one and restarts it from the beginning when it returns; skipping discards the current performance.
- Announcements support a countdown or manual start. DJ controls are not shown to the audience.
- Automatic, atomic queue-session persistence. On restart, unfinished performances return to the pending queue; playback position and countdown are not restored and playback does not start automatically.
- Export/import `.kjq` queue files. Import replaces the queue after confirmation when the queue is inactive. Clearing removes pending performances after confirmation and preserves the current performance.
- Queue files reference songs; they do not contain audio. Missing files need to be restored, rescanned or skipped.

### Playback, audio and stage display

- Play/pause, seeking, master volume and live tempo adjustment from 75–125%.
- Independent key adjustment from −6 to +6 semitones using a local AudioWorklet. The original granular DSP can produce audible artifacts; this is not KaraFun's proprietary algorithm.
- Simultaneous selection of multiple embedded audio tracks, with individual mute/enable and 0–100% gain. The mix is normalized by the number of enabled tracks. Tracks reset on song load; mixer levels are not stored in KJ or the queue.
- Audio-output selection through Chromium/Web Audio where supported. Device visibility and switching depend on the platform. Failure is reported and the player attempts to fall back to the default output.
- Manual visual synchronization offset from −2000 to +2000 ms in 10 ms steps. Positive values delay visuals; this is not automatic hardware-latency measurement.
- Separate audience window, with native fullscreen controls from the DJ window, F11/double-click to toggle and Esc to exit.
- Native timed lyric layers, duet layers, highlighting modes, bouncing-ball/start-bar guides, and automatic instrumental-break progress based on known lyric timings.
- Native KJ 1.6 text particles: configurable-color droplets (water/blood/acid/fire), explosions that tear rendered letters into triangular fragments, sparks, glitter, bubbles, and confetti. Effects are deterministic when seeking and shared by both displays. Play [the demo](examples/text-particles.kj), or regenerate it with `node examples/generate-text-particles.cjs`.
- Imported text styles, sampled animation curves, image/video layers, sprites, pagination, embedded fonts and selected media transitions.
- Local animated idle background and KaraJoy logo. Song-background choices include no visualization, the built-in animation and selected/random MilkDrop presets; authored backgrounds can be retained or overridden where supported. CDG and standalone video backgrounds are protected.
- Both the independent experimental Canvas MilkDrop subset and vendored Butterchurn assets are present. The old statement that Butterchurn is absent no longer describes the source tree.
- A separate break-music player for local MP3/OGG files, with enable, shuffle and volume preferences.

### Network-assisted features

- YouTube URL resolution, media download/cache and queue integration are implemented. They use external tools including yt-dlp, FFmpeg and a JavaScript runtime; availability of a remote video is not guaranteed. This is not a bundled karaoke catalogue or a general online search service.
- Update checking and platform-specific update handling are implemented, including Windows installer and Linux AppImage paths. Release metadata and payload verification are part of the implementation. Successful delivery still depends on the release service, suitable packages and the installed platform.

## Formats and conversion

KaraJoy's native karaoke container is **KJ**: assets plus a declarative scene/timeline. See the [KJ specification](docs/KJ-1.0.md), which includes profiles through the KJ 1.6 draft. KJ versions are format versions, not application release numbers.

| Input                                           | Current behavior                                                    | Important limits                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `.kj`                                           | Native container playback                                           | Older supported profiles remain readable; newer required profiles need a compatible player.                        |
| `.kfn`                                          | KFNB/ZIP import into KJ, preserving original resources and metadata | Selected effects are mapped approximately; not complete KaraFun compatibility. KFN3 is not implemented.            |
| `.cdg` plus audio                               | CDG packet rendering via KJ conversion                              | Graphics remain CDG; native lyric guides and automatic lyric-gap detection do not apply.                           |
| `.kar`, `.mid`                                  | MIDI parsing, lyric extraction and offline audio synthesis into KJ  | SMF 0/1 with PPQ; no SMF 2, SMPTE timing or arbitrary lyric SysEx variants. Maximum 16 MiB and 20 minutes.         |
| `.mp4`, `.mov`, `.mkv`, `.avi`, `.webm`, `.wmv` | Standalone video support in library/queue                           | Decoding depends on media codecs and conversion tools; not every file with these extensions is guaranteed to work. |

Library playback converts KFN/CDG/KAR/MID into KJ in memory by default. The optional **save converted KJ files** preference writes beside the source without overwriting an existing KJ; write failure does not prevent in-memory playback. Sources remain unchanged. Refresh the library to see newly saved containers; duplicate entries are not automatically removed.

### Background queue conversion

KFN, CDG and KAR/MID performances in the queue are prepared automatically, including before the queue is started. One conversion worker is shared by background and foreground requests. The current item and up to five upcoming distinct convertible songs are retained in a temporary disk cache; more songs are prepared as the queue advances. Native KJ and standalone video entries do not need this conversion.

The queue displays preparation status and progress. Moving or removing a performance updates the pending conversion order; a conversion already running is allowed to finish, but unused results are discarded. Playback reuses the same in-progress job or the verified cached KJ; a failed background job can be retried on playback. Source and companion audio metadata and MIDI bank settings are checked before reuse. Background conversion does not install a song, alter playback, or export a sidecar KJ; the existing optional save preference still applies when the song is loaded. Disable background preparation under Library settings if it competes with audio or visualization on a particular machine. Normal application shutdown removes the session cache.

### KAR/MIDI and SoundFonts

The importer supports Soft Karaoke text, MIDI lyric events, `@T`/`@L` metadata, running status and tempo changes across tracks. UTF-8 is preferred, with language-based legacy decoding. Recognized hyphenated syllable conventions are converted to word spacing. Onsets come from MIDI; line endings and pagination are approximate. Files without recognized lyrics produce accompaniment only.

Select a local SF2/SF3/DLS bank in the MIDI/KAR settings, or use automatic system-bank discovery. FluidSynth synthesizes 44.1 kHz stereo; FFmpeg compresses the result to FLAC when available, otherwise WAV is retained. A saved KJ contains rendered audio and does not need the bank or synthesizer at playback time. Bank changes affect future conversions, not existing KJ files. Missing synthesis tools or a usable bank are reported as errors.

Windows build preparation includes FluidSynth with DLS support. On Linux install `fluidsynth` and a GM SoundFont (for example `fluid-soundfont-gm` on Debian/Ubuntu); on macOS, `brew install fluid-synth` is an option. DLS support depends on the installed engine. CLI overrides: `KARAJOY_FLUIDSYNTH` and `KARAJOY_SOUNDFONT`; the CLI does not read the GUI's bank preference.

## KaraJoy extensions and the KaraFun 2.3 baseline

KaraFun 2.3 is the intended comparison baseline, **not a verified compatibility specification**. Existing reference investigations include KaraFun Studio 1.20 resources and selected samples; those do not establish every feature of Player 2.3. The following table distinguishes implemented KaraJoy additions from parity work without claiming that every addition was absent from KaraFun 2.3.

| Area                                | KaraJoy implementation                                                                                     | Classification                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Native storage and tooling          | Documented KJ scene format, preserved source assets, inspect/convert CLI and synthetic fixtures            | KaraJoy-specific format and tooling; not a KaraFun format.                      |
| Linux-oriented desktop              | Electron application with Linux AppImage/DEB build paths, plus Windows/macOS configurations                | Platform/distribution direction beyond reproducing a Windows player.            |
| Visualization                       | Configurable built-in backgrounds, Butterchurn presets and a bounded independent MilkDrop interpreter      | KaraJoy implementation/extension; not proof of original preset fidelity.        |
| Import workflow                     | In-memory conversion, optional non-overwriting sidecar KJ export, MIDI rendered into portable audio assets | KaraJoy workflow; no claim that all source-format support is unique.            |
| Session workflow                    | Persistent performance queue, KJQ exchange, postpone/swap, singer/key/tempo settings                       | Implemented operator workflow; exclusivity versus 2.3 has not been established. |
| YouTube and break music             | Cached URL-based media preparation and a separate local intermission playlist                              | Additional KaraJoy workflows; exact 2.3 feature differences remain unverified.  |
| Lyrics, pitch, tempo, second screen | Implemented with independent rendering and DSP                                                             | Compatibility/common karaoke features, not claimed differentiators.             |

A verified feature-by-feature comparison would require a documented KaraFun 2.3 installation/reference corpus. KaraJoy does not provide KaraFun's commercial catalogue, service integration or a guarantee of pixel-/sample-identical playback.

## Limitations and remaining work

These are known gaps or validation tasks, not promised release dates:

- **KFN fidelity:** verify timing, coordinate mapping, transitions, text/sprite effects and font behavior against real reference playback. Unknown commands are not equivalent to supported effects merely because their source is preserved.
- **Unsupported rendering:** true 3D, KFN3 and complete original effect semantics are not implemented. The independent Canvas MilkDrop subset lacks full per-pixel mesh, custom shapes and original postprocessing semantics; Butterchurn does not establish exact KFN parameter mapping.
- **Audio quality and synchronization:** multi-track playback corrects media-element drift, not sample-accurate synchronization. Combining full alternative mixes can double instruments; there is no vocal separation. The pitch processor's nominal 65 ms compensation does not measure total device latency.
- **Lyric timing:** imported KFN/KAR endings may be approximate. Instrumental-break detection uses text timing, not audio-based vocal detection; incomplete timing limits outro detection.
- **Authoring:** no full karaoke editor or KFN export workflow is implemented.
- **Desktop validation:** broaden real Electron/device, multi-monitor, AudioWorklet, codec, high-resolution rendering and platform installer tests. Browser mocks and synthetic DSP tests do not certify these integrations.
- **Distribution:** validate complete release/update flows on target machines, tool bundling, signing and platform-specific packaging. DEB packaging needs appropriate maintainer metadata.
- **Project licensing:** no project-wide license grant is established here. Preserve third-party license notices, including the vendored visualization notices.

## Run and build

Development requires Node.js 22+, npm and a desktop environment. Initial installation/build may download dependencies and Electron tooling.

```sh
npm install
npm test
npm start
```

```sh
npm run build       # Linux AppImage
npm run build:deb   # Linux DEB
npm run build:win   # Windows x64 NSIS and portable; prepares external tools
npm run build:mac   # macOS configuration
```

Platform build configuration does not imply a tested or signed release. Keep Chromium sandboxing enabled.

Install FFmpeg with libvpx support for video conversion (`sudo apt install ffmpeg` on Debian/Ubuntu). Executable overrides are `KARAJOY_FFMPEG` and `KARAJOY_FFPROBE`. Windows packaging expects vendor FFmpeg resources and prepares FluidSynth/YouTube tools; source checkout tool availability is separate from packaged availability. See [build scripts](scripts/).

## Command-line tools

```sh
node src/cli.cjs kfn input.kfn output.kj
node src/cli.cjs cdg input.cdg audio.mp3 output.kj
node src/cli.cjs kar input.kar output.kj --soundfont bank.sf2
node src/cli.cjs inspect output.kj
node src/cli.cjs inspect-kfn input.kfn
node src/cli.cjs inspect-kar input.mid
```

The `kar` command also accepts MIDI input; omit `--soundfont` for automatic bank selection. Inspection does not synthesize MIDI audio. Output files are created exclusively: existing files are not overwritten. Core CLI parsing uses Node built-ins; synthesis/video conversion still need external tools.

## Verification

`npm test` runs the Node test suite in [test/](test/), covering containers, importers, timelines, DSP, queue/session state, mixing, output preferences, backgrounds, video/YouTube workflows and update validation. This is not an end-to-end Electron certification.

Optional MIDI integration tests use `KARAJOY_TEST_MIDI=1` and, if needed, `KARAJOY_TEST_SOUNDFONT`. Browser/UI Python scripts and historical result files are also in that directory; many use simulated IPC/audio and describe the UI of a particular release. Python is a test-tool requirement only for those scripts.

Generated demonstrations in [examples/](examples/) cover animation, CDG/KFN, sprites/pagination, instrumental breaks, media transitions and MilkDrop. Synthetic fixtures are not a substitute for reference-player comparisons.

## Ordered release history

The historical notes establish the following sequence. They are summaries of changes at the time, not restrictions on the current implementation.

| Version                 | Recorded milestone                                                                                                                                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0.2                     | Mixed-encoding KFN and video import.                                                                                                                                                                                                                                                       |
| 0.3                     | Duet layers and imported visual styles; KJ 1.1.                                                                                                                                                                                                                                            |
| 0.4                     | Animated media layers.                                                                                                                                                                                                                                                                     |
| 0.5                     | Independent vocal-line endings.                                                                                                                                                                                                                                                            |
| 0.6                     | Conversion progress reporting.                                                                                                                                                                                                                                                             |
| 0.7                     | Imported text fitting and timing diagnostics.                                                                                                                                                                                                                                              |
| 0.8                     | Live independent key adjustment.                                                                                                                                                                                                                                                           |
| 0.9                     | Native text effects; KJ 1.2.                                                                                                                                                                                                                                                               |
| 0.10                    | Sprites and Fixed/Preview pagination; KJ 1.3.                                                                                                                                                                                                                                              |
| 0.11                    | Highlighting overrides and synchronization guides.                                                                                                                                                                                                                                         |
| 0.12                    | Automatic instrumental-break progress.                                                                                                                                                                                                                                                     |
| 0.13                    | Enhanced KFN metadata, fonts and media effects; optional KJ 1.4 profile.                                                                                                                                                                                                                   |
| 0.14                    | Experimental independent MilkDrop subset; KJ 1.5.                                                                                                                                                                                                                                          |
| 0.15                    | DJ library and settings.                                                                                                                                                                                                                                                                   |
| 0.16                    | Performance queue and announcements.                                                                                                                                                                                                                                                       |
| 0.17                    | Queue drag-and-drop and announcement-time postponement.                                                                                                                                                                                                                                    |
| 0.18                    | Simplified DJ toolbar.                                                                                                                                                                                                                                                                     |
| 0.19                    | Compact queue and performance editor.                                                                                                                                                                                                                                                      |
| 0.20                    | Postponement during playback and pause.                                                                                                                                                                                                                                                    |
| 0.21                    | Audience fullscreen controls.                                                                                                                                                                                                                                                              |
| 0.22                    | Multi-fragment library search.                                                                                                                                                                                                                                                             |
| 0.23                    | Simplified library directory controls.                                                                                                                                                                                                                                                     |
| 0.24                    | Configurable library double-click action.                                                                                                                                                                                                                                                  |
| 0.25                    | Multiple simultaneous audio tracks.                                                                                                                                                                                                                                                        |
| 0.26                    | Animated idle background.                                                                                                                                                                                                                                                                  |
| 0.27                    | KaraJoy branding and application icons.                                                                                                                                                                                                                                                    |
| 0.28                    | Live and per-performance tempo sliders.                                                                                                                                                                                                                                                    |
| 0.29                    | Optional converted KJ sidecar saving.                                                                                                                                                                                                                                                      |
| 0.30                    | Individual audio-track gain controls.                                                                                                                                                                                                                                                      |
| 0.31                    | Queue-session persistence and KJQ import/export.                                                                                                                                                                                                                                           |
| 0.31.1                  | Confirmed clearing of pending performances.                                                                                                                                                                                                                                                |
| 0.32                    | Audio-output selection and manual visual synchronization.                                                                                                                                                                                                                                  |
| Current source (0.50.0) | Also includes KAR/MIDI synthesis, standalone video, Butterchurn/background controls, break music, YouTube integration and update handling. The former README did not establish the individual release versions for these additions; no intermediate version assignments are invented here. |

### Text particles (KJ 1.6)

Both KaraJoy and Studio support `drip`, `explode`, `sparks` (streaks), `glitter` (twinkling stars), `bubbles` (rising outlined bubbles), and `confetti` (rotating colored strips). Studio exposes these in Effects → Text, for a layer, row, or syllable. The nearest declaration replaces inherited effects; an empty array disables them. Up to six distinct types can be combined.

Common parameters: `trigger` (`start`/`end` of syllable), `duration` (100–5000 ms), `count` (1–96), `gravity` (−1200…1200), `speed` (0–800), `size` (1–16), `seed` (integer 0…4294967295), optional `color` (#RRGGBB or #RRGGBBAA), and `colorVariation` (0–100% hue rotation on the HSV wheel). Drip requires a color. Negative gravity lifts particles; bubbles rise by default. The `bubbles` effect accepts optional `shape`: `bubble` (default), `heart`, or `skull`. All three share the same motion and color parameters; hearts and skulls are font-independent vector silhouettes. Studio exposes this as the Kształt selector. White/gray stays achromatic under hue rotation. Effects use absolute song time and seeded randomness, so seeking produces the same result in the player and Studio. Requires manifest feature `text-particles-v1`.

## Why?

I own a library of karaoke songs stored in the proprietary .kfn file format. As the original application capable of playing these files has become outdated, and its latest version deliberately discontinues support for this format, a need has arisen to develop an alternative solution. Furthermore, the original application is exclusively available for Windows, limiting its accessibility across different operating systems. Developing a modern, cross-platform alternative would allow not only me but also the entire karaoke community to continue enjoying their existing karaoke libraries without the fear of losing access to them in the future, ensuring their long-term preservation and independence from proprietary, platform-specific software.

At the same time, this initiative presents an opportunity to develop a new, open karaoke file format that builds upon the concepts of the original while introducing innovative features and capabilities. Rather than simply replicating the functionality of the existing solution, the project aims to enhance the karaoke experience, overcome the limitations of proprietary formats, and establish an open, extensible foundation for future improvements driven by the needs and creativity of the karaoke community.

## Legal & disclaimer

KaraJoy is not affiliated with or endorsed by KaraFun/Recisio; "KaraFun" is a trademark of its respective owners.
KaraJoy reads container formats so you can convert **files you already have** for
personal use, and ships **no** copyrighted content. Recordings, lyrics and artwork
inside converted files remain the property of their rights holders — do not use this
tool to redistribute copyrighted material.