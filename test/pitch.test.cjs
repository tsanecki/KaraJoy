const test = require("node:test"),
  assert = require("node:assert/strict");
const { KaraPitchDSP } = require("../src/pitch-worklet.js"),
  P = require("../src/pitch.js");
function signal(rate, key, seconds = 1.5) {
  const dsp = new KaraPitchDSP(rate),
    N = Math.floor((rate * seconds) / 128) * 128,
    src = Float32Array.from(
      { length: N },
      (_, i) => 0.4 * Math.sin((2 * Math.PI * 440 * i) / rate),
    ),
    dst = new Float32Array(N),
    right = new Float32Array(N);
  for (let i = 0; i < N; i += 128) {
    const left = src.subarray(i, i + 128);
    dsp.process(
      [left, Float32Array.from(left, (x) => -x * 0.5)],
      [dst.subarray(i, i + 128), right.subarray(i, i + 128)],
      key,
    );
  }
  return { src, dst, right, dsp };
}
function frequency(x, rate) {
  let crossings = 0,
    first = 0,
    last = 0;
  for (let i = Math.floor(rate * 0.3); i < x.length; i++) {
    if (x[i - 1] < 0 && x[i] >= 0) {
      const t = i - 1 - x[i - 1] / (x[i] - x[i - 1]);
      if (!crossings) first = t;
      last = t;
      crossings++;
    }
  }
  return ((crossings - 1) * rate) / (last - first);
}
test("key controls clamp to integer semitones", () => {
  assert.equal(P.clamp(-20), -6);
  assert.equal(P.clamp(20), 6);
  assert.equal(P.clamp(2.4), 2);
  assert.equal(P.clamp(NaN), 0);
  assert.equal(P.format(3), "+3");
  assert.equal(P.format(-3), "−3");
  assert.equal(P.format(0), "0");
});
for (const rate of [44100, 48000])
  for (const key of [-6, -3, 0, 3, 6])
    test(`pitch ${key} semitones at ${rate} Hz, unchanged length and stereo phase`, () => {
      const { src, dst, right } = signal(rate, key);
      const expected = 440 * 2 ** (key / 12),
        measured = frequency(dst, rate);
      assert.ok(
        Math.abs(measured - expected) / expected < 0.015,
        `${measured} vs ${expected}`,
      );
      assert.equal(src.length, dst.length);
      for (let i = 0; i < dst.length; i++) {
        assert.ok(Number.isFinite(dst[i]));
        assert.ok(Math.abs(right[i] + dst[i] * 0.5) < 1e-6);
      }
    });
test("unity pitch is sample-accurate delayed pass-through", () => {
  const { src, dst, dsp } = signal(48000, 0);
  for (let i = dsp.latency; i < dst.length; i++)
    assert.ok(Math.abs(dst[i] - src[i - dsp.latency]) < 1e-6);
});
test("reset discards buffered audio on seek", () => {
  const { dsp } = signal(48000, 6, 0.5);
  dsp.reset();
  const out = [new Float32Array(4096), new Float32Array(4096)];
  dsp.process([], out, -6);
  assert.ok(out.every((a) => a.every((x) => x === 0)));
});
test("changing pitch midstream remains finite with constant output length", () => {
  const d = new KaraPitchDSP(48000);
  let count = 0;
  for (const key of [0, 6, -6, 3, 0])
    for (let n = 0; n < 100; n++) {
      const a = Float32Array.from(
          { length: 128 },
          (_, i) => 0.4 * Math.sin(((count + i) * 2 * Math.PI * 440) / 48000),
        ),
        b = new Float32Array(128);
      d.process([a], [b], key);
      assert.ok(b.every(Number.isFinite));
      count += 128;
    }
  assert.equal(d.n, count);
});
