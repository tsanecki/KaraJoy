const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const I = require("../src/import.cjs");
const K = require("../src/kj.cjs");
const Z = require("../src/zip.cjs");
const T = require("../src/text-effects.js");
const M = require("../src/media-effects.js");

const fixture = ini => I.importKfn(Z.pack(new Map([
  ["Song.ini", Buffer.from(ini)], ["tone.mp3", Buffer.from("ID3")],
  ["old.png", Buffer.from("old")], ["new.png", Buffer.from("new")],
])), "synthetic.kfn");
const roundTrip = k => K.decode(K.encode(k));
const layer = (k, type) => k.scene.layers.find(l => l.type === type);

const mediaIni = (preset, time = 2) => `[Eff1]
ID=51
LibImage=old.png
Color=#000000
Anim0=100|ChgBgImg:LibImage=new.png,Effect=${preset},TransitionTime=${time},TransType=Linear
`;

for (const [preset, transition] of [
  ["Fade", "fade"], ["ZoomIn", "zoom-in"], ["ZoomOut", "zoom-out"],
  ["ZoomInFade", "zoom-in-fade"], ["ZoomOutFade", "zoom-out-fade"],
]) test(`KFN ${preset}: both assets, halves, endpoints, and deterministic seek`, () => {
  const k = roundTrip(fixture(mediaIni(preset)));
  const l = layer(k, "image");
  const old = k.manifest.assets.find(a => a.name === "old.png").id;
  const next = k.manifest.assets.find(a => a.name === "new.png").id;
  const at = t => M.state(l, t).frames;
  assert.equal(l.fit, "stretch");
  assert.ok(k.manifest.requiredFeatures.includes("media-transitions-v2"));
  assert.equal(l.mediaEffects.events[0].transition, transition);
  assert.equal(at(999)[0].asset, old);
  assert.equal(at(1000)[0].asset, old);
  assert.equal(at(1500)[0].asset, old);
  assert.equal(at(2500)[0].asset, next);
  assert.equal(at(3000)[0].asset, next);
  assert.equal(at(3000)[0].scale ?? 1, 1);
  if (preset === "Fade" || preset.endsWith("Fade")) {
    assert.equal(at(1500)[0].opacity, 0.5);
    assert.deepEqual(at(2000), []);
  }
  if (preset.startsWith("ZoomIn")) {
    assert.ok(at(1500)[0].scale > 3);
    assert.ok(at(1900)[0].scale > at(1500)[0].scale);
    assert.ok(at(2500)[0].scale > 3);
  }
  if (preset.startsWith("ZoomOut")) assert.equal(at(1500)[0].scale, 0.5);
  const mid = at(1500);
  at(3000);
  assert.deepEqual(at(1500), mid);
  k.manifest.requiredFeatures = k.manifest.requiredFeatures.filter(f => f !== "media-transitions-v2");
  assert.throws(() => K.encode(k), /media-transitions-v2/);
});

test("unknown transition retains the resolved asset, warns, and falls back to a cut", () => {
  const k = roundTrip(fixture(mediaIni("UndocumentedEffect")));
  const l = layer(k, "image"), at = t => M.state(l, t).frames[0].asset;
  assert.notEqual(at(999), at(1000));
  assert.equal(l.mediaEffects.events[0].transition, "cut");
  assert.ok(k.manifest.extensions.source.warnings.some(w => w.includes("UndocumentedEffect")));
  assert.ok(!k.manifest.requiredFeatures.includes("media-transitions-v2"));
  const brokenDuration = roundTrip(fixture(mediaIni("ZoomInFade", "bad")));
  assert.equal(layer(brokenDuration, "image").mediaEffects.events[0].transition, "cut");
  assert.ok(brokenDuration.manifest.extensions.source.warnings.some(w => w.includes("invalid TransitionTime")));
});

test("zero duration and interrupted image transitions use the latest target", () => {
  const immediate = roundTrip(fixture(mediaIni("ZoomInFade", 0)));
  const l = layer(immediate, "image");
  assert.notEqual(M.state(l, 999).frames[0].asset, M.state(l, 1000).frames[0].asset);
  const k = roundTrip(fixture(mediaIni("ZoomInFade") +
    "Anim1=160|ChgBgImg:LibImage=old.png,Effect=Fade,TransitionTime=1\n"));
  const bg = layer(k, "image");
  assert.equal(M.state(bg, 1600).frames[0].asset, l.mediaEffects.events[0].value);
  assert.equal(M.state(bg, 2600).frames[0].asset, bg.asset);
});

