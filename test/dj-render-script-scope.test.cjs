"use strict";
const fs = require("node:fs"),
  vm = require("node:vm"),
  test = require("node:test"),
  assert = require("node:assert/strict");
const src = (n) => fs.readFileSync(require.resolve("../src/" + n), "utf8");
// Electron loads classic scripts into one shared JS realm. Testing the
// SoundFont form and stage in separate VM realms misses Annex B name clashes.
function harness(audience) {
  const elements = {},
    drawn = [],
    filled = [],
    clockPackets = [],
    visible = [],
    errors = [];
  const get = (id) => elements[id] ?? (elements[id] = { hidden: true });
  const ctx = {
    canvas: { width: 1280, height: 720 },
    globalAlpha: 1,
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {
      filled.push(this.fillStyle);
    },
    rect() {},
    clip() {},
    fillRect() {},
    strokeText() {},
    fillText(s) {
      drawn.push(s);
    },
    measureText: (s) => ({ width: s.length * 10 }),
  };
  const layer = {
    id: "lyrics",
    type: "lyrics",
    x: 640,
    y: 360,
    fontSize: 42,
    lookAhead: 1000,
    lines: [
      {
        start: 10000,
        end: 15000,
        segments: [{ text: "Example lyric", start: 10000, end: 15000 }],
      },
    ],
  };
  const box = {
    audience,
    $: get,
    window: {
      kara: {
        midiStatus: async () => ({ engine: "test", bank: "system.sf2" }),
        midiPick: async () => ({
          engine: "test",
          soundfont: "chosen.sf2",
          bank: "chosen.sf2",
        }),
        midiReset: async () => ({ engine: "test", bank: "system.sf2" }),
        clock: (d) => clockPackets.push(d),
      },
    },
    ctx,
    canvas: ctx.canvas,
    song: {
      base: "sample",
      scene: { width: 1280, height: 720, layers: [layer] },
      manifest: { extensions: { source: { format: "KAR" } } },
    },
    media: new Map(),
    Timeline: require("../src/timeline.js"),
    TextEffects: require("../src/text-effects.js"),
    TextParticles: require("../src/text-particles.js"),
    AutomaticTextParticles: require("../src/automatic-text-particles.js"),
    Pagination: require("../src/pagination.js"),
    LyricGuides: require("../src/lyric-guides.js"),
    lyricPreferences: { breakMin: 0 },
    AudioOutput: require("../src/audio-output.js"),
    IdleBackground: require("../src/idle-background.js"),
    InstrumentalBreaks: require("../src/instrumental-breaks.js"),
    idleBackground: { show() {} },
    breakTimeline: null,
    audioPreferences: { delayMs: 0 },
    mixer: { sync() {} },
    pitch: { time: () => 12 },
    audio: {
      paused: false,
      ended: false,
      seeking: false,
      readyState: 2,
      playbackRate: 1,
      duration: 20,
      currentTime: 12,
    },
    clock: 12000,
    clockReceivedAt: 100,
    remoteStageIdle: false,
    remotePlaying: true,
    remoteRate: 1,
    remoteDuration: 20000,
    lastSent: 0,
    queueTransport: null,
    pausedByUser: false,
    requestAnimationFrame() {},
    status: (s) => errors.push(s),
    StageDiagnostics: {
      tick() {},
      mark() {},
      rendered: (v) => visible.push(v),
      sent() {},
      error: (...a) => errors.push(a),
    },
  };
  const context = vm.createContext(box),
    r = src("renderer.js");
  vm.runInContext(
    r.slice(
      r.indexOf("function text("),
      r.indexOf("function videoFrame"),
    ) +
      "\n" +
      r.slice(
        r.indexOf("function render("),
        r.indexOf("function unloadYoutube"),
      ),
    context,
  );
  return { context, get, drawn, filled, clockPackets, visible, errors };
}
test("real SoundFont classic script shares the stage realm without replacing render() in either window", async () => {
  for (const audience of [false, true]) {
    const h = harness(audience),
      c = h.context;
    vm.runInContext("this.originalStage=render", c);
    vm.runInContext(src("midi-settings-ui.js"), c);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(vm.runInContext("render===originalStage", c), true);
    assert.equal(vm.runInContext("typeof renderMidiStatus", c), "undefined");
    assert.equal(vm.runInContext("typeof buttons", c), "undefined");
    assert.equal(vm.runInContext("typeof run", c), "undefined");
    if (!audience) {
      assert.match(h.get("midi-bank").textContent, /system\.sf2/);
      await h.get("midi-pick").onclick();
      assert.match(h.get("midi-bank").textContent, /chosen\.sf2/);
    }
    vm.runInContext("loop(100)", c);
    assert.ok(h.drawn.includes("Example lyric"));
    assert.deepEqual(h.visible, [true]);
    assert.deepEqual(h.errors, []);
    assert.equal(h.clockPackets.length, audience ? 0 : 1);
  }
});
test("lexical stage callback cannot be redirected even by a later sloppy-mode global render function", () => {
  const h = harness(false);
  // Exactly the type of Annex B binding which caused the real failure.
  vm.runInContext(
    "if(!audience){function render(v){return undefined;}}",
    h.context,
  );
  assert.equal(vm.runInContext("render(12000)", h.context), undefined);
  vm.runInContext("loop(100)", h.context);
  assert.deepEqual(h.visible, [true]);
  assert.ok(h.drawn.includes("Example lyric"));
  assert.equal(h.clockPackets[0].t, 12000);
  assert.deepEqual(h.errors, []);
});
test("the playback option enables automatic stars on both stage displays", () => {
  for (const audience of [false, true]) {
    const h = harness(audience);
    vm.runInContext(
      'const cue = song.scene.layers[0].lines[0].segments[0]; cue.text = "gwiazdki"; cue.start = 11000;',
      h.context,
    );
    vm.runInContext("loop(100)", h.context);
    assert.equal(h.filled.length, 0);
    vm.runInContext("lyricPreferences.automaticParticles = true; loop(140)", h.context);
    assert.ok(h.filled.includes("#fff1a8"));
    assert.deepEqual(h.errors, []);
  }
});
test("audience bridges delayed DJ frames and respects timeout, seek and pause", () => {
  const h = harness(true);
  const c = { ...h.context };
  const frames = [];
  c.renderStage = (t, playing) => frames.push([t, playing]);
  vm.runInNewContext(require("./source-function.cjs")(src("renderer.js"), "loop"), c);
  c.remoteRate = 1.25;
  c.loop(95);
  c.loop(1100);
  c.loop(1800);
  c.clock = 5000;
  c.clockReceivedAt = 1900;
  c.loop(2100);
  c.remotePlaying = false;
  c.clock = 5250;
  c.loop(2400);
  assert.deepEqual(h.errors, []);
  assert.deepEqual(frames, [
    [12000, true],
    [13250, true],
    [13875, false],
    [5250, true],
    [5250, false],
  ]);
});
