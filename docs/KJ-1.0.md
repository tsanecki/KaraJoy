# KaraJoy KJ 1.0 — draft 0.2

This is a versioned **draft**, not a frozen standard or verified superset of every KaraFun 2.x effect. Normative words MUST/SHOULD apply to the currently implemented subset below. The extension roadmap is not part of that subset.

## Container

`.kj` is a single ZIP archive (PK signature; no proprietary prefix). MIME: `application/x-karajoy` (project convention, not an IANA registration). Use UTF-8 filenames, relative paths with `/`, no directory traversal, no encryption or executable entries. Readers support STORE and DEFLATE, non-ZIP64, single disk. Writer uses STORE. JSON is UTF-8 without BOM. `manifest.json` and `scene.json` are mandatory at the root. Assets are under `assets/`; additional source material under `source/`. Reference implementation limit: 256 MiB total decompressed content, 4096 entries, 16 MiB per JSON document, 256 layers, 4096 px per canvas dimension. No external URLs, scripts, HTML or shaders in songs. CRC32 and SHA-256 verify integrity, not authenticity.

## Manifest

```json
{"format":"KJ","version":"1.0","title":"Example","artist":"","scene":"scene.json",
 "assets":[{"id":"a0","path":"assets/a0.wav","name":"backing.wav","mime":"audio/wav","size":123,"sha256":"<64 lowercase hex characters>"}],
 "audio":[{"asset":"a0","role":"primary","gain":1}],
 "requiredFeatures":["timeline-v1","lyrics-v1"],"extensions":{}}
```

`format` MUST equal KJ. Version `major.minor`; unknown major MUST fail. Minor changes MUST remain backward compatible; features requiring new rendering behavior MUST be declared in `requiredFeatures`; an unknown required feature MUST fail. Unknown optional metadata may be ignored. IDs unique, safe ASCII. Asset SHA-256, byte count and MIME are required. Asset references use ID, never filesystem paths. Current feature names: `timeline-v1`, `lyrics-v1`, `cdg-packets`. Audio array MUST have at least one entry; first is default. `role` can describe primary, alternate, instrumental, lead-vocal, backing-vocal or other. Multiple independently selectable tracks are implemented; simultaneous mixing, offsets, gain automation and role-specific controls are future features. `gain` is reserved for mixer support (not applied in 0.1).

## Scene

Canvas `width`, `height` (positive integer logical pixels), `background` (CSS color). Layer array is back-to-front painter order. Coordinates use top-left origin, x right, y down; layer local origin is its center. All times are milliseconds from audio start, non-negative. `start` defaults to 0; `end` defaults to infinity. Default transform x=0, y=0, scaleX=scaleY=1, rotation=0 degrees clockwise, opacity=1. Rendering order: translate, rotate, scale, paint. Default layer width/height is scene size. Unknown layer types MUST fail unless `optional:true`. IDs unique.

| Type | Fields |
|---|---|
| `solid` | width, height, fill |
| `image` | asset (image), width, height |
| `video` | asset (video), width, height; audio-clock synchronized, muted; optional fit (`contain`), sourceOffset (seconds, default 0), loop (boolean, default false), holdLastFrame (boolean, default false); experimental |
| `text` | text, fontSize, fill |
| `lyrics` | lines, fontSize, fontWeight, fontAsset (optional embedded font), fill, highlight, outline, outlineWidth, lookAhead, hold |
| `cdg` | asset (application/x-cdg), width, height; CD+G packet stream |

Lyrics `lines` contain `start`, `end` and `segments`, each with `text`, `start`, `end`, optional fill/highlight/animations. Segment intervals MUST be inside their line interval. Preserve whitespace in text. Lines appear `lookAhead` ms before onset and remain `hold` ms after end. Concurrent visible lines stack around layer center. Highlight wipes left-to-right proportionally across each segment; after its end it stays highlighted while line visible. Multiple lyric layers enable independent singers/positions. Text layout is a basic canvas implementation, not yet full Unicode shaping across segment boundaries or KFN-identical line placement.

## Animation

Every supported layer and lyric segment can have `animations` (array). Each item has `property` (x, y, scaleX, scaleY, rotation, opacity) and `keys`: strictly increasing `t` (ms from song start), finite numeric `value`, optional `easing` for the interval following the key: linear (default), step, ease-in, ease-out, ease-in-out. Before first/after last key clamp to endpoint. Segment transforms are relative to its laid-out position. No executable expressions. Unknown properties must fail unless `optional:true` (and are ignored in that case).

```json
{"id":"verse","type":"lyrics","x":640,"y":410,"fontSize":64,
 "fill":"#ffffff","highlight":"#ffe25a","lookAhead":1000,
 "animations":[{"property":"opacity","keys":[{"t":0,"value":0},{"t":1000,"value":1}]}],
 "lines":[{"start":2000,"end":3800,"segments":[{"text":"Ka","start":2000,"end":2500},{"text":"raJoy","start":2500,"end":3800}]}]}
```

