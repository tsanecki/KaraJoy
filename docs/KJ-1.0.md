# KaraJoy KJ 1.5 — draft specification

This is a versioned **draft**, not a frozen standard or verified superset of every KaraFun 2.x effect. Normative words MUST/SHOULD apply to the currently implemented subset below. The extension roadmap is not part of that subset.

## Container

`.kj` is a single ZIP archive (PK signature; no proprietary prefix). MIME: `application/x-karajoy` (project convention, not an IANA registration). Use UTF-8 filenames, relative paths with `/`, no directory traversal, no encryption or executable entries. Readers support STORE and DEFLATE, non-ZIP64, single disk. Writer uses STORE. JSON is UTF-8 without BOM. `manifest.json` and `scene.json` are mandatory at the root. Assets are under `assets/`; additional source material under `source/`. Reference implementation limit: 256 MiB total decompressed content, 4096 entries, 16 MiB per JSON document, 256 layers, 4096 px per canvas dimension. No external URLs, executable scripts, HTML or arbitrary shaders in songs. KJ 1.5 permits inert `.milk` assets parsed only by the bounded numeric interpreter described below. CRC32 and SHA-256 verify integrity, not authenticity.

Converted archives carry an optional empty root entry named `source-XXXXXXXXXXXXXXXX.xxh64`, where `XXXXXXXXXXXXXXXX` is the 16-digit lowercase hexadecimal XXH64 (seed 0) of the entire original input file. For CDG paired with audio, hash the graphics file. Readers can compare the marker using only the ZIP central directory. Older conversions may carry an empty `source-XXXXXXXX.crc` entry with the eight-digit lowercase hexadecimal CRC32 of the same input. KaraJoy accepts either marker for source matching and expects at most one. Native and older KJ archives may omit the marker.

## Manifest

```json
{
  "format": "KJ",
  "version": "1.0",
  "title": "Example",
  "artist": "",
  "scene": "scene.json",
  "assets": [
    {
      "id": "a0",
      "path": "assets/a0.wav",
      "name": "backing.wav",
      "mime": "audio/wav",
      "size": 123,
      "sha256": "<64 lowercase hex characters>"
    }
  ],
  "audio": [{ "asset": "a0", "role": "primary", "gain": 1 }],
  "requiredFeatures": ["timeline-v1", "lyrics-v1"],
  "extensions": {}
}
```

`format` MUST equal KJ. Version `major.minor`; unknown major MUST fail. Minor changes MUST remain backward compatible; features requiring new rendering behavior MUST be declared in `requiredFeatures`; an unknown required feature MUST fail. Unknown optional metadata may be ignored. IDs unique, safe ASCII. Asset SHA-256, byte count and MIME are required. Asset references use ID, never filesystem paths. Current feature names: `timeline-v1`, `lyrics-v1`, `cdg-packets`. Audio array MUST have at least one entry; first is default. `role` can describe primary, alternate, instrumental, lead-vocal, backing-vocal or other. Multiple independently selectable tracks are implemented; simultaneous mixing, offsets, gain automation and role-specific controls are future features. `gain` is reserved for mixer support (not applied in 0.1).

## Scene

Canvas `width`, `height` (positive integer logical pixels), `background` (CSS color). Layer array is back-to-front painter order. Coordinates use top-left origin, x right, y down; layer local origin is its center. All times are milliseconds from audio start, non-negative. `start` defaults to 0; `end` defaults to infinity. Default transform x=0, y=0, scaleX=scaleY=1, rotation=0 degrees clockwise, opacity=1. Rendering order: translate, rotate, scale, paint. Default layer width/height is scene size. Unknown layer types MUST fail unless `optional:true`. IDs unique.

| Type     | Fields                                                                                                                                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `solid`  | width, height, fill                                                                                                                                                                                             |
| `image`  | asset (image), width, height                                                                                                                                                                                    |
| `video`  | asset (video), width, height; audio-clock synchronized, muted; optional fit (`contain`), sourceOffset (seconds, default 0), loop (boolean, default false), holdLastFrame (boolean, default false); experimental |
| `text`   | text, fontSize, fill                                                                                                                                                                                            |
| `lyrics` | lines, fontSize, fontWeight, fontAsset (optional embedded font), fill, highlight, outline, outlineWidth, lookAhead, hold                                                                                        |
| `cdg`    | asset (application/x-cdg), width, height; CD+G packet stream                                                                                                                                                    |

Lyrics `lines` contain `start`, `end` and `segments`, each with `text`, `start`, `end`, optional fill/highlight/animations. Segment intervals MUST be inside their line interval. Preserve whitespace in text. Lines appear `lookAhead` ms before onset and remain `hold` ms after end. Concurrent visible lines stack around layer center. Highlight wipes left-to-right proportionally across each segment; after its end it stays highlighted while line visible. Multiple lyric layers enable independent singers/positions. Text layout is a basic canvas implementation, not yet full Unicode shaping across segment boundaries or KFN-identical line placement.

## Animation

Every supported layer and lyric segment can have `animations` (array). Each item has `property` (x, y, scaleX, scaleY, rotation, opacity) and `keys`: strictly increasing `t` (ms from song start), finite numeric `value`, optional `easing` for the interval following the key: linear (default), step, ease-in, ease-out, ease-in-out. Before first/after last key clamp to endpoint. Segment transforms are relative to its laid-out position. No executable expressions. Unknown properties must fail unless `optional:true` (and are ignored in that case).