const vertical = `[Eff1]
ID=1
Font=Arial*24
Trajectory=PlainTopToBottom*1*1*1*1
SelTextEffect=MoveBottomLeft*1*1*1*1
AspectRatio=1.1
OffsetY=5
IsFill=1
IsFade=1
FrameType=Neon
Text0=Test of this line
Text1=Next row
Sync0=1000,1180,1340,1500,1700,1800
`;
test("vertical KFN rows use midpoint and constant travel; departed syllables never snap back", () => {
  const k = roundTrip(fixture(vertical)), l = T.style(layer(k, "lyrics"), 0);
  const r = l.lines[0], p = r.segments[0], at = t => T.kfnRows(l, t).find(a => a.row === r);
  assert.equal(l.kfnLayout, "fall");
  assert.ok(k.manifest.requiredFeatures.includes("kfn-motion-v2"));
  const mid = (r.start + r.segments.at(-1).start) / 2;
  assert.equal(at(mid).y, -88);
  assert.equal(at(mid + 1000).y - at(mid).y, 48);
  const motion = t => T.lyricTransform(l, r, p, t);
  assert.equal(motion(p.start - 1).x, 0);
  assert.ok(motion(p.end + 1).x < motion(p.end - 500).x);
  assert.ok(motion(p.end + 1).y > motion(p.end - 500).y);
  assert.equal(motion(p.start + l.activeEffect.duration).opacity, 0);
  assert.equal(T.kfnHighlight("fall", p, r, p.start + 100), 0);
  assert.equal(T.kfnHighlight("fall", p, r, p.end + 1), 1);
  const init = at(mid);
  at(mid + 1000);
  assert.deepEqual(at(mid), init);
  k.manifest.requiredFeatures = k.manifest.requiredFeatures.filter(f => f !== "kfn-motion-v2");
  assert.throws(() => K.encode(k), /kfn-motion-v2/);
});

const perspective = `[Eff1]
ID=1
Font=Arial*274
Trajectory=BackToFront1*1.41421*1*1*2
SelTextEffect=JumpOneTime*4.75683*1*1*0.594604
AspectRatio=1.5
OffsetZ=30
IsFill=1
FrameType=Neon
IsFade=1
Anim0=478|ChgBoolIsFill:TargetBool=0
Anim1=1200|ChgBoolIsFill:TargetBool=1
Text0=First test line
Text1=Next test line
Sync0=1000,1001,1002,1100,1101,1102
`;
test("perspective rows approach, grow, and remain visible after their timing interval", () => {
  const k = roundTrip(fixture(perspective)), layer0 = layer(k, "lyrics");
  const l = T.style(layer0, 0), r = l.lines[0], at = t => T.kfnRows(l, t).find(a => a.row === r);
  assert.equal(l.kfnLayout, "perspectiveTravel");
  assert.equal(l.fontWeight, "bold");
  assert.equal(l.fontSize, 42);
  assert.equal(l.kfnSpeed, 1.41421);
  assert.equal(l.kfnDepthFactor, 2);
  assert.ok(at(r.start - 1000).scale < at(r.start).scale);
  assert.ok(at(r.end + 100).scale > at(r.start).scale);
  assert.ok(at(r.end + 100).y < at(r.start).y);
  assert.equal(at(r.start + 10000), undefined);
  assert.equal(T.style(layer0, 4779).highlightMode, "wipe");
  assert.equal(T.style(layer0, 4780).highlightMode, "block");
  assert.equal(T.style(layer0, 12000).highlightMode, "wipe");
  const c = l.activeEffect;
  assert.ok(Math.abs(c.duration - 1000 / 4.75683) < 1e-8);
  const p = {start: 10000, end: 11000};
  assert.ok(T.segmentTransform(c, p, p.start + c.duration / 2).scale > 1);
  assert.equal(T.segmentTransform(c, p, p.start + c.duration + 1).scale, 1);
  const quick = {start: 10000, end: 10040};
  assert.ok(T.lyricTransform(l, r, quick, 10100).scale > 1);
  assert.equal(T.lyricTransform(l, r, quick, 10300).scale, 1);
});

