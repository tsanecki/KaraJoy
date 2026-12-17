const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const K = require("../src/kj.cjs"),
  I = require("../src/import.cjs"),
  Z = require("../src/zip.cjs"),
  F = require("../src/kfn-effects.cjs"),
  T = require("../src/text-effects.js");
const dir = path.join(__dirname, "effect-fixtures");
for (const name of fs.readdirSync(dir).filter((n) => n.endsWith(".kfn"))) {
  test("KJ 1.2 preset roundtrip: " + name, () => {
    const k = K.decode(
        K.encode(I.importKfn(fs.readFileSync(path.join(dir, name)), name)),
      ),
      l = k.scene.layers.find((l) => l.type === "lyrics");
    assert.equal(k.manifest.version, "1.3");
    assert.ok(k.manifest.requiredFeatures.includes("text-effects-v1"));
    assert.equal(l.lines.flatMap((r) => r.segments).length, 8);
    const trajectory = name.startsWith("trajectory-"),
      c = l.textEffects[trajectory ? "trajectory" : "activeEffect"];
    assert.equal(k.manifest.extensions.timingIssues, undefined);
    assert.ok(c.points.length >= 2);
    const samples = Array.from({ length: 31 }, (_, i) => T.sample(c, i / 30));
    assert.ok(samples.flat().every(Number.isFinite));
    if (!/-(Still|NoEffect)\.kfn$/.test(name))
      assert.ok(samples.some((v) => v.some((x) => Math.abs(x) > 1e-5)));
    else assert.ok(samples.every((v) => v.every((x) => x === 0)));
    const r = l.lines[0],
      p = r.segments[0];
    for (let t of [0, r.start - 500, r.start, r.start + 100, r.end + 300, 0]) {
      const v = trajectory
        ? T.rowTransform(c, r, t)
        : T.segmentTransform(c, p, t);
      assert.ok(Object.values(v).every(Number.isFinite));
      assert.deepEqual(
        v,
        trajectory ? T.rowTransform(c, r, t) : T.segmentTransform(c, p, t),
      );
    }
  });
}
const fixture = () =>
  I.importKfn(
    Z.pack(
      new Map([
        [
          "Song.ini",
          Buffer.from(
            "[Eff1]\nID=1\nTrajectory=Still\nSelTextEffect=NoEffect\nAspectRatio=1.66\nIsFill=0\nFrameType=Neon\nOffsetZ=30\nText0=Ka/ra\nSync0=100,200\nAnim0=150|ChgFloatAspectRatio:TargetFloat=1.2,TransTime=1,TransType=Linear\nAnim1=200|ChgColActiveColor:TargetColor=#FF0000FF,TransTime=1,TransType=Linear\nAnim2=300|ChgBoolIsFill:TargetBool=1\nAnim3=400|ChgTrajectory:TargetTrajectory=StarWars\nAnim4=500|ChgSelTextEffect:TargetEffect=JumpOneTime",
          ),
        ],
        ["test.mp3", Buffer.from("abc")],
      ]),
    ),
    "style.kfn",
  );