```json
{
  "id": "verse",
  "type": "lyrics",
  "x": 640,
  "y": 410,
  "fontSize": 64,
  "fill": "#ffffff",
  "highlight": "#ffe25a",
  "lookAhead": 1000,
  "animations": [
    {
      "property": "opacity",
      "keys": [
        { "t": 0, "value": 0 },
        { "t": 1000, "value": 1 }
      ]
    }
  ],
  "lines": [
    {
      "start": 2000,
      "end": 3800,
      "segments": [
        { "text": "Ka", "start": 2000, "end": 2500 },
        { "text": "raJoy", "start": 2500, "end": 3800 }
      ]
    }
  ]
}
```

## CD+G profile

The importer stores the original `.cdg` stream as an asset and the original companion audio as another asset. Each packet is 24 bytes, 300 packets/second, 300x216 backing grid with 288x192 visible area. The renderer implements memory/border preset, normal/XOR tiles, palette loads, transparency and scroll preset/copy. Seek backwards resets and replays packets. No OCR and no editable lyric recovery. CDG parity/CRC and multi-channel CDG are not checked/implemented; real-world graphics comparison pending. Source: https://jbum.com/cdg_revealed.html

## KAR import profile

Standard MIDI File formats 0/1 with PPQ timing. The importer maps FF 01 Soft Karaoke and FF 05 lyric events to native lyric layers using the global MIDI tempo map. Syllable onsets are taken from the file; ends, line wrapping and pagination are inferred. Title, artist and language metadata are taken from recognized karaoke tags. Audio is rendered offline through FluidSynth with a selected or system bank and embedded as an ordinary FLAC (or PCM WAV) asset. The original source is stored inertly in `source/original.kar` and described by optional `extensions.source` (`format: "KAR"`, `originalKar` and `warnings`) and `extensions.karMetadata` (language, encoding, lyric track/event, duration, synthesizer and bank basename). A SoundFont is never embedded, nor is MIDI interpreted during KJ playback. No new required feature or KJ schema version is introduced. Existing players and Studio can decode the generated archive using native audio, lyrics and pagination. Unsupported MIDI timing/container variants fail explicitly.

## KFN import profile

KFNB and compatible ZIP input; AES-128-ECB local resources with embedded key. KFN3 not supported. Song.ini TextN/SyncN centiseconds are converted to segments. Timing endpoints are inferred from the next marker; last endpoint +600ms. Each INI line is decoded as strict UTF-8 with Windows-1250 fallback; UTF-16 BOM supported. This handles mixed encodings observed in real KFN. Each textual section is a separate lyrics layer. Raw Song.ini and extracted assets such as fonts and unrecognized resources (binary MIME) are retained by default. Declared VideoFile effects are mapped to video backgrounds (compatible H.264 streams remuxed to MP4 and other non-WebM streams transcoded to VP8/WebM with local FFmpeg; one converted asset is shared by every layer referencing that source, and the original is retained only when conversion fails); otherwise the first image is mapped. The app and CLI stop the video encoder after 15 minutes without forward progress. Video/image alpha animation is partially mapped as described below; RGB tint and exact placement semantics are not yet mapped. Track ordering uses General.Source when recognized. Original asset names recorded. Original INI kept under source/Song.ini, warnings recorded in extensions.source. This is a **lossy visual conversion**, not faithful effect conversion. Raw source retained for remapping, not executed or interpreted during KJ playback. Unknown source effects are not silently claimed as supported. Sources: https://www.ulduzsoft.com/2012/10/reverse-engineering-the-karafun-file-format-part-1-the-header/ and parts 2–4; https://karaboss.lacharme.net/en/docs/karaboss-documentation/kfn/.

## Extension roadmap (not yet implemented)

Before freezing KJ 1.0, define feature profiles for exact KaraFun-style pagination and timing, per-line/syllable appearance states, style transitions, masks/wipes, gradients, shadows/glow, image transitions, paths, groups/nesting, clipping, compositing/blend modes, vector shapes, sprites, video loops/crops, embedded font mapping, audio mixing/pan/offset/gain envelopes, cue markers and beat grid. Generic typed keyframes and scene extensions should cover these without a new archive layout. Effects with unknown semantics should be investigated using real KFN fixtures and reference renders. Unsupported required features must fail; do not silently flatten the effect. Optional future extension: a synchronized pre-rendered visual video for faithful playback when a source can be legally rendered, with loss of editability explicitly recorded.

Conformance gates: valid KJ roundtrip and integrity; deterministic animation evaluation at arbitrary timestamps; representative real CDG graphics comparison; KFN effect inventory and reference frames; Linux Wayland/X11 and Windows/macOS GUI playback tests. Do not label the format a verified KaraFun 2.x superset until all known source effects are representable and conversion tested.

## Draft KJ 1.1 visual-style-v1 (KaraJoy 0.3)

