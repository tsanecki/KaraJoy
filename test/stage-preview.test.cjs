"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const source = (name) =>
  fs.readFileSync(require.resolve("../src/" + name), "utf8");
const renderer = source("renderer.js");
function surface({ audience = false, fail = false } = {}) {
  const calls = [],
    errors = [],
    old = {
      width: 1280,
      height: 720,
      cloneNode() {
        return {
          width: this.width,
          height: this.height,
          getContext(type, options) {
            calls.push([type, options]);
            return fail ? null : { fresh: true };
          },
        };
      },
      replaceWith(x) {
        calls.push(["replace", x]);
      },
    };
  const box = {
    canvas: old,
    ctx: { old: true },
    audience,
    operatorSoftware: true,
    status: (e) => errors.push(e),
  };
  vm.createContext(box);
  vm.runInContext(
    renderer.slice(
      renderer.indexOf("function resetStageSurface"),
      renderer.indexOf("let lyricMarkerDuration"),
    ),
    box,
  );
  return { box, old, calls, errors };
}
test("DJ preview remounts a fresh opaque 2D surface, prefers software and can switch back; audience keeps its surface", () => {
  const h = surface();
  assert.equal(h.box.resetStageSurface(640, 480), true);
  assert.notEqual(h.box.canvas, h.old);
  assert.equal(h.box.canvas.width, 640);
  assert.equal(h.box.canvas.height, 480);
  assert.equal(h.box.ctx.fresh, true);
  assert.equal(h.calls[0][0], "2d");
  assert.equal(h.calls[0][1].alpha, false);
  assert.equal(h.calls[0][1].willReadFrequently, true);
  const next = surface(),
    n = next.box;
  assert.equal(n.setOperatorPreviewSoftware(false), true);
  assert.equal(next.calls[0][1].willReadFrequently, false);
  assert.equal(n.operatorSoftware, false);
  const a = surface({ audience: true });
  assert.equal(a.box.resetStageSurface(640, 480), true);
  assert.equal(a.box.canvas, a.old);
  assert.equal(a.old.width, 640);
  assert.equal(a.old.height, 480);
  assert.deepEqual(a.calls, []);
});
test("failed remount retains the old canvas/context and reports the failure", () => {
  const h = surface({ fail: true });
  assert.equal(h.box.resetStageSurface(640, 480), false);
  assert.equal(h.box.canvas, h.old);
  assert.equal(h.box.ctx.old, true);
  assert.equal(h.old.width, 640);
  assert.match(h.errors[0], /Podgląd DJ-a/);
});
test("DJ preview has absolute stage sizing and overlays cannot cover active playback; audience aspect rules remain", () => {
  const css = source("style.css").replace(/\s*([{}:;,>!])\s*/g, "$1").replace(/\s+/g, " "),
    html = source("index.html");
  assert.match(
    css,
    /body:not\(\.audience\) \.dj-player \.stage\{display:block;width:100%;height:auto;aspect-ratio:16\/9/,
  );
  assert.match(
    css,
    /body:not\(\.audience\) \.dj-player \.stage>#stage\{position:absolute;inset:0;display:block;width:100%;height:100%/,
  );
  assert.match(
    css,
    /\.stage\.kara-playing #idle-background,body:not\(\.audience\) \.stage\.kara-playing #announcement\{display:none!important;?\}/,
  );
  assert.match(css, /body\.audience \.dj-player \.stage\{height:100vh/);
  assert.ok(
    html.indexOf('src="stage-diagnostics.js"') <
      html.indexOf('src="renderer.js"'),
  );
  assert.match(
    source("operator-ui.js"),
    /if\s*\(!settings\s*&&\s*typeof resetStageSurface\s*===\s*"function"\)\s*resetStageSurface\(\)/,
  );
});
test("active DJ song renders and publishes its clock despite stale announcement or idle controller failure", () => {
  const rendered = [],
    sent = [],
    classes = [],
    errors = [],
    els = {
      announcement: { hidden: false },
      "settings-page": { hidden: true },
    };
  const box = {
    audience: false,
    mixer: { sync() {} },
    pitch: { time: () => 12 },
    audioPreferences: { delayMs: 0 },
    audio: {
      paused: false,
      ended: false,
      seeking: false,
      readyState: 2,
      playbackRate: 1,
      duration: 20,
      currentTime: 12,
    },
    AudioOutput: require("../src/audio-output.js"),
    IdleBackground: require("../src/idle-background.js"),
    idleBackground: {
      show() {
        throw Error("idle video error");
      },
    },
    canvas: {
      width: 1280,
      height: 720,
      parentElement: { classList: { toggle: (...args) => classes.push(args) } },
    },
    ctx: {},
    InstrumentalBreaks: require("../src/instrumental-breaks.js"),
    breakTimeline: null,
    song: { base: "song", scene: { layers: [] } },
    media: new Map(),
    lyricPreferences: { breakMin: 0 },
    lastSent: 0,
    window: { kara: { clock: (d) => sent.push(d) } },
    $: (id) => els[id] ?? (els[id] = {}),
    fmt: String,
    queueTransport: null,
    pausedByUser: false,
    requestAnimationFrame() {},
    status: (e) => errors.push(e),
    renderStage(...args) {
      rendered.push(args);
      return true;
    },
  };
  vm.runInNewContext(
    require("./source-function.cjs")(renderer, "loop") +
      "\nloop(100)",
    box,
  );
  assert.equal(rendered[0][0], 12000);
  assert.equal(sent[0].stageIdle, false);
  assert.deepEqual(classes, [["kara-playing", true]]);
  assert.match(errors[0], /idle video error/);
  // Audience retains the original announcement behavior and is not remounted.
  els.announcement.hidden = true;
  box.audience = true;
  box.clock = 12000;
  box.clockReceivedAt = 200;
  box.remoteStageIdle = false;
  box.remotePlaying = true;
  box.remoteRate = 1;
  box.remoteDuration = 20000;
  vm.runInNewContext(
    require("./source-function.cjs")(renderer, "loop") +
      "\nloop(200)",
    box,
  );
  assert.equal(rendered.length, 2);
  assert.equal(classes.length, 1);
});
test("diagnostic report records completed frames and local clock/overlay/canvas state without exposing lyric text", () => {
  const els = {},
    rect = { x: 0, y: 0, width: 600, height: 338 },
    a = {
      currentTime: 12,
      duration: 20,
      paused: false,
      ended: false,
      seeking: false,
      readyState: 2,
      networkState: 1,
      playbackRate: 1,
    },
    c = {
      width: 1280,
      height: 720,
      parentElement: { getBoundingClientRect: () => rect },
      getBoundingClientRect: () => rect,
      getContext: () => ({
        getContextAttributes: () => ({ willReadFrequently: true }),
      }),
    };
  els.stage = c;
  els.audio = a;
  els["idle-background"] = { hidden: true, getBoundingClientRect: () => rect };
  els.announcement = { hidden: true, getBoundingClientRect: () => rect };
  const row = {
    start: 10000,
    end: 15000,
    segments: [{ text: "PRIVATE LYRICS", start: 10000, end: 15000 }],
  };
  const box = {
    window: { addEventListener() {} },
    document: {
      getElementById: (id) => els[id],
      elementFromPoint: () => ({ id: "stage" }),
      createElement: () => ({
        getContext: () => ({
          drawImage() {},
          getImageData() {
            return { data: Uint8Array.of(255, 255, 255, 255, 0, 0, 0, 255) };
          },
        }),
      }),
    },
    location: { search: "?view=operator" },
    URLSearchParams,
    performance: { now: () => 200 },
    getComputedStyle: () => ({
      display: "block",
      visibility: "visible",
      opacity: "1",
      zIndex: "0",
    }),
    song: {
      scene: {
        width: 1280,
        height: 720,
        layers: [{ type: "lyrics", lines: [row] }],
      },
      manifest: { extensions: { source: { format: "KAR" } } },
    },
    Pagination: require("../src/pagination.js"),
  };
  vm.createContext(box);
  vm.runInContext(
    source("stage-diagnostics.js") +
      '\nStageDiagnostics.tick(100);StageDiagnostics.mark("stage",{t:12000,idle:false});StageDiagnostics.rendered(true);StageDiagnostics.sent();StageDiagnostics.error("test","failure");this.result=StageDiagnostics.snapshot()',
    box,
  );
  const r = box.result;
  assert.equal(r.trace.frames, 1);
  assert.equal(r.trace.rendered, 1);
  assert.equal(r.trace.visibleLyrics, true);
  assert.equal(r.trace.clocks, 1);
  assert.equal(r.song.layers[0].visibleRows, 1);
  assert.equal(r.stage.covering, "stage");
  assert.equal(r.stage.pixels.bright, 1);
  assert.equal(r.errors[0].where, "test");
  assert.ok(!JSON.stringify(r).includes("PRIVATE LYRICS"));
});