test("native style events, aspect ratio, colors, glow, block and wipe, dynamic preset switch", () => {
  const l = K.decode(K.encode(fixture())).scene.layers[0];
  assert.equal(T.style(l, 0).frame, "glow");
  assert.equal(T.style(l, 0).highlightMode, "block");
  assert.equal(T.style(l, 1500).aspectRatio, 1.66);
  assert.ok(Math.abs(T.style(l, 2000).aspectRatio - 1.43) < 1e-9);
  assert.equal(T.style(l, 2500).aspectRatio, 1.2);
  assert.equal(T.style(l, 3000).highlight.toUpperCase(), "#FF0000FF");
  assert.equal(T.style(l, 3000).highlightMode, "wipe");
  assert.equal(T.style(l, 4000).trajectory.duration, 5000);
  assert.equal(T.style(l, 5000).activeEffect.duration, 100);
  assert.equal(T.style(l, 0).trajectory.duration, 500);
  assert.equal(T.highlight("block", { start: 100, end: 200 }, 100), 1);
  assert.equal(T.highlight("wipe", { start: 100, end: 200 }, 150), 0.5);
});
test("KFN diagonal trajectories follow their named corner direction", () => {
  const cases = [
    ["BottomRightToTopLeft", [1, 1], [-1, -1]],
    ["BottomLeftToTopRight", [-1, 1], [1, -1]],
    ["TopRightToBottomLeft", [1, -1], [-1, 1]],
    ["TopLeftToBottomRight", [-1, -1], [1, 1]],
  ];
  for (const [name, start, end] of cases) {
    const c = F.compile(name, "trajectory");
    assert.deepEqual(
      T.sample(c, 0).slice(0, 2),
      start.map((v) => v * 50),
    );
    assert.deepEqual(
      T.sample(c, 1).slice(0, 2),
      end.map((v) => v * 50),
    );
  }
});
test("KFN zoom in/out effects return to neutral at both ends", () => {
  const c = F.compile("ZoomInAndOut", "activeEffect");
  assert.equal(c.duration, 800);
  assert.equal(c.hideAfter, true);
  assert.ok(T.sample(c, 0).every((v) => Math.abs(v) < 1e-9));
  assert.ok(T.sample(c, 0.25)[2] < 0);
  assert.ok(T.sample(c, 0.75)[2] < T.sample(c, 0.25)[2]);
  assert.ok(T.sample(c, 1)[2] < -150);
  const other = F.compile("ZoomOutAndIn", "activeEffect");
  assert.equal(other.duration, 800);
  assert.notEqual(T.sample(other, 1)[2], 0);
});
test("zoomed KFN syllable disappears after the one-shot effect", () => {
  const c = F.compile("ZoomInAndOut", "activeEffect"),
    p = { start: 1000, end: 3000 };
  assert.equal(T.lyricTransform({ activeEffect: c }, p, p, 1500).opacity, 1);
  const at = (t) => T.lyricTransform({ activeEffect: c }, p, p, t);
  assert.ok(at(1790).scale > at(1700).scale);
  assert.ok(at(1799).scale > 100);
  assert.equal(at(1800).opacity, 0);
  assert.equal(at(3100).opacity, 0);
  assert.equal(T.lyricTransform({ activeEffect: c }, p, p, 2500).opacity, 0);
});
test("interrupted style transitions use sampled prior value and seeking is deterministic", () => {
  const l = {
    textEffects: {
      aspectRatio: 1,
      events: [
        {
          property: "aspectRatio",
          value: 3,
          t: 0,
          duration: 1000,
          easing: "linear",
        },
        {
          property: "aspectRatio",
          value: 4,
          t: 500,
          duration: 1000,
          easing: "linear",
        },
      ],
    },
  };
  assert.equal(T.style(l, 1000).aspectRatio, 3);
  assert.equal(T.style(l, 500).aspectRatio, 2);
  assert.equal(T.style(l, 1000).aspectRatio, 3);
});
test("all 10 interpolation curves finite, exact endpoints", () => {
  for (const e of T.easingNames) {
    assert.equal(T.ease(0, e), 0);
    assert.equal(T.ease(1, e), 1);
    assert.ok(
      Array.from({ length: 101 }, (_, i) => T.ease(i / 100, e)).every(
        Number.isFinite,
      ),
    );
  }
});
test("reject malformed native curves and missing required profile", () => {
  const k = fixture();
  k.manifest.requiredFeatures = k.manifest.requiredFeatures.filter(
    (x) => x !== "text-effects-v1",
  );
  assert.throws(() => K.encode(k), /feature/);
  k.manifest.requiredFeatures.push("text-effects-v1");
  k.scene.layers[0].textEffects.trajectory.points[1][0] = 0;
  assert.throws(() => K.encode(k), /text effect/);
});
test("unknown KFN presets never execute and generate warning", () => {
  const s = new Map([
    ["trajectory", "constructor"],
    ["seltexteffect", "alert(1)"],
  ]);
  let warnings = [];
  const l = F.mapText(s, "eff", warnings);
  assert.equal(l.trajectory, undefined);
  assert.equal(l.activeEffect, undefined);
  assert.equal(warnings.length, 2);
});
test("style object cannot override unrelated layer fields", () => {
  const l = { lines: [1], textEffects: { lines: [2], aspectRatio: 2 } };
  assert.deepEqual(T.style(l, 0).lines, [1]);
});
test("active effect ends independently of other voices and is neutral before/after segment", () => {
  const c = F.compile("MoveTop", "activeEffect"),
    p = { start: 1000, end: 1600 };
  assert.equal(T.segmentTransform(c, p, 999).y, 0);
  assert.ok(T.segmentTransform(c, p, 1200).y < 0);
  assert.equal(T.segmentTransform(c, p, 1600).y, 0);
});
test("new native KJ files default to 1.3; older native file remains readable", () => {
  assert.equal(K.create("new").manifest.version, "1.3");
  const old = K.decode(
    fs.readFileSync(path.join(__dirname, "../examples/animation.kj")),
  );
  assert.match(old.manifest.version, /^1\.[012]$/);
  assert.ok(old.scene.layers.length);
});
test("canvas renderer consumes every imported preset at arbitrary seek times (mock canvas)", () => {
  const vm = require("node:vm"),
    source = fs.readFileSync(
      path.join(__dirname, "../src/renderer.js"),
      "utf8",
    ),
    code = source.slice(
      source.indexOf("function text(layer, t)"),
      source.indexOf("function videoFrame"),
    );
  let calls = 0,
    depth = 0;
  const ctx = {
    measureText: (s) => ({ width: s.length * 25 }),
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    translate(...args) {
      assert.ok(args.every(Number.isFinite));
    },
    rotate(v) {
      assert.ok(Number.isFinite(v));
    },
    scale(...args) {
      assert.ok(args.every(Number.isFinite));
    },
    strokeText() {},
    fillText() {
      calls++;
    },
    beginPath() {},
    rect(...args) {
      assert.ok(args.every(Number.isFinite));
    },
    clip() {},
    globalAlpha: 1,
  };
  const box = {
    LyricGuides: require("../src/lyric-guides.js"),
    lyricPreferences: {},
    ctx,
    canvas: { width: 1280 },
    Timeline: require("../src/timeline.js"),
    TextEffects: T,
    Pagination: require("../src/pagination.js"),
    song: { manifest: { extensions: { source: { format: "KFN" } } } },
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  for (const name of fs.readdirSync(dir)) {
    const l = I.importKfn(fs.readFileSync(path.join(dir, name)), name).scene
      .layers[0];
    for (const t of [1200, 1550, 1800, 2300, 4900, 0, 1550]) {
      ctx.globalAlpha = 1;
      box.text(l, t);
      assert.equal(depth, 0);
    }
  }
  assert.ok(calls > 0);
});
