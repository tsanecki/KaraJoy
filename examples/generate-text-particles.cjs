// Synthetic audio, user-requested lyric excerpts and an original finale; no commercial recordings.
const fs = require("node:fs"),
  path = require("node:path"),
  K = require("../src/kj.cjs");
const rate = 16000,
  seconds = 63,
  b = Buffer.alloc(44 + rate * seconds * 2);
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
b.writeUInt32LE(b.length - 44, 40);
for (let i = 0; i < rate * seconds; i++) {
  const t = i / rate;
  b.writeInt16LE(
    Math.round(
      Math.sin(
        2 * Math.PI * [220, 277.18, 329.63, 440][Math.floor(t * 2) % 4] * t,
      ) *
        Math.exp(-(t % 0.5) * 9) *
        1800,
    ),
    44 + i * 2,
  );
}
const k = K.create(
  "Text particles — six effects, hearts & skulls",
  "KaraJoy synthetic demo",
);
k.manifest.version = "1.6";
k.manifest.requiredFeatures = ["lyrics-v1", "text-particles-v1"];
k.manifest.audio.push({ asset: K.asset(k, "demo.wav", b), gain: 1 });
k.scene.background = "#101725";
const drip = (color) => ({
  type: "drip",
  trigger: "start",
  color,
  duration: 3200,
  count: 40,
  gravity: 250,
  size: 5,
});
const burst = {
  type: "explode",
  trigger: "end",
  duration: 2000,
  count: 80,
  speed: 210,
  gravity: 180,
};
// Each tuple is a timed text segment; only explicitly marked words emit effects.
const scenes = [
  {
    label: "WATER — blue droplets",
    parts: [["I'm singing in the "], ["RAIN", drip("#38bfff")]],
    size: 66,
  },
  {
    label: "BLOOD — red droplets",
    parts: [["If You Want "], ["Blood", drip("#b51028")], [" (You’ve Got It)"]],
    size: 58,
  },
  {
    label: "ACID — green droplets",
    parts: [["Don't you know that you're "], ["toxic", drip("#a5ff19")], ["?"]],
    size: 58,
  },
  {
    label: "EXPLOSION — torn glyph fragments",
    parts: [["Die, die, "], ["dynamite", burst]],
    size: 76,
  },
  {
    label: "FIRE — rising orange particles",
    parts: [
      ["You're gonna "],
      [
        "BURN!",
        {
          ...drip("#ff6000"),
          gravity: -650,
          colorVariation: 8,
          count: 80,
          size: 5,
        },
      ],
    ],
    size: 76,
  },
  {
    label: "SPARKS — bright flying streaks",
    parts: [
      ["Strike a "],
      [
        "SPARK!",
        {
          type: "sparks",
          trigger: "start",
          color: "#ffbb22",
          colorVariation: 8,
          duration: 2800,
          count: 72,
          speed: 210,
          gravity: 120,
          size: 3,
        },
      ],
    ],
    size: 76,
  },
  {
    label: "GLITTER — twinkling stars",
    parts: [
      ["Time to "],
      [
        "SHINE!",
        {
          type: "glitter",
          trigger: "start",
          color: "#ffd84d",
          colorVariation: 15,
          duration: 3200,
          count: 80,
          gravity: 10,
          size: 7,
        },
      ],
    ],
    size: 76,
  },
  {
    label: "BUBBLES — rising translucent rings",
    parts: [
      ["Floating in "],
      [
        "BUBBLES",
        {
          type: "bubbles",
          trigger: "start",
          color: "#73ddff",
          colorVariation: 12,
          duration: 3200,
          count: 48,
          speed: 55,
          gravity: -25,
          size: 10,
        },
      ],
    ],
    size: 66,
  },
  {
    label: "CONFETTI — colorful rotating strips",
    parts: [
      ["Let us "],
      [
        "CELEBRATE!",
        {
          type: "confetti",
          trigger: "start",
          color: "#ff4040",
          colorVariation: 100,
          duration: 3200,
          count: 96,
          speed: 160,
          gravity: 180,
          size: 6,
        },
      ],
    ],
    size: 66,
  },
  {
    label: "HEARTS — falling in love",
    parts: [["For I can't help falling in "], ["love", {
      type: "bubbles", shape: "heart", trigger: "start", color: "#ff528f",
      duration: 3200, count: 48, speed: 55, gravity: -25, size: 10,
    }], [" with you"]],
    size: 46,
  },
  {
    label: "SKULLS — creeping death",
    parts: [["To kill the first born pharaoh son"], ["I'm creeping "], ["death", {
      type: "bubbles", shape: "skull", trigger: "start", color: "#eee9df",
      duration: 3200, count: 48, speed: 55, gravity: -25, size: 12,
    }]],
    breakAt: 1,
    size: 52,
  },
  {
    label: "FINALE — water, blood, acid & explosion",
    parts: [
      ["Rain", drip("#38bfff")],
      [" in my "],
      ["blood", drip("#b51028")],
      [", "],
      ["acid", drip("#a5ff19")],
      [" in my veins — "],
      ["BOOM!", burst],
    ],
    size: 46,
  },
];
for (let i = 0; i < scenes.length; i++) {
  const start = 1000 + i * 5000,
    scene = scenes[i];
  k.scene.layers.push({
    id: "caption" + i,
    type: "text",
    x: 640,
    y: 150,
    start: start - 500,
    end: start + 4400,
    fontSize: 30,
    fill: "#b9c9e6",
    text: scene.label,
  });
  const step = 1800 / scene.parts.length;
  const segments = scene.parts.map(([text, effect], j) => ({
    text,
    start: Math.round(start + j * step),
    end: Math.round(start + (j + 1) * step),
    ...(effect ? { particles: [{ ...effect, seed: 123 + j }] } : {}),
  }));
  k.scene.layers.push({
    id: "lyrics" + i,
    type: "lyrics",
    x: 640,
    y: 330,
    fontSize: scene.size,
    fill: "#fff3df",
    highlight: "#ffcb47",
    outline: "#000000",
    outlineWidth: 3,
    lookAhead: 500,
    hold: 2600,
    lines: scene.breakAt ? [
      {start, end: segments[scene.breakAt - 1].end, segments: segments.slice(0, scene.breakAt)},
      {start: segments[scene.breakAt].start, end: start + 1800, segments: segments.slice(scene.breakAt)},
    ] : [{ start, end: start + 1800, segments }],
  });
}
fs.writeFileSync(path.join(__dirname, "text-particles.kj"), K.encode(k));