When `visual-style-v1` is required, lyric layers support optional `fontFamily` (system font; embedded font takes precedence), `alignment` (`left`, `center`, `right`), `activeOutline`, `fadeIn`/`fadeOut` (milliseconds), and `enterOffsetY`/`exitOffsetY` (logical pixels). Row visibility is from start minus lookAhead through end plus hold. Fade ramps are linear from the visibility boundaries, row translation interpolates from enterOffsetY to zero before onset and zero to exitOffsetY after end. Image `fit: contain` preserves aspect ratio. Existing 1.0 readers must reject this required feature rather than silently dropping style. KFN import maps RRGGBB[AA] colors, declared LibImage opacity, and approximates font size, frame width, offsets and PlainBottomToTop; these mappings are not verified against KaraFun renders. `extensions.timingIssues` records unmatched source row indexes, text, segment counts and unused timestamps; no invented starts are assigned. Original Song.ini remains preserved. 1.0 songs still load in 0.3.

## KaraJoy 0.4 import profile (KJ 1.1 unchanged)

KFN `ChgColFilter` (video) and `ChgColImageColor` (image) become ordinary `opacity` animations in KJ. Initial alpha comes from `Filter` or `ImageColor`, respectively. `AnimN=<centiseconds>|<effect>:TargetColor=#RRGGBBAA,FadeTime=<duration>` is provisionally interpreted as a linear ramp beginning at the event timestamp, with duration in seconds. FadeTime units and source layer ordering are not confirmed against KaraFun 2. For interrupted fades, the current interpolated opacity becomes the next ramp start. For instantaneous changes at nonzero times, a preceding key at t-1 ms with step easing holds the previous value. Layers are drawn in array order from back to front; KFN import provisionally preserves section order. Non-white RGB tint and unknown commands are retained in the source INI with diagnostic warnings. The native KJ timeline is independent of KFN. No format version bump or new required feature is needed beyond existing `timeline-v1` and `visual-style-v1`.

## KaraJoy 0.5 import profile (KJ 1.1 unchanged)

KFN `SyncN` markers provide onsets; the prior next-onset endpoint inference is refined for ID=1 moving lyric layers at a line boundary. For a final segment spanning at least 6000 ms to the next line (3000 ms if one or more blank source rows separate the lines), its inferred end is capped at onset + 1500 ms and its row end recomputed. Static Still layers, ID=2 credits, intra-line segments and normal gaps are unchanged. Every modified endpoint is recorded in optional `extensions.inferredLineEnds` with section, layer, source row index, start, originalEnd, end and blankRow. This is an import heuristic; native KJ explicit durations and overlapping singer layers are honored. Reimport old KFN conversions to apply the policy. Exact original note-off semantics remain unverified.

## Draft KJ 1.2: text-effects-v1 (KaraJoy 0.9)

KJ 1.2 keeps the ZIP container and prior profiles. New lyric layers may declare `textEffects` only if `requiredFeatures` includes `text-effects-v1`. Older readers reject this feature; 0.9 still reads KJ 1.0 and 1.1. New conversions default to 1.2. The scene uses native numerical data; no KFN interpreter or expression evaluation is needed during playback.

`textEffects` fields (all optional):

- `aspectRatio` (0.1–10): horizontal glyph scale; `depth` (-1000–1000): relative depth in logical units. Pseudo-perspective scale is `clamp(1/(1+clamp(depth,-120,600)/160),0.2,4)`; no true 3D mesh, camera or occlusion.
- `offsetX`, `offsetY`: local pixel displacement relative to base layer; `highlightMode`: `wipe` (progressive) or `block` (whole segment at onset).
- `frame`: `outline`, `none`, `shadow`, `glow`; `lineCount`: maximum visible rows (1–64). Full source Preview/Fixed pagination was not implemented in the 1.2 profile; see 1.3 below.
- `trajectory`, `activeEffect`: a curve object with `duration` (ms, 1–60000), `anchor` (0–1), `repeat` (`once` or `repeat`), `points` (2–1024 arrays of `[phase,x,y,z,rotation]`, strictly increasing phase 0 to 1; finite values, bounded +/-10000, x/y logical pixels, z relative depth, rotation degrees). Linear interpolation between samples. Row trajectories use visibility lead-in to onset anchor, then advance until the row end plus hold. Active effect is sampled only while the segment is active, by elapsed time divided by duration, clamped or repeated; outside this interval it is neutral. Segment effects transform around segment center. No execution of source expressions.
- `events`: sorted array (max 4096) of `{property,value,t,duration,easing}`; t/duration in ms (duration 0–60000). Properties: aspectRatio, depth, offsetX/Y, fill, highlight, outline, activeOutline, highlightMode, trajectory, activeEffect. Colors are hex RGB/RGBA; numeric and color fields interpolate, discrete fields switch at the end of the event. New events interrupt from the previously evaluated state. Easing: linear, smooth, falling, fallingBouncing, bend1/3/5, bounce1/3/5. These are native approximations, not verified KaraFun interpolation curves. Unknown optional fields are ignored.

Example (native KJ data, not a KFN preset identifier):

```json
{
  "aspectRatio": 1.2,
  "highlightMode": "block",
  "frame": "glow",
  "activeEffect": {
    "duration": 300,
    "anchor": 0,
    "repeat": "once",
    "points": [
      [0, 0, 0, 0, 0],
      [0.5, 0, -12, -15, 0],
      [1, 0, 0, 0, 0]
    ]
  },
  "events": [
    {
      "property": "highlight",
      "value": "#FF8000FF",
      "t": 5000,
      "duration": 600,
      "easing": "smooth"
    }
  ]
}
```

