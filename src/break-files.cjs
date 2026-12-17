"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { Readable } = require("node:stream");

const allowed = (p) =>
  typeof p === "string" &&
  !p.includes("\0") &&
  path.isAbsolute(p) &&
  /\.(mp3|ogg)$/i.test(p);
const limit = 5000;
function preferences(raw) {
  return {
    enabled: raw?.enabled === true,
    shuffle: raw?.shuffle === true,
    volume: Number.isFinite(raw?.volume)
      ? Math.min(1, Math.max(0, raw.volume))
      : 0.35,
  };
}

// A renderer can reorder known IDs. It cannot provide a path to the stream handler.
function createStore(file) {
  const sources = new Map();
  let saved = new Set();
  function register(p) {
    const id = randomUUID();
    sources.set(id, p);
    return { id, title: path.basename(p), url: "kjmedia://break/" + id };
  }
  function load() {
    let raw = {};
    try {
      raw = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!Array.isArray(raw?.paths)) throw Error("Niepoprawna playlista");
    } catch (e) {
      if (e.code !== "ENOENT")
        throw Error("Nie można odczytać playlisty. " + e.message);
    }
    sources.clear();
    const tracks = (raw.paths || [])
      .filter(allowed)
      .slice(0, limit)
      .map(register);
    saved = new Set(tracks.map((track) => track.id));
    return { ...preferences(raw), tracks };
  }
  function add(paths) {
    if (!Array.isArray(paths)) throw Error("Oczekiwano listy plików");
    const valid = paths.filter(allowed);
    if (valid.length > limit) throw Error("Maksymalnie 5000 plików");
    return valid.map(register);
  }
  function save(raw) {
    const ids = raw?.ids;
    if (
      !Array.isArray(ids) ||
      ids.length > limit ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !sources.has(id))
    )
      throw Error("Niepoprawna lista utworów");
    const data = {
      version: 1,
      ...preferences(raw),
      paths: ids.map((id) => sources.get(id)),
    };
    const tmp = file + "." + randomUUID() + ".tmp";
    try {
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", {
        flag: "wx",
        mode: 0o600,
      });
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    const retained = new Set(ids);
    for (const id of saved) if (!retained.has(id)) sources.delete(id);
    saved = retained;
  }
  async function stream(req, url) {
    const p = sources.get(url.pathname.slice(1));
    if (!p || !["GET", "HEAD"].includes(req.method))
      return new Response(null, { status: 404 });
    try {
      const stat = await fs.promises.stat(p);
      if (!stat.isFile() || !stat.size) throw Error("Brak pliku");
      const size = stat.size,
        range = req.headers.get("range");
      let start = 0,
        end = size - 1;
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (match?.[1]) {
          start = Number(match[1]);
          if (match[2]) end = Math.min(end, Number(match[2]));
        } else if (match?.[2]) start = Math.max(0, size - Number(match[2]));
        else start = size;
        if (!Number.isSafeInteger(start) || start > end || start >= size)
          return new Response(null, {
            status: 416,
            headers: { "Content-Range": "bytes */" + size },
          });
      }
      const headers = {
        "Content-Type": /\.mp3$/i.test(p) ? "audio/mpeg" : "audio/ogg",
        "Accept-Ranges": "bytes",
        "Content-Length": String(end - start + 1),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Access-Control-Allow-Origin": "null",
      };
      if (range)
        headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
      const body =
        req.method === "HEAD"
          ? null
          : Readable.toWeb(fs.createReadStream(p, { start, end }));
      return new Response(body, { status: range ? 206 : 200, headers });
    } catch {
      return new Response(null, { status: 404 });
    }
  }
  return { load, add, save, stream };
}
module.exports = { createStore };
