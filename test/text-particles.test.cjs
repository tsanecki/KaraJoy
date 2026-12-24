const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  P = require("../src/text-particles.js"),
  A = require("../src/automatic-text-particles.js"),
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
test("automatic effects match whole multilingual words across timed syllables", () => {
  const lyrics = [
    { text: "Lo", start: 100, end: 200 },
    { text: "ve, ", start: 200, end: 300 },
    { text: "ŚMIERĆ i вогонь", start: 300, end: 900 },
    { text: " brainstorm glove deathless 愛と死", start: 900, end: 1800 },
  ];
  const row = { segments: lyrics };
  const matches = A.matchRow(row);
  assert.equal(A.matchRow(row), matches);
  assert.deepEqual(
    [...matches.values()].flat().map(({ preset }) => preset[0].shape ?? preset[0].type),
    ["heart", "skull", "drip", "heart", "skull"],
  );
  assert.equal(matches.get(lyrics[0])[0].start, 100);
  assert.equal(matches.has(lyrics[1]), false);
  assert.ok(matches.get(lyrics[2])[1].start > 300);
  assert.ok(lyrics.every((segment) => !Object.hasOwn(segment, "particles")));
});
test("flames and their translations emit rising orange drops with hue variation", () => {
  for (const text of ["flames", "BURN!", "płomienie", "fuego"]) {
    const segment = { text, start: 100, end: 500 };
    const [{ start, preset: [fire] }] = A.matchRow({ segments: [segment] }).get(segment);
    P.validateEffects([fire]);
    assert.equal(fire.type, "drip");
    assert.equal(fire.color, "#ff6000");
    assert.equal(fire.colorVariation, 8);
    assert.ok(P.state(fire, { start }, start + 650, 60, 40).some((drop) => drop.y < 0));
  }
});
test("frequent lyrics concepts have distinct multilingual effects", () => {
  const examples = [
    ["kiss pocałunek besos", ["heart"]],
    ["night Nacht noc nuit noche notte ніч", ["glitter"]],
    ["sun dzień Sonne soleil sol sole сонце", ["sparks"]],
    ["eyes oczy Augen yeux ojos occhi очі", ["glitter"]],
    ["time czas Zeit temps tiempo tempo час", ["drip"]],
    ["world świat Welt monde mundo mondo світ", ["bubbles"]],
    ["life życie Leben vie vida vita життя", ["glitter"]],
    ["dream marzenia Träume rêve sueño sogno мрія", ["bubbles", "glitter"]],
    ["dance tańczyć tanzen danser bailar ballare танцювати", ["confetti"]],
  ];
  for (const [words, expected] of examples) {
    const segment = { text: words, start: 0, end: 1000 };
    const matches = A.matchRow({ segments: [segment] }).get(segment);
    assert.deepEqual(matches.map(({ from, to }) => words.slice(from, to)), words.split(" "));
    for (const { preset } of matches) {
      P.validateEffects(preset);
      assert.deepEqual(preset.map(({ shape, type }) => shape ?? type), expected, words);
    }
  }
  const segment = { text: "crying", start: 0, end: 1000 };
  const [{ preset: [tears] }] = A.matchRow({ segments: [segment] }).get(segment);
  assert.equal(tears.count, 4);
  assert.equal(tears.size, 1.6);
  assert.ok(P.state(tears, { start: 0 }, 850, 60, 40).every(({ y }) => y > 0));
});
test("star bubbles trigger for star words across scripts and timed syllables", () => {
  for (const text of [
    "Stars!", "gwiazdki", "étoiles", "estrellas", "estrelas", "sterren", "stjärnor",
    "tähdet", "hvězdy", "csillagok", "звёзды", "αστέρια", "YILDIZLAR", "نجوم",
    "כוכבים", "ستاره", "ستارے", "सितारे", "নক্ষত্র", "星が光る", "天上的星星",
    "밤하늘의 별들", "ดวงดาวบนฟ้า", "bintang", "bituin",
  ]) {
    const segment = { text, start: 100, end: 1000 };
    const star = A.matchRow({ segments: [segment] }).get(segment)?.[0].preset[0];
    assert.ok(star, text);
    assert.equal(star.type, "bubbles", text);
    assert.equal(star.shape, "star", text);
    P.validateEffects([star]);
  }
  const first = { text: "gwiazd", start: 100, end: 300 };
  const second = { text: "ki", start: 300, end: 500 };
  const rest = { text: " starfish glanz", start: 500, end: 900 };
  const matches = A.matchRow({ segments: [first, second, rest] });
  assert.equal(matches.get(first)[0].start, first.start);
  assert.equal(matches.get(first)[0].preset[0].shape, "star");
  assert.equal(matches.has(second), false);
  assert.deepEqual(matches.get(rest).map(({ preset }) => preset[0].type), ["glitter"]);
});
test("hell and fireworks combine effects while snow, lightning and tears have distinct presets", () => {
  const examples = [
    ["confetti konfetti confeti confete coriandoli serpentyny carnaval конфеті", ["confetti"]],
    ["rain deszcz pluie lluvia", ["drip"]],
    ["storm burza Gewitter orage", ["drip", "sparks"]],
    ["sparks iskry étincelles chispas", ["sparks"]],
    ["glitter brokat paillettes diamantes", ["glitter"]],
    ["bubbles bąbelki bulles burbujas", ["bubbles"]],
    ["magic czary Magie hechizo", ["glitter", "bubbles"]],
    ["champagne szampan champán", ["bubbles"]],
    ["ghost duch fantôme fantasma", ["bubbles"]],
    ["rainbow tęcza arcobaleno", ["confetti", "glitter"]],
    ["hell Hölle piekło infierno", ["sparks", "skull"]],
    ["fireworks fajerwerki Feuerwerk", ["sparks", "confetti"]],
    ["snow śnieg neige winters winter’s zimą invierno", ["glitter"]],
    ["lightning piorun rayo", ["sparks"]],
    ["tears łzy larmes crying płacząc llorando", ["drip"]],
  ];
  for (const [words, expected] of examples) {
    for (const text of words.split(" ")) {
      const segment = { text, start: 100, end: 500 };
      const [{ preset, start }] = A.matchRow({ segments: [segment] }).get(segment);
      P.validateEffects(preset);
      assert.deepEqual(preset.map((effect) => effect.shape ?? effect.type), expected, text);
      assert.ok(preset.every((effect) => P.state(effect, { start }, 400, 60, 40).length));
    }
  }
});
test("confetti triggers on the first syllable of a split word with a full-color burst", () => {
  const first = { text: "Con", start: 100, end: 300 };
  const second = { text: "fet", start: 300, end: 500 };
  const last = { text: "ti!", start: 500, end: 750 };
  const matches = A.matchRow({ segments: [first, second, last] });
  assert.equal(matches.size, 1);
  const [{ start, preset: [effect] }] = matches.get(first);
  assert.equal(start, 100);
  assert.equal(effect.type, "confetti");
  assert.equal(effect.colorVariation, 100);
  assert.ok(P.state(effect, { start }, 600, 60, 40).length > 10);
});
test("automatic effects linger after the cue, with a shorter lightning flash", () => {
  for (const [text, duration] of [["hell", 1500], ["lightning", 800]]) {
    const segment = { text, start: 100, end: 500 };
    const [{ start, preset }] = A.matchRow({ segments: [segment] }).get(segment);
    for (const effect of preset) {
      assert.equal(P.timing(effect, { start }, start + duration - 1).active, true);
      assert.equal(P.timing(effect, { start }, start + duration).active, false);
    }
  }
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
  for (const shape of ['bubble', 'heart', 'skull', 'star']) {
    const e = {...base, shape};
    P.validateEffects([e]);
    assert.deepEqual(P.state(e,p,800,200,40),P.state(base,p,800,200,40));
    const calls = [], ctx = {globalAlpha: 1, save(){}, restore(){}};
    for (const method of ['translate','rotate','scale','beginPath','moveTo','lineTo','bezierCurveTo','closePath','ellipse','rect','fill','stroke'])
      ctx[method] = (...args) => calls.push([method,...args]);
    P.draw(ctx,[e],p,800,200,40,()=>{});
    if (shape === "star") {
      const count = P.state(e, p, 800, 200, 40).length;
      assert.equal(calls.filter(([method]) => method === "moveTo").length, count);
      assert.equal(calls.filter(([method]) => method === "lineTo").length, count * 9);
      assert.equal(calls.filter(([method]) => method === "fill").length, count);
    } else {
      assert.ok(calls.some(c=>c[0]===(shape==='bubble'?'stroke':'bezierCurveTo')));
    }
    if(shape==='skull') assert.ok(calls.some(c=>c[0]==='fill'&&c[1]==='evenodd'));
  }
  assert.throws(()=>P.validateEffects([{...base,shape:'unknown'}]),/shape/);
  assert.throws(()=>P.validateEffects([{type:'sparks',shape:'heart'}]),/shape/);
});