KFN importer: the 12 text trajectories and 17 active effects listed in the supplied Studio Effect Lab are translated into native samples by `src/kfn-effects.cjs` (bounded fixed numerical functions, not dynamic expression evaluation). Source values/IDs and unknown events remain in the retained Song.ini. Axis magnitudes, four serialized multipliers, source time unit, phase/loop semantics and perspective are provisional. ChgFloatAspectRatio, ChgFloatOffsetX/Y/Z, ChgColActiveColor/InactiveColor/FrameColor/InactiveFrameColor, ChgBoolIsFill, ChgTrajectory and ChgSelTextEffect are supported for recognized parameter spellings; only aspect ratio changes have a real uploaded KFN example so far, others use synthetic fixtures. TransTime/FadeTime interpreted as seconds; unknown event encodings produce diagnostics. Frame width and font sizing retain prior heuristic. Sprites and exact pagination were out of scope for 1.2; see 1.3 below. True 3D, exact typography and remaining non-text effects are still out of scope. This is not a verified KaraFun 2.x superset. Reimport original KFN to get new effects; older KJ files stay readable without conversion.

## Draft KJ 1.3: sprites-v1 and pagination-v1 (KaraJoy 0.10)

KJ 1.3 is backward compatible in the 0.10 reader. New features MUST be declared in `manifest.requiredFeatures`. Existing 1.0–1.2 layers without the new fields behave as before. No executable expressions or runtime KFN interpretation.

### Sprite layers

A sprite layer MUST have `type: "sprite"`, an image `asset` ID, unique `id`, and `start`/`end` in milliseconds (0 <= start < end); visibility is the half-open interval [start,end). `x`, `y`, `scaleX`, `scaleY`, `rotation`, `opacity` and ordinary `animations` have their existing meanings. Optional `width` and `height` (positive logical pixels up to 8192) default independently to the image's intrinsic dimensions. Coordinates locate the center of the sprite. `fadeIn` and `fadeOut` (milliseconds from 0 to interval duration) multiply base opacity; if fades overlap, the smaller alpha applies. Optional `colorKey` is #RRGGBB; exactly matching source pixels are made transparent without altering alpha of other pixels. Use embedded PNG alpha for smoother edges.

`entry`, `motion`, `exit` are optional curve objects: `duration` (0–600000 ms), `points` (2–1024 arrays of `[phase,scaleX,scaleY,rotation,x,y]` with finite values, increasing phase from 0 to 1 inclusive; magnitudes <= 100000). Rotation is degrees, x/y are relative logical pixels. The values between samples are linearly interpolated. Zero duration means no transform. Entry advances from phase 0 to 1, exit from 1 to 0; entry/exit curves SHOULD end at neutral scale 1, rotation/translation 0 (a full revolution is equivalent to neutral). The entry duration is clipped to the interval and exit to remaining duration. Motion starts after entry unless `motionDuringTransitions: true`, then it runs for the entire interval. If `motionLoop: true`, sample motion at elapsed modulo curve duration, otherwise clamp phase to 1. If motion does not run during transitions, freeze motion at the start of exit. Multiply scales, add relative translations and rotations, multiply fade opacity. Apply sprite transform inside the base layer transform. All values are evaluated from the current song timestamp, not incrementally; operator and audience use the same evaluation. Random animations are stored as sampled curves, not random expressions.

Example:

```json
{
  "id": "star",
  "type": "sprite",
  "asset": "a1",
  "start": 1000,
  "end": 5000,
  "x": 900,
  "y": 200,
  "fadeIn": 200,
  "fadeOut": 300,
  "entry": {
    "duration": 200,
    "points": [
      [0, 0, 0, 0, 0, 0],
      [1, 1, 1, 0, 0, 0]
    ]
  },
  "motion": {
    "duration": 1000,
    "points": [
      [0, 1, 1, 0, 0, 0],
      [1, 1, 1, 360, 0, 0]
    ]
  },
  "motionLoop": true
}
```

### Text pagination

An optional `pagination` on a `lyrics` layer requires `pagination-v1`. It contains `lineCount` (integer 1–64), `fixed` and `preview` (booleans), and optional sorted `events` (up to 4096) with `{t,property,value}`. `t` is nonnegative milliseconds; property is `lineCount`, `fixed` or `preview`, value matches that property's type. Same-time events apply in array order. Changes are instantaneous. The `pagination` object takes precedence over the older `textEffects.lineCount` cap. Layers with no pagination use the old rolling algorithm.

Native layout policy in this draft:

- Select a page containing a row being sung, otherwise the earliest row within its original visibility interval. If no row is visible, draw no rows. Normal pages consist of `lineCount` consecutive rows. Rows whose end + hold has passed are not drawn; upcoming rows on the selected page are visible without active highlighting. Timing comes from existing rows and segments; no invented timestamps.
- With `fixed`, slots for all `lineCount` rows are reserved, including blank slots. With neither fixed nor preview, remaining rows are centered dynamically.
- With `preview` and lineCount >= 2, divide the screen into alternating blocks of ceil(lineCount/2) and floor(lineCount/2) rows. Show current and next block in fixed positions, replacing the finished block on the next page. A block keeps its position when it becomes current. Preview with one row behaves like a single normal page. The configured lineCount is the total slot budget.
- Pre-onset page/preview rows are drawn at their neutral transform and full opacity, then active row appearance/trajectory applies. Rows use their existing hold/fade-out. A page is recomputed at seek or mode change, without external state. Preview placement and page selection are KaraJoy-defined, not confirmed KaraFun semantics; cross-page overlap within one lyric layer is not guaranteed. Independent singer layers retain independent timing.

