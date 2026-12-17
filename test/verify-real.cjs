// Usage: node test/verify-real.cjs input1.kfn input2.kfn previous.kj ...
// Supply your own files; original music, video and fonts are not bundled.
const fs = require("node:fs"),
  path = require("node:path"),
  I = require("../src/import.cjs"),
  K = require("../src/kj.cjs");
(async () => {
  for (const file of process.argv.slice(2)) {
    const name = path.basename(file);
    try {
      const input = fs.readFileSync(file);
      if (/\.kj$/i.test(file)) {
        K.decode(input);
        console.log("OLD OK " + name);
        continue;
      }
      const k = K.decode(K.encode(await I.importKfnAsync(input, name)));
      console.log(
        JSON.stringify({
          file: name,
          version: k.manifest.version,
          title: k.manifest.title,
          header: k.manifest.extensions.kfnHeader?.length,
          primary: k.manifest.audio[0].name,
          selection: k.manifest.extensions.kfnAudio.selection,
          tracks: k.manifest.extensions.kfnAudio.tracks,
          media: k.scene.layers.filter((l) => l.mediaEffects).length,
          video: k.scene.layers.filter((l) => l.type === "video").length,
          lyrics: k.scene.layers.filter((l) => l.type === "lyrics").length,
          warnings: k.manifest.extensions.source.warnings,
        }),
      );
    } catch (e) {
      console.error("FAIL " + name + " " + e.message);
      process.exitCode = 1;
    }
  }
})();
