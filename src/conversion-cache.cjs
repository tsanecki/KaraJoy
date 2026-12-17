"use strict";
const fs = require("node:fs/promises"),
  path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const K = require("./kj.cjs"),
  { MAX } = require("./zip.cjs");
const MAX_BYTES = 1024 * 1024 * 1024;
function create(root, maxBytes = MAX_BYTES) {
  const file = (key) =>
    path.join(root, createHash("sha256").update(key).digest("hex") + ".kj");
  async function candidate(key) {
    const p = file(key);
    try {
      const st = await fs.stat(p);
      return st.isFile() && st.size <= MAX ? p : null;
    } catch {
      return null;
    }
  }
  async function read(key) {
    const p = await candidate(key);
    if (!p) return null;
    try {
      const b = await fs.readFile(p);
      K.decode(b);
      await fs.utimes(p, new Date(), new Date()).catch(() => {});
      return b;
    } catch (e) {
      if (e.code !== "ENOENT") await fs.rm(p, { force: true }).catch(() => {});
      return null;
    }
  }
  async function prune(keep) {
    const list = [];
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
      if (!entry.isFile() || !/^([a-f0-9]{64})\.kj$/.test(entry.name)) continue;
      const p = path.join(root, entry.name);
      try {
        const st = await fs.stat(p);
        list.push({ p, size: st.size, time: st.mtimeMs });
      } catch {}
    }
    let bytes = list.reduce((n, x) => n + x.size, 0);
    for (const item of list.sort((a, b) => a.time - b.time)) {
      if (bytes <= maxBytes) break;
      if (item.p === keep) continue;
      try {
        await fs.unlink(item.p);
        bytes -= item.size;
      } catch {}
    }
  }
  async function save(key, data) {
    if (data.length > maxBytes)
      throw Error("Plik przekracza limit pamięci podręcznej.");
    await fs.mkdir(root, { recursive: true });
    const target = file(key),
      tmp = target + "." + randomUUID() + ".tmp";
    // Avoid rewriting an identical cache result (for example after playback).
    try {
      const st = await fs.stat(target);
      if (st.size === data.length && (await fs.readFile(target)).equals(data))
        return target;
    } catch {}
    try {
      await fs.writeFile(tmp, data, { flag: "wx", mode: 0o600 });
      await fs.rename(tmp, target);
    } finally {
      await fs.rm(tmp, { force: true }).catch(() => {});
    }
    await prune(target).catch(() => {});
    return target;
  }
  return { read, save, candidate };
}
module.exports = { create, MAX_BYTES };