Example: `{"lineCount":4,"fixed":true,"preview":false,"events":[{"t":8000,"property":"preview","value":true}]}`.

### KFN mapping

From the supplied Studio 1.20 sample and language resources: `MoveSprite` action (`ID=21` typically) parameters `LibFile`, `DisplayTime`, `XOffset`, `YOffset`, `ZoomScale`, `Transparency`, `FadeInTime`, `FadeOutTime`, `StartEffect`, `Effect`, `EndEffect`, `EffectLoop`, `EffectInStartEnd`. Transparency is percent visibility (0 invisible, 100 fully visible). `ColorKey` maps exact RGB; `AntiAliasColor` is not mapped. Source event timestamps are interpreted as centiseconds; durations as seconds. Coordinates are provisionally treated as absolute 640x480 reference positions and converted to the 1280x720 KJ scene; source preset argument interpretations (speed, X, Y, rotation) and scale mapping are provisional. All 7 entry/exit and 14 trajectory names map to native samples; unknown ones are omitted with diagnostics. `RandomShake1/2/3` use deterministic seeded noise rather than attempting to replicate the original RNG. Multiple actions separated by `|` at one time are parsed for these features. `Preview`, `Fixed`, `LineCount`, `ChgBoolPreview:TargetBool`, `ChgBoolFixed:TargetBool`, `ChgLineCount:LineCount` map to native pagination. Imported settings are approximate; exact source page boundaries and transitions need reference playback. No original executable or artwork included in the release. Original Song.ini preserved in each imported song.

## Draft KJ 1.4: media-effects-v1 (KaraJoy 0.13)

Existing KJ 1.0–1.3 is unchanged. For new rendering behavior, `manifest.version` MUST be 1.4 or newer in major 1 and `requiredFeatures` MUST include `media-effects-v1`. New conversions without this profile can remain at 1.3. Readers that do not support the profile MUST reject it rather than silently omit effects. New metadata fields are optional and do not by themselves require 1.4.

### Optional KFN conversion provenance

`extensions.kfnHeader`: ordered records `{tag,type,value,rawBase64?}` for typed header fields (type 1 unsigned integer, type 2 decoded string with original base64 bytes). FLID is redacted to `{tag,type,keyPresent,length}`; no embedded AES key is serialized. Unknown tags are retained. The reference importer bounds the binary header to 4 MiB. `extensions.kfnMetadata`: recognized metadata; `extensions.kfnMetadataOrigins`: field-to-source mapping (`Song.ini` or `header`). Blank INI values fall back to header. Header GNRE 0xffffffff is normalized to -1 in metadata, raw header still preserved. INI values are retained as strings, numeric header fields as numbers. `extensions.kfnAudio`: raw `source`, `headerSource`, `selection` (`Song.ini`, `header`, `fallback`), optional declared count and ordered `tracks` records `{index,name,raw,flags,asset?}`. These descriptors preserve evidence, not asserted vocal roles. The first entry in `manifest.audio` is still primary, others selectable alternates. No native mixing behavior has been added. Font references continue to use existing `fontAsset`.

### Native media timeline

`mediaEffects` is valid only on image, video or solid layers. It contains `events` (required array, max 4096), optional `tint` (hex RGB/RGBA; RGB used for multiplication), `blend` (`source-over` or `lighter`), `fill` (solid only, hex RGB/RGBA), `initialImage` (image only: image asset ID or null). If `initialImage` is omitted, the layer's `asset` is the starting image. If null, no image is shown before its first event. An image layer still has a valid image `asset` for validation. Each event contains `{property,value,t,duration,easing}`; times/durations in ms, duration 0–3600000, sorted by t and stable source order at equal t. Easing names match `text-effects-v1`.

