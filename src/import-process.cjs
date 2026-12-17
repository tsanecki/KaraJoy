"use strict";
// Dedicated Electron utility process (or Node child in tests). The parent
// sends only validated paths; media never travels over the IPC channel.
const fs = require("node:fs/promises"),
  path = require("node:path");
const { MAX } = require("./zip.cjs");
const { apply } = require("./conversion-priority.cjs");
const { convert } = require("./import-conversion.cjs");
const K = require("./kj.cjs");
const port = process.parentPort;
const send = (message) =>
  port ? port.postMessage(message) : process.send(message);
const read = async (p) => {
  if ((await fs.stat(p)).size > MAX) throw Error("Plik przekracza 256 MiB");
  return fs.readFile(p);
};
async function run({ spec, output, priority }) {
  try {
    send({ priority: apply(priority) });
    const { kind, p, a, midi, metadata, cachePath } = spec;
    let out;
    if (cachePath) {
      try {
        out = await read(cachePath);
        K.decode(out);
        await fs.utimes(cachePath, new Date(), new Date()).catch(() => {});
        send({ progress: { stage: "verify", percent: 94 } });
      } catch {
        out = null;
      }
    }
    if (!out)
      out = await convert(
        {
          kind,
          b: await read(p),
          name: path.basename(p),
          midi,
          metadata,
          ...(a ? { audio: await read(a), audioName: path.basename(a) } : {}),
        },
        (progress) => send({ progress }),
      );
    await fs.writeFile(output, out, { flag: "wx", mode: 0o600 });
    send({ done: true });
  } catch (e) {
    send({ error: e.message });
  }
}
if (port) port.once("message", (e) => run(e.data));
else process.once("message", run);
