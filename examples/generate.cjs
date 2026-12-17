const fs = require("node:fs");
const path = require("node:path");
const K = require("../src/kj.cjs");
const I = require("../src/import.cjs");
const dir = __dirname;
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
      q = t % 0.5,
      v =
        Math.sin(
          2 *
            Math.PI *
            [261.63, 329.63, 392, 523.25][Math.floor(t * 2) % 4] *
            t,
        ) *
        Math.exp(-q * 6) *
        0.13;
    b.writeInt16LE(Math.round(v * 32767), 44 + 2 * i);
  }
  return b;
}
const audio = wav(),
  k = K.create("KaraJoy – demonstracja animacji", "Sygnał testowy");
k.manifest.audio.push({
  asset: K.asset(k, "tone.wav", audio),
  role: "primary",
  gain: 1,
});
k.manifest.requiredFeatures = ["timeline-v1", "lyrics-v1"];
k.scene.layers.push(
  {
    id: "panel",
    type: "solid",
    x: 640,
    y: 360,
    width: 1100,
    height: 480,
    fill: "#193a53",
    animations: [
      {
        property: "rotation",
        keys: [
          { t: 0, value: -4 },
          { t: 10000, value: 4 },
        ],
      },
    ],
  },
  {
    id: "heading",
    type: "text",
    x: 640,
    y: 120,
    text: "KARAJOY / KJ 1.0",
    fontSize: 35,
    fill: "#77e9c9",
  },
  {
    id: "lyrics",
    type: "lyrics",
    x: 640,
    y: 360,
    fontSize: 72,
    fill: "#fff",
    highlight: "#ffdf60",
    lookAhead: 1000,
    hold: 400,
    animations: [
      {
        property: "opacity",
        keys: [
          { t: 0, value: 0 },
          { t: 1000, value: 1 },
          { t: 9000, value: 1 },
          { t: 10000, value: 0 },
        ],
      },
      {
        property: "y",
        keys: [
          { t: 0, value: 430, easing: "ease-out" },
          { t: 1500, value: 360 },
          { t: 8500, value: 360 },
          { t: 10000, value: 300 },
        ],
      },
    ],
    lines: [
      {
        start: 1500,
        end: 4000,
        segments: [
          { text: "Ka", start: 1500, end: 2000 },
          { text: "ra", start: 2000, end: 2500 },
          {
            text: "Joy!",
            start: 2500,
            end: 4000,
            animations: [
              {
                property: "scaleY",
                keys: [
                  { t: 2500, value: 1 },
                  { t: 2800, value: 1.5 },
                  { t: 3300, value: 1 },
                ],
              },
            ],
          },
        ],
      },
      {
        start: 5000,
        end: 8500,
        segments: [
          { text: "Śpiewaj ", start: 5000, end: 6500 },
          { text: "z nami!", start: 6500, end: 8500 },
        ],
      },
    ],
  },
);
fs.writeFileSync(path.join(dir, "animation.kj"), K.encode(k));
function packet(cmd, data) {
  const b = Buffer.alloc(24);
  b[0] = 9;
  b[1] = cmd;
  Buffer.from(data).copy(b, 4);
  return b;
}
const palette = packet(
  30,
  [0, 0, 63, 63, 0, 63, 60, 0, 0, 0, 0, 0, 0, 0, 0, 0],
);
const pk = [palette, packet(1, [0, 0])];
for (let y = 5; y < 12; y++)
  for (let x = 10; x < 40; x++)
    pk.push(packet(6, [0, 1, y, x, ...Array(12).fill((x + y) % 2 ? 63 : 0)]));
const cdg = Buffer.concat(pk);
fs.writeFileSync(
  path.join(dir, "cdg-demo.kj"),
  K.encode(I.importCdg(cdg, audio, "demo.cdg", "tone.wav")),
);
fs.writeFileSync(
  path.join(dir, "kfn-demo.kj"),
  K.encode(
    I.importKfn(fs.readFileSync(path.join(dir, "demo.kfn")), "demo.kfn"),
  ),
);