| Property             | Value and behavior                                                                                                                                                                                                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image`              | Image asset ID or null; image layers only. Additional `transition`: `cut`, `crossfade`, `left`, `right`, `up`, `down`. Slides translate both images by layer width or height and clip to layer bounds. `cut` is immediate. If interrupted, the previous target is the new outgoing image. |
| `tint`               | RGB channels multiplied into the media pixels; original pixel alpha unchanged. Interpolated channel-wise; alpha of KFN media colors imported separately as ordinary layer opacity keyframes.                                                                                              |
| `fill`               | Solid layer fill, interpolated RGBA.                                                                                                                                                                                                                                                      |
| `offsetX`, `offsetY` | Numeric layer-local displacement, absolute value <=4096, interpolated; applied after ordinary layer transforms.                                                                                                                                                                           |
| `blend`              | `source-over` (normal) or `lighter` (additive), duration 0.                                                                                                                                                                                                                               |

Interrupted numeric/color ramps start at the prior interpolated value. All evaluation uses absolute song time and is deterministic under seek. Native example:

```json
{
  "id": "bg",
  "type": "image",
  "asset": "a1",
  "x": 640,
  "y": 360,
  "width": 1280,
  "height": 720,
  "fit": "contain",
  "mediaEffects": {
    "initialImage": "a1",
    "events": [
      {
        "property": "image",
        "value": "a2",
        "t": 3000,
        "duration": 1500,
        "easing": "smooth",
        "transition": "left"
      },
      {
        "property": "tint",
        "value": "#FF9060",
        "t": 6000,
        "duration": 1000,
        "easing": "linear"
      }
    ]
  }
}
```

KFN translation uses `ChgBgImg:LibImage=...,Effect=...,TransitionTime=...,TransType=...` (confirmed in Studio sample), `ChgColImageColor`, `ChgColFilter`, `ChgColColor`, `ChgFloatOffsetX/Y`, `ChgAlphaBlending` when recognized. `NoTransition` -> cut; `AlphaBlending` -> crossfade; `MoveLeft/Right/Top/Bottom` -> slides. `Opacity` -> normal; `Additive` -> additive (negative modes unsupported). Time markers are centiseconds; TransitionTime, TransTime and FadeTime assumed seconds. Offset scaling, precise ordering, interpolation and blending are not verified against original playback. Dynamic solid fill is mapped to a separate solid layer underneath its image. Unknown/missing resources and unsupported events are reported. This section supersedes the older opacity-only conversion limitations described above, not the general compatibility caveats.

## Draft KJ 1.5: milkdrop-v1 (experimental KaraJoy 0.14)

A song with a `visualization` layer MUST use `manifest.version` 1.5 or newer in major 1 and list `milkdrop-v1` in `requiredFeatures`. Other songs retain their previous version. Readers lacking the feature reject it. Standard layer transforms and layer order still apply. The only implemented engine is `milkdrop-subset-v1` (not a complete MilkDrop implementation).

```json
{
  "id": "milk0",
  "type": "visualization",
  "x": 640,
  "y": 360,
  "width": 1280,
  "height": 720,
  "visualization": {
    "engine": "milkdrop-subset-v1",
    "presetAsset": "a3",
    "blend": "lighter",
    "zoom": 1,
    "aspect": 1,
    "offsetX": 0,
    "offsetY": 0,
    "grayscale": 0,
    "opacity": 1,
    "tint": "#FFFFFF",
    "waveMode": -1,
    "events": [
      { "property": "preset", "value": "a4", "t": 12000, "duration": 0 },
      { "property": "grayscale", "value": 1, "t": 18000, "duration": 2000 }
    ]
  }
}
```

`presetAsset` is null (no drawing) or a local asset id of MIME `application/x-milkdrop`, at most 256 KiB. Original `.milk` bytes are retained. The renderer reads a single `[presetNN]` section as numeric configuration and bounded numeric expressions; it never evaluates JavaScript or arbitrary GLSL/HLSL. No access to files, DOM, network, OS, recursion, loops, or property lookup. Assignment identifiers have 1–32 ASCII letters/digits/underscores, starting with a letter. Supported arithmetic: `+ - * / % ^`, unary `+ -`, parentheses, whitelisted numeric functions (sin, cos, tan, abs, sqrt, sqr, pow, min, max, floor, int, log, exp, atan2, atan, above, below, equal, sign, if). Undefined variables read as zero; nonfinite results become zero; values are limited to ±1e9. This grammar and precedence are an approximation of EEL. Each script block is bounded to 128 assignments, 4096 tokens overall, 256 tokens per expression and nesting depth 32. Unsupported blocks are skipped, with import warnings. Four custom waves and four visualization layers maximum. Renderer caps point counts according to expression cost. A general MilkDrop engine may be added as a distinct feature later.

`blend` is `source-over` or `lighter`. Zoom 0.05–10; aspect 0.1–10; offsets ±4096 logical pixels; grayscale and opacity 0–1; tint six-digit RGB; waveMode -1 uses preset mode, 0 uses approximate circle and other numeric modes approximate line. Events are ordered by absolute song milliseconds, same-time events retain source order. At most 1024 events per layer; duration 0–3600000 ms. Properties: `preset` (asset id or null), `waveMode`, `zoom`, `aspect`, `offsetX`, `offsetY`, `grayscale`, `opacity`, `tint`. Preset/wave mode changes are instantaneous; numeric and tint changes interpolate linearly. `preset` maps to the active presetAsset field. The initial and animated filter alpha convention for KFN is provisional. Unrecognized KFN commands and flags remain in source/Song.ini, not executable scene fields.

Audio is the operator output after pitch processing when available. The analysis and feedback state are transient, not stored in KJ. Layer timeline state is reproducible on seek; the feedback image and accumulated preset variables are history-dependent. Renderer resets on rewind or large forward jump and does not reconstruct historical frames. Audience uses the same sanitized analysis frame, not a second audible player. Full MilkDrop 1/2 compatibility and GPU rendering are not claimed.

### Empirical KFN diagonal-motion and font profile

The optional KFN compatibility profile `kfnLayout: "diagonal"` uses `kfnMotion: {x,y}` in logical scene pixels per second. It is generated only for static ID=1 standard diagonal trajectories without pagination or animation events, with the first source multiplier in 0.25–4 and other multipliers equal to one. The four directions are mirrored around the scene axes. The row enters up to `lookAhead` ms before onset, travels with independent, constant velocity, and uses the existing fade/hold bounds. It is not recentered based on other visible rows. The model was estimated on a 1280×720 normalized stage; nominal speed 32 px/s horizontally and 48 px/s vertically, look-ahead 5000 ms, Y origin offset equivalent to one third of a second, horizontal glyph scale 0.65. These are calibration values, not a decoded Studio specification. Generic sampled curves remain in `textEffects` for unsupported cases and older readers.

The optional `fontStyle` field is `normal` or `italic`. Legacy packed source font values 0x100–0x3FF whose low byte is 1–160 are provisionally interpreted as a size plus 0x100 bold and 0x200 italic flags. Packed values outside the recognized range retain the previous fallback. Diagonal text uses the calibrated scale 42 logical pixels per 22 source size units, including unflagged sizes. The renderer uses the requested system font (serif fallback for common serif families) or the embedded font; exact metrics depend on available fonts. Full block highlight in this profile draws the active color directly, preserving italic overhang. For `ZoomOutAndIn` / `ZoomInAndOut`, the first positive source multiplier scales the duration (bounded 0.25–4); the existing escape curve and hide-after semantics remain. In the diagonal profile the escape originates from the stage centre on both axes.

A KFN with an authored color-only background imports a solid layer, not an arbitrary unreferenced image; KFN base background defaults to black. Background selection is an application preference, not part of a KJ song. By default file backgrounds are preserved and the configured visualization is used only when there is no authored background layer. The optional `background.source: "none"` ignores image/video/solid/visualization background layers in a timed-lyrics scene or KFN-origin song (except CDG and standalone video), uses a black base, and permits the separately selected built-in animation, MilkDrop/Butterchurn preset or no visualization. Lyrics, text and sprites remain visible. Background settings travel in the existing clock IPC and do not modify any KJ asset or effect. A previously saved `lyrics.kfnPresentation: "minimal"` is migrated to disabling file backgrounds unless a background source was explicitly selected; the original instrumental gap indicator and threshold are independent of background settings. The gap model still uses inferred note ends; no new audio/syllable onset correction is claimed.

Reimport source KFN for the new stored font/motion data. Existing KJ remains readable, and older readers can fall back to their generic sampled curves for the optional diagonal profile. The profile does not yet cover arbitrary trajectory events, exact source fade/zoom curves, non-unit depth or a verified cross-platform reference font rasterizer.

## KJ 1.6 — native text particles (`text-particles-v1`)

Files using `particles` MUST declare version 1.6 or higher and required feature
`text-particles-v1`. Earlier readers reject this required feature. No archive or
asset-layout changes are needed. Existing files are unchanged.

A lyric layer, line or segment MAY declare a `particles` array. The nearest
array wins (segment, then line, then layer); `[]` disables inherited particles.
Line/layer declarations are defaults applied independently to each syllable,
not a single emitter spanning the entire line. At most one `drip` and one
`explode` effect may occur in an array. Maximum 4096 declarations per layer.

| Field      | Meaning / default                            | Bounds                   |
| ---------- | -------------------------------------------- | ------------------------ |
| `type`     | `drip`, `explode`, `sparks`, `glitter`, `bubbles` or `confetti` | Required |
| `shape`    | `bubble` (default), `heart`, `skull` or `star` | Only for `bubbles`        |
| `trigger`  | `start` or `end` of segment; default `end`   | Song time                |
| `duration` | Lifetime including emission, default 1600    | 100–5000 ms              |
| `color`    | Droplet color, required for `drip`           | `#RRGGBB` or `#RRGGBBAA` |
| `count`    | Droplet count (24) or fragment budget (48)   | Integer 1–96             |
| `seed`     | Reproducible variation, default 42           | Unsigned 32-bit integer  |
| `gravity`  | Downward acceleration, default 320           | 0–1200 logical px/s²     |
| `speed`    | Explosion radial velocity scale, default 180 | 0–800 logical px/s       |
| `size`     | Droplet radius scale, default 4              | 1–16 logical px          |

