const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm");
const I = require("../src/import.cjs"),
  K = require("../src/kj.cjs"),
  Z = require("../src/zip.cjs");
const T = require("../src/text-effects.js"),
  F = require("../src/kfn-effects.cjs"),
  G = require("../src/lyric-guides.js");
const fixture = (
  extra = "",
  font = "Times New Roman*790",
  direction = "BottomRightToTopLeft*1*1*1*1",
) => {
  const ini = `[General]\n[Eff0]\nID=51\nColor=#000000\nLibImage=a.png\n[Eff1]\nID=1\nFont=${font}\nTrajectory=${direction}\nSelTextEffect=ZoomOutAndIn*2*1*1*1\nIsFill=0\nIsFade=1\nOffsetZ=30\nNbAnim=0\nActiveColor=#FF0000FF\nInactiveColor=#FFFFFFFF\n${extra}\nText0=Jed/na fra/za\nText1=Dru/ga li/nia\nText2=Trze/ci wers\nSync0=1000,1030,1060,1090,1300,1330,1360,1390,1700,1750,1800`;
  return I.importKfn(
    Z.pack(
      new Map([
        ["Song.ini", Buffer.from(ini)],
        ["tone.mp3", Buffer.from("ID3")],
        ["a.png", Buffer.from("fixture")],
      ]),
    ),
    "synthetic.kfn",
  );
};
const layer = (k) => k.scene.layers.find((l) => l.type === "lyrics");
test("packed Studio font and motion survive encode/decode; source background is preserved", () => {
  const k = K.decode(K.encode(fixture())),
    l = layer(k);
  assert.equal(l.kfnLayout, "diagonal");
  assert.deepEqual(l.kfnMotion, { x: 32, y: 48 });
  assert.equal(l.fontSize, 42);
  assert.equal(l.fontStyle, "italic");
  assert.equal(l.fontWeight, "bold");
  assert.equal(l.textEffects.activeEffect.duration, 720);
  assert.equal(l.textEffects.highlightMode, "block");
  assert.equal(k.scene.background, "#000000");
  assert.ok(k.scene.layers.some((l) => l.type === "image"));
  assert.ok(k.files.has("source/Song.ini"));
});
test("diagonal velocity is continuous independent of row length or neighbours, and seeking is deterministic", () => {
  const l = T.style(layer(fixture()), 0),
    row = l.lines[0];
  const a = (t) => T.kfnRows(l, t).find((r) => r.row === row);
  assert.equal(a(7450).x - a(8450).x, 64);
  assert.equal(a(7450).y - a(8450).y, 48);
  assert.equal(a(10450).x, 0);
  assert.equal(a(10450).y, -24);
  assert.equal(a(5449), undefined);
  assert.equal(a(5450).opacity, 0);
  assert.ok(a(5750).opacity > 0 && a(5750).opacity < 1);
  assert.ok(T.kfnRows(l, 8500).length > 1);
  const before = a(8500);
  T.kfnRows(l, 15000);
  assert.deepEqual(a(8500), before);
});
test("diagonal zoom follows the mean onset and lets the last syllable finish", () => {
  const l = T.style(layer(fixture()), 0),
    row = l.lines[0];
  row.segments[1].start = 10100;
  row.segments[0].end = 10100;
  row.end = row.segments.at(-1).end = 11000;
  const at = (t) => T.kfnRows(l, t).find((r) => r.row === row);
  assert.equal(at(10400).x, 0);
  assert.equal(at(11500).opacity, 1);
  assert.equal(at(11621), undefined);
});
test("diagonal ZoomOutAndIn recedes, returns and escapes independently of note length", () => {
  const l = T.style(layer(K.decode(K.encode(fixture()))), 0),
    row = l.lines[0], p = row.segments[0];
  const at = (ms) => T.lyricTransform(l, row, p, p.start + ms);
  assert.equal(at(0).scale, 1);
  assert.ok(Math.abs(at(190).scale - 0.866) < 0.005);
  assert.ok(at(190).scale < at(100).scale && at(190).scale < at(300).scale);
  assert.ok(at(380).scale < 1 && at(400).scale > 1);
  assert.ok(Math.abs(at(600).scale - 2.13) < 0.05);
  assert.equal(at(719).opacity, 1);
  assert.equal(at(720).opacity, 0);
  assert.equal(at(1000).opacity, 0);
  const slow = F.compile("ZoomOutAndIn*1*1*1*1", "activeEffect", "diagonal");
  assert.equal(slow.duration, 1440);
  assert.deepEqual(T.segmentTransform(slow, p, p.start + 380), at(190));
  for (const raw of ["ZoomInAndOut*2*1*1*1", "ZoomOutAndIn*2*1*2*1"]) {
    assert.deepEqual(F.compile(raw, "activeEffect", "diagonal"), F.compile(raw, "activeEffect"));
  }
});
test("mirrored directions and speed are bounded, custom and animated presets retain the original renderer", () => {
  const dirs = {
    BottomRightToTopLeft: [32, 48],
    BottomLeftToTopRight: [-32, 48],
    TopRightToBottomLeft: [-32, -48],
    TopLeftToBottomRight: [32, -48],
  };
  for (const [name, [x, y]] of Object.entries(dirs)) {
    const l = layer(fixture("", "Times New Roman*790", `${name}*2*1*1*1`));
    assert.deepEqual(l.kfnMotion, { x: x * 2, y: y * 2 });
    assert.equal(l.lookAhead, 2500);
  }
  for (const extra of [
    "Preview=1",
    "Fixed=0",
    "LineCount=3",
    "NbAnim=1\nAnim0=150|ChgTrajectory:TargetTrajectory=Still",
  ])
    assert.notEqual(layer(fixture(extra)).kfnLayout, "diagonal");
  for (const preset of [
    "BottomRightToTopLeft*1*2*1*1",
    "BottomRightToTopLeft*100*1*1*1",
    "Still",
  ])
    assert.notEqual(
      layer(fixture("", "Times New Roman*790", preset)).kfnLayout,
      "diagonal",
    );
  assert.equal(layer(fixture("", "Times New Roman*22")).fontSize, 42);
  assert.equal(layer(fixture("", "Times New Roman*22")).fontWeight, "normal");
  assert.equal(layer(fixture("", "Times New Roman*534")).fontWeight, "normal");
  assert.equal(layer(fixture("", "Times New Roman*534")).fontStyle, "italic");
});
test("legacy zoom curve retains its shape, faster multiplier shortens only the duration", () => {
  const c = F.compile("ZoomOutAndIn*2*1*1*1", "activeEffect"),
    orig = F.compile("ZoomOutAndIn", "activeEffect");
  assert.equal(c.duration, orig.duration / 2);
  assert.deepEqual(c.points, orig.points);
  const p = { start: 10000, end: 12000 };
  assert.equal(T.segmentTransform(c, p, 9999).scale, 1);
  assert.ok(T.segmentTransform(c, p, 10300).scale > 1);
  assert.equal(T.segmentTransform(c, p, 10400).opacity, 0);
});
test("previously converted diagonal rows retain their original timing and projection", () => {
  const l = layer(fixture());
  l.textEffects.activeEffect = F.compile("ZoomOutAndIn*2*1*1*1", "activeEffect");
  const styled = T.style(l, 0);
  assert.equal(T.diagonalZoom(styled), null);
  const at = (t) => T.kfnRows(styled, t)[0];
  assert.equal(at(5000).opacity, 0);
  assert.equal(at(7500).x - at(8500).x, 32);
  assert.equal(at(10000).x, 0);
  assert.equal(at(10000).y, -16);
});
test("invalid diagonal profile/font style cannot be serialized", () => {
  for (const edit of [
    (l) => (l.kfnMotion.x = Infinity),
    (l) => (l.kfnMotion.y = 193),
    (l) => (l.fontStyle = "oblique;evil"),
    (l) => delete l.kfnMotion,
  ]) {
    const k = fixture();
    edit(layer(k));
    assert.throws(() => K.encode(k), /lyric style/);
  }
});
test("actual renderer uses italic, avoids full-color clip and produces finite transforms for arbitrary seek order", () => {
  const l = layer(fixture()),
    src = fs.readFileSync(require.resolve("../src/renderer.js"), "utf8"),
    code = src.slice(
      src.indexOf("function text("),
      src.indexOf("function videoFrame"),
    );
  let depth = 0,
    clips = 0,
    draws = 0,
    fonts = [];
  const stack = [], translations = [];
  const ctx = {
    globalAlpha: 1,
    measureText: (s) => ({ width: s.length * 20 }),
    save() {
      depth++;
      stack.push(this.globalAlpha);
    },
    restore() {
      depth--;
      this.globalAlpha = stack.pop();
    },
    translate(...a) {
      assert.ok(a.every(Number.isFinite));
      translations.push(a);
    },
    rotate(a) {
      assert.ok(Number.isFinite(a));
    },
    scale(...a) {
      assert.ok(a.every(Number.isFinite));
    },
    strokeText() {},
    fillText() {
      draws++;
      fonts.push(this.font);
    },
    beginPath() {},
    rect() {},
    clip() {
      clips++;
    },
  };
  const box = {
    ctx,
    canvas: { width: 1280, height: 720 },
    Timeline: require("../src/timeline.js"),
    TextEffects: T,
    Pagination: require("../src/pagination.js"),
    LyricGuides: G,
    lyricPreferences: {},
    song: { manifest: { extensions: { source: { format: "KFN" } } } },
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  // Both the dip and the escape must project around the stage centre.
  for (const t of [10200, 10600]) {
    translations.length = 0;
    box.text(l, t);
    const row = l.lines[0], part = row.segments[0],
      scale = T.lyricTransform(T.style(l, t), row, part, t).scale;
    const [, [x, y], [dx, dy]] = translations;
    const centre = (part.text.length - row.segments.map(p => p.text).join("").length) * 10;
    assert.ok(Math.abs(x + dx * 4 / 3 - (x + centre * 4 / 3) * scale) < 1e-8);
    assert.ok(Math.abs(y + dy - y * scale) < 1e-8);
  }
  for (const t of [9000, 10000, 10250, 10599, 15000, 10000, 11000]) {
    box.text(l, t);
    assert.equal(depth, 0);
  }
  assert.ok(draws > 0);
  assert.equal(clips, 0);
  assert.ok(fonts.every((f) => f.startsWith("italic bold")));
});
test(
  "optional supplied real KFN round trip and deterministic rows",
  { skip: !process.env.KARAJOY_REFERENCE_KFN },
  () => {
    const input = fs.readFileSync(process.env.KARAJOY_REFERENCE_KFN),
      k = I.importKfn(input, "reference.kfn"),
      l = layer(K.decode(K.encode(k)));
    assert.equal(l.kfnLayout, "diagonal");
    assert.equal(l.fontStyle, "italic");
    assert.equal(l.lines.length, 44);
    for (const t of [30800, 31800, 32800, 5000, 198000, 228000, 30800])
      assert.ok(
        T.kfnRows(T.style(l, t), t).every((a) =>
          [a.x, a.y, a.opacity].every(Number.isFinite),
        ),
      );
  },
);
test("a color-only authored KFN background suppresses the fallback image", () => {
  const k = I.importKfn(
    Z.pack(
      new Map([
        [
          "Song.ini",
          Buffer.from(
            "[Eff0]\nID=51\nColor=#123456\n[Eff1]\nID=1\nText0=Test\nSync0=100",
          ),
        ],
        ["tone.mp3", Buffer.from("ID3")],
        ["unused.png", Buffer.from("unreferenced")],
      ]),
    ),
    "color.kfn",
  );
  assert.equal(k.scene.layers[0].type, "solid");
  assert.equal(k.scene.layers[0].fill, "#123456");
  assert.ok(!k.scene.layers.some((l) => l.type === "image"));
  assert.equal(require("../src/background.js").eligible(k.scene), false);
});
