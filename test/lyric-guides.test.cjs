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
  assert.equal(a.x, 40);
  assert.equal(b.x, 40);
  assert.ok(a.y > b.y);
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
    [undefined, 1200, 40, 1300],
    ["syllable-end", 1200, 50, 1300],
    ["word-start", 1000, 10, 1100],
    ["word-middle", 1000, 30, 1100],
    ["word-end", 1000, 50, 1100],
  ];
  for (const [hit, t, x, airborne] of checks) {
    const marker = G.rowBall(phrase, t, 40, measure, hit);
    assert.equal(marker.x, x, hit);
    assert.equal(marker.y, -40 * 0.72, hit);
    assert.ok(marker.y > G.rowBall(phrase, airborne, 40, measure, hit).y, hit);
    assert.equal(G.rowBall(phrase, 1600, 40, measure, hit), null, hit);
    assert.equal(G.rowBall(phrase, 1700, 40, measure, hit), null, hit);
  }
  assert.equal(G.rowBall(phrase, 1200, 40, measure, "syllable-end").segment, phrase.segments[1]);
  assert.equal(G.rowBall(phrase, 1800, 40, measure, "word-start").x, 60);
  const line = { ...segment, end: 1700, text: " Ka ra " };
  const lineRow = { ...line, segments: [line] };
  assert.equal(G.rowBall(lineRow, 1420, 40, measure, "word-start").x, 40);
  assert.equal(G.rowBall(lineRow, 1350, 40, measure, "word-start"), null);
});
test("bounce timing is independent of horizontal position across unequal units", () => {
  const measure = (s) => s.length * 10;
  const phrase = {
    start: 1000, end: 1900,
    segments: [
      { text: "A ", start: 1000, end: 1600 },
      { text: "Kara", start: 1600, end: 1900 },
    ],
  };
  for (const unit of ["syllable", "word"]) {
    for (const [position, from, to] of [["start", 0, 20], ["middle", 5, 40], ["end", 10, 60]]) {
      const at = (t) => G.rowBall(phrase, t, 40, measure, unit + "-" + position);
      assert.equal(at(1000).x, from);
      assert.equal(at(1000).y, -40 * 0.72);
      assert.equal(at(1300).x, (from + to) / 2);
      assert.equal(at(1300).y, -40 * 1.2);
      assert.ok(at(1599).y < at(1600).y);
      assert.equal(at(1600).x, to);
      assert.equal(at(1600).y, at(1000).y);
      assert.ok(at(1601).y < at(1600).y);
      assert.equal(at(1900), null);
    }
  }
});
test("last bounce carries right along an arc and fades before the row ends", () => {
  const phrase = {
    start: 0, end: 1000,
    segments: [
      { text: "Ka ", start: 0, end: 400 },
      { text: "ra", start: 400, end: 800 },
      { text: " ", start: 800, end: 1000 },
    ],
  };
  const measure = (s) => s.length * 10;
  for (const unit of ["syllable", "word"]) {
    for (const position of ["start", "middle", "end"]) {
      const at = (t) => G.rowBall(phrase, t, 40, measure, unit + "-" + position);
      const hit = at(400), rising = at(500), peak = at(667), last = at(799);
      assert.equal(hit.y, -40 * 0.72);
      assert.equal(rising.x - hit.x, hit.x - at(300).x);
      assert.ok(hit.x < rising.x && rising.x < peak.x && peak.x < last.x);
      assert.ok(hit.y > rising.y && rising.y > peak.y && peak.y < last.y);
      assert.equal(hit.opacity, 1);
      assert.ok(last.opacity < 0.02);
      assert.equal(at(800), null);
      assert.deepEqual(at(500), rising);
    }
  }
  const solo = (t) => G.rowBall(row, t, 40, measure);
  assert.ok(solo(1500).x > solo(1000).x);
});
test("syllable bar collects valid absolute starts across lyric pages and voices", () => {
  const part = (text, start, end) => ({ text, start, end });
  const scene = { layers: [
    { type: "lyrics", lines: [{ segments: [
      part("Ka", 1000, 1300), part("ra", 1300, 1600),
      part(" ", 1600, 1700), part("Joy", 2000, 2300),
      part("invalid", 2600, 2600), part("invalid", "3000", 3500),
    ] }] },
    { type: "lyrics", start: 1200, end: 2500, lines: [{ segments: [
      part("voice", 1000, 1300), part("same time", 1300, 1400),
      part("too late", 2500, 2800),
    ] }] },
    { type: "text", lines: [{ segments: [part("ignored", 1700, 1800)] }] },
  ] };
  assert.deepEqual(G.syllableTimes(scene), [1000, 1200, 1300, 2000]);
  assert.deepEqual(G.syllableTimes({ layers: [{ type: "cdg" }] }), []);
  assert.equal(G.syllableBarState({ layers: [] }, 1000, 1280, 720), null);
  assert.equal(G.activeSegment(row, 2000), undefined);
});
test("syllable bar moves left with song time, hits the fixed quarter marker and supports either edge", () => {
  const scene = { layers: [{ type: "lyrics", lines: [
    { segments: [1000, 2000, 3000, 5000, 8000].map((start) => (
      { text: "La", start, end: start + 100 }
    )) },
  ] }] };
  const initial = G.syllableBarState(scene, 1000, 1280, 720);
  const later = G.syllableBarState(scene, 2000, 1280, 720);
  const top = G.syllableBarState(scene, 2000, 1280, 720, "top");
  assert.equal(initial.playheadX, initial.x + initial.w / 4);
  assert.equal(initial.playheadX, later.playheadX);
  assert.equal(initial.dots.find((d) => d.time === 1000).x, initial.playheadX);
  assert.equal(later.dots.find((d) => d.time === 2000).x, later.playheadX);
  assert.ok(later.dots.find((d) => d.time === 1000).x < later.playheadX);
  assert.ok(initial.dots.find((d) => d.time === 2000).x > initial.playheadX);
  assert.ok(initial.dots.every((d) => d.time < 5000));
  assert.equal(top.y, 29);
  assert.equal(later.y + later.h + 29, 720);
  assert.deepEqual(G.syllableBarState(scene, 1000, 1280, 720), initial);
  assert.deepEqual(G.syllableBarState(scene, 15000, 1280, 720).dots, []);
  assert.equal(G.syllableBarState(scene, NaN, 1280, 720), null);
  assert.equal(Preferences.normalize({ barPosition: "top" }).barPosition, "top");
  assert.equal(Preferences.normalize({ barPosition: "bottom" }).barPosition, undefined);
  assert.equal(Preferences.normalize({ barPosition: "invalid" }).barPosition, undefined);
  assert.equal(G.defaultBarPosition, "bottom");
});
test("arrows approach, hit exactly at each syllable and rebound at any playback position", () => {
  const scene = { layers: [{ type: "lyrics", lines: [{ segments:
    [1000, 2000, 2060, 4000].map((start) => ({ text: "La", start, end: start + 40 })),
  }] }] };
  const state = (t, position = "bottom", width = 1280, height = 720) =>
    G.syllableBarState(scene, t, width, height, position);
  const gap = (t) => state(t).arrowGap;
  assert.equal(gap(800), 12);
  assert.ok(gap(950) < gap(900));
  assert.ok(gap(985) < gap(950));
  assert.equal(gap(1000), 0);
  assert.equal(gap(1010), 0);
  assert.ok(gap(1060) > gap(1010));
  assert.equal(gap(1140), 12);
  // Closely spaced syllables still get separate impacts.
  assert.equal(gap(2000), 0);
  assert.equal(gap(2030), 12);
  assert.equal(gap(2060), 0);
  assert.equal(gap(2500), 12);
  // Same values on both screen edges and after arbitrary seeks.
  assert.equal(state(985, "top").arrowGap, gap(985));
  assert.equal(state(800, "top", 640, 360).arrowGap, 6);
  assert.equal(state(1000, "top").arrowGap, 0);
  assert.deepEqual(state(950), state(950));
  assert.equal(gap(9000), 12);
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
  assert.equal(rects, 0); // The bar is now a stage overlay, not a row decoration.
  box.text(l, 1300);
  assert.equal(arcs, 2);
  assert.equal(clipped, 2);
  box.lyricPreferences = { fill: "none", guide: "ball", ballHit: "word-end" };
  box.text(l, 1000);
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
  const renderedStyles = [];
  box.LyricGuides = {
    ...G,
    drawBall(_ctx, marker) { renderedStyles.push(marker.style); },
  };
  box.lyricPreferences = { guide: "ball", ballStyle: "frog", partyMode: true };
  for (const t of [1100, 1300, 1500]) box.text(l, t);
  const expected = G.partyBallStyle(l.lines, row, box.song.base);
  assert.deepEqual(renderedStyles, [expected, expected, expected]);
  box.lyricPreferences.partyMode = false;
  box.text(l, 1300);
  assert.equal(renderedStyles.at(-1), "frog");
  box.lyricPreferences = { guide: "off", partyMode: true };
  box.text(l, 1300);
  assert.equal(renderedStyles.length, 4);
});