test("actual text renderer uses new motion profiles without unbalanced canvas state", () => {
  const src = fs.readFileSync(require.resolve("../src/renderer.js"), "utf8");
  for (const ini of [vertical, perspective]) {
    const k = roundTrip(fixture(ini)), l = layer(k, "lyrics");
    let depth = 0, draws = 0, strokes = 0;
    const stack = [];
    const ctx = {
      globalAlpha: 1,
      measureText: text => ({width: text.length * 22}),
      save() { depth++; stack.push(this.globalAlpha); },
      restore() { depth--; this.globalAlpha = stack.pop(); },
      translate(...v) { assert.ok(v.every(Number.isFinite)); },
      rotate(v) { assert.ok(Number.isFinite(v)); },
      scale(...v) { assert.ok(v.every(Number.isFinite)); },
      strokeText() { strokes++; }, fillText() { draws++; },
      beginPath() {}, rect() {}, clip() {},
    };
    const box = {ctx, canvas:{width:1280,height:720}, song:k,
      Timeline:require("../src/timeline.js"), TextEffects:T,
      Pagination:require("../src/pagination.js"), LyricGuides:require("../src/lyric-guides.js"),
      lyricPreferences:{}};
    vm.createContext(box);
    vm.runInContext(src.slice(src.indexOf("function text(layer, t)"), src.indexOf("function videoFrame")), box);
    for (const t of [9000, 10000, 11000, 10500, 13000, 10000]) {
      box.text(l, t);
      assert.equal(depth, 0);
    }
    assert.ok(draws > 0);
    assert.ok(strokes > 0); // Neon has the observed dark border as well as glow.
  }
});

test("renderer applies actual zoom scale to centred image and clips to stage", () => {
  const k = roundTrip(fixture(mediaIni("ZoomIn")));
  const l = layer(k, "image");
  const src = fs.readFileSync(require.resolve("../src/renderer.js"), "utf8");
  const draws = [];
  let depth = 0, clips = 0;
  const ctx = {globalAlpha:1, beginPath(){}, rect(){},clip(){clips++},
    save(){depth++},restore(){depth--},
    drawImage(m,...v){draws.push(v)}};
  const media = new Map(M.imageIds(l).map(id => ["asset:"+id,
    {complete:true,naturalWidth:300,naturalHeight:500}]));
  const box = {ctx, media};
  vm.createContext(box);
  vm.runInContext(src.slice(src.indexOf("let tintSurface ="), src.indexOf("function render(t,")), box);
  const mid = M.state(l, 1500);
  box.drawMediaImages(l, 1500, 1280, 720, mid);
  assert.equal(depth, 0);
  assert.equal(clips, 1);
  assert.deepEqual(draws[0], [-1280 * mid.frames[0].scale / 2, -720 * mid.frames[0].scale / 2,
    1280 * mid.frames[0].scale, 720 * mid.frames[0].scale]);
});

for (const [env, profile, expectedSwitches] of [
  ["KARAJOY_HELLO_KFN", "fall", 0],
  ["KARAJOY_PTASZEK_KFN", "perspectiveTravel", 26],
]) test(`optional real file: ${env}`, {skip:!process.env[env]}, () => {
  const k = roundTrip(I.importKfn(fs.readFileSync(process.env[env]), "reference.kfn"));
  const l = layer(k, "lyrics");
  assert.equal(l.kfnLayout, profile);
  const bg = layer(k, "image");
  const switches = (bg.mediaEffects?.events || []).filter(e => e.property === "image");
  assert.equal(switches.length, expectedSwitches);
  assert.ok(!k.manifest.extensions.source.warnings.some(w => w.includes("unmapped media animation")));
  for (const e of switches) {
    assert.equal(M.state(bg, e.t + e.duration).frames.at(-1)?.asset, e.value);
  }
  for (const t of [0, 6000, 53000, 30000, 120000, 180000, 30000]) {
    for (const a of T.kfnRows(T.style(l, t), t))
      assert.ok([a.y,a.opacity,a.scale ?? 1].every(Number.isFinite));
  }
});
