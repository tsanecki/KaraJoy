"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { create, supported } = require("../src/conversion-manager.cjs");
const spec = (key, songId = key) => ({ key, songId });
async function fixture(t, convert) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "kj-prefetch-"));
  let states = [];
  const m = create(root, convert, (x) => {
    states = x;
  });
  t.after(async () => {
    await m.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  const wait = async (predicate) => {
    for (let i = 0; i < 200; i++) {
      if (predicate()) return;
      await delay(5);
    }
    assert.fail("Timeout waiting for conversion");
  };
  return { m, root, states: () => states, wait };
}
test("only convertible formats are prefetched", () => {
  assert.ok(["KFN", "CDG", "KAR"].every(supported));
  assert.ok(["KJ", "MP4", "YOUTUBE", "MID"].every((x) => !supported(x)));
});
test("prefetch is serial, reuses verified disk data, and deduplicates foreground demand", async (t) => {
  let calls = [],
    release;
  const { m, root, states, wait } = await fixture(t, async (s, report) => {
    calls.push(s.key);
    report({ stage: "pack", percent: 90 });
    if (s.key === "a") await new Promise((r) => (release = r));
    return Buffer.from(s.key);
  });
  m.retain([spec("a"), spec("a"), spec("b")]);
  await wait(() => !!release);
  const progress = [],
    loading = m.get(spec("a"), (p) => progress.push(p));
  assert.deepEqual(calls, ["a"]);
  assert.equal(states()[0].percent, 90);
  release();
  assert.equal((await loading).toString(), "a");
  await wait(() => states().every((s) => s.state === "ready"));
  assert.equal((await m.get(spec("a"))).toString(), "a");
  assert.deepEqual(calls, ["a", "b"]);
  assert.equal(progress[0].percent, 90);
  const [session] = await fs.readdir(root);
  assert.equal((await fs.readdir(path.join(root, session))).length, 2);
  m.retain([]);
  await wait(() => states().length === 0);
  await m.close();
  assert.deepEqual(await fs.readdir(root), []);
});
test("foreground has priority over pending jobs; reorder and removal are honored", async (t) => {
  let calls = [],
    release;
  const { m, states, wait } = await fixture(t, async (s) => {
    calls.push(s.key);
    if (s.key === "a") await new Promise((r) => (release = r));
    return Buffer.from(s.key);
  });
  m.retain([spec("a"), spec("b"), spec("c"), spec("d")]);
  await wait(() => !!release);
  m.retain([spec("d"), spec("b")]);
  const urgent = m.get(spec("manual"));
  release();
  assert.equal((await urgent).toString(), "manual");
  await wait(() => states().every((s) => s.state === "ready"));
  assert.deepEqual(calls, ["a", "manual", "d", "b"]);
});
test("queue playback requested before prefetch uses the background converter", async (t) => {
  const calls = [];
  const { m } = await fixture(t, async (s, _report, { background }) => {
    calls.push(background);
    if (calls.length === 1) throw Error("converter unavailable");
    return Buffer.from(s.key);
  });
  const first = m.get(spec("a"), undefined, { background: true });
  m.retain([spec("a")]);
  await assert.rejects(first, /unavailable/);
  assert.equal((await m.get(spec("a"), undefined, { background: true })).toString(), "a");
  assert.deepEqual(calls, [true, false]);
});
test("background failure is isolated, foreground retries, fresh fingerprint never reuses stale bytes", async (t) => {
  let failed = false,
    calls = [];
  const { m, states, wait } = await fixture(t, async (s) => {
    calls.push(s.key);
    if (s.key === "old" && !failed) {
      failed = true;
      throw Error("damaged");
    }
    return Buffer.from(s.key);
  });
  m.retain([spec("old", "same"), spec("b")]);
  await wait(() => states().find((s) => s.songId === "b")?.state === "ready");
  assert.equal(states()[0].state, "error");
  assert.equal((await m.get(spec("old", "same"))).toString(), "old");
  assert.equal((await m.get(spec("new", "same"))).toString(), "new");
  assert.deepEqual(calls, ["old", "b", "old", "new"]);
});
test("disabling prefetch drops queued work and a moving foreground waiter survives removal", async (t) => {
  let calls = [],
    release;
  const { m, states, wait } = await fixture(t, async (s) => {
    calls.push(s.key);
    if (s.key === "a") await new Promise((r) => (release = r));
    return Buffer.from(s.key);
  });
  m.retain([spec("a"), spec("b")]);
  await wait(() => !!release);
  const next = m.get(spec("a"));
  m.retain([]);
  release();
  assert.equal((await next).toString(), "a");
  assert.deepEqual(calls, ["a"]);
  assert.deepEqual(states(), []);
});
test("unwritable cache does not block requested playback", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "kj-prefetch-fail-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, "not-a-dir");
  await fs.writeFile(file, "x");
  let state;
  const m = create(
    file,
    async () => Buffer.from("kj"),
    (s) => (state = s),
  );
  t.after(() => m.close());
  m.retain([spec("a")]);
  const data = await m.get(spec("a"));
  assert.equal(data.toString(), "kj");
  assert.equal(state[0].state, "error");
});
test("closing rejects waiters and does not produce a disk file after close", async (t) => {
  let release;
  const { m, root, wait } = await fixture(t, async () => {
    await new Promise((r) => (release = r));
    return Buffer.from("kj");
  });
  m.retain([spec("a")]);
  await wait(() => !!release);
  const pending = m.get(spec("a"));
  const rejected = assert.rejects(pending, /zamykany/);
  await m.close();
  await rejected;
  release();
  await delay(20);
  assert.deepEqual(await fs.readdir(root), []);
});
test("external results are retained on disk after eviction and never deleted by manager", async (t) => {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "kj-prefetch-external-"),
  );
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  let calls = 0,
    states = [];
  const sidecar = path.join(root, "song.kj");
  const m = create(
    path.join(root, "temp"),
    async () => Buffer.from("kj" + ++calls),
    (s) => (states = s),
    async (_s, data) => {
      await fs.writeFile(sidecar, data);
      return sidecar;
    },
  );
  t.after(() => m.close());
  m.retain([spec("a")]);
  for (let i = 0; i < 200 && states[0]?.state !== "ready"; i++) await delay(5);
  assert.equal(states[0]?.state, "ready");
  assert.equal((await m.get(spec("a"))).toString(), "kj1");
  await fs.writeFile(sidecar, "different");
  assert.equal((await m.get(spec("a"))).toString(), "kj2");
  m.retain([]);
  await m.close();
  assert.equal((await fs.readFile(sidecar)).toString(), "kj2");
});
test("a newly added song moved to the front can start while prefetch is busy", async (t) => {
  const Queue = require("../src/queue.js"),
    vm = require("node:vm"),
    src = await fs.readFile(require.resolve("../src/queue-ui.js"), "utf8");
  const calls = [], played = [];
  const first = Promise.withResolvers();
  t.after(() => first.resolve());
  const { m, states, wait } = await fixture(t, async ({ key }) => {
    calls.push(key);
    if (key === "a") await first.promise;
    return Buffer.from(key);
  });
  const button = {}, status = {}, list = { children: [] };
  let update;
  const ui = {
    $: (id) => id === "queue-start" ? button : id === "queue-list" ? list : status,
    window: { kara: {
      retainConversions: async (items) => m.retain(items.map(p => spec(p.songId))),
      onConversionStates: (fn) => { update = fn; },
    } },
    queuePrefs: Queue.preferences(),
    queueLibraryReady: true, sessionDialog: false, operatorBusy: false,
    document: {}, pitch: { prepare: async () => {} }, queueMicrotask,
  };
  vm.runInNewContext(
    src.slice(src.indexOf("let conversionKey"), src.indexOf("function deferCurrent(")) +
    src.slice(src.indexOf("function startQueue("), src.indexOf('$("transport-defer").onclick')),
    ui,
  );
  const q = ui.performanceQueue = Queue.create({
    pause() {},
    change(s) { ui.syncConversions(s); update(states()); },
    load: async (p) => {
      const result = await m.get(spec(p.songId), undefined, { background: true });
      assert.equal(result.toString(), p.songId);
    },
    play: (p) => played.push(p.songId),
    prefs: () => ({ seconds: 0 }),
  });
  for (const id of ["a", "b", "c", "d", "e", "new"])
    q.add({ id, title: id, format: "KFN" });
  assert.equal(states().length, 5);
  const items = q.snapshot().pending;
  q.reorder(items.at(-1).id, items[0].id);
  assert.equal(states()[0].songId, "new");
  assert.equal(states()[0].state, "queued");
  assert.equal(button.disabled, false);
  button.onclick();
  assert.equal(q.phase(), "loading");
  first.resolve();
  await wait(() => q.phase() === "playing");
  assert.deepEqual(played, ["new"]);
  await wait(() => states().every(s => s.state === "ready"));
  assert.deepEqual(calls, ["a", "new", "b", "c", "d", "e"]);
});
