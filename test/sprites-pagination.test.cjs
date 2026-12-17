const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const K = require("../src/kj.cjs"),
  I = require("../src/import.cjs"),
  Z = require("../src/zip.cjs"),
  P = require("../src/pagination.js"),
  S = require("../src/sprite.js"),
  F = require("../src/kfn-sprites.cjs"),
  T = require("../src/timeline.js");
const row = (start, end) => ({
  start,
  end,
  segments: [{ text: "Test", start, end }],
});
const rows = Array.from({ length: 8 }, (_, i) =>
  row(1000 + i * 1000, 1800 + i * 1000),
);
const layer = {
  lines: rows,
  lookAhead: 200,
  hold: 100,
  pagination: { lineCount: 4, fixed: true, preview: false, events: [] },
};
const slots = (l, t) =>
  P.layout(l, t).map((x) => [x.row.start, x.slot, x.slots]);
test("Fixed preserves slots after completed rows disappear, including final partial page", () => {
  assert.deepEqual(slots(layer, 1100), [
    [1000, 0, 4],
    [2000, 1, 4],
    [3000, 2, 4],
    [4000, 3, 4],
  ]);
  assert.deepEqual(slots(layer, 2100), [
    [2000, 1, 4],
    [3000, 2, 4],
    [4000, 3, 4],
  ]);
  assert.deepEqual(slots({ ...layer, lines: rows.slice(0, 5) }, 5100), [
    [5000, 0, 4],
  ]);
});
test("Preview alternates blocks without moving the next block when it becomes current", () => {
  const l = { ...layer, pagination: { ...layer.pagination, preview: true } };
  assert.deepEqual(slots(l, 1100), [
    [1000, 0, 4],
    [2000, 1, 4],
    [3000, 2, 4],
    [4000, 3, 4],
  ]);
  assert.deepEqual(slots(l, 3100), [
    [3000, 2, 4],
    [4000, 3, 4],
    [5000, 0, 4],
    [6000, 1, 4],
  ]);
  assert.deepEqual(slots(l, 1100), [
    [1000, 0, 4],
    [2000, 1, 4],
    [3000, 2, 4],
    [4000, 3, 4],
  ]);
});
test("pagination does not keep completed voice visible in a long gap or after end", () => {
  const l = {
    ...layer,
    lines: [row(1000, 1500), row(100000, 100500)],
    pagination: { lineCount: 4, fixed: true, preview: true },
  };
  assert.deepEqual(P.layout(l, 4000), []);
  assert.deepEqual(P.layout(l, 101000), []);
  assert.equal(P.layout(l, 100100)[0].row.start, 100000);
});
test("dynamic pagination events apply at exact time and rewind independently", () => {
  const l = {
    ...layer,
    pagination: {
      ...layer.pagination,
      events: [
        { t: 2000, property: "preview", value: true },
        { t: 3000, property: "lineCount", value: 3 },
        { t: 4000, property: "fixed", value: false },
      ],
    },
  };
  assert.deepEqual(P.state(l.pagination, 4000), {
    lineCount: 3,
    fixed: false,
    preview: true,
  });
  assert.deepEqual(P.state(l.pagination, 1999), {
    lineCount: 4,
    fixed: true,
    preview: false,
  });
  assert.ok(P.layout(l, 3100).every((x) => x.slots === 3 && x.slot < 3));
});
test("legacy KJ rows keep original rolling behavior", () => {
  const l = { ...layer, pagination: undefined, lineCount: 1 };
  assert.equal(P.layout(l, 1100).length, 1);
  assert.equal(P.layout(l, 2100)[0].slot, 0);
});
const sprite = (entry = "Still", motion = "Still", exit = "Still") => ({
  type: "sprite",
  start: 1000,
  end: 5000,
  entry: F.compile(entry, "entry"),
  motion: F.compile(motion, "motion"),
  exit: F.compile(exit, "exit"),
  fadeIn: 500,
  fadeOut: 500,
  motionLoop: true,
  motionDuringTransitions: true,
});
for (const name of F.entryNames)
  test("sprite entry/exit native curve " + name, () => {
    const l = sprite(name, "Still", name);
    S.validate(l);
    for (const t of [1000, 1010, 1100, 1250, 2500, 4700, 4999]) {
      const a = S.state(l, t);
      assert.equal(a.visible, true);
      assert.ok(
        Object.entries(a)
          .filter(([k]) => k !== "visible")
          .every(([, v]) => Number.isFinite(v)),
      );
    }
    assert.equal(S.state(l, 999).visible, false);
    assert.equal(S.state(l, 5000).visible, false);
    if (name !== "Still")
      assert.ok(
        l.entry.points.some((p) =>
          p.slice(1).some((v, i) => Math.abs(v - [1, 1, 0, 0, 0][i]) > 1e-5),
        ),
      );
  });
