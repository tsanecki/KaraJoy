const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const I = require("../src/import.cjs"),
  K = require("../src/kj.cjs"),
  Z = require("../src/zip.cjs"),
  M = require("../src/media-effects.js"),
  T = require("../src/timeline.js");
const b = (x) => Buffer.from(x),
  u = (x) => {
    const r = Buffer.alloc(4);
    r.writeUInt32LE(x);
    return r;
  };
function kfnb(fields, files) {
  let offset = 0;
  const header = fields.map(([tag, value]) =>
    typeof value === "number"
      ? Buffer.concat([b(tag), b([1]), u(value)])
      : Buffer.concat([b(tag), b([2]), u(b(value).length), b(value)]),
  );
  const entries = files.map(([name, data, kind]) => {
    const r = Buffer.concat([
      u(b(name).length),
      b(name),
      u(kind),
      u(data.length),
      u(offset),
      u(data.length),
      u(0),
    ]);
    offset += data.length;
    return r;
  });
  return Buffer.concat([
    b("KFNB"),
    ...header,
    b("ENDH"),
    b([1]),
    u(0xffffffff),
    u(entries.length),
    ...entries,
    ...files.map((x) => x[1]),
  ]);
}
function zip(ini, assets = []) {
  return Z.pack(
    new Map([["Song.ini", b(ini)], ["test.mp3", b("abc")], ...assets]),
  );
}
const round = (k) => K.decode(K.encode(k));
function convert(ini, assets = []) {
  return round(I.importKfn(zip(ini, assets), "test.kfn"));
}
const bg = "[Eff1]\nID=51\n";
const img = [
  ["a.png", b("a")],
  ["b.png", b("b")],
];
const header = [
  ["TITL", "Header title"],
  ["ARTS", "Header artist"],
  ["ALBM", "Album"],
  ["GNRE", 0xffffffff],
  ["DIFM", 3],
  ["SORC", "1,I,track,1.mp3"],
  ["ZZZZ", b([0x80, 0x01])],
  ["FLID", Buffer.alloc(16)],
];
const files = [
  ["other.mp3", b("a"), 2],
  ["track,1.mp3", b("b"), 2],
  ["Song.ini", b("[General]\nTitle=INI title\nArtist=\n"), 1],
];
test("header fallback, INI precedence, unknown field bytes, no key export and audio names with commas", () => {
  const k = round(I.importKfn(kfnb(header, files), "header.kfn")),
    e = k.manifest.extensions;
  assert.equal(k.manifest.title, "INI title");
  assert.equal(k.manifest.artist, "Header artist");
  assert.equal(e.kfnMetadata.album, "Album");
  assert.equal(e.kfnMetadata.genreid, -1);
  assert.equal(e.kfnMetadata.diffmen, 3);
  assert.equal(e.kfnMetadataOrigins.title, "Song.ini");
  assert.equal(e.kfnMetadataOrigins.artist, "header");
  assert.equal(
    e.kfnHeader.find((x) => x.tag === "ZZZZ").rawBase64,
    b([0x80, 1]).toString("base64"),
  );
  assert.deepEqual(
    e.kfnHeader.find((x) => x.tag === "FLID"),
    { tag: "FLID", type: 2, keyPresent: false, length: 16 },
  );
  assert.equal(k.manifest.audio[0].name, "track,1.mp3");
  assert.equal(e.kfnAudio.selection, "header");
});
test("KFN genre metadata is copied to the KJ manifest", () => {
  const fields = header.map(([tag, value]) =>
    tag === "GNRE" ? [tag, 7] : [tag, value],
  );
  const k = round(I.importKfn(kfnb(fields, files), "genre.kfn"));
  assert.equal(k.manifest.genre, "7");
});
test("MP3Music ordered descriptors preserve flags, primary uses explicit Source not speculative mixing", () => {
  const ini =
    "[General]\nSource=1,I,back,ing.mp3\n[MP3Music]\nNumTracks=3\nTrack2=missing.mp3,0,1,,\nTrack1=full.mp3,0,1,,\nTrack0=back,ing.mp3,1,0,,\n";
  const k = convert(ini, [
      ["full.mp3", b("x")],
      ["back,ing.mp3", b("y")],
    ]),
    a = k.manifest.extensions.kfnAudio;
  assert.equal(k.manifest.audio[0].name, "back,ing.mp3");
  assert.equal(a.selection, "Song.ini");
  assert.deepEqual(
    a.tracks.map((x) => x.index),
    [0, 1, 2],
  );
  assert.deepEqual(a.tracks[0].flags, ["1", "0", "", ""]);
  assert.equal(a.tracks[0].asset, k.manifest.audio[0].asset);
  assert.equal(a.tracks[2].asset, undefined);
  assert.equal(
    k.manifest.audio.find((x) => x.name === "full.mp3").role,
    "alternate",
  );
  assert.ok(
    k.manifest.extensions.source.warnings.some((x) =>
      x.includes("unresolved track"),
    ),
  );
});
test("embedded R source is selected only when matching a local asset; no path access", () => {
  const k = convert("[General]\nSource=1,R,relative/song.mp3\n", [
    ["relative/song.mp3", b("x")],
  ]);
  assert.equal(k.manifest.audio[0].name, "relative/song.mp3");
  assert.equal(k.manifest.extensions.kfnAudio.selection, "Song.ini");
});
test("embedded font matching prefers exact path, case-insensitive, ambiguous fallback does not pick arbitrarily", () => {
  const k = convert(
    "[Eff1]\nFont=FONTS/A.TTF*22\nText0=One\nSync0=100\n[Eff2]\nFont=A.ttf*22\nText0=Two\nSync0=100\n[Eff3]\nFont=Nice.otf*20\nText0=Three\nSync0=100\n",
    [
      ["fonts/a.ttf", b("test font")],
      ["other/a.ttf", b("test font")],
      ["fonts/nice.OTF", b("otf")],
    ],
  );
  const l = k.scene.layers.filter((x) => x.type === "lyrics");
  assert.equal(
    k.manifest.assets.find((a) => a.id === l[0].fontAsset).name,
    "fonts/a.ttf",
  );
  assert.equal(l[1].fontAsset, undefined);
  assert.equal(
    k.manifest.assets.find((a) => a.id === l[2].fontAsset).name,
    "fonts/nice.OTF",
  );
  assert.ok(
    k.manifest.extensions.source.warnings.some((x) =>
      x.includes("embedded font missing or ambiguous"),
    ),
  );
});
for (const [effect, transition, offset] of [
  ["MoveLeft", "left", [-0.5, 0]],
  ["MoveRight", "right", [0.5, 0]],
  ["MoveTop", "up", [0, -0.5]],
  ["MoveBottom", "down", [0, 0.5]],
  ["AlphaBlending", "crossfade", null],
  ["NoTransition", "cut", null],
])
  test("KFN image transition " + effect, () => {
    const k = convert(
      bg +
        "LibImage=a.png\nAnim0=100|ChgBgImg:LibImage=b.png,Effect=" +
        effect +
        ",TransitionTime=2,TransType=Linear\n",
      img,
    );
    const l = k.scene.layers[0],
      id = (n) => k.manifest.assets.find((a) => a.name === n).id;
    assert.equal(k.manifest.version, "1.4");
    assert.ok(k.manifest.requiredFeatures.includes("media-effects-v1"));
    assert.equal(l.mediaEffects.events[0].transition, transition);
    assert.equal(M.state(l, 999).frames[0].asset, id("a.png"));
    const mid = M.state(l, 2000);
    if (offset) {
      assert.deepEqual([mid.frames[0].x || 0, mid.frames[0].y || 0], offset);
      assert.equal(mid.frames[1].asset, id("b.png"));
    } else if (transition === "crossfade")
      assert.deepEqual(
        mid.frames.map((x) => x.opacity),
        [0.5, 0.5],
      );
    else assert.equal(mid.frames[0].asset, id("b.png"));
    assert.equal(M.state(l, 3000).frames[0].asset, id("b.png"));
    assert.deepEqual(M.state(l, 2000), mid);
  });
