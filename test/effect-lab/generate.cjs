// Standalone generator of synthetic, unencrypted KFNB fixtures.
const fs = require("node:fs"),
  path = require("node:path");
const catalog = require("./presets.json");
const out = path.join(__dirname, "../effect-fixtures");
fs.mkdirSync(out, { recursive: true });
function u(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
}
function tag(n, v) {
  return typeof v === "number"
    ? Buffer.concat([Buffer.from(n), Buffer.from([1]), u(v)])
    : Buffer.concat([Buffer.from(n), Buffer.from([2]), u(v.length), v]);
}
function wav() {
  const rate = 22050,
    n = rate * 10,
    b = Buffer.alloc(44 + n * 2);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate,
      q = t % 0.5;
    b.writeInt16LE(
      Math.round(Math.sin(2 * Math.PI * 440 * t) * Math.exp(-q * 10) * 3000),
      44 + 2 * i,
    );
  }
  return b;
}
const audio = wav();
const source = "1,I,tone.wav";
function make(name, trajectory, active) {
  const ini = Buffer.from(
    [
      "[General]",
      "Title=" + name,
      "Artist=KaraJoy synthetic test",
      "Source=" + source,
      "EffectCount=1",
      "Properties=24",
      "GlobalShift=0",
      "[Eff0]",
      "ID=1",
      "Enabled=-1",
      "InPractice=1",
      "Locked=0",
      "Font=Verdana*24",
      "ActiveColor=#80FF00FF",
      "InactiveColor=#FFFFFFFF",
      "FrameColor=#000000FF",
      "InactiveFrameColor=#000000FF",
      "FrameType=Frame3",
      "Alignment=Center",
      "Trajectory=" + trajectory + "*1.000000*1.000000*1.000000*1.000000",
      "SelTextEffect=" + active + "*1.000000*1.000000*1.000000*1.000000",
      "OffsetX=0",
      "OffsetY=0",
      "OffsetZ=30",
      "IsFade=1",
      "AspectRatio=1",
      "IsFill=1",
      "Text0=Ka/ra/Joy",
      "Text1=Test a/ni/ma/cji",
      "Sync0=150,200,250,450,500,550,600,650",
      "NbAnim=0",
      "InSync=1",
      "",
    ].join("\r\n"),
  );
  const files = [
    ["tone.wav", 2, audio],
    ["Song.ini", 1, ini],
  ];
  let offset = 0;
  const directory = files.map(([name, kind, b]) => {
    const nm = Buffer.from(name);
    const row = Buffer.concat([
      u(nm.length),
      nm,
      u(kind),
      u(b.length),
      u(offset),
      u(b.length),
      u(0),
    ]);
    offset += b.length;
    return row;
  });
  return Buffer.concat([
    Buffer.from("KFNB"),
    tag("DIFM", 0),
    tag("DIFW", 0),
    tag("GNRE", 0xffffffff),
    tag("SFTV", 18110997),
    tag("MUSL", 0),
    tag("ANME", 0),
    tag("TYPE", 0),
    tag("FLID", Buffer.alloc(16)),
    tag("SORC", Buffer.from(source)),
    tag("RGHT", 0),
    tag("PROV", 0),
    tag("IDUS", Buffer.alloc(16, 32)),
    tag("ENDH", 0xffffffff),
    u(files.length),
    ...directory,
    ...files.map((f) => f[2]),
  ]);
}
for (const p of catalog.textTrajectories) {
  const id = "trajectory-" + p.id;
  fs.writeFileSync(path.join(out, id + ".kfn"), make(id, p.id, "NoEffect"));
}
for (const p of catalog.activeTextEffects) {
  const id = "active-" + p.id;
  fs.writeFileSync(path.join(out, id + ".kfn"), make(id, "Still", p.id));
}
console.log("Generated 29 synthetic KFN fixtures");
