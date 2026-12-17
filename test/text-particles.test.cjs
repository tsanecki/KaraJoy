const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/text-particles.js"),
  K = require("../src/kj.cjs"),
  fs = require("node:fs");
test("demo roundtrip, required feature gating and invalid colors", () => {
  const k = K.decode(
    fs.readFileSync(
      require("node:path").join(__dirname, "../examples/text-particles.kj"),
    ),
  );
  assert.equal(k.manifest.version, "1.6");
  assert.equal(K.decode(K.encode(k)).scene.layers.length, 24);
  assert.deepEqual(
    [
      ...new Set(
        k.scene.layers.flatMap((l) =>
          (l.lines || []).flatMap((r) =>
            r.segments.flatMap((p) => (p.particles || []).map((e) => e.type)),
          ),
        ),
      ),
    ].sort(),
    ["bubbles", "confetti", "drip", "explode", "glitter", "sparks"],
  );
  k.manifest.requiredFeatures.pop();
  assert.throws(() => K.validate(k), /feature/);
  for (const color of ["red", "#123", "url(x)", null])
    assert.throws(() => P.validateEffects([{ type: "drip", color }]));
  assert.throws(() => P.validateEffects([{ type: "explode", count: 100000 }]));
});
test("absolute timing supports seeking and does not leak state across windows", () => {
  const p = { start: 1000, end: 2000 },
    e = { type: "drip", trigger: "start", color: "#123456", seed: 42 };
  const a = P.state(e, p, 1600, 200, 80);
  P.state(e, p, 2500, 200, 80);
  assert.deepEqual(P.state(e, p, 1600, 200, 80), a);
  assert.equal(P.state(e, p, 999, 200, 80).length, 0);
  assert.equal(P.state(e, p, 2600, 200, 80).length, 0);
  assert.notDeepEqual(P.state({ ...e, seed: 43 }, p, 1600, 200, 80), a);
  assert.ok(
    a.every(
      (x) =>
        Number.isFinite(x.x) &&
        Number.isFinite(x.y) &&
        x.alpha >= 0 &&
        x.alpha <= 1,
    ),
  );
});
test("nearest declaration overrides defaults and empty arrays disable effects", () => {
  const e = [{ type: "explode" }];
  assert.equal(P.effects({ particles: e }, {}, {}), e);
  assert.deepEqual(P.effects({ particles: e }, {}, { particles: [] }), []);
});
test("explosion clips actual glyph painting and hides intact text after the burst", () => {
  let painted = 0,
    clipped = 0,
    depth = 0;
  const ctx = {
    lineWidth: 3,
    globalAlpha: 1,
    save() {
      depth++;
    },
    restore() {
      depth--;
    },
    translate() {},
    rotate() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    clip() {
      clipped++;
    },
  };
  const e = [{ type: "explode", count: 48 }],
    p = { start: 1000, end: 2000 };
  P.draw(ctx, e, p, 1999, 180, 80, () => painted++);
  assert.equal(painted, 1);
  painted = 0;
  P.draw(ctx, e, p, 2200, 180, 80, () => painted++);
  assert.ok(painted > 1);
  assert.equal(painted, clipped);
  assert.equal(depth, 0);
  painted = 0;
  P.draw(ctx, e, p, 4000, 180, 80, () => painted++);
  assert.equal(painted, 0);
});
test("negative gravity and HSV variation are validated and deterministic", () => {
  const e = {
    type: "drip",
    color: "#ff000080",
    gravity: -1200,
    colorVariation: 100,
  };
  P.validateEffects([e]);
  for (const colorVariation of [-1, 101, NaN])
    assert.throws(() => P.validateEffects([{ ...e, colorVariation }]));
  assert.throws(() => P.validateEffects([{ ...e, gravity: -1201 }]));
  const p = { start: 0, end: 0 };
  assert.ok(P.state(e, p, 1000, 100, 60).some((a) => a.y < 0));
  assert.equal(P.varyColor(e.color, 0, 42, 1), e.color);
  const colors = Array.from({ length: 20 }, (_, i) =>
    P.varyColor(e.color, 100, 42, i),
  );
  assert.ok(new Set(colors).size > 1);
  assert.ok(colors.every((c) => /^#[0-9a-f]{6}80$/.test(c)));
  assert.equal(P.varyColor(e.color, 100, 42, 1), colors[1]);
});
test("new particle types draw deterministically and restore canvas", () => {
  for (const type of ["sparks", "glitter", "bubbles", "confetti"]) {
    const e = { type },
      p = { start: 0, end: 100 };
    P.validateEffects([e]);
    assert.deepEqual(P.state(e, p, 700, 200, 60), P.state(e, p, 700, 200, 60));
    let depth = 0,
      draws = 0;
    const ctx = new Proxy(
      {
        globalAlpha: 1,
        save() {
          depth++;
        },
        restore() {
          depth--;
        },
        fill() {
          draws++;
        },
        stroke() {
          draws++;
        },
        fillRect() {
          draws++;
        },
      },
      {
        get(o, k) {
          return k in o ? o[k] : () => {};
        },
      },
    );
    P.draw(ctx, [e], p, 700, 200, 60, () => {});
    assert.equal(depth, 0);
    assert.ok(draws > 0, type);
  }
  P.validateEffects(
    ["drip", "explode", "sparks", "glitter", "bubbles", "confetti"].map(
      (type) => ({ type, ...(type === "drip" ? { color: "#ffffff" } : {}) }),
    ),
  );
  assert.throws(() =>
    P.validateEffects([{ type: "sparks" }, { type: "sparks" }]),
  );
});

test("bubble shapes preserve motion, validate and draw transparent vector silhouettes", () => {
  const base = {type: 'bubbles', seed: 12, count: 8}, p = {start: 0, end: 100};
  for (const shape of ['bubble', 'heart', 'skull']) {
    const e = {...base, shape};
    P.validateEffects([e]);
    assert.deepEqual(P.state(e,p,800,200,40),P.state(base,p,800,200,40));
    const calls = [], ctx = {globalAlpha: 1, save(){}, restore(){}};
    for (const method of ['translate','rotate','scale','beginPath','moveTo','lineTo','bezierCurveTo','closePath','ellipse','rect','fill','stroke'])
      ctx[method] = (...args) => calls.push([method,...args]);
    P.draw(ctx,[e],p,800,200,40,()=>{});
    assert.ok(calls.some(c=>c[0]===(shape==='bubble'?'stroke':'bezierCurveTo')));
    if(shape==='skull') assert.ok(calls.some(c=>c[0]==='fill'&&c[1]==='evenodd'));
  }
  assert.throws(()=>P.validateEffects([{...base,shape:'unknown'}]),/shape/);
  assert.throws(()=>P.validateEffects([{type:'sparks',shape:'heart'}]),/shape/);
});
