const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { session } = require("./queue.js");
const MAX = 4 * 1024 * 1024;
const empty = () => ({ version: 1, entries: [] });
function read(file) {
  const fd = fs.openSync(file, "r");
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX)
      throw Error("Plik kolejki jest zbyt duży lub nie jest zwykłym plikiem.");
    const buf = Buffer.alloc(stat.size + 1);
    let n = 0,
      r;
    while (
      n < buf.length &&
      (r = fs.readSync(fd, buf, n, buf.length - n, null)) > 0
    )
      n += r;
    if (n > MAX || n !== stat.size)
      throw Error("Plik kolejki zmienił się podczas odczytu.");
    return session(JSON.parse(buf.subarray(0, n).toString("utf8")));
  } finally {
    fs.closeSync(fd);
  }
}
function write(file, data) {
  const clean = session(data),
    text = JSON.stringify(clean, null, 2) + "\n";
  if (Buffer.byteLength(text) > MAX)
    throw Error("Plik kolejki jest zbyt duży.");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(tmp, text, { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return clean;
}
function createStore(file) {
  return {
    load() {
      try {
        return { data: read(file), warning: null };
      } catch (e) {
        return {
          data: empty(),
          warning:
            e.code === "ENOENT"
              ? null
              : "Nie można odczytać zapisanej kolejki: " + e.message,
        };
      }
    },
    save: (data) => write(file, data),
  };
}
module.exports = { read, write, createStore, MAX };
