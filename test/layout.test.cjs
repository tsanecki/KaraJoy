const test = require("node:test"),
  assert = require("node:assert/strict");
const T = require("../src/timeline.js"),
  P = require("../src/progress.js"),
  I = require("../src/import.cjs"),
  Z = require("../src/zip.cjs"),
  K = require("../src/kj.cjs");
test("oversize centered rows shrink without enlarging ordinary rows", () => {
  assert.equal(T.fitRowScale(400, 1280, 640), 1);
  const f = T.fitRowScale(2000, 1280, 640, "center", 4);
  assert.ok(f < 1);
  assert.ok(2000 * f <= 1280 * 0.92 - 8 + 1e-8);
  assert.ok(T.fitRowScale(2000, 1280, 500) < f);
});
test("left and right alignment fit from their actual anchors", () => {
  for (const a of ["left", "right"])
    assert.ok(T.fitRowScale(2000, 1280, 640, a, 4) * 2000 <= 1280 * 0.88);
});
test("timing warning counts unmatched segments and stays separate from ordinary warnings", () => {
  assert.equal(P.timingSummary({ extensions: {} }), "");
  const s = P.timingSummary({
    extensions: {
      timingIssues: [
        {
          section: "eff2",
          segmentCount: 323,
          timestampCount: 303,
          unmapped: [
            { segmentCount: 4 },
            { segmentCount: 8 },
            { segmentCount: 8 },
          ],
        },
      ],
    },
  });
  assert.match(s, /323/);
  assert.match(s, /303/);
  assert.match(s, /20 segmentów/);
});
test("KFN metadata is preserved in format 1.3", () => {
  const b = Z.pack(
    new Map([
      [
        "Song.ini",
        Buffer.from(
          "[General]\nAlbum=Wolfheart\nYear=1995\nTrack=2\n[Eff1]\nText0=Test\nSync0=100",
        ),
      ],
      ["test.mp3", Buffer.from("abc")],
    ]),
  );
  const k = K.decode(K.encode(I.importKfn(b, "demo.kfn")));
  assert.deepEqual(k.manifest.extensions.kfnMetadata, {
    album: "Wolfheart",
    year: "1995",
    track: "2",
  });
  assert.equal(k.manifest.version, "1.3");
});
