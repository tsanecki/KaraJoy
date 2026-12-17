// Original synthetic test preset and sound. No third-party preset is distributed.
const fs = require("node:fs"),
  path = require("node:path"),
  K = require("../src/kj.cjs"),
  Z = require("../src/zip.cjs"),
  I = require("../src/import.cjs");
function preset(r, g, b, twist) {
  return `[preset00]\nfDecay=0.93\nfWaveAlpha=0.35\nnWaveMode=1\nfWaveScale=1\nzoom=1.02\nper_frame_1=rot=sin(time*0.8)*0.025;\nwavecode_0_enabled=1\nwavecode_0_samples=128\nwavecode_0_bAdditive=1\nwavecode_0_bDrawThick=1\nwavecode_0_r=${r}\nwavecode_0_g=${g}\nwavecode_0_b=${b}\nwavecode_0_a=0.9\nwave_0_per_point1=ang=sample*6.2831853;\nwave_0_per_point2=rad=0.23+0.08*sin(ang*${twist}+time*2)+value1*0.09+bass*0.05;\nwave_0_per_point3=x=0.5+cos(ang+time*0.25)*rad;y=0.5+sin(ang+time*0.25)*rad;\nwave_0_per_point4=r=r*(0.5+mid*0.5);g=g*(0.5+bass*0.5);b=b*(0.5+treb*0.5);\n`;
}
function wav() {
  const rate = 16000,
    n = rate * 24,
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
        (Math.sin(2 * Math.PI * 80 * t) * Math.exp(-(t % 0.5) * 12) +
          Math.sin(2 * Math.PI * 330 * t) * 0.4 +
          Math.sin(2 * Math.PI * 2600 * t) *
            0.12 *
            Math.exp(-(t % 0.25) * 20)) *
        0.15;
    b.writeInt16LE(Math.round(v * 32767), 44 + 2 * i);
  }
  return b;
}
const ini = `[General]\nTitle=KaraJoy - MilkDrop subset demo\nArtist=Demonstracja\nSource=1,I,tone.wav\nEffectCount=2\n[Eff1]\nID=53\nEnabled=-1\nMode=AudioOutput\nLibPreset=orbit.milk\nAlphaBlending=Opacity\nFilter=#FFFFFFFF\nNbAnim=3\nAnim0=600|ChgFloatZoomScale:TargetFloat=125,TransTime=2,TransType=Linear\nAnim1=1200|ChgMDPreset:LibPreset=flower.milk,TransitionTime=0,Reset=0\nAnim2=1800|ChgFloatGreyScale:TargetFloat=100,TransTime=2,TransType=Linear\n[Eff2]\nID=2\nFont=Arial*22\nTrajectory=Still\nOffsetY=180\nLineCount=1\nTextCount=3\nText0=Reakcja_na_dźwięk\nText1=Zmiana_presetu\nText2=Skala_szarości\nSync0=300,1200,1800\nNbAnim=0\n`;
if (require.main === module) {
  const b = Z.pack(
    new Map([
      ["Song.ini", Buffer.from(ini)],
      ["tone.wav", wav()],
      ["orbit.milk", Buffer.from(preset(0.2, 0.8, 1, 3))],
      ["flower.milk", Buffer.from(preset(1, 0.3, 0.6, 5))],
    ]),
  );
  fs.writeFileSync(path.join(__dirname, "milkdrop-demo.kfn"), b);
  fs.writeFileSync(
    path.join(__dirname, "milkdrop-demo.kj"),
    K.encode(I.importKfn(b, "milkdrop-demo.kfn")),
  );
}
module.exports = { preset };
