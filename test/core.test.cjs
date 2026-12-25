const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const K = require("../src/kj.cjs"),
  Z = require("../src/zip.cjs"),
  I = require("../src/import.cjs"),
  XXH64 = require("../src/xxh64.cjs"),
  CDG = require("../src/cdg.js"),
  T = require("../src/timeline.js");
const examples = path.join(__dirname, "../examples");
const read = (n) => fs.readFileSync(path.join(examples, n));
test("native KJ roundtrip and animation", () => {
  const k = K.decode(read("animation.kj"));
  assert.equal(k.manifest.title, "KaraJoy – demonstracja animacji");
  assert.equal(k.scene.layers.length, 3);
  assert.deepEqual(K.decode(K.encode(k)).scene, k.scene);
  assert.equal(T.state(k.scene.layers[2], 1000).opacity, 1);
});
test("KFN native conversion preserves original song and sync", () => {
  const source = read("demo.kfn");
  const k = K.decode(K.encode(I.importKfn(source, "demo.kfn")));
  assert.deepEqual(k.files.get("source-26e34c48c3e6e21b.xxh64"), Buffer.alloc(0));
  assert.equal([...k.files.keys()].some((name) => name.endsWith(".crc")), false);
  assert.ok(k.files.has("source/Song.ini"));
  assert.equal(
    k.scene.layers.find((l) => l.type === "lyrics").lines[0].segments[0].start,
    1000,
  );
  assert.ok(k.manifest.extensions.source.warnings.length);
  assert.equal(k.manifest.audio[0].role, "primary");
});
test("zip KFN conversion", () => {
  const k = I.importKfn(
    Z.pack(
      new Map([
        ["Song.ini", Buffer.from("[Eff0]\nText0=Ka/ra\nSync0=100,200")],
        ["test.mp3", Buffer.from("abc")],
      ]),
    ),
    "z.kfn",
  );
  assert.equal(k.scene.layers[0].lines[0].segments[1].start, 2000);
});
test("ZIP CRC rejects damage", () => {
  const b = Z.pack(new Map([["a", Buffer.from("hello")]]));
  b[31] ^= 1;
  assert.throws(() => Z.unpack(b), /checksum/);
});
test("ZIP CRC32 can be computed incrementally", () => {
  const whole = Buffer.from("123456789");
  assert.equal(Z.crc(whole), 0xcbf43926);
  assert.equal(Z.crc(whole.subarray(4), Z.crc(whole.subarray(0, 4))), 0xcbf43926);
});
test("XXH64 matches reference digests across stripe boundaries", () => {
  for (const [size, expected] of [
    [0, 0xef46db3751d8e999n],
    [31, 0xc346d2b59b4d8ee1n],
    [32, 0xcbf59c5116ff32b4n],
    [65, 0xc31eb63b2ae4465bn],
  ]) {
    const bytes = Buffer.from(Array.from({ length: size }, (_, i) => i));
    assert.equal(new XXH64().update(bytes).digest(), expected);
    const streamed = new XXH64();
    for (let offset = 0; offset < size; offset += 13)
      streamed.update(bytes.subarray(offset, offset + 13));
    assert.equal(streamed.digest(), expected);
  }
});
test("ZIP unsafe path rejected", () =>
  assert.throws(() => Z.pack(new Map([["../evil", Buffer.from("bad")]]))));