Unknown fields/types fail validation. `speed` has no effect on drips; `size`
and `color` have no effect on explosion fragments, which retain the rendered
text's colors, outline and highlighting. These fields are allowed for sharing
preset parameters, not interpreted as additional effects.

Drips overlay intact text and emit during the first 55% of their lifetime.
They start along the syllable's lower region; this is a stylized overlay, not
fluid simulation. Explosions replace the syllable from their trigger onward
with rotating triangular clips of the actual rendered glyphs, cutting through
letter interiors. A bounded rectangular tessellation uses approximately the
requested fragment budget (at least two triangles). The intact syllable does
not reappear when the explosion ends. Later seeking before the trigger restores
it. Counts include cells that may contain only whitespace.

Position, rotation and opacity are pure functions of absolute song time,
segment onset and seed, independent of frame history. Coordinates are local to
the transformed syllable and inherit existing row/layer visibility and fades.
Authors MUST allow sufficient row `hold` and layer `end` for particle tails;
this profile does not extend pagination or layer lifetimes automatically.
Defaults and existing transforms/highlighting apply on both stage displays.
Automatic effects based on lyric words are a KaraJoy Player playback preference.
KJ files store the explicitly authored `particles` declarations.

Example segment:

```json
{
  "text": "JOY",
  "start": 2000,
  "end": 3000,
  "particles": [
    {
      "type": "drip",
      "trigger": "start",
      "color": "#94ff20",
      "duration": 3000
    },
    { "type": "explode", "trigger": "end", "count": 80, "seed": 123 }
  ]
}
```

