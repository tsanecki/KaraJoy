// Self-contained native KJ 1.3 demo. All graphics and audio are synthetic.
const fs = require("node:fs"),
  path = require("node:path"),
  zlib = require("node:zlib"),
  K = require("../src/kj.cjs"),
  F = require("../src/kfn-sprites.cjs");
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
function star() {
  const w = 96,
    h = 96,
    header = Buffer.alloc(13);
  header.writeUInt32BE(w);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 6;
  const pixels = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = x - 48,
        dy = y - 48,
        r = Math.hypot(dx, dy),
        a = Math.atan2(dy, dx),
        edge = 23 + 16 * Math.cos(5 * (a + Math.PI / 2));
      const i = y * (w * 4 + 1) + 1 + x * 4;
      pixels[i] = 85;
      pixels[i + 1] = 223;
      pixels[i + 2] = 193;
      pixels[i + 3] = r <= edge ? 255 : 0;
    }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
function wav() {
  const rate = 22050,
    n = rate * 18,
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
        0.09;
    b.writeInt16LE(Math.round(v * 32767), 44 + 2 * i);
  }
  return b;
}
const k = K.create("KaraJoy - Sprites & Pagination", "Synthetic demo"),
  a = K.asset(k, "tone.wav", wav()),
  img = K.asset(k, "star.png", star());
k.manifest.audio.push({ asset: a, role: "primary", gain: 1 });
k.manifest.requiredFeatures = ["sprites-v1", "pagination-v1", "lyrics-v1"];
k.scene.background = "#101d30";
k.scene.layers.push(
  {
    id: "heading",
    type: "text",
    x: 640,
    y: 70,
    fontSize: 32,
    fill: "#55dfc1",
    text: "KJ 1.3 / FIXED → PREVIEW",
  },
  {
    id: "lyrics",
    type: "lyrics",
    x: 640,
    y: 340,
    fontSize: 46,
    lookAhead: 800,
    hold: 200,
    highlight: "#80ff00",
    pagination: {
      lineCount: 4,
      fixed: true,
      preview: false,
      events: [{ t: 8000, property: "preview", value: true }],
    },
    lines: [
      "Pierwszy wiersz",
      "Stała pozycja",
      "Tekst nie przeskakuje",
      "Ostatnia linia strony",
      "Teraz tryb Preview",
      "Kolejna linia czeka",
      "Następny blok tekstu",
      "Koniec demonstracji",
    ].map((text, i) => ({
      start: 1000 + 2000 * i,
      end: 2600 + 2000 * i,
      segments: [{ text, start: 1000 + 2000 * i, end: 2600 + 2000 * i }],
    })),
  },
);
for (const [i, name] of ["ZoomRotate", "Snail", "ScaleX"].entries()) {
  const start = 500 + i * 5500;
  k.scene.layers.push({
    id: "sprite" + i,
    type: "sprite",
    asset: img,
    x: 1000,
    y: 150,
    width: 96,
    height: 96,
    start,
    end: start + 5000,
    fadeIn: 300,
    fadeOut: 500,
    entry: F.compile(name, "entry"),
    motion: F.compile(i === 1 ? "RandomShake2" : "Rotate", "motion", i + 10),
    exit: F.compile("Zoom", "exit"),
    motionLoop: true,
    motionDuringTransitions: false,
  });
}
fs.writeFileSync(path.join(__dirname, "sprites-pagination.kj"), K.encode(k));