test("new ball styles and party mode survive playback preference normalization", () => {
  for (const ballStyle of ["banana", "toilet-paper", "frog", "seal", "cat"]) {
    const value = { guide: "both", ballStyle, partyMode: true };
    const normalized = Preferences.normalize(value);
    assert.equal(normalized.ballStyle, ballStyle);
    assert.equal(normalized.partyMode, true);
    assert.deepEqual(Preferences.normalize(JSON.parse(JSON.stringify(normalized))), normalized);
  }
  assert.equal(G.normalize({ ballStyle: "invalid" }).ballStyle, undefined);
  assert.equal(G.normalize({ partyMode: "true" }).partyMode, undefined);
  assert.equal(G.normalize({ partyMode: false }).partyMode, undefined);
  assert.equal(G.normalize().partyMode, undefined);
});

test("party styles change only at lyric boundaries, every 2–4 nonempty verses", () => {
  const lines = Array.from({ length: 100 }, (_, i) => ({
    start: i * 1000, end: i * 1000 + 500,
    segments: [{ text: "Verse " + i, start: i * 1000, end: i * 1000 + 500 }],
  }));
  const seed = "kjmedia://song/test-token/";
  const styles = lines.map((r) => G.partyBallStyle(lines, r, seed));
  assert.ok(styles.every((style) => G.ballStyles.includes(style)));
  assert.equal(new Set(styles).size, G.ballStyles.length);
  const runs = [];
  for (const style of styles) {
    if (runs.at(-1)?.style === style) runs.at(-1).length++;
    else runs.push({ style, length: 1 });
  }
  assert.ok(runs.slice(0, -1).every(({ length }) => length >= 2 && length <= 4));
  assert.ok(runs.at(-1).length <= 4);
  const audience = structuredClone(lines);
  // A separate window can seek directly to the last row, then seek backwards.
  for (let i = lines.length - 1; i >= 0; i--)
    assert.equal(G.partyBallStyle(audience, audience[i], seed), styles[i]);
  assert.notDeepEqual(lines.map((r) => G.partyBallStyle(lines, r, "next-song")), styles);
  assert.equal(G.partyBallStyle([], row, seed), "classic");
  const withBlank = [...lines, { start: 500, segments: [{ text: " " }] }];
  assert.deepEqual(lines.map((r) => G.partyBallStyle(withBlank, r, seed)), styles);
});