## CD+G profile

The importer stores the original `.cdg` stream as an asset and the original companion audio as another asset. Each packet is 24 bytes, 300 packets/second, 300x216 backing grid with 288x192 visible area. The renderer implements memory/border preset, normal/XOR tiles, palette loads, transparency and scroll preset/copy. Seek backwards resets and replays packets. No OCR and no editable lyric recovery. CDG parity/CRC and multi-channel CDG are not checked/implemented; real-world graphics comparison pending. Source: https://jbum.com/cdg_revealed.html

## KFN import profile

KFNB and compatible ZIP input; AES-128-ECB local resources with embedded key. KFN3 not supported. Song.ini TextN/SyncN centiseconds are converted to segments. Timing endpoints are inferred from the next marker; last endpoint +600ms. Each INI line is decoded as strict UTF-8 with Windows-1250 fallback; UTF-16 BOM supported. This handles mixed encodings observed in real KFN. Each textual section is a separate lyrics layer. All extracted assets and raw Song.ini are retained, including fonts, video, and unrecognized resources (binary MIME); declared VideoFile effects are mapped to video backgrounds (non-WebM sources transcoded to VP8/WebM with local FFmpeg, original retained); otherwise the first image is mapped. Video/image alpha animation is partially mapped as described below; RGB tint and exact placement semantics are not yet mapped. Track ordering uses General.Source when recognized. Original asset names recorded. Original INI kept under source/Song.ini, warnings recorded in extensions.source. This is a **lossy visual conversion**, not faithful effect conversion. Raw source retained for remapping, not executed or interpreted during KJ playback. Unknown source effects are not silently claimed as supported. Sources: https://www.ulduzsoft.com/2012/10/reverse-engineering-the-karafun-file-format-part-1-the-header/ and parts 2–4; https://karaboss.lacharme.net/en/docs/karaboss-documentation/kfn/.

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
- `frame`: `outline`, `none`, `shadow`, `glow`; `lineCount`: maximum visible rows (1–64). Full source Preview/Fixed pagination is not implemented.
- `trajectory`, `activeEffect`: a curve object with `duration` (ms, 1–60000), `anchor` (0–1), `repeat` (`once` or `repeat`), `points` (2–1024 arrays of `[phase,x,y,z,rotation]`, strictly increasing phase 0 to 1; finite values, bounded +/-10000, x/y logical pixels, z relative depth, rotation degrees). Linear interpolation between samples. Row trajectories use visibility lead-in to onset anchor, then advance until the row end plus hold. Active effect is sampled only while the segment is active, by elapsed time divided by duration, clamped or repeated; outside this interval it is neutral. Segment effects transform around segment center. No execution of source expressions.
- `events`: sorted array (max 4096) of `{property,value,t,duration,easing}`; t/duration in ms (duration 0–60000). Properties: aspectRatio, depth, offsetX/Y, fill, highlight, outline, activeOutline, highlightMode, trajectory, activeEffect. Colors are hex RGB/RGBA; numeric and color fields interpolate, discrete fields switch at the end of the event. New events interrupt from the previously evaluated state. Easing: linear, smooth, falling, fallingBouncing, bend1/3/5, bounce1/3/5. These are native approximations, not verified KaraFun interpolation curves. Unknown optional fields are ignored.

Example (native KJ data, not a KFN preset identifier):

```json
{"aspectRatio":1.2,"highlightMode":"block","frame":"glow","activeEffect":{"duration":300,"anchor":0,"repeat":"once","points":[[0,0,0,0,0],[0.5,0,-12,-15,0],[1,0,0,0,0]]},"events":[{"property":"highlight","value":"#FF8000FF","t":5000,"duration":600,"easing":"smooth"}]}
```

KFN importer: the 12 text trajectories and 17 active effects listed in the supplied Studio Effect Lab are translated into native samples by `src/kfn-effects.cjs` (bounded fixed numerical functions, not dynamic expression evaluation). Source values/IDs and unknown events remain in the retained Song.ini. Axis magnitudes, four serialized multipliers, source time unit, phase/loop semantics and perspective are provisional. ChgFloatAspectRatio, ChgFloatOffsetX/Y/Z, ChgColActiveColor/InactiveColor/FrameColor/InactiveFrameColor, ChgBoolIsFill, ChgTrajectory and ChgSelTextEffect are supported for recognized parameter spellings; only aspect ratio changes have a real uploaded KFN example so far, others use synthetic fixtures. TransTime/FadeTime interpreted as seconds; unknown event encodings produce diagnostics. Frame width and font sizing retain prior heuristic. Sprites and true 3D, exact typography/pagination and the remaining non-text effects are out of scope. This is not a verified KaraFun 2.x superset. Reimport original KFN to get new effects; older KJ files stay readable without conversion.
