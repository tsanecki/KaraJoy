"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

// A single conversion lane, shared by prefetch and foreground playback.
// Keep only the next few performances on disk; never hold their KJ buffers in RAM.
const LOOKAHEAD = 5;
const supported = (format) => ["KFN", "CDG", "KAR"].includes(format);
function create(root, convert, notify = () => {}, store = async () => null) {
  const jobs = new Map();
  let order = [],
    active = null,
    closed = false,
    dirPromise = null,
    writing = null;
  const stamp = async (p) => {
    const s = await fs.stat(p);
    return JSON.stringify([s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs]);
  };
  const directory = () =>
    dirPromise ||
    (dirPromise = fs
      .mkdir(root, { recursive: true })
      .then(() => fs.mkdtemp(path.join(root, "session-")))
      .catch((e) => {
        dirPromise = null;
        throw e;
      }));
  function publish() {
    if (!closed)
      notify(
        order
          .map((key) => jobs.get(key))
          .filter(Boolean)
          .map((j) => ({
            songId: j.spec.songId,
            state: j.state,
            stage: j.progress?.stage ?? null,
            percent: j.progress?.percent ?? null,
            ...(j.error ? { error: j.error.message } : {}),
          })),
      );
  }
  function remove(j) {
    jobs.delete(j.spec.key);
    if (j.file && j.owned) fs.rm(j.file, { force: true }).catch(() => {});
  }
  function prune() {
    for (const j of jobs.values())
      if (!j.kept && !j.waiters.length && !j.readers && j !== active) remove(j);
  }
  function make(spec) {
    const j = {
      spec,
      state: "queued",
      kept: false,
      waiters: [],
      readers: 0,
      progress: null,
      file: null,
      owned: true,
      stamp: null,
      error: null,
    };
    jobs.set(spec.key, j);
    return j;
  }
  function retain(specs) {
    if (closed) return;
    for (const j of jobs.values()) j.kept = false;
    order = [];
    for (const spec of specs) {
      if (order.includes(spec.key)) continue;
      const j = jobs.get(spec.key) || make(spec);
      j.spec.songId = spec.songId;
      j.kept = true;
      order.push(spec.key);
    }
    prune();
    publish();
    pump();
  }
  function announce(j, p) {
    j.progress = p;
    for (const w of j.waiters) w.report(p);
    publish();
  }
  function pump() {
    if (closed || active) return;
    const j =
      [...jobs.values()].find(
        (x) => x.state === "queued" && x.waiters.length,
      ) || order.map((k) => jobs.get(k)).find((x) => x?.state === "queued");
    if (!j) return;
    active = j;
    j.state = "converting";
    publish();
    (async () => {
      try {
        const data = await convert(j.spec, (p) => announce(j, p), {
          background: j.waiters.every((w) => w.background),
        });
        if (closed)
          throw Error("Konwersja zakończona przy zamykaniu programu.");
        if (j.kept) {
          // The complete verified container is written before publishing ready.
          try {
            writing = (async () => {
              const external = await store(j.spec, data, (p) => announce(j, p));
              if (external) {
                j.owned = false;
                return external;
              }
              const dir = await directory();
              const file = path.join(dir, randomUUID() + ".kj");
              try {
                await fs.writeFile(file, data, { flag: "wx", mode: 0o600 });
                return file;
              } catch (e) {
                await fs.rm(file, { force: true }).catch(() => {});
                throw e;
              }
            })();
            j.file = await writing;
            j.stamp = await stamp(j.file);
          } catch (e) {
            if (j.file && j.owned)
              fs.rm(j.file, { force: true }).catch(() => {});
            j.file = null;
            j.stamp = null;
            j.owned = true;
            if (!j.waiters.length) throw e;
          } finally {
            writing = null;
          }
        }
        j.state = j.file ? "ready" : j.kept ? "error" : "queued";
        if (j.state === "error")
          j.error = Error("Nie udało się zapisać pliku tymczasowego.");
        const waiters = j.waiters.splice(0);
        for (const w of waiters) w.resolve(data);
      } catch (e) {
        j.state = "error";
        j.error = e;
        for (const w of j.waiters.splice(0)) w.reject(e);
      } finally {
        active = null;
        prune();
        publish();
        pump();
      }
    })();
  }
  async function get(spec, report = () => {}, { background = false } = {}) {
    if (closed) throw Error("Program jest zamykany.");
    let j = jobs.get(spec.key) || make(spec);
    if (j.state === "ready") {
      j.readers++;
      try {
        if (j.stamp !== (await stamp(j.file)))
          throw Error("Cached output changed");
        const data = await fs.readFile(j.file);
        j.readers--;
        prune();
        return data;
      } catch {
        j.readers--;
        const file = j.file;
        j.file = null;
        j.state = "queued";
        if (file && j.owned) fs.rm(file, { force: true }).catch(() => {});
        j.owned = true;
        j.stamp = null;
      }
    }
    if (j.state === "error") {
      j.state = "queued";
      j.error = null;
      j.progress = null;
      background = false;
    }
    return new Promise((resolve, reject) => {
      j.waiters.push({ resolve, reject, report, background });
      if (j.progress) report(j.progress);
      pump();
    });
  }
  async function close() {
    closed = true;
    for (const j of jobs.values())
      for (const w of j.waiters.splice(0))
        w.reject(Error("Program jest zamykany."));
    if (writing) await writing.catch(() => {});
    if (dirPromise)
      await dirPromise
        .then((dir) => fs.rm(dir, { recursive: true, force: true }))
        .catch(() => {});
    jobs.clear();
    order = [];
  }
  return { retain, get, close };
}
module.exports = { LOOKAHEAD, supported, create };