Generate the original synthetic 28-second demonstration with
`node examples/generate-text-particles.cjs`; play `examples/text-particles.kj`.
The demo includes blue water, red blood, green acid, torn syllables and combined
effects. No KaraFun effect mapping or Studio editor support is implied.

### KFN travel and image transition compatibility extension

The optional required features `media-transitions-v2` and `kfn-motion-v2` extend the KJ 1.x profiles without changing existing native KJ files. Readers which do not recognize these feature names reject the file rather than silently play an incomplete scene. Newly imported files using the media extension still require `media-effects-v1` and KJ 1.4 or newer; text travel requires `text-effects-v1` (KJ 1.3 or newer).

**`media-transitions-v2`:** image events additionally accept `fade`, `zoom-in`, `zoom-out`, `zoom-in-fade`, and `zoom-out-fade`, corresponding to KFN `Fade`, `ZoomIn`, `ZoomOut`, `ZoomInFade`, and `ZoomOutFade`. Unlike `crossfade`, these transitions use the outgoing asset up to the eased midpoint and the incoming asset afterwards. With eased progress a in [0, 1], let d = abs(1 - 2a). Fade variants use opacity d; pure zooms use opacity 1. Zoom-out shrinks/grows by d; zoom-in uses bounded scale 1 + 40(1 - d)^3 to accelerate toward the midpoint. The scale is applied around the centre of the fitted image, clipped to layer bounds. A zero-duration event is immediate. Interruption continues to use the previous target as the outgoing asset. An unknown transition or invalid duration with a resolved target produces a diagnosed cut instead of dropping the image change. Missing/ambiguous targets still produce a diagnostic rather than introducing an unrelated image. KFN ID=51 image layers now use `fit: "stretch"` as observed in the supplied reference playback; native image layers and imported video fit are unchanged.

**`kfn-motion-v2`:** KFN lyric layers with the source provenance and supported unpaginated ID=1 presets can have `kfnLayout: "fall"` (PlainTopToBottom) or `"perspectiveTravel"` (BackToFront1). Both require finite `kfnSpeed` in [0.25, 4], finite `lookAhead` in [0, 60000] ms, and the perspective profile additionally requires `kfnDepthFactor` in [0.25, 4]. Timing uses the midpoint of the first and last segment onsets, not the next row's start or the number of neighbours. The vertical travelling baseline moves at 48 scene pixels/sec times speed, with origin 88 pixels above the layer centre. For the perspective profile, elapsed seconds relative to that midpoint determine a bounded reciprocal scale and upward travel; rows leave at the stage boundary, not immediately at the next vocal onset. These are calibration models on a 1280×720 normalized stage; they are not a decoded Studio projection specification.

In these profiles, the recorded Studio aspect parameter is interpreted as height/width, and Neon uses both an outline and dark glow. Move* effects in the vertical profile produce bounded, accelerating per-segment native curves which do not snap to the original position at the next cue. JumpOneTime/PushOneTime with explicit four parameters in the perspective profile interpret the first parameter as speed and fourth as depth; a returning one-shot curve finishes even if the next segment begins. The vertical profile's file-controlled fill has a calibrated whole-segment colour switch; explicit user-selected fill overrides still use their native modes. The previous KFN diagonal, scroll, pagination, native KJ text and media profiles remain readable.

These mappings were compared with synchronized captures of two supplied KFN files. The transition asset selection, timings and round-trip data are tested. The scale, glyph metrics, colour timing, fading and depth values are empirical and may need further calibration for other Studio presets or fonts. The files should be reimported from KFN with the updated reader; existing KJ files cannot recover omitted source events automatically.


### KFN backing vocals with explicit stanza separators

Required feature `kfn-separated-pairs-v1` (KJ 1.3+ with `text-effects-v1`):
`kfnLayout: "voicePairSeparated"` denotes a static imported ID=2 backing
track, with preview/fixed disabled, a lower-stage offset, distinct active and
inactive colours, and a declared LineCount greater than two. The importer
recognizes fully synchronized two-line stanzas separated by blank TextN rows;
the blanks consume no SyncN onsets. Consecutive pairs of stored lyric rows
are the original authored stanzas. No additional song or artist metadata is
used. The original source is retained as usual.

The pair is centred on the authored lower-stage anchor, calibrated as
360 - OffsetY * 1.2 on the 720-high scene (clamped to keep both lines
onstage). Font size uses the existing stationary-text calibration; the
renderer does not add the generic 0.7 horizontal compression for this profile.
The two lines are simultaneously visible, keep their positions and completed
highlight, and fade together. The existing voicePair time model uses a
1300 ms lead and up to 1500 ms after the final onset, bounded by the previous/
next stanza transition. Long inter-stanza inferred note-offs are shortened
by the existing gap heuristic. Timing remains in song milliseconds and
seeking does not depend on prior frames.

The calibration is empirical, not a fully decoded KaraFun Studio spec.
Unmatched or animated layouts keep their existing rendering. Previously
converted KJ files must be reimported; readers without the new feature
reject these new files explicitly rather than silently choose generic pagination.
