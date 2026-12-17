// Original synthetic KFN / KJ example. No external images, music or fonts.
const fs = require("node:fs"),
  path = require("node:path"),
  zlib = require("node:zlib"),
  K = require("../src/kj.cjs"),
  Z = require("../src/zip.cjs"),
  I = require("../src/import.cjs");
const crc = (b) => {
  let c = 0xffffffff;
  for (const byte of b) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(name, data) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length);
  header.write(name, 4);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(Buffer.concat([Buffer.from(name), data])));
  return Buffer.concat([header, data, sum]);
}
function image(n) {
  const w = 480,
    h = 270,
    header = Buffer.alloc(13);
  header.writeUInt32BE(w);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 6;
  const pixels = Buffer.alloc(h * (w * 4 + 1)),
    colors = [
      [28, 85, 128],
      [117, 42, 110],
      [20, 120, 98],
    ],
    base = colors[n];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * (w * 4 + 1) + 1 + x * 4,
        light = Math.max(
          0,
          1 - Math.hypot(x - [100, 350, 240][n], y - 75) / 300,
        ),
        stripe = Math.sin((x + y * 1.5) / 24 + n) * 7;
      for (let c = 0; c < 3; c++)
        pixels[i + c] = Math.max(
          0,
          Math.min(255, base[c] * (0.45 + 0.7 * light) + stripe),
        );
      pixels[i + 3] = 255;
    }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
function wav() {
  const rate = 16000,
    n = rate * 20,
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
      v =
        Math.sin(
          2 * Math.PI * [220, 277.18, 329.63, 440][Math.floor(t * 2) % 4] * t,
        ) *
        Math.exp(-(t % 0.5) * 7) *
        0.07;
    b.writeInt16LE(Math.round(v * 32767), 44 + 2 * i);
  }
  return b;
}
const ini = `[General]
Title=KaraJoy - Media transitions
Artist=Demonstracja
Source=1,I,tone.wav
EffectCount=2
[Eff1]
ID=51
Color=#10182C
ImageColor=#FFFFFFFF
LibImage=blue.png
NbAnim=7
Anim0=300|ChgBgImg:LibImage=purple.png,Effect=MoveLeft,TransitionTime=1.5,TransType=Smooth
Anim1=600|ChgBgImg:LibImage=green.png,Effect=MoveTop,TransitionTime=1.5,TransType=Linear
Anim2=900|ChgBgImg:LibImage=blue.png,Effect=AlphaBlending,TransitionTime=2,TransType=Linear
Anim3=1200|ChgColImageColor:TargetColor=#FF9060FF,FadeTime=1
Anim4=1400|ChgColImageColor:TargetColor=#FFFFFFFF,FadeTime=1
Anim5=1500|ChgBgImg:LibImage=purple.png,Effect=MoveRight,TransitionTime=1.5,TransType=Smooth
Anim6=1800|ChgBgImg:LibImage=green.png,Effect=NoTransition,TransitionTime=0,TransType=Linear
[Eff2]
ID=2
Font=Arial*22
Trajectory=Still
InactiveColor=#FFFFFFFF
ActiveColor=#80FF00FF
LineCount=1
Text0=Przejście_w_lewo
Text1=Przejście_w_górę
Text2=Płynne_przenikanie
Text3=Zmiana_koloru
Text4=Przejście_w_prawo
Text5=Natychmiastowa_zmiana
TextCount=6
Sync0=300,600,900,1200,1500,1800
NbAnim=0
`;
const source = Z.pack(
  new Map([
    ["Song.ini", Buffer.from(ini)],
    ["tone.wav", wav()],
    ["blue.png", image(0)],
    ["purple.png", image(1)],
    ["green.png", image(2)],
  ]),
);
fs.writeFileSync(path.join(__dirname, "media-transitions.kfn"), source);
fs.writeFileSync(
  path.join(__dirname, "media-transitions.kj"),
  K.encode(I.importKfn(source, "media-transitions.kfn")),
);
