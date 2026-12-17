"use strict";
const I = require("./import.cjs");
const K = require("./kj.cjs");
async function convert(data, report = () => {}) {
  const b = Buffer.from(data.b);
  let k;
  if (data.kind === "cdg") {
    report({ stage: "read", percent: 5 });
    report({ stage: "cdg", percent: 25 });
    k = I.importCdg(b, Buffer.from(data.audio), data.name, data.audioName);
  } else if (data.kind === "kar")
    k = I.importKar(b, data.name, data.midi, report);
  else if (data.kind === "kfn")
    k = await I.importKfnAsync(b, data.name, report);
  else throw Error("Unsupported import format");
  if (data.metadata) {
    if (!k.manifest.artist) k.manifest.artist = data.metadata.artist;
    if (!k.manifest.genre && data.metadata.genre)
      k.manifest.genre = String(data.metadata.genre).trim().slice(0, 128);
    if (data.kind === "cdg") k.manifest.title = data.metadata.title;
  }
  report({ stage: "pack", percent: 90 });
  const out = K.encode(k);
  report({ stage: "verify", percent: 94 });
  K.decode(out);
  return out;
}
module.exports = { convert };