test("unknown version and required feature rejected", () => {
  const k = K.decode(read("animation.kj"));
  k.manifest.version = "2.0";
  assert.throws(() => K.encode(k), /version/);
  k.manifest.version = "1.1";
  k.manifest.requiredFeatures.push("unknown");
  assert.throws(() => K.encode(k), /feature/);
});
test("asset digest rejects tampering", () => {
  const k = K.decode(read("animation.kj"));
  const a = k.manifest.assets[0];
  k.files.set(a.path, Buffer.alloc(a.size));
  assert.throws(() => K.encode(k), /Invalid asset/);
});
test("CDG preservation, packet palette and backward seek", () => {
  const k = K.decode(read("cdg-demo.kj")),
    l = k.scene.layers[0],
    a = k.manifest.assets.find((a) => a.id === l.asset),
    b = k.files.get(a.path),
    d = new CDG(b);
  d.advance(2000);
  assert.ok(d.rgba().some((x, i) => i % 4 !== 3 && x === 255));
  const frame = d.rgba();
  d.advance(0);
  assert.equal(d.pos, 0);
  d.advance(2000);
  assert.deepEqual(d.rgba(), frame);
});
test("CDG XOR, scroll, transparency", () => {
  const d = new CDG(new Uint8Array());
  const packet = (cmd, vals) => {
    const b = new Uint8Array(24);
    b[0] = 9;
    b[1] = cmd;
    b.set(vals, 4);
    d.packet(b);
  };
  packet(1, [3, 0]);
  packet(38, [0, 1, 1, 1, ...Array(12).fill(63)]);
  assert.equal(d.pixels[12 * 300 + 6], 2);
  packet(24, [0, 16, 0]);
  assert.equal(d.pixels[12 * 300 + 12], 2);
  packet(28, [3]);
  assert.equal(d.transparent, 3);
  assert.equal(d.rgba()[3], 0);
});
test("timeline interpolation and easing", () => {
  assert.equal(
    T.sample(
      [
        { t: 0, value: 0, easing: "ease-in" },
        { t: 100, value: 100 },
      ],
      50,
    ),
    25,
  );
  assert.equal(
    T.sample(
      [
        { t: 0, value: 0, easing: "step" },
        { t: 100, value: 100 },
      ],
      99,
    ),
    0,
  );
  assert.equal(
    T.sample(
      [
        { t: 0, value: 0 },
        { t: 100, value: 100 },
      ],
      500,
    ),
    100,
  );
});
test("malformed keyframes and segments rejected", () => {
  const k = K.decode(read("animation.kj"));
  k.scene.layers[2].lines[0].segments[0].end = 9000;
  assert.throws(() => K.encode(k), /lyrics/);
  k.scene.layers[2].lines[0].segments[0].end = 2000;
  k.scene.layers[2].animations[0].keys[1].t = 0;
  assert.throws(() => K.encode(k), /keyframes/);
});
test("truncated KFN rejected", () =>
  assert.throws(() => I.readKfn(read("demo.kfn").subarray(0, 20))));
test("CDG invalid length rejected", () =>
  assert.throws(() =>
    I.importCdg(Buffer.alloc(25), Buffer.alloc(1), "a.cdg", "a.mp3"),
  ));
