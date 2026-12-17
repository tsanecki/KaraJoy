// Original synthetic 50-second example: intro, two overlapping vocal layers,
// long break and outro. Nothing in this demo is taken from a commercial song.
const fs = require("node:fs"),
  path = require("node:path"),
  K = require("../src/kj.cjs");
const rate = 16000,
  n = rate * 50,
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
const k = K.create("KaraJoy - Przerwy instrumentalne", "Demonstracja");
const a = K.asset(k, "tone.wav", b);
k.manifest.audio.push({ asset: a, role: "primary", gain: 1 });
k.manifest.requiredFeatures = ["lyrics-v1"];
k.scene.background = "#101d30";
const row = (text, start, end) => ({
  start,
  end,
  segments: [{ text, start, end }],
});
k.scene.layers.push(
  {
    id: "voice1",
    type: "lyrics",
    x: 640,
    y: 290,
    fontSize: 48,
    lookAhead: 1500,
    hold: 200,
    highlight: "#80ff00",
    lines: [
      row("Pierwszy głos", 12000, 15000),
      row("Wracamy po przerwie", 34000, 38000),
    ],
  },
  {
    id: "voice2",
    type: "lyrics",
    x: 640,
    y: 410,
    fontSize: 48,
    lookAhead: 1500,
    hold: 200,
    highlight: "#ff8040",
    lines: [row("Drugi głos nadal śpiewa", 14500, 20000)],
  },
);
fs.writeFileSync(path.join(__dirname, "instrumental-breaks.kj"), K.encode(k));
