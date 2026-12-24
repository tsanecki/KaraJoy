const fs = require("node:fs");
const path = require("node:path");
const K = require("./kj.cjs");
const I = require("./import.cjs");
const { MAX } = require("./zip.cjs");
const read = (p) => {
  if (fs.statSync(p).size > MAX) throw Error("File exceeds 256 MiB");
  return fs.readFileSync(p);
};
async function run(args) {
  const [cmd, a, b, c] = args;
  if (cmd === "inspect-kar" && a) {
    console.log(
      JSON.stringify(I.inspectKar(read(a), path.basename(a)), null, 2),
    );
    return;
  }
  if (cmd === "inspect-kfn" && a) {
    console.log(
      JSON.stringify(I.inspectKfn(read(a), path.basename(a)), null, 2),
    );
    return;
  }
  if (cmd === "inspect" && a) {
    const k = K.decode(read(a));
    console.log(
      JSON.stringify({ manifest: k.manifest, scene: k.scene }, null, 2),
    );
    return;
  }
  let k, out;
  if (cmd === "kfn" && a && b) {
    k = await I.importKfnAsync(read(a), path.basename(a));
    out = b;
  } else if (cmd === "kar" && a && b) {
    if (c && (c !== "--soundfont" || !args[4] || args.length !== 5))
      throw Error("Usage: kar input.kar output.kj [--soundfont file.sf2]");
    k = I.importKar(
      read(a),
      path.basename(a),
      c
        ? {
            soundfont: require("./midi-audio.cjs").validateBank(
              path.resolve(args[4]),
            ),
          }
        : {},
    );
    out = b;
  } else if (cmd === "cdg" && a && b && c) {
    k = I.importCdg(read(a), read(b), path.basename(a), path.basename(b));
    out = c;
  } else
    throw Error(
      "Usage: kfn input.kfn output.kj | cdg input.cdg audio.mp3 output.kj | kar input.kar output.kj [--soundfont file.sf2] | inspect input.kj | inspect-kfn input.kfn | inspect-kar input.kar",
    );
  fs.writeFileSync(out, K.encode(k), { flag: "wx" });
  console.log(out);
  for (const w of k.manifest.extensions.source?.warnings || []) console.warn(w);
}
if (require.main === module)
  run(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { read };