test("KFN local embedded-key AES resource", () => {
  const { createCipheriv } = require("node:crypto"),
    key = Buffer.from(Array.from({ length: 16 }, (_, i) => i)),
    plain = Buffer.from("Song text"),
    padded = Buffer.alloc(16);
  plain.copy(padded);
  const c = createCipheriv("aes-128-ecb", key, null);
  c.setAutoPadding(false);
  const enc = Buffer.concat([c.update(padded), c.final()]);
  const u = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n);
    return b;
  };
  const n = Buffer.from("Song.ini");
  const b = Buffer.concat([
    Buffer.from("KFNBFLID\x02"),
    u(16),
    key,
    Buffer.from("ENDH\x01"),
    u(0xffffffff),
    u(1),
    u(n.length),
    n,
    u(1),
    u(plain.length),
    u(0),
    u(enc.length),
    u(1),
    enc,
  ]);
  assert.deepEqual(I.readKfn(b)[0].data, plain);
});
test("unknown optional layer can be retained", () => {
  const k = K.decode(read("animation.kj"));
  k.scene.layers.push({ id: "future", type: "future-mask", optional: true });
  assert.equal(K.decode(K.encode(k)).scene.layers.at(-1).type, "future-mask");
  k.scene.layers.at(-1).optional = false;
  assert.throws(() => K.encode(k), /Unsupported layer/);
});
test("standard DEFLATE ZIP interoperability", () => {
  const z = Z.unpack(fs.readFileSync(path.join(__dirname, "deflate.zip")));
  assert.match(z.get("folder/song.ini").toString(), /Text0=Ka\/ra/);
});
test("mixed Windows-1250 file names and UTF-8 lyrics in one Song.ini", () => {
  const file = Buffer.from([
    0x50, 0x61, 0x6e, 0xf3, 0x77, 0x2e, 0x6d, 0x70, 0x33,
  ]);
  const ini = Buffer.concat([
    Buffer.from("[General]\nSource=1,I,"),
    file,
    Buffer.from("\n[Eff1]\nText0=Zażółć gęślą jaźń\nSync0=100,200,300\n"),
  ]);
  const s = I.sections(I.iniText(ini));
  assert.equal(s.get("general").get("source"), "1,I,Panów.mp3");
  assert.equal(s.get("eff1").get("text0"), "Zażółć gęślą jaźń");
  const k = I.importKfn(
    Z.pack(
      new Map([
        ["Song.ini", ini],
        ["Panów.mp3", Buffer.from("abc")],
      ]),
    ),
    "mixed.kfn",
  );
  assert.equal(
    k.scene.layers[0].lines[0].segments.map((x) => x.text).join(""),
    "Zażółć gęślą jaźń",
  );
  assert.equal(k.manifest.audio[0].name, "Panów.mp3");
});
test("legacy Windows-1250 and UTF-16 lyric lines", () => {
  assert.equal(
    I.iniText(Buffer.from([0x5a, 0x61, 0xbf, 0xf3, 0xb3, 0xe6])),
    "Zażółć",
  );
  assert.equal(
    I.iniText(
      Buffer.concat([
        Buffer.from([255, 254]),
        Buffer.from("Zażółć", "utf16le"),
      ]),
    ),
    "Zażółć",
  );
});
test("KFN one marker per whole line preserves all words", () => {
  const ini = Buffer.from(
    "[Eff1]\nText0=Cały pierwszy wiersz\nText1=Drugi wiersz\nSync0=100,200",
  );
  const k = I.importKfn(
    Z.pack(
      new Map([
        ["Song.ini", ini],
        ["test.mp3", Buffer.from("abc")],
      ]),
    ),
    "row.kfn",
  );
  assert.deepEqual(
    k.scene.layers[0].lines.map((r) => r.segments[0].text),
    ["Cały pierwszy wiersz", "Drugi wiersz"],
  );
});
test(
  "KFN declared video is transcoded to VP8 and mapped as background",
  {
    skip:
      require("node:child_process").spawnSync(
        process.env.KARAJOY_FFMPEG || "ffmpeg",
        ["-version"],
      ).status !== 0,
  },
  () => {
    const os = require("node:os"),
      { spawnSync } = require("node:child_process");
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "kj-test-"));
    try {
      const video = path.join(d, "fixture.avi");
      const p = spawnSync(process.env.KARAJOY_FFMPEG || "ffmpeg", [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=red:s=64x48:r=10:d=1",
        "-c:v",
        "mpeg4",
        "-vtag",
        "xvid",
        video,
      ]);
      assert.equal(p.status, 0, p.stderr?.toString());
      const ini = Buffer.from(
        "[Eff1]\nID=62\nVideoFile=fixture.avi\nZoomScale=100\n[Eff2]\nText0=Żółć\nSync0=10",
      );
      const k = K.decode(
        K.encode(
          I.importKfn(
            Z.pack(
              new Map([
                ["Song.ini", ini],
                ["test.mp3", Buffer.from("abc")],
                ["fixture.avi", fs.readFileSync(video)],
              ]),
            ),
            "video.kfn",
          ),
        ),
      );
      const l = k.scene.layers.find((layer) => layer.type === "video"),
        a = k.manifest.assets.find((a) => a.id === l.asset);
      assert.equal(l.type, "video");
      assert.equal(a.mime, "video/webm");
      assert.equal(k.files.get(a.path).readUInt32BE(0), 0x1a45dfa3);
      assert.ok(!k.manifest.assets.some((a) => a.name === "fixture.avi"));
      assert.equal(k.scene.layers[1].lines[0].segments[0].text, "Żółć");
    } finally {
      fs.rmSync(d, { recursive: true, force: true });
    }
  },
);
test("duet style, declared image alpha and unmapped text preserved", () => {
  const ini = Buffer.from(
    "[Eff1]\nID=51\nLibImage=bg.png\nImageColor=#FFFFFF9B\nColor=#000000\n[Eff2]\nID=1\nFont=Verdana*22\nActiveColor=#80FF00FF\nInactiveColor=#FFFFFFFF\nFrameType=Frame2\nTrajectory=PlainBottomToTop*1\nIsFade=1\nText0=Ka/ra\nText1=Joy\nText2=\nSync0=100,200\n[Eff3]\nID=1\nActiveColor=#FF8040FF\nText0=Test\nSync0=300",
  );
  const k = K.decode(
    K.encode(
      I.importKfn(
        Z.pack(
          new Map([
            ["Song.ini", ini],
            ["bg.png", Buffer.from("fixture")],
            ["test.mp3", Buffer.from("abc")],
          ]),
        ),
        "duet.kfn",
      ),
    ),
  );
  assert.equal(k.manifest.version, "1.3");
  assert.ok(k.manifest.requiredFeatures.includes("visual-style-v1"));
  assert.equal(k.scene.layers[0].opacity, 155 / 255);
  assert.equal(k.scene.layers[0].fit, "stretch");
  const [a, b] = k.scene.layers.slice(1);
  assert.equal(a.highlight, "#80FF00FF");
  assert.equal(b.highlight, "#FF8040FF");
  assert.equal(a.fontFamily, "Verdana");
  assert.equal(a.outlineWidth, 4);
  assert.equal(a.fadeIn, 400);
  assert.equal(a.enterOffsetY, 50);
  assert.equal(k.manifest.extensions.timingIssues[0].unmapped[0].text, "Joy");
  assert.equal(a.lines.length, 1);
});
test("row animation is deterministic at arbitrary timestamps", () => {
  const l = {
      lookAhead: 1000,
      hold: 200,
      fadeIn: 400,
      fadeOut: 200,
      enterOffsetY: 50,
      exitOffsetY: -50,
    },
    r = { start: 2000, end: 3000 };
  assert.deepEqual(T.appearance(l, r, 1000), { opacity: 0, y: 50 });
  assert.deepEqual(T.appearance(l, r, 2000), { opacity: 1, y: 0 });
  assert.deepEqual(T.appearance(l, r, 3100), { opacity: 0.5, y: -25 });
  assert.deepEqual(T.appearance(l, r, 3200), { opacity: 0, y: -50 });
});
test("invalid KJ style rejected", () => {
  const k = K.decode(read("animation.kj"));
  const l = k.scene.layers.find((l) => l.type === "lyrics");
  l.fadeIn = -1;
  assert.throws(() => K.encode(k), /style/);
});
test("KFN media opacity and source stacking order", () => {
  const ini = Buffer.from(
    "[Eff1]\nVideoFile=clip.webm\nFilter=#FFFFFFFF\nNbAnim=2\nAnim0=100|ChgColFilter:TargetColor=#FFFFFF00,FadeTime=1\nAnim1=300|ChgColFilter:TargetColor=#FFFFFF9B,FadeTime=1\n[Eff2]\nLibImage=bg.png\nImageColor=#FFFFFF00\nNbAnim=1\nAnim0=200|ChgColImageColor:TargetColor=#FFFFFFFF,FadeTime=1\n[Eff3]\nText0=Test\nSync0=100",
  );
  const k = K.decode(
    K.encode(
      I.importKfn(
        Z.pack(
          new Map([
            ["Song.ini", ini],
            ["clip.webm", Buffer.from("fixture")],
            ["bg.png", Buffer.from("fixture")],
            ["test.mp3", Buffer.from("abc")],
          ]),
        ),
        "layers.kfn",
      ),
    ),
  );
  assert.deepEqual(
    k.scene.layers.map((x) => x.type),
    ["video", "image", "lyrics"],
  );
  const [v, i] = k.scene.layers;
  assert.equal(T.state(v, 999).opacity, 1);
  assert.equal(T.state(v, 1500).opacity, 0.5);
  assert.equal(T.state(v, 2000).opacity, 0);
  assert.equal(T.state(v, 4000).opacity, 155 / 255);
  assert.equal(T.state(i, 2500).opacity, 0.5);
  assert.equal(T.state(i, 3000).opacity, 1);
  assert.ok(k.manifest.requiredFeatures.includes("timeline-v1"));
  assert.equal(T.state(v, 1500).opacity, 0.5);
});
test("opacity interrupted ramp and immediate event", () => {
  const s = new Map([
    ["filter", "#FFFFFFFF"],
    ["anim0", "100|ChgColFilter:TargetColor=#FFFFFF00,FadeTime=2"],
    ["anim1", "200|ChgColFilter:TargetColor=#FFFFFFFF,FadeTime=1"],
    ["anim2", "400|ChgColFilter:TargetColor=#FFFFFF00,FadeTime=0"],
  ]);
  const l = I.mediaOpacity(s, "filter", "ChgColFilter", "test", []);
  assert.equal(T.state(l, 1500).opacity, 0.75);
  assert.equal(T.state(l, 2000).opacity, 0.5);
  assert.equal(T.state(l, 2500).opacity, 0.75);
  assert.equal(T.state(l, 3999).opacity, 1);
  assert.equal(T.state(l, 4000).opacity, 0);
});
test("unsupported media tint and effect remain diagnostic", () => {
  const w = [],
    s = new Map([
      ["imagecolor", "#FF0000FF"],
      ["anim0", "100|ChgColImageColor:TargetColor=#00FF0080,FadeTime=1"],
      ["anim1", "200|Other:Value=1"],
    ]);
  const l = I.mediaOpacity(s, "imagecolor", "ChgColImageColor", "test", w);
  assert.equal(T.state(l, 2000).opacity, 128 / 255);
  assert.ok(w.some((x) => x.includes("initial RGB")));
  assert.ok(w.some((x) => x.includes("animated RGB")));
  assert.ok(w.some((x) => x.includes("unmapped media animation")));
});