test("all five characters draw and animate deterministically without leaking canvas state", () => {
  function frame(style, time) {
    let depth = 0;
    const commands = [];
    const ctx = new Proxy({}, {
      get(_target, key) {
        return (...args) => {
          if (key === "save") depth++;
          if (key === "restore") depth--;
          for (const value of args)
            if (typeof value === "number") assert.ok(Number.isFinite(value));
          commands.push([key, ...args]);
        };
      },
      set(target, key, value) {
        commands.push([key, value]);
        target[key] = value;
        return true;
      },
    });
    G.drawBall(ctx, { style, time, x: 100, y: 40, radius: 5 });
    assert.equal(depth, 0);
    assert.ok(commands.some(([key]) => key === "fill"));
    return commands;
  }
  for (const style of ["banana", "toilet-paper", "frog", "seal", "cat"]) {
    assert.deepEqual(frame(style, 0), frame(style, 0), style);
    assert.notDeepEqual(frame(style, 0), frame(style, 105), style);
  }
});

test("stage draws a single translucent bar for both voices and both supported guide modes", () => {
  const src = fs.readFileSync(require.resolve("../src/renderer.js"), "utf8");
  const code = src.slice(src.indexOf("function render("), src.indexOf("function fmt("));
  let commands = [], depth = 0;
  const ctx = new Proxy({}, {
    get(_target, key) {
      return (...args) => {
        if (key === "save") depth++;
        if (key === "restore") depth--;
        commands.push([key, ...args]);
      };
    },
    set(_target, key, value) { commands.push([key, value]); return true; },
  });
  const layer = { type: "lyrics", lines: [row] };
  const scene = { width: 1280, height: 720, layers: [layer, structuredClone(layer)] };
  const box = {
    ctx, canvas: { width: 1280, height: 720 }, song: { scene, manifest: {} },
    media: new Map(), Timeline: require("../src/timeline.js"), LyricGuides: G,
    lyricPreferences: {}, text: () => { commands.push(["lyrics"]); return true; },
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  for (const guide of ["off", "ball", "start", "both"]) {
    commands = [];
    box.lyricPreferences = { guide, barPosition: "top" };
    assert.equal(box.render(1000, true, 1), true);
    assert.equal(depth, 0);
    const enabled = guide === "start" || guide === "both";
    const backgrounds = commands.filter(([name, value]) => name === "fillStyle" && value === "#10162480");
    assert.equal(backgrounds.length, enabled ? 1 : 0);
    const markers = commands.filter(([name]) => name === "arc");
    assert.equal(markers.length, enabled ? 1 : 0); // coincident voices share a dot
    if (enabled) {
      const expected = G.syllableBarState(scene, 1000, 1280, 720, "top");
      assert.deepEqual(markers[0].slice(1, 3), [expected.playheadX, expected.y + expected.h / 2]);
      const arrows = commands.filter(([name]) => name === "moveTo");
      assert.deepEqual(arrows, [
        ["moveTo", expected.playheadX, expected.y],
        ["moveTo", expected.playheadX, expected.y + expected.h],
      ]);
      assert.ok(commands.findIndex(([name]) => name === "roundRect") >
        commands.findLastIndex(([name]) => name === "lyrics"));
    }
  }
  commands = [];
  box.song = { scene: { layers: [] } };
  box.render(1000, true, 1);
  assert.ok(!commands.some(([name]) => name === "roundRect"));

  // Standalone renderer tests and callers may not load lyric guide globals.
  box.song = { scene };
  for (const [hasGuides, hasPreferences] of [[false, true], [true, false], [false, false]]) {
    if (hasGuides) box.LyricGuides = G;
    else delete box.LyricGuides;
    if (hasPreferences) box.lyricPreferences = { guide: "both" };
    else delete box.lyricPreferences;
    commands = [];
    assert.equal(box.render(1000, true, 1), true);
    assert.ok(!commands.some(([name]) => name === "roundRect"));
    assert.equal(depth, 0);
  }
});