for (const name of F.motionNames)
  test("sprite motion native curve " + name, () => {
    const l = sprite("Still", name);
    S.validate(l);
    const a = S.state(l, 1055);
    S.state(l, 4999);
    assert.deepEqual(S.state(l, 1055), a);
    if (name !== "Still")
      assert.ok(
        l.motion.points.some((p) =>
          p.slice(1).some((v, i) => Math.abs(v - [1, 1, 0, 0, 0][i]) > 1e-5),
        ),
      );
  });
test("sprite fade, entry, exit and independent timeline", () => {
  const l = sprite("Zoom", "Still", "Zoom");
  assert.equal(S.state(l, 1000).scaleX, 0);
  assert.equal(S.state(l, 1000).opacity, 0);
  assert.equal(S.state(l, 1100).scaleX, 0.5);
  assert.equal(S.state(l, 1250).opacity, 0.5);
  assert.equal(S.state(l, 4900).scaleX, 0.5);
  assert.equal(S.state(l, 4900).opacity, 0.2);
});
test("motion looping and motion during transitions", () => {
  const l = {
    ...sprite("Zoom", "MoveRight", "Zoom"),
    motionDuringTransitions: false,
  };
  assert.equal(S.state(l, 1100).x, 0);
  assert.equal(S.state(l, 1300).x, 400);
  assert.equal(S.state(l, 1700).x, 400);
  assert.equal(S.state({ ...l, motionLoop: false }, 1700).x, 1600);
  assert.equal(S.state({ ...l, motionDuringTransitions: true }, 1100).x, 400);
});
test("color key retains nonmatching alpha", () => {
  const d = new Uint8ClampedArray([
    0, 0, 0, 255, 1, 0, 0, 100, 255, 255, 255, 0,
  ]);
  assert.deepEqual(
    [...S.applyColorKey(d, "#000000")],
    [0, 0, 0, 0, 1, 0, 0, 100, 255, 255, 255, 0],
  );
});
// Field names and shape are taken from the installer sample; artwork/audio are synthetic.
const ini =
  "[General]\nTitle=Sprite lab\n[Eff1]\nID=2\nFixed=1\nPreview=0\nLineCount=4\nText0=One\nText1=Two\nSync0=100,200\nAnim0=150|ChgBoolPreview:TargetBool=1|ChgLineCount:LineCount=3|ChgBoolFixed:TargetBool=0\n[Eff2]\nID=21\nColorKey=#000000\nAnim0=0|MoveSprite:LibFile=star.png,DisplayTime=5,XOffset=540,YOffset=437,ZoomScale=39,Transparency=80,FadeInTime=0.5,StartEffect=Zoom*1*1*1*1,Effect=Rotate*1*1*1*1,EffectLoop=1,EffectInStartEnd=1,FadeOutTime=1,EndEffect=Snail*2*1*1*1\nAnim1=200|MoveSprite:LibFile=star.png,DisplayTime=2,Effect=RandomShake2\n";