function importLyricsFixture(ini) {
  return K.decode(
    K.encode(
      I.importKfn(
        Z.pack(
          new Map([
            ["Song.ini", Buffer.from(ini)],
            ["test.mp3", Buffer.from("abc")],
          ]),
        ),
        "duet.kfn",
      ),
    ),
  );
}
test("duet long break ends old line before second singer and keeps all onsets", () => {
  const k = importLyricsFixture(
    "[Eff1]\nID=1\nIsFade=1\nText0=Ka/ra\nText1=\nText2=Joy\nSync0=100,150,4100\n[Eff2]\nID=1\nText0=Test\nSync0=500",
  );
  const [a, b] = k.scene.layers;
  assert.deepEqual(
    a.lines.flatMap((r) => r.segments.map((s) => s.start)),
    [1000, 1500, 41000],
  );
  assert.equal(a.lines[0].end, 3000);
  assert.equal(a.lines[0].segments[1].end, 3000);
  assert.equal(T.appearance(a, a.lines[0], 5000).opacity, 0);
  assert.equal(T.appearance(b, b.lines[0], 5000).opacity, 1);
  assert.deepEqual(k.manifest.extensions.inferredLineEnds[0].changes[0], {
    rowIndex: 0,
    start: 1500,
    originalEnd: 41000,
    end: 3000,
    blankRow: true,
  });
});
test("short transitions, intra-line sustained notes, and static titles are preserved", () => {
  const k = importLyricsFixture(
    "[Eff1]\nID=1\nText0=Ka/ra\nText1=Joy\nSync0=100,900,1100\n[Eff2]\nID=1\nTrajectory=Still*1\nText0=Title\nText1=More\nSync0=100,2000\n[Eff3]\nID=2\nText0=Credit\nText1=More\nSync0=100,2000",
  );
  assert.equal(k.scene.layers[0].lines[0].segments[0].end, 9000);
  assert.equal(k.scene.layers[0].lines[0].end, 11000);
  assert.equal(k.scene.layers[1].lines[0].end, 20000);
  assert.equal(k.scene.layers[2].lines[0].end, 20000);
  assert.equal(k.manifest.extensions.inferredLineEnds, undefined);
});
test("blank row shortens a 3-second gap, long gap without blank row also shortened", () => {
  const k = importLyricsFixture(
    "[Eff1]\nID=1\nText0=One\nText1=\nText2=Two\nText3=Three\nSync0=100,400,1100",
  );
  assert.deepEqual(
    k.scene.layers[0].lines.map((r) => r.end),
    [2500, 5500, 11600],
  );
  assert.equal(k.manifest.extensions.inferredLineEnds[0].changes.length, 2);
});
test("native KJ explicit long note and overlapping vocal layers remain untouched", () => {
  const k = K.decode(read("animation.kj"));
  const l = k.scene.layers.find((l) => l.type === "lyrics");
  const r = l.lines[0];
  r.segments.at(-1).end = 50000;
  r.end = 50000;
  k.scene.layers.push({
    ...l,
    id: "duet-test",
    lines: [
      {
        start: 5000,
        end: 7000,
        segments: [{ text: "Test", start: 5000, end: 7000 }],
      },
    ],
  });
  const b = K.decode(K.encode(k));
  assert.equal(b.scene.layers.find((x) => x.id === l.id).lines[0].end, 50000);
  assert.equal(b.scene.layers.at(-1).lines[0].start, 5000);
});

test("renderer row selection is independent for duet and deterministic after seeking", () => {
  const a = {
      lookAhead: 1000,
      hold: 200,
      lines: [
        { start: 1000, end: 3000 },
        { start: 41000, end: 42000 },
      ],
    },
    b = { lookAhead: 1000, hold: 200, lines: [{ start: 2500, end: 6000 }] };
  assert.equal(T.visibleRows(a, 2700).length, 1);
  assert.equal(T.visibleRows(b, 2700).length, 1);
  assert.equal(T.visibleRows(a, 5000).length, 0);
  assert.equal(T.visibleRows(b, 5000).length, 1);
  assert.equal(T.visibleRows(a, 41000).length, 1);
  assert.equal(T.visibleRows(a, 2700).length, 1);
  assert.equal(T.visibleRows(a, 3201).length, 0);
});