test("Studio-style multiple actions at one timestamp, empty initial image, tint and opacity", () => {
  const k = convert(
    bg +
      "ImageColor=#FFFFFFFF\nAnim0=0|ChgBgImg:LibImage=a.png,Effect=NoTransition,TransitionTime=0,TransType=Linear|ChgBgImg:LibImage=b.png,Effect=MoveLeft,TransitionTime=20,TransType=Linear|ChgColImageColor:TargetColor=#51545900,FadeTime=0|ChgColImageColor:TargetColor=#7C8187FF,FadeTime=0.5\n",
    img,
  );
  const l = k.scene.layers[0];
  assert.equal(l.mediaEffects.initialImage, null);
  assert.equal(M.state(l, 0).tint.slice(0, 7), "#515459");
  assert.equal(M.state(l, 250).tint.slice(0, 7), "#676b70");
  assert.equal(T.state(l, 250).opacity, 0.5);
  assert.equal(M.state(l, 10000).frames.length, 2);
  assert.equal(M.state(l, 20000).frames.length, 1);
});
test("future initial image is not rendered before the event; unknown/missing assets warn", () => {
  const k = convert(
    bg +
      "Anim0=100|ChgBgImg:LibImage=missing.png,Effect=NoTransition,TransitionTime=0\nAnim1=200|ChgBgImg:LibImage=a.png,Effect=NoTransition,TransitionTime=0\nAnim2=300|ChgBgImg:LibImage=,Effect=NoTransition,TransitionTime=0\n",
    img,
  );
  const l = k.scene.layers[0];
  assert.equal(M.state(l, 1999).frames.length, 0);
  assert.equal(M.state(l, 2000).frames.length, 1);
  assert.equal(M.state(l, 3000).frames.length, 0);
  assert.ok(
    k.manifest.extensions.source.warnings.some((x) =>
      x.includes("missing.png"),
    ),
  );
});
test("background color ramps and additive blending, media offset events", () => {
  const k = convert(
    bg +
      "Color=#000000\nLibImage=a.png\nAlphaBlending=Additive\nOffsetY=10\nAnim0=100|ChgColColor:TargetColor=#FFFFFF,FadeTime=2|ChgFloatOffsetY:TargetFloat=30,TransTime=2,TransType=Linear|ChgAlphaBlending:AlphaBlending=Opacity\n",
    img,
  );
  const [solid, l] = k.scene.layers;
  assert.equal(solid.type, "solid");
  assert.equal(M.state(solid, 2000).fill, "#808080ff");
  assert.equal(M.state(l, 0).blend, "lighter");
  assert.equal(M.state(l, 1000).blend, "source-over");
  assert.equal(l.y, 370);
  assert.equal(M.state(l, 2000).offsetY, 10);
  assert.equal(M.state(l, 3000).offsetY, 20);
});
test("color-only KFN background stays below a video section declared earlier", () => {
  const ini =
    "[Eff1]\nID=62\nVideoFile=background.webm\n[Eff2]\nID=51\nColor=#000000\n";
  const k = convert(ini, [["background.webm", b("webm")]]);
  assert.deepEqual(
    k.scene.layers.map((l) => l.type),
    ["solid", "video"],
  );
});
test("tint multiplication preserves source alpha", () => {
  const px = new Uint8ClampedArray([200, 100, 50, 128, 255, 255, 255, 0]);
  assert.deepEqual(
    [...M.tintPixels(px, "#8040FF")],
    [100, 25, 50, 128, 128, 64, 255, 0],
  );
});
test("unsupported blend/transition kept as diagnostic, no unrelated image fallback", () => {
  const k = convert(
    bg +
      "AlphaBlending=NegativeAdditive\nAnim0=100|ChgBgImg:LibImage=missing.png,Effect=Custom,TransitionTime=1\n",
    img,
  );
  assert.equal(k.scene.layers.length, 0);
  assert.ok(
    k.manifest.extensions.source.warnings.some((x) =>
      x.includes("unsupported blend"),
    ),
  );
  assert.ok(
    k.manifest.extensions.source.warnings.some((x) =>
      x.includes("unmapped media animation"),
    ),
  );
});
test("invalid media feature, bad asset, negative time and unsupported blend rejected", () => {
  const fresh = () =>
    convert(
      bg +
        "LibImage=a.png\nAnim0=100|ChgBgImg:LibImage=b.png,Effect=MoveLeft,TransitionTime=2\n",
      img,
    );
  let k = fresh();
  k.manifest.version = "1.3";
  assert.throws(() => K.encode(k), /media-effects-v1/);
  k = fresh();
  k.manifest.requiredFeatures = [];
  assert.throws(() => K.encode(k), /media-effects-v1/);
  k = fresh();
  k.scene.layers[0].mediaEffects.events[0].value = k.manifest.audio[0].asset;
  assert.throws(() => K.encode(k), /image transition/);
  k = fresh();
  k.scene.layers[0].mediaEffects.events[0].t = -1;
  assert.throws(() => K.encode(k), /media event time/);
  k = fresh();
  k.scene.layers[0].mediaEffects.blend = "anything";
  assert.throws(() => K.encode(k), /media style/);
});
test("mock renderer draws native images in transition, clips and balances Canvas state on rewind", () => {
  const source = fs.readFileSync(
      path.join(__dirname, "../src/renderer.js"),
      "utf8",
    ),
    code = source.slice(
      source.indexOf("let tintSurface ="),
      source.indexOf("function fmt("),
    );
  const k = convert(
    bg +
      "LibImage=a.png\nAnim0=100|ChgBgImg:LibImage=b.png,Effect=MoveLeft,TransitionTime=2\n",
    img,
  );
  const draws = [];
  let depth = 0;
  const ctx = {
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    fillRect() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    rect() {},
    clip() {},
    drawImage(m, ...p) {
      draws.push([m.name, ...p]);
    },
  };
  const media = new Map(
    k.manifest.assets
      .filter((a) => a.mime.startsWith("image/"))
      .map((a) => [
        "asset:" + a.id,
        {
          complete: true,
          naturalWidth: 1280,
          naturalHeight: 720,
          name: a.name,
        },
      ]),
  );
  const box = {
    ctx,
    canvas: { width: 1280, height: 720 },
    song: { scene: k.scene },
    media,
    Timeline: T,
    MediaEffects: M,
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  box.render(2000, false, 1);
  assert.equal(depth, 0);
  assert.deepEqual(
    draws.map((x) => x[0]),
    ["a.png", "b.png"],
  );
  draws.length = 0;
  box.render(0, false, 1);
  assert.equal(depth, 0);
  assert.deepEqual(
    draws.map((x) => x[0]),
    ["a.png"],
  );
});
test("inspect-kfn exposes header, assets, raw commands and audio without transcoding", () => {
  const info = I.inspectKfn(
    zip(
      "[General]\nSource=1,I,test.mp3\n" +
        bg +
        "LibImage=a.png\nAnim0=100|ChgBgImg:LibImage=b.png,Effect=MoveLeft,TransitionTime=2\n[Eff2]\nVideoFile=broken.avi\n",
      [...img, ["broken.avi", b("not a video")]],
    ),
  );
  assert.equal(info.audio.selection, "Song.ini");
  assert.equal(info.effects[0].commands[0].t, 1000);
  assert.equal(info.effects[0].commands[0].command, "ChgBgImg");
  assert.equal(info.effects[1].video, "broken.avi");
  assert.equal(
    info.assets.find((a) => a.name === "broken.avi").decodedBytes,
    11,
  );
});
test("interrupted tint/offset ramps start at sampled state, same-time image changes retain order", () => {
  const k = convert(
    bg +
      "LibImage=a.png\nImageColor=#000000\nAnim0=100|ChgColImageColor:TargetColor=#FFFFFF,FadeTime=2|ChgFloatOffsetX:TargetFloat=100,TransTime=2\nAnim1=200|ChgColImageColor:TargetColor=#000000,FadeTime=1|ChgFloatOffsetX:TargetFloat=0,TransTime=1\n",
    img,
  );
  const l = k.scene.layers[0];
  assert.equal(M.state(l, 2000).tint, "#808080ff");
  assert.equal(M.state(l, 2500).tint, "#404040ff");
  assert.equal(M.state(l, 2500).offsetX, 25);
  assert.equal(M.state(l, 3000).offsetX, 0);
  assert.equal(M.state(l, 1000).offsetX, 0);
});
test("mock renderer crossfade composites weighted frames once on an isolated surface", () => {
  const source = fs.readFileSync(
      path.join(__dirname, "../src/renderer.js"),
      "utf8",
    ),
    code = source.slice(
      source.indexOf("let tintSurface ="),
      source.indexOf("function render("),
    );
  let stageDraws = 0,
    isolated = [];
  const surface = {
    width: 0,
    height: 0,
    getContext() {
      return c;
    },
  };
  const c = {
    globalAlpha: 1,
    save() {
      this.savedAlpha = this.globalAlpha;
    },
    restore() {
      this.globalAlpha = this.savedAlpha;
    },
    clearRect() {},
    translate() {},
    scale() {},
    drawImage(m) {
      isolated.push([m.name, this.globalAlpha, this.globalCompositeOperation]);
    },
  };
  const ctx = {
    beginPath() {},
    rect() {},
    clip() {},
    drawImage(m) {
      assert.equal(m, surface);
      stageDraws++;
    },
  };
  const box = {
    ctx,
    document: {
      createElement() {
        return surface;
      },
    },
    media: new Map([
      [
        "asset:a",
        { complete: true, naturalWidth: 1280, naturalHeight: 720, name: "a" },
      ],
      [
        "asset:b",
        { complete: true, naturalWidth: 1280, naturalHeight: 720, name: "b" },
      ],
    ]),
  };
  vm.createContext(box);
  vm.runInContext(code, box);
  box.drawMediaImages({ fit: "contain" }, 1500, 1280, 720, {
    tint: "#FFFFFF",
    frames: [
      { asset: "a", opacity: 0.6, x: 0, y: 0 },
      { asset: "b", opacity: 0.4, x: 0, y: 0 },
    ],
  });
  assert.equal(stageDraws, 1);
  assert.deepEqual(isolated, [
    ["a", 0.6, "lighter"],
    ["b", 0.4, "lighter"],
  ]);
});
