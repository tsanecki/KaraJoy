"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const Q = require("../src/queue.js"),
  S = require("../src/settings.cjs"),
  K = require("../src/kj.cjs");
const { levels, apply } = require("../src/conversion-priority.cjs");
const { convertBackground } = require("../src/background-import.cjs");
const Cache = require("../src/conversion-cache.cjs"),
  { saveWithFallback } = require("../src/conversion-output.cjs");
const { formatPercent, describe } = require("../src/progress.js");
async function directory(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "kj-options-"));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  return root;
}
function sample() {
  const k = K.create("Song", "Artist");
  const id = K.asset(k, "test.mp3", Buffer.from([1, 2, 3]));
  k.manifest.audio.push({ asset: id, role: "primary" });
  return K.encode(k);
}
test("queue conversions default on, medium priority; invalid values normalized and old preference migrates", async (t) => {
  assert.equal(Q.preferences().backgroundConversion, true);
  assert.equal(Q.preferences().conversionPriority, "medium");
  assert.equal(
    Q.preferences({ conversionPriority: "bogus" }).conversionPriority,
    "medium",
  );
  for (const p of ["low", "medium", "high"])
    assert.equal(
      Q.preferences({ conversionPriority: p }).conversionPriority,
      p,
    );
  assert.equal(
    S.normalize({ library: { backgroundConversion: false } }).queue
      .backgroundConversion,
    false,
  );
  const root = await directory(t),
    file = path.join(root, "settings.json"),
    s = S.createStore(file);
  await s.update((v) => ({
    ...v,
    queue: {
      ...v.queue,
      backgroundConversion: false,
      conversionPriority: "low",
    },
  }));
  const r = S.createStore(file);
  await r.load();
  assert.equal(r.get().queue.backgroundConversion, false);
  assert.equal(r.get().queue.conversionPriority, "low");
});
test("all displayed conversion percentages use one decimal digit", () => {
  assert.equal(formatPercent(23.432323), "23,4%");
  assert.equal(formatPercent(80), "80,0%");
  assert.equal(formatPercent(null), "");
  assert.equal(
    describe({
      stage: "video",
      percent: 72.2798,
      index: 1,
      total: 1,
      name: "a",
      seconds: 1,
      duration: 3,
    }).percent,
    "~ 72,3%",
  );
  assert.match(
    describe({
      stage: "video",
      percent: 72,
      index: 1,
      total: 1,
      name: "a",
      seconds: 1,
      duration: 3,
    }).detail,
    /33,3% filmu/,
  );
});
test("setPriority targets only the converting process and high is normal not realtime", () => {
  assert.ok(levels.high < levels.medium && levels.medium < levels.low);
  const calls = [];
  const fake = {
    setPriority: (pid, p) => calls.push([pid, p]),
    getPriority: () => levels.low,
  };
  assert.deepEqual(apply("low", fake), { effective: levels.low });
  assert.deepEqual(calls, [[0, levels.low]]);
  assert.ok(
    apply("medium", {
      setPriority() {
        throw Error("denied");
      },
    }).warning,
  );
});
test("separate converter imports CDG with actual child priority, without changing parent priority", async (t) => {
  const root = await directory(t),
    p = path.join(root, "song.cdg"),
    a = path.join(root, "song.mp3");
  await fs.writeFile(p, Buffer.alloc(24));
  await fs.writeFile(a, "audio");
  const parent = os.getPriority(),
    events = [],
    priority = [];
  const out = await convertBackground(
    { kind: "cdg", p, a, metadata: { artist: "Artist", title: "Title" } },
    (e) => events.push(e),
    "low",
    null,
    null,
    (e) => priority.push(e),
  );
  const k = K.decode(out);
  assert.equal(k.manifest.title, "Title");
  assert.equal(k.manifest.artist, "Artist");
  assert.ok(events.some((e) => e.stage === "verify"));
  assert.equal(os.getPriority(), parent);
  assert.equal(priority.length, 1);
  if (process.platform === "linux" && !priority[0].warning)
    assert.equal(priority[0].effective, levels.low);
});
test("save beside source when enabled, protect existing files and use persistent fallback for failed writes", async (t) => {
  const root = await directory(t),
    cacheRoot = path.join(root, "cache"),
    cache = Cache.create(cacheRoot),
    data = sample();
  const source = path.join(root, "Song.kfn");
  await fs.writeFile(source, "source");
  assert.equal(
    (await saveWithFallback(source, data, false, cache, "x")).state,
    "disabled",
  );
  const saved = await saveWithFallback(source, data, true, cache, "x");
  assert.equal(saved.state, "saved");
  assert.deepEqual(await fs.readFile(saved.path), data);
  assert.equal(
    (await saveWithFallback(source, data, true, cache, "x")).state,
    "exists",
  );
  const fallback = await saveWithFallback(
    path.join(root, "not-writable", "Song.kfn"),
    data,
    true,
    cache,
    "source+sf2",
  );
  assert.equal(fallback.state, "cached");
  assert.deepEqual(await Cache.create(cacheRoot).read("source+sf2"), data);
  assert.equal(await cache.read("different soundfont"), null);
  await fs.writeFile(fallback.path, "damaged");
  assert.equal(await cache.read("source+sf2"), null);
});
test("an unresponsive converter releases the queue and ignores late replies", async (t) => {
  const { EventEmitter } = require("node:events");
  const { create } = require("../src/conversion-manager.cjs");
  const root = await directory(t);
  const started = Promise.withResolvers();
  let child, killed = false, posts = 0;
  const utility = {
    fork() {
      child = new EventEmitter();
      child.kill = () => { killed = true; };
      child.postMessage = () => { posts++; };
      started.resolve();
      return child;
    },
  };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const a = { key: "a", songId: "a" }, b = { key: "b", songId: "b" };
  const manager = create(root, async (spec, report) => {
    if (spec.key === "a") return convertBackground(spec, report, "low", utility);
    assert.ok(killed);
    return Buffer.from("b");
  });
  t.after(() => manager.close());
  manager.retain([a, b]);
  const failure = assert.rejects(manager.get(a), /nie odpowiada/);
  const next = manager.get(b);
  await started.promise;
  t.mock.timers.tick(30_000);
  await failure;
  child.emit("spawn");
  child.emit("message", { done: true });
  assert.equal(posts, 0);
  assert.equal((await next).toString(), "b");
});
test("video progress renews the background converter timeout", async (t) => {
  const { EventEmitter } = require("node:events");
  const child = new EventEmitter(), request = Promise.withResolvers();
  child.kill = () => {};
  child.postMessage = request.resolve;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const result = convertBackground({}, () => {}, "low", {
    fork() {
      queueMicrotask(() => child.emit("spawn"));
      return child;
    },
  });
  const { output } = await request.promise;
  child.emit("message", { priority: { effective: 0 } });
  t.mock.timers.tick(60_000);
  for (const percent of [10, 30, 80]) {
    child.emit("message", { progress: { stage: "video", percent } });
    t.mock.timers.tick(10 * 60_000);
  }
  await fs.writeFile(output, "ok");
  child.emit("message", { done: true });
  assert.equal((await result).toString(), "ok");
});
