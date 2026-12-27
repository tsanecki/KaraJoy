"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const Kar = require("../src/kar.cjs"),
  K = require("../src/kj.cjs"),
  B = require("../src/background.js");
const src = (n) => fs.readFileSync(require.resolve("../src/" + n), "utf8");
// SMF 0 with one note; separate timed lyric events, independent of synth.
function fixture(parts, type = 5) {
  const events = [Buffer.from([0, 0x90, 60, 90])];
  for (const text of parts) {
    const bytes = Buffer.from(text);
    events.push(Buffer.from([60, 0xff, type, bytes.length]), bytes);
  }
  events.push(Buffer.from([60, 0x80, 60, 0, 0, 0xff, 0x2f, 0]));
  const data = Buffer.concat(events),
    header = Buffer.from("4d546864000000060000000101e0", "hex"),
    h = Buffer.alloc(8);
  h.write("MTrk");
  h.writeUInt32BE(data.length, 4);
  return Buffer.concat([header, h, data]);
}
const text = (info) =>
  info.lines.map((r) => r.segments.map((s) => s.text).join(""));
const times = (info) =>
  info.lines.map((r) => r.segments.map((s) => [s.start, s.end]));
function build(b, name = "test.kar") {
  const info = Kar.inspect(b, name);
  return K.decode(
    K.encode(
      Kar.build(b, name, info, {
        filename: "midi.wav",
        bytes: Buffer.from("WAV fixture"),
        synth: "test",
        soundfont: "test.sf2",
      }),
    ),
  );
}
test("space-free hyphen-marked lyrics restore word spaces, join syllables and retain timing for both event types", () => {
  const parts = [
    "\\We",
    "sing",
    "to-",
    "ge-",
    "ther,",
    "today.-",
    "/A",
    "new",
    "day!",
    "\\Re-",
    "mem-",
    "ber",
    "well-known",
    "words.",
  ];
  for (const type of [1, 5]) {
    const b = fixture(parts, type),
      info = Kar.inspect(b, "test.kar");
    assert.equal(info.lyricSpacing, "hyphenated-words");
    assert.deepEqual(text(info), [
      "We sing together, today.",
      "A new day!",
      "Remember well-known words.",
    ]);
    assert.deepEqual(
      info.lines[0].segments.map((x) => x.text),
      ["We", " sing", " to", "ge", "ther,", " today."],
    );
    const k = build(b);
    assert.deepEqual(k.scene.layers[0].lines, info.lines);
    assert.equal(
      k.manifest.extensions.karMetadata.lyricSpacing,
      "hyphenated-words",
    );
    assert.deepEqual(k.files.get("source/original.kar"), b);
    assert.deepEqual(
      info.lines.flatMap((r) => r.segments.map((s) => s.start)),
      parts.map((_, i) => Math.round((i + 1) * 62.5)),
    );
  }
});
test("explicit spaces and ambiguous syllable-only files are preserved, not re-tokenized", () => {
  for (const parts of [
    ["/To-", "day", " we", " sing."],
    ["/Ka", "ra", "o", "ke"],
    ["/A", " well-known", " word."],
  ]) {
    const info = Kar.inspect(fixture(parts), "test.kar");
    assert.equal(info.lyricSpacing, "literal");
    assert.deepEqual(text(info), [parts.join("").slice(1)]);
  }
});
test("hyphenated convention respects explicit line boundaries and punctuation on separate events", () => {
  const parts = [
    "/In",
    "a",
    "beau-",
    "ti-",
    "ful",
    "land",
    ",",
    "we",
    "can",
    "sing",
    "a",
    "very",
    "long",
    "song",
    "today.",
    "/New",
    "line.",
  ];
  const info = Kar.inspect(fixture(parts), "test.kar");
  assert.deepEqual(text(info), [
    "In a beautiful land, we can sing a very long song today.",
    "New line.",
  ]);
});
test(
  "real hyphenated KAR reference: 16 rows, 168 lyric onsets, original timing and normalized spacing",
  { skip: !process.env.KARAJOY_HYPHEN_REFERENCE },
  () => {
    const file = process.env.KARAJOY_HYPHEN_REFERENCE,
      b = fs.readFileSync(file),
      name = path.basename(file),
      parsed = Kar.parse(b),
      info = Kar.inspect(b, name);
    assert.equal(info.lyricSpacing, "hyphenated-words");
    assert.equal(info.lyricTrack, 2);
    assert.equal(info.lines.length, 16);
    const all = info.lines.flatMap((r) => r.segments),
      events = parsed.tracks[2].filter((e) => e.type === 5);
    assert.equal(all.length, 168);
    assert.deepEqual(
      all.map((s) => s.start),
      events.map((e) => parsed.time(e.tick)),
    );
    assert.equal(info.lines[0].segments[6].text, " ba");
    assert.equal(info.lines[0].segments[7].text, "by");
    assert.ok(text(info).every((s) => s.includes(" ") && !s.endsWith("-")));
    const k = build(b, name);
    assert.deepEqual(k.scene.layers[0].lines, info.lines);
    if (process.env.KARAJOY_STUDIO_ROOT)
      assert.deepEqual(
        require(
          path.resolve(process.env.KARAJOY_STUDIO_ROOT, "src/kj.cjs"),
        ).decode(K.encode(k)).scene,
        k.scene,
      );
  },
);
function stage(k) {
  const stack = [],
    drawn = [],
    errors = [],
    ctx = {
      canvas: { width: 1280, height: 720 },
      globalAlpha: 1,
      globalCompositeOperation: "source-over",
      save() {
        stack.push([this.globalAlpha, this.globalCompositeOperation]);
      },
      restore() {
        [this.globalAlpha, this.globalCompositeOperation] = stack.pop();
      },
      resetTransform() {},
      translate() {},
      rotate() {},
      scale() {},
      measureText: (s) => ({ width: s.length * 10 }),
      strokeText() {},
      fillText(s) {
        drawn.push({ s, alpha: this.globalAlpha });
      },
      beginPath() {},
      rect() {},
      clip() {},
      fillRect() {},
      drawImage() {},
      arc() {},
      fill() {},
      stroke() {},
    };
  const box = {
    ctx,
    canvas: ctx.canvas,
    song: k,
    media: new Map(),
    status: (s) => errors.push(s),
    lyricPreferences: {},
    Timeline: require("../src/timeline.js"),
    TextEffects: require("../src/text-effects.js"),
    Pagination: require("../src/pagination.js"),
    LyricGuides: require("../src/lyric-guides.js"),
  };
  const r = src("renderer.js");
  vm.createContext(box);
  vm.runInContext(
    r.slice(
      r.indexOf("function text("),
      r.indexOf("function videoFrame"),
    ) +
      "\n" +
      r.slice(r.indexOf("function render("), r.indexOf("function fmt(")),
    box,
  );
  return { box, ctx, drawn, errors, stack };
}
function visualizer(report, { gpu = true, video = true } = {}) {
  const gl = {
    getExtension: () => ({
      loseContext() {
        throw Error("cleanup failure");
      },
    }),
    isContextLost: () => false,
  };
  const env = {
    SongBackground: B,
    Uint8Array,
    KaraPresets: { Alpha: () => ({}) },
    butterchurn: {
      default: {
        createVisualizer() {
          if (!gpu) throw Error("GPU unavailable");
          return { loadPreset() {}, render() {} };
        },
      },
    },
    document: {
      createElement(type) {
        return {
          kind: type,
          paused: true,
          readyState: video ? 2 : 0,
          play() {
            this.paused = false;
            return Promise.resolve();
          },
          pause() {
            this.paused = true;
          },
          getContext: (k) => (k === "webgl2" ? gl : { drawImage() {} }),
        };
      },
    },
  };
  vm.createContext(env);
  vm.runInContext(src("song-visuals.js"), env);
  return env.createSongVisuals(report);
}
test("stage still draws KAR lyrics when GPU canvas compositing and fallback video both throw, and repairs state", () => {
  const k = {
    ...build(fixture(["/A", "new", "day."])),
    base: "midi",
    background: { mode: "preset", preset: "Alpha" },
  };
  const h = stage(k),
    visuals = visualizer((e) => h.errors.push(e));
  h.box.songVisuals = visuals;
  visuals.load(k);
  const images = [];
  h.ctx.drawImage = (image) => {
    images.push(image.kind);
    throw Error("InvalidStateError: frame unavailable");
  };
  const t = k.scene.layers[0].lines[0].segments[1].start;
  // Before the fix drawImage escaped draw() and render() never arrived at lyrics.
  assert.equal(h.box.render(t, true, 1), true);
  assert.ok(h.drawn.some((x) => x.s.trim() === "new" && x.alpha === 1));
  assert.deepEqual(images, ["canvas", "video"]);
  assert.equal(h.stack.length, 0);
  assert.equal(h.ctx.globalAlpha, 1);
  assert.ok(h.errors.some((s) => s.startsWith("Butterchurn:")));
  assert.ok(h.errors.some((s) => s.startsWith("Animacja KaraJoy:")));
  h.drawn.length = 0;
  assert.equal(h.box.render(t + 34, true, 1), true);
  assert.ok(h.drawn.length);
  assert.equal(images.length, 2);
  assert.equal(h.stack.length, 0);
});
test("failed GPU, audio capture or a crashing visualization cannot prevent rendering lyrics", () => {
  const k = {
    ...build(fixture(["/A", "new", "day."])),
    base: "midi",
    background: { mode: "preset", preset: "Alpha" },
  };
  const h = stage(k),
    visuals = visualizer((e) => h.errors.push(e), { gpu: false });
  h.box.songVisuals = visuals;
  visuals.load(k);
  visuals.capture({
    getByteTimeDomainData() {
      throw Error("analyser unavailable");
    },
  });
  assert.equal(visuals.packet(false).samples[0], 128);
  const t = k.scene.layers[0].lines[0].start;
  let images = 0;
  h.ctx.drawImage = (im) => {
    assert.equal(im.kind, "video");
    images++;
  };
  assert.equal(h.box.render(t, true, 1), true);
  assert.equal(images, 1);
  assert.equal(h.stack.length, 0);
  h.box.songVisuals = {
    draw() {
      h.ctx.globalAlpha = 0;
      throw Error("unexpected renderer failure");
    },
  };
  h.drawn.length = 0;
  assert.equal(h.box.render(t, true, 1), true);
  assert.ok(h.drawn.every((x) => x.alpha === 1));
  assert.equal(h.stack.length, 0);
});
test("operator clock still reaches the audience if rendering or audio analysis fails", () => {
  const h = stage(build(fixture(["/A", "new", "day."]))),
    r = src("renderer.js"),
    code = r.slice(
      r.indexOf("function loop(now)"),
      r.indexOf("function unloadYoutube"),
    );
  const sent = [],
    controls = {
      announcement: { hidden: true },
      "settings-page": { hidden: true },
    };
  Object.assign(h.box, {
    audience: false,
    mixer: { sync() {} },
    pitch: { time: () => 0.1 },
    audioPreferences: { delayMs: 0 },
    audio: {
      paused: false,
      ended: false,
      seeking: false,
      readyState: 2,
      playbackRate: 1,
      duration: 1,
      currentTime: 0.1,
    },
    AudioOutput: require("../src/audio-output.js"),
    IdleBackground: require("../src/idle-background.js"),
    idleBackground: { show() {} },
    InstrumentalBreaks: require("../src/instrumental-breaks.js"),
    breakTimeline: null,
    lastSent: 0,
    window: { kara: { clock: (d) => sent.push(d) } },
    $: (id) => controls[id] ?? (controls[id] = {}),
    fmt: String,
    queueTransport: null,
    pausedByUser: false,
    requestAnimationFrame() {},
    songVisuals: {
      capture() {
        throw Error("analyser");
      },
      packet() {
        return { background: { mode: "preset" } };
      },
    },
    renderStage() {
      throw Error("stage");
    },
  });
  const loopBox = vm.createContext({ ...h.box });
  vm.runInContext(code, loopBox);
  loopBox.loop(100);
  assert.equal(sent[0].t, 100);
  assert.equal(sent[0].playing, true);
  assert.equal(h.errors.length, 2);
});