function fixture(extra = "") {
  return I.importKfn(
    Z.pack(
      new Map([
        ["Song.ini", Buffer.from(ini + extra)],
        ["star.png", Buffer.from("test")],
        ["test.mp3", Buffer.from("abc")],
      ]),
    ),
    "sprite.kfn",
  );
}
test("KFN MoveSprite and multi-action pagination import into self-contained KJ 1.3", () => {
  const k = K.decode(K.encode(fixture())),
    l = k.scene.layers.find((l) => l.type === "lyrics"),
    sp = k.scene.layers.filter((l) => l.type === "sprite");
  assert.equal(k.manifest.version, "1.3");
  assert.ok(k.manifest.requiredFeatures.includes("pagination-v1"));
  assert.ok(k.manifest.requiredFeatures.includes("sprites-v1"));
  assert.equal(sp.length, 2);
  assert.equal(sp[0].start, 0);
  assert.equal(sp[0].end, 5000);
  assert.equal(sp[0].opacity, 0.8);
  assert.equal(sp[0].fadeIn, 500);
  assert.equal(sp[0].fadeOut, 1000);
  assert.equal(sp[0].motionLoop, true);
  assert.equal(sp[0].colorKey, "#000000");
  assert.equal(sp[1].start, 2000);
  assert.deepEqual(P.state(l.pagination, 1500), {
    lineCount: 3,
    fixed: false,
    preview: true,
  });
  assert.ok(!k.scene.layers.some((l) => l.type === "image"));
  assert.ok(
    !k.manifest.extensions.source.warnings.some((w) =>
      w.includes("unmapped text event"),
    ),
  );
});
test("missing asset or unknown sprite preset warns without evaluation", () => {
  const k = fixture(
    "Anim2=300|MoveSprite:LibFile=missing.png,DisplayTime=1\nAnim3=400|MoveSprite:LibFile=star.png,DisplayTime=1,Effect=constructor\n",
  );
  assert.ok(
    k.manifest.extensions.source.warnings.some((w) =>
      w.includes("missing sprite image"),
    ),
  );
  assert.ok(
    k.manifest.extensions.source.warnings.some((w) =>
      w.includes("unknown sprite Effect"),
    ),
  );
  assert.doesNotThrow(() => K.encode(k));
});
test("invalid sprite curves, missing required profiles, malformed pagination rejected", () => {
  let k = fixture();
  k.manifest.requiredFeatures = k.manifest.requiredFeatures.filter(
    (x) => x !== "sprites-v1",
  );
  assert.throws(() => K.encode(k), /sprites-v1/);
  k = fixture();
  k.scene.layers.find((l) => l.type === "sprite").entry.points[1][0] = 0;
  assert.throws(() => K.encode(k), /sprite curve/);
  k = fixture();
  k.scene.layers.find((l) => l.type === "lyrics").pagination.lineCount = 0;
  assert.throws(() => K.encode(k), /pagination/);
  k = fixture();
  k.manifest.version = "1.2";
  assert.throws(() => K.encode(k), /pagination|sprites/);
});
test("mock renderer draws sprites only within interval and balances canvas state", () => {
  const src = fs.readFileSync(
      path.join(__dirname, "../src/renderer.js"),
      "utf8",
    ),
    code = src.slice(
      src.indexOf("function render("),
      src.indexOf("function fmt("),
    );
  let draws = 0,
    depth = 0;
  const ctx = {
    fillRect() {},
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    translate(...v) {
      assert.ok(v.every(Number.isFinite));
    },
    rotate(v) {
      assert.ok(Number.isFinite(v));
    },
    scale(...v) {
      assert.ok(v.every(Number.isFinite));
    },
    drawImage() {
      draws++;
    },
  };
  const l = { ...sprite("Zoom", "MoveTop", "Zoom"), id: "s", x: 200, y: 200 };
  const box = {
    ctx,
    canvas: { width: 1280, height: 720 },
    song: { scene: { width: 1280, height: 720, layers: [l] } },
    media: new Map([["s", { width: 32, height: 32 }]]),
    Timeline: T,
    Sprite: S,
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  for (const t of [0, 1100, 1500, 5000, 1100]) {
    box.render(t, false, 1);
    assert.equal(depth, 0);
  }
  assert.equal(draws, 3);
});
