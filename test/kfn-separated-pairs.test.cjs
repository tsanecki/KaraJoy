const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const I = require("../src/import.cjs");
const K = require("../src/kj.cjs");
const Z = require("../src/zip.cjs");
const T = require("../src/text-effects.js");
const extractFunction = require("./source-function.cjs");

// Synthetic text only; the measured timings reproduce the reference's first
// two stanzas, including the blank source row between them.
const ini = `[General]
[Eff1]
ID=2
Font=Verdana*22
OffsetX=0
OffsetY=-230
Preview=0
Fixed=0
LineCount=4
ActiveColor=#80FF00FF
InactiveColor=#FFFFFFFF
FrameType=Frame2
IsFill=1
NbAnim=0
Text0=one two three four
Text1=five six seven eight
Text2=
Text3=nine ten eleven twelve
Text4=one two three four
Sync0=6554,6650,6704,6799,6892,6993,7087,7184,8102,8202,8250,8340,8437,8532,8632,8725`;
function make(config = ini) {
  return K.decode(K.encode(I.importKfn(Z.pack(new Map([
    ["Song.ini", Buffer.from(config)],
    ["tone.mp3", Buffer.from("ID3")],
  ])), "synthetic.kfn")));
}
const lyric = k => k.scene.layers.find(l => l.type === "lyrics");

test("separators create pairs, preserve all onsets and calibrate font and anchor", () => {
  const k = make(), l = lyric(k);
  assert.ok(k.manifest.requiredFeatures.includes("kfn-separated-pairs-v1"));
  assert.equal(l.kfnLayout, "voicePairSeparated");
  assert.equal(l.pagination.lineCount, 4);
  assert.equal(l.fontSize, 44);
  assert.equal(l.fontWeight, "normal");
  assert.equal(l.y, 636);
  assert.equal(l.lookAhead, 1300);
  assert.equal(l.lines.length, 4);
  assert.equal(l.lines.flatMap(r => r.segments).length, 16);
  assert.deepEqual(l.lines.map(r => r.start), [65540,68920,81020,84370]);
  assert.equal(l.lines[1].segments.at(-1).end, 73340);
  assert.equal(k.manifest.extensions.timingIssues, undefined);
});
test("whole stanza fades and disappears between verses, independently of seeks", () => {
  const l = lyric(make()), at = t => T.kfnRows(T.style(l,t),t);
  assert.equal(at(64239).length, 0);
  assert.ok(at(64500).every(r => r.opacity > 0 && r.opacity < 1));
  assert.deepEqual(at(66000).map(r => r.y+l.y), [603,669]);
  assert.deepEqual(at(71500).map(r => r.row.start), [65540,68920]);
  assert.equal(T.kfnHighlight(l.kfnLayout,l.lines[0].segments.at(-1),l.lines[0],71500),1);
  assert.ok(at(73200).every(r => r.opacity > 0 && r.opacity < 1));
  assert.equal(at(73340).length, 0);
  assert.equal(at(78000).length, 0);
  assert.deepEqual(at(82000).map(r => r.row.start), [81020,84370]);
  assert.equal(at(88750).length, 0);
  assert.deepEqual(at(66000).map(r => r.y+l.y), [603,669]);
});
test("only complete, explicitly separated static backing pairs use the new profile", () => {
  const variants = [
    ini.replace("Text2=\n", ""),
    ini.replace("LineCount=4", "LineCount=2"),
    ini.replace("Preview=0", "Preview=1"),
    ini.replace("Fixed=0", "Fixed=1"),
    ini.replace("OffsetY=-230", "OffsetY=0"),
    ini.replace("IsFill=1", "IsFill=0"),
    ini.replace("NbAnim=0", "NbAnim=1\nAnim0=6000|ChgLineCount:LineCount=2"),
    ini.replace(",8725", ""),
    ini.replace("Text2=\nText3=nine ten eleven twelve", "Text2=nine ten eleven twelve\nText3="),
  ];
  for (const config of variants) {
    const k = make(config);
    assert.notEqual(lyric(k).kfnLayout, "voicePairSeparated");
    assert.ok(!k.manifest.requiredFeatures.includes("kfn-separated-pairs-v1"));
  }
});
test("required feature cannot be removed from a separated-pair KJ", () => {
  const k = make();
  k.manifest.requiredFeatures = k.manifest.requiredFeatures.filter(f => f !== "kfn-separated-pairs-v1");
  assert.throws(() => K.encode(k), /kfn-separated-pairs-v1/);
});
test("renderer uses normal font, uncompressed stationary glyphs and both rows", () => {
  const k = make(), l = lyric(k);
  const fonts=[], scales=[], translations=[], paints=[];
  const stack=[];
  const ctx={
    globalAlpha:1, measureText:s => ({width:s.length*20}),
    save(){stack.push(this.globalAlpha);},
    restore(){this.globalAlpha=stack.pop();},
    translate(x,y){translations.push([x,y]);},
    rotate(){},scale(x,y){scales.push([x,y]);},
    beginPath(){},rect(){},clip(){}, strokeText(){},
    fillText(s){paints.push(s);fonts.push(this.font);},
  };
  const box={ctx, canvas:{width:1280,height:720},song:k,Timeline:require("../src/timeline.js"),
    TextEffects:T, Pagination:require("../src/pagination.js"),LyricGuides:require("../src/lyric-guides.js"),
    lyricPreferences:{}};
  vm.createContext(box);
  vm.runInContext(extractFunction(fs.readFileSync(require.resolve("../src/renderer.js"),"utf8"),"text"),box);
  assert.equal(box.text(l,70000),true);
  assert.ok(fonts.every(f=> f.startsWith("normal normal 44px")));
  assert.ok(scales.every(([x,y])=>x===1 && y===1));
  assert.ok(translations.some(([x,y])=>x===0 && y===-33));
  assert.ok(translations.some(([x,y])=>x===0 && y===33));
  assert.ok(paints.includes("one ") && paints.includes("five "));
  assert.equal(stack.length,0);
  const before=paints.length;
  assert.equal(box.text(l,78000),false);
  assert.equal(paints.length,before);
  assert.equal(box.text(l,70000),true);
  assert.equal(stack.length,0);
});
test("optional real supplied KFN conversion roundtrip", {skip:!process.env.KARAJOY_SEPARATED_PAIRS_KFN}, () => {
  // The actual source may contain AVI; perform the full import, including video.
  const k=K.decode(K.encode(I.importKfn(fs.readFileSync(process.env.KARAJOY_SEPARATED_PAIRS_KFN),"reference.kfn")));
  const l=k.scene.layers.find(l=>l.kfnLayout==="voicePairSeparated");
  assert.ok(l);
  assert.equal(l.lines.length,10);
  assert.deepEqual(l.lines.filter((_,i)=>i%2===0).map(r=>r.start),[65540,81020,142960,158470,235540]);
  for(const t of [63000,78000,90000,140000,153000,200000,245000])
    assert.equal(T.kfnRows(T.style(l,t),t).length,0);
  for(const t of [66000,83000,147000,162000,239000])
    assert.deepEqual(T.kfnRows(T.style(l,t),t).map(r=>r.y+l.y),[603,669]);
});
