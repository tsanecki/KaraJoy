const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const B = require("../src/instrumental-breaks.js"),
  G = require("../src/lyric-guides.js");
const lyrics = (id, segments, opts = {}) => ({
  id,
  type: "lyrics",
  lines: segments.map(([start, end, text = "la"]) => ({
    start,
    end,
    segments: [{ start, end, text }],
  })),
  ...opts,
});
const timeline = B.compile({
  layers: [
    lyrics("a", [
      [12000, 15000],
      [34000, 38000],
    ]),
    lyrics("b", [[14500, 20000]]),
  ],
});
const at = (t, extra) => B.state(timeline, t, { durationMs: 50000, ...extra });
test("all voices form one union, including overlaps and adjacent phrases", () => {
  assert.deepEqual(timeline.intervals, [
    { start: 12000, end: 20000 },
    { start: 34000, end: 38000 },
  ]);
  assert.equal(at(16000), null);
  assert.equal(at(19999), null);
  assert.equal(at(34000), null);
  assert.deepEqual(
    B.compile({
      layers: [
        lyrics("x", [
          [1, 2],
          [2, 3],
          [3, 4],
        ]),
      ],
    }).intervals,
    [{ start: 1, end: 4 }],
  );
});
test("intro, internal break and outro use exact boundary times", () => {
  assert.deepEqual(at(6000), {
    kind: "intro",
    start: 0,
    end: 12000,
    progress: 0.5,
    remainingSeconds: 6,
  });
  assert.deepEqual(at(27000), {
    kind: "break",
    start: 20000,
    end: 34000,
    progress: 0.5,
    remainingSeconds: 7,
  });
  assert.deepEqual(at(44000), {
    kind: "outro",
    start: 38000,
    end: 50000,
    progress: 0.5,
    remainingSeconds: 6,
  });
  assert.equal(at(50000), null);
  assert.equal(at(20000).progress, 0);
});
test("threshold uses complete gap duration, not remaining time; preferences can disable it", () => {
  assert.equal(at(33000).remainingSeconds, 1);
  assert.equal(at(27000, { minSeconds: 15 }), null);
  assert.ok(at(27000, { minSeconds: 14 }));
  assert.equal(at(27000, { minSeconds: 0 }), null);
  assert.equal(at(27000, { visibleLyrics: true }), null);
  assert.equal(G.normalize({ breakMin: 5 }).breakMin, 5);
  assert.equal(G.normalize({ breakMin: 0 }).breakMin, 0);
  assert.equal(G.normalize({ breakMin: 999 }).breakMin, 10);
});
test("seek is deterministic and tempo changes wall-time countdown without changing progress", () => {
  const before = at(27000);
  assert.equal(at(12000), null);
  assert.ok(at(6000));
  assert.deepEqual(at(27000), before);
  assert.equal(at(27000, { rate: 0.75 }).remainingSeconds, 10);
  assert.equal(at(27000, { rate: 1.25 }).remainingSeconds, 6);
  assert.equal(at(27000, { rate: 1.25 }).progress, before.progress);
});
test("blank syllables and out-of-layer times do not count as singing", () => {
  const q = B.compile({
    layers: [
      lyrics(
        "a",
        [
          [0, 90000, "  "],
          [500, 1000],
          [1000, 4000],
          [7000, 10000],
        ],
        { start: 1500, end: 8000 },
      ),
    ],
  });
  assert.deepEqual(q.intervals, [
    { start: 1500, end: 4000 },
    { start: 7000, end: 8000 },
  ]);
});
test("unknown lyric timing or CDG must not generate a fabricated whole-song break", () => {
  for (const s of [
    { layers: [] },
    { layers: [lyrics("blank", [[0, 1000, "  "]])] },
    { layers: [lyrics("a", [[20000, 21000]]), { type: "cdg" }] },
  ])
    assert.equal(B.state(B.compile(s), 500, { durationMs: 50000 }), null);
  assert.equal(
    B.state(
      B.compile(
        { layers: [lyrics("a", [[0, 1000]])] },
        { extensions: { timingIssues: [{}] } },
      ),
      20000,
      { durationMs: 50000 },
    ),
    null,
  );
  assert.equal(at(44000, { durationMs: null }), null);
  assert.equal(at(27000, { durationMs: 30000 }), null);
});
test("draw fills the appropriate fraction and labels wall time, restoring canvas state", () => {
  let depth = 0,
    rects = [],
    labels = [];
  const ctx = {
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    fillRect(...a) {
      rects.push(a);
    },
    fillText(...a) {
      labels.push(a);
    },
  };
  B.draw(ctx, 1280, 720, at(27000));
  assert.equal(depth, 0);
  assert.equal(rects.length, 3);
  assert.equal(rects[2][2], rects[1][2] / 2);
  assert.equal(labels[0][0], "Przerwa instrumentalna");
  assert.equal(labels[1][0], "Do tekstu: 0:07");
  B.draw(ctx, 1280, 720, null);
  assert.equal(rects.length, 3);
});
test("actual renderer reports visible lyrics including preview and hold; transparent rows do not suppress bar", () => {
  const src = fs.readFileSync(require.resolve("../src/renderer.js"), "utf8"),
    code = src.slice(
      src.indexOf("function text("),
      src.indexOf("function fmt("),
    );
  const stack = [];
  const ctx = {
    globalAlpha: 1,
    measureText: (s) => ({ width: s.length * 10 }),
    save() {
      stack.push(this.globalAlpha);
    },
    restore() {
      this.globalAlpha = stack.pop();
    },
    translate() {},
    rotate() {},
    scale() {},
    fillText() {},
    strokeText() {},
    beginPath() {},
    rect() {},
    clip() {},
    fillRect() {},
  };
  const l = lyrics(
    "test",
    [
      [12000, 14000],
      [34000, 38000],
    ],
    { x: 640, y: 360, lookAhead: 1500, hold: 200 },
  );
  const scene = { width: 1280, height: 720, layers: [l] };
  const box = {
    ctx,
    canvas: { width: 1280, height: 720 },
    song: { scene, manifest: {} },
    Timeline: require("../src/timeline.js"),
    TextEffects: require("../src/text-effects.js"),
    Pagination: require("../src/pagination.js"),
    LyricGuides: G,
    lyricPreferences: G.normalize(),
    media: new Map(),
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  assert.equal(box.render(1000, false, 1), false);
  assert.equal(box.render(11000, false, 1), true);
  assert.equal(box.render(14100, false, 1), true);
  assert.equal(box.render(15000, false, 1), false);
  assert.equal(box.render(33000, false, 1), true);
  l.opacity = 0;
  assert.equal(box.render(33000, false, 1), false);
  assert.equal(stack.length, 0);
});
test("operator and audience loop use the same gap state, duration and playback rate", () => {
  const src = fs.readFileSync(require.resolve("../src/renderer.js"), "utf8"),
    code = src.slice(
      src.indexOf("function loop(now)"),
      src.indexOf("window.kara.onSong"),
    );
  const scene = { width: 1280, height: 720, layers: [] };
  let drawn = [],
    sent = [],
    visible = false;
  const controls = {
    announcement: { hidden: true },
    "settings-page": { hidden: true },
  };
  const box = {
    AudioOutput: require("../src/audio-output.js"),
    audioPreferences: { delayMs: 0 },
    IdleBackground: require("../src/idle-background.js"),
    idleBackground: { show() {} },
    remoteStageIdle: false,
    media: new Map(),
    audience: false,
    clock: 27000,
    clockReceivedAt: 200,
    remoteRate: 1.25,
    remotePlaying: true,
    remoteDuration: 50000,
    lyricPreferences: G.normalize(),
    breakTimeline: timeline,
    song: { scene, base: "test" },
    ctx: {},
    canvas: { width: 1280, height: 720 },
    mixer: { sync() {} },
    pitch: { time: () => 27 },
    audio: {
      paused: false,
      ended: false,
      seeking: false,
      readyState: 2,
      playbackRate: 1.25,
      duration: 50,
      currentTime: 27,
    },
    lastSent: 0,
    renderStage: () => visible,
    InstrumentalBreaks: {
      state: B.state,
      draw: (_c, _w, _h, s) => drawn.push(s),
    },
    window: { kara: { clock: (d) => sent.push(d) } },
    $: (id) => controls[id] ?? (controls[id] = {}),
    fmt: String,
    queueTransport: null,
    pausedByUser: false,
    status: (e) => assert.fail(e),
    requestAnimationFrame: () => {},
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  box.loop(100);
  assert.equal(drawn.length, 1);
  assert.equal(sent[0].durationMs, 50000);
  assert.equal(sent[0].songBase, "test");
  assert.equal(drawn[0].remainingSeconds, 6);
  box.audience = true;
  box.loop(200);
  assert.deepEqual(drawn[1], drawn[0]);
  visible = true;
  box.loop(300);
  assert.equal(drawn.length, 2);
  box.lyricPreferences = G.normalize({ breakMin: 0 });
  visible = false;
  box.loop(400);
  assert.equal(drawn.length, 2);
  box.audience = false;
  box.audioPreferences.delayMs = 400;
  box.loop(500);
  assert.equal(sent.at(-1).t, 26500);
  box.audience = true;
  box.clock = sent.at(-1).t;
  box.clockReceivedAt = 600;
  box.loop(600);
  assert.equal(sent.at(-1).t, 26500);
});
test("native demonstration file has the expected three long gaps", () => {
  const K = require("../src/kj.cjs"),
    k = K.decode(
      fs.readFileSync(require.resolve("../examples/instrumental-breaks.kj")),
    );
  const t = B.compile(k.scene, k.manifest);
  assert.equal(k.manifest.version, "1.3");
  assert.deepEqual(t.intervals, timeline.intervals);
  assert.equal(B.state(t, 27000, { durationMs: 50000 }).remainingSeconds, 7);
});
