const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const M = require("../src/milkdrop.js"),
  I = require("../src/import.cjs"),
  K = require("../src/kj.cjs"),
  Z = require("../src/zip.cjs"),
  { preset } = require("../examples/generate-milkdrop.cjs");
const demo = () =>
    K.decode(fs.readFileSync(require.resolve("../examples/milkdrop-demo.kj"))),
  layer = (k) => k.scene.layers.find((l) => l.type === "visualization");
test("safe arithmetic, precedence, assignments, functions and undefined variables", () => {
  const e = Object.create(null);
  M.run(
    M.compile(["a=2+3*4;b=sin(pi/2);c=unknown+1;d=1/0;e=if(above(a,2),9,0);"]),
    Object.assign(e, { pi: Math.PI }),
  );
  assert.equal(e.a, 14);
  assert.equal(e.b, 1);
  assert.equal(e.c, 1);
  assert.equal(e.d, 0);
  assert.equal(e.e, 9);
});
test("reject JS, arbitrary calls, property access, loops and deep expressions", () => {
  for (const s of [
    "x=globalThis.process",
    "x=fetch(1)",
    "x=constructor(1)",
    "while(1);",
    "x=" + "(".repeat(40) + "1" + ")".repeat(40),
    "x=1;" + "y=1;".repeat(129),
  ])
    assert.throws(() => M.compile([s]));
});
test("preset parser extracts custom wave and numeric per-point equations", () => {
  const p = M.parsePreset(preset(0.2, 0.8, 1, 3));
  assert.equal(p.waves.length, 1);
  assert.equal(p.warnings.length, 0);
  const a = M.runtime(p).step(1000, M.silence());
  assert.equal(a.waves[0].points.length, 128);
  assert.ok(
    a.waves[0].points.every((p) => Object.values(p).every(Number.isFinite)),
  );
});
test("audio alters wave geometry and color", () => {
  const p = M.parsePreset(preset(0.2, 0.8, 1, 3)),
    a = M.silence(),
    b = { ...a, bass: 1, mid: 1, treb: 1, wave: Array(128).fill(0.5) };
  assert.notDeepEqual(
    M.runtime(p).step(1000, a).waves[0].points,
    M.runtime(p).step(1000, b).waves[0].points,
  );
});
test("reset of runtime state on backwards seek", () => {
  const p = M.parsePreset("[preset00]\nper_frame_1=q1=q1+1;\n"),
    r = M.runtime(p);
  r.step(0, M.silence());
  r.step(30, M.silence());
  assert.equal(r.step(0, M.silence()).g.q1, 1);
});
test("unknown shader, per pixel, shape and unsupported equations reported", () => {
  const p = M.parsePreset(
    "[preset00]\nper_pixel_1=zoom=1;\nwarp_1=foo\nshapecode_0_enabled=1\nper_frame_1=x=fetch(1)\n",
  );
  assert.equal(p.warnings.length, 4);
});
test("native KJ 1.5 profile and raw presets survive ZIP roundtrip", () => {
  const k = demo(),
    l = layer(k);
  assert.equal(k.manifest.version, "1.5");
  assert.ok(k.manifest.requiredFeatures.includes("milkdrop-v1"));
  assert.equal(
    k.manifest.assets.filter((a) => a.mime === "application/x-milkdrop").length,
    2,
  );
  assert.equal(l.visualization.engine, "milkdrop-subset-v1");
  assert.equal(
    M.state(l.visualization, 0).presetAsset,
    l.visualization.presetAsset,
  );
  assert.notEqual(
    M.state(l.visualization, 12000).presetAsset,
    l.visualization.presetAsset,
  );
  assert.equal(M.state(l.visualization, 7000).zoom, 1.125);
  assert.equal(M.state(l.visualization, 19000).grayscale, 0.5);
});
test("missing preset and random mode preserved as diagnostics", () => {
  const k = I.importKfn(
    Z.pack(
      new Map([
        [
          "Song.ini",
          Buffer.from(
            "[Eff1]\nID=53\nLibPreset=missing.milk\nAnim0=0|ChgMDWave:Mode=Random,FadeTime=0\n",
          ),
        ],
        ["test.mp3", Buffer.from("x")],
      ]),
    ),
    "x.kfn",
  );
  assert.equal(layer(k).visualization.presetAsset, null);
  assert.ok(
    k.manifest.extensions.source.warnings.some((w) =>
      w.includes("missing MilkDrop preset"),
    ),
  );
  assert.ok(
    k.manifest.extensions.source.warnings.some((w) => w.includes("Random")),
  );
});
test("reject missing feature, invalid preset asset, invalid event order and opacity", () => {
  let k = demo();
  k.manifest.version = "1.4";
  assert.throws(() => K.encode(k));
  k = demo();
  layer(k).visualization.presetAsset = k.manifest.audio[0].asset;
  assert.throws(() => K.encode(k));
  k = demo();
  layer(k).visualization.events.reverse();
  assert.throws(() => K.encode(k));
  k = demo();
  layer(k).visualization.opacity = 2;
  assert.throws(() => K.encode(k));
});
test("audio IPC sanitizes and clamps frame data", () => {
  const a = M.audioFrame({
    wave: Array(128).fill(100),
    spectrum: Array(128).fill(-1),
    bass: Infinity,
    mid: 100,
    treb: NaN,
  });
  assert.equal(a.wave[0], 1);
  assert.equal(a.spectrum[0], 0);
  assert.equal(a.bass, 0);
  assert.equal(a.mid, 4);
  assert.deepEqual(M.audioFrame({ wave: [] }), M.silence());
});
test("mock renderer draws custom waves, filter and composite; clears after seek", () => {
  let depth = 0,
    strokes = 0,
    draws = 0,
    clears = 0;
  const g = {
    globalAlpha: 1,
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    clearRect() {
      clears++;
    },
    fillRect() {},
    drawImage() {
      draws++;
    },
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {
      strokes++;
    },
    rect() {},
    clip() {},
  };
  const box = {
    MilkDrop: M,
    document: {
      createElement() {
        return {
          getContext() {
            return g;
          },
        };
      },
    },
  };
  vm.createContext(box);
  vm.runInContext(
    fs.readFileSync(require.resolve("../src/milkdrop-render.js"), "utf8") +
      "\nthis.R=MilkDropRender;",
    box,
  );
  const l = layer(demo()),
    p = M.parsePreset(preset(0.2, 0.8, 1, 3)),
    v = l.visualization;
  const m = box.R.create(
    new Map([
      [v.presetAsset, p],
      [M.state(v, 12000).presetAsset, p],
    ]),
  );
  for (const t of [0, 1000, 19000, 500])
    box.R.draw(g, l, t, 1280, 720, m, M.silence(), true);
  assert.ok(strokes > 0);
  assert.ok(draws > 0);
  assert.ok(clears > 0);
  assert.equal(depth, 0);
});
