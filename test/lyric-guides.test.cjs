const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const G = require("../src/lyric-guides.js"),
  Preferences = require("../src/lyric-preferences.js"),
  Automatic = require("../src/automatic-text-particles.js"),
  T = require("../src/text-effects.js"),
  P = require("../src/pagination.js");
const segment = { text: "Kara", start: 1000, end: 1600 },
  row = { start: 1000, end: 1600, segments: [segment] };
test("original file mode and overrides preserve independent choices", () => {
  assert.equal(G.mode({}, "block"), "block");
  assert.equal(G.mode({}, "wipe"), "wipe");
  assert.equal(G.mode({ fill: "wipe" }, "block"), "wipe");
  assert.equal(G.mode({ fill: "block" }, "wipe"), "block");
  assert.equal(G.mode({ fill: "none" }, "wipe"), "none");
  assert.deepEqual(G.normalize({ fill: "unknown", guide: [] }), {
    fill: "file",
    guide: "off",
    breakMin: 10,
  });
  assert.deepEqual(G.normalize({ fill: "none", guide: "ball" }), {
    fill: "none",
    guide: "ball",
    breakMin: 10,
  });
  assert.equal(G.normalize({ automaticParticles: true }).automaticParticles, undefined);
  assert.equal(Preferences.normalize({ automaticParticles: true }).automaticParticles, true);
  assert.equal(Preferences.normalize({ automaticParticles: "true" }).automaticParticles, undefined);
});
test("bouncing ball is deterministic, follows measured width, and disappears in gaps", () => {
  assert.equal(G.ball(segment, 999, 80, 40), null);
  const a = G.ball(segment, 1000, 80, 40),
    b = G.ball(segment, 1300, 80, 40);
  assert.equal(a.x, 0);
  assert.equal(b.x, 40);
  assert.ok(b.y > a.y);
  assert.equal(G.ball(segment, 1600, 80, 40), null);
  assert.deepEqual(G.ball(segment, 1300, 80, 40), b);
  assert.equal(G.ball({ ...segment, text: " " }, 1300, 80, 40), null);
  assert.equal(G.ball({ ...segment, end: 1000 }, 1000, 80, 40), null);
});
test("bounce points follow syllable and word timings and exclude surrounding spaces", () => {
  const phrase = {
    start: 1000,
    end: 2200,
    segments: [
      { text: " Ka", start: 1000, end: 1200 },
      { text: "ra ", start: 1200, end: 1600 },
      { text: "Joy ", start: 1800, end: 2200 },
    ],
  };
  const measure = (s) => s.length * 10;
  const checks = [
    ["syllable-start", 1200, 30, 1300],
    [undefined, 1400, 40, 1300],
    ["syllable-end", 1600, 50, 1500],
    ["word-start", 1000, 10, 1100],
    ["word-middle", 1300, 30, 1200],
    ["word-end", 1600, 50, 1500],
  ];
  for (const [hit, t, x, airborne] of checks) {
    const marker = G.rowBall(phrase, t, 40, measure, hit);
    assert.equal(marker.x, x, hit);
    assert.equal(marker.y, -40 * 0.72, hit);
    assert.ok(marker.y > G.rowBall(phrase, airborne, 40, measure, hit).y, hit);
    assert.equal(G.rowBall(phrase, 1700, 40, measure, hit), null, hit);
  }
  assert.equal(G.rowBall(phrase, 1200, 40, measure, "syllable-end").x, 30);
  assert.equal(G.rowBall(phrase, 1800, 40, measure, "word-start").x, 60);
  const line = { ...segment, end: 1700, text: " Ka ra " };
  const lineRow = { ...line, segments: [line] };
  assert.equal(G.rowBall(lineRow, 1420, 40, measure, "word-start").x, 40);
  assert.equal(G.rowBall(lineRow, 1350, 40, measure, "word-start"), null);
});
test("starting bar is bounded and suppressed when a vocal is active", () => {
  const later = {
      start: 2000,
      end: 2400,
      segments: [{ text: "Joy", start: 2000, end: 2400 }],
    },
    layout = [{ row }, { row: later }];
  assert.equal(G.starting(row, 500, 1000), 0.5);
  assert.equal(G.starting(row, 1000, 1000), null);
  assert.equal(G.nextRow(layout, 500, 1000), row);
  assert.equal(G.nextRow(layout, 1300, 1000), null);
  assert.equal(G.nextRow(layout, 1700, 1000), later);
  assert.equal(G.nextRow(layout, 5000, 1000), null);
  assert.equal(G.starting(row, -3000, 10000), null);
});
test("vocal guides are independent for duets and ignore ended segments", () => {
  const later = {
    start: 2000,
    end: 2400,
    segments: [{ text: "Joy", start: 2000, end: 2400 }],
  };
  assert.equal(G.activeSegment(row, 2100), undefined);
  assert.equal(G.activeSegment(later, 2100), later.segments[0]);
  assert.equal(G.nextRow([{ row }], 2100, 1000), null);
});
test("renderer applies fill and guide modes, including ball only, and balances canvas state", () => {
  const src = fs.readFileSync(require.resolve("../src/renderer.js"), "utf8"),
    code = src.slice(
      src.indexOf("function text("),
      src.indexOf("function videoFrame"),
    );
  let depth = 0,
    arcs = 0,
    curves = 0,
    lines = 0,
    lastArc = null,
    rects = 0,
    clipped = 0;
  const ctx = {
    measureText: (s) => ({ width: s.length * 10 }),
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    translate() {},
    rotate() {},
    scale() {},
    strokeText() {},
    fillText() {},
    beginPath() {},
    moveTo() {},
    lineTo() {
      lines++;
    },
    bezierCurveTo() {
      curves++;
    },
    closePath() {},
    rect() {},
    clip() {
      clipped++;
    },
    arc(x, y) {
      arcs++;
      lastArc = { x, y };
    },
    fill() {},
    stroke() {},
    fillRect() {
      rects++;
    },
    globalAlpha: 1,
  };
  const box = {
    ctx,
    canvas: { width: 1280 },
    Timeline: require("../src/timeline.js"),
    TextEffects: T,
    TextParticles: require("../src/text-particles.js"),
    Pagination: P,
    LyricGuides: G,
    lyricPreferences: {},
    song: { manifest: {} },
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  const l = {
    lines: [row],
    fontSize: 40,
    lookAhead: 1000,
    hold: 200,
    textEffects: { highlightMode: "block" },
  };
  box.text(l, 1300);
  assert.equal(clipped, 1);
  assert.equal(arcs, 0);
  box.lyricPreferences = { fill: "none", guide: "ball" };
  box.text(l, 1300);
  assert.equal(clipped, 1);
  assert.equal(arcs, 1);
  box.text(l, 1700);
  assert.equal(arcs, 1);
  box.lyricPreferences = { fill: "wipe", guide: "both" };
  box.text(l, 500);
  assert.equal(rects, 3);
  box.text(l, 1300);
  assert.equal(arcs, 2);
  assert.equal(clipped, 2);
  box.lyricPreferences = { fill: "none", guide: "ball", ballHit: "word-end" };
  box.text(l, 1600);
  assert.equal(arcs, 3);
  assert.deepEqual(lastArc, { x: 20, y: -40 * 0.72 });
  const love = { ...row, segments: [{ ...segment, text: "Love" }] };
  const layer = { ...l, lines: [love] };
  box.text(layer, 1300);
  assert.equal(curves, 0);
  box.text(layer, 900, Automatic.forRow);
  assert.equal(curves, 0);
  box.text(layer, 1300, Automatic.forRow);
  assert.ok(curves > 0);
  const drawn = curves;
  box.text({ ...layer, particles: [] }, 1300, Automatic.forRow);
  assert.equal(curves, drawn);
  const stars = { ...row, segments: [{ ...segment, text: "نجوم" }] };
  const previousLines = lines;
  box.text({ ...l, lines: [stars] }, 1300, Automatic.forRow);
  assert.ok(lines > previousLines);
  assert.equal(depth, 0);
});
