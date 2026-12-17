const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Q = require("../src/queue.js");
const S = require("../src/queue-session.cjs");
const song = (id) => ({
  id,
  artist: "Artist",
  title: "Song " + id,
  format: "KJ",
});
const make = (persist = () => {}, more = {}) =>
  Q.create({
    prefs: () => ({ mode: "manual" }),
    load: async () => {},
    play: async () => {},
    pause: () => {},
    persist,
    ...more,
  });
function folder(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "kj-session-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
test("session records edits without re-render, duplicate songs, drag reorder and deletion", () => {
  const events = [],
    q = make((d) => events.push(d));
  q.add(song("a"), { singer: "Ada", rate: 90, key: -2 });
  q.add(song("a"), { singer: "Jan" });
  const [a, b] = q.snapshot().pending;
  q.edit(b.id, { singer: " Janek ", rate: 112, key: 4 }, false);
  q.reorder(b.id, a.id);
  assert.deepEqual(
    events.at(-1).entries.map((x) => [x.songId, x.singer, x.rate, x.key]),
    [
      ["a", "Janek", 112, 4],
      ["a", "Ada", 90, -2],
    ],
  );
  q.remove(a.id);
  assert.equal(events.at(-1).entries.length, 1);
  q.remove(b.id);
  assert.deepEqual(events.at(-1), { version: 1, entries: [] });
});
test("closing in loading, waiting or playing restores current first without autoplay or extra write", async () => {
  let release;
  const events = [],
    q = make((d) => events.push(d), {
      load: () => new Promise((r) => (release = r)),
    });
  q.add(song("a"), { singer: "Ada", rate: 90, key: 2 });
  q.add(song("b"));
  const start = q.next();
  assert.equal(q.phase(), "loading");
  const loading = q.saved();
  release();
  await start;
  const waiting = q.saved();
  await q.start();
  const playing = q.saved();
  assert.deepEqual(loading, waiting);
  assert.deepEqual(waiting, playing);
  for (const data of [loading, waiting, playing]) {
    const calls = [],
      restored = make((d) => calls.push(d), {
        load: async () => {
          throw Error("must not load");
        },
        play: async () => {
          throw Error("must not play");
        },
      });
    assert.equal(restored.restore(data, false), true);
    assert.equal(restored.phase(), "idle");
    assert.deepEqual(restored.saved(), data);
    assert.equal(restored.snapshot().current, null);
    await restored.tick();
    assert.deepEqual(calls, []);
  }
});
test("deferral persists new order, finished or skipped songs are removed, empty completion saved", async () => {
  const events = [],
    q = make((d) => events.push(d));
  q.add(song("a"));
  q.add(song("b"));
  q.add(song("c"));
  await q.next();
  await q.start();
  await q.defer();
  assert.deepEqual(
    events.at(-1).entries.map((x) => x.songId),
    ["b", "a", "c"],
  );
  await q.start();
  await q.next();
  assert.deepEqual(
    events.at(-1).entries.map((x) => x.songId),
    ["a", "c"],
  );
  await q.start();
  await q.next();
  await q.start();
  await q.next();
  assert.deepEqual(events.at(-1).entries, []);
});
test("countdown emits no extra persistence, failed song remains, invalid or active import cannot replace", async () => {
  let now = 0;
  const writes = [],
    q = make((d) => writes.push(d), {
      prefs: () => ({ mode: "auto", seconds: 20 }),
      now: () => now,
    });
  q.add(song("a"));
  await q.next();
  for (let i = 0; i < 20; i++) {
    now += 200;
    await q.tick();
  }
  assert.equal(writes.length, 1);
  assert.equal(q.restore({ version: 1, entries: [] }), false);
  q.fail("missing");
  assert.equal(q.saved().entries[0].songId, "a");
  q.stop();
  const before = q.saved();
  assert.throws(() => q.restore({ version: 1, entries: [null] }));
  assert.deepEqual(q.saved(), before);
});
test("atomic store roundtrip, empty session, malformed data never overwrite good file", (t) => {
  const d = folder(t),
    file = path.join(d, "config", "queue-session.json"),
    store = S.createStore(file),
    q = make((data) => store.save(data));
  assert.deepEqual(store.load(), {
    data: { version: 1, entries: [] },
    warning: null,
  });
  q.add(song("a"), { singer: "Żaneta", rate: 83, key: -4 });
  q.add(song("a"), { singer: "Jan" });
  const before = fs.readFileSync(file, "utf8");
  assert.throws(() => store.save({ version: 2, entries: [] }));
  assert.equal(fs.readFileSync(file, "utf8"), before);
  assert.deepEqual(S.createStore(file).load().data, q.saved());
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["queue-session.json"]);
  q.remove(1);
  q.remove(2);
  assert.deepEqual(store.load().data.entries, []);
});
test("corrupt and oversized queue files give explicit error without modifying source", (t) => {
  const d = folder(t),
    file = path.join(d, "bad.kjq");
  fs.writeFileSync(file, "broken");
  const result = S.createStore(file).load();
  assert.ok(result.warning);
  assert.deepEqual(result.data.entries, []);
  assert.equal(fs.readFileSync(file, "utf8"), "broken");
  assert.throws(() => S.read(file));
  fs.truncateSync(file, S.MAX + 1);
  assert.throws(() => S.read(file), /zbyt duży/);
});
test("import/export validates bounds, formats and strips untrusted path and playback state", (t) => {
  const d = folder(t),
    file = path.join(d, "party.kjq"),
    q = make();
  q.add(song("a"));
  const data = q.saved();
  data.entries[0].path = "/private/file";
  data.entries[0].currentTime = 99;
  S.write(file, data);
  const imported = S.read(file);
  assert.equal("path" in imported.entries[0], false);
  assert.equal("currentTime" in imported.entries[0], false);
  for (const patch of [
    { songId: "" },
    { format: "EXE" },
    { rate: 126 },
    { key: -7 },
    { singer: 1 },
  ])
    assert.throws(() =>
      S.write(file, {
        version: 1,
        entries: [{ ...data.entries[0], ...patch }],
      }),
    );
  assert.deepEqual(S.read(file), imported);
});
test("main IPC autosaves, exports, validates and confirms replacement; audience cannot access", async (t) => {
  const d = folder(t),
    Module = require("node:module"),
    original = Module._load,
    handlers = new Map(),
    listeners = new Map();
  let ready,
    main,
    selected = path.join(d, "export.kjq"),
    response = 1;
  class Window {
    constructor() {
      main = this;
      this.webContents = {
        setWindowOpenHandler() {},
        on() {},
        once() {},
        send() {},
      };
    }
    on() {}
    loadFile() {}
    isDestroyed() {
      return false;
    }
  }
  const appEvents = new (require("node:events").EventEmitter)();
  const electron = {
    app: Object.assign(appEvents, {
      whenReady: () => ({
        then: (fn) => {
          ready = fn;
        },
      }),
      getPath: () => d,
      quit() {
        appEvents.emit("quit");
      },
    }),
    BrowserWindow: Window,
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [selected] }),
      showSaveDialog: async () => ({ canceled: false, filePath: selected }),
      showMessageBox: async () => ({ response }),
    },
    ipcMain: {
      handle: (n, f) => handlers.set(n, f),
      on: (n, f) => listeners.set(n, f),
    },
    protocol: { registerSchemesAsPrivileged() {}, handle() {} },
    screen: {},
  };
  const mainPath = require.resolve("../src/main.cjs");
  try {
    Module._load = function (name, ...args) {
      return name === "electron"
        ? electron
        : original.call(this, name, ...args);
    };
    require(mainPath);
  } finally {
    Module._load = original;
  }
  t.after(() => delete require.cache[mainPath]);
  await ready();
  assert.ok(appEvents.listenerCount("before-quit") > 0);
  t.after(async () => {
    let prevented = false;
    const quit = require("node:events").once(appEvents, "quit", {
      signal: AbortSignal.timeout(5000),
    });
    appEvents.emit("before-quit", {
      preventDefault() {
        prevented = true;
      },
    });
    assert.equal(prevented, true);
    await quit;
    // The second quit request must pass through without another cleanup cycle.
    appEvents.emit("before-quit", {
      preventDefault() {
        assert.fail("recursive quit");
      },
    });
  });
  const sync = (n, data, sender = main.webContents) => {
      const e = { sender };
      listeners.get(n)(e, data);
      return e.returnValue;
    },
    invoke = (n, ...args) =>
      handlers.get(n)({ sender: main.webContents }, ...args);
  const q = make();
  q.add(song("a"));
  assert.deepEqual(sync("queue-session:get").data.entries, []);
  assert.deepEqual(sync("queue-session:save", q.saved()), { ok: true });
  assert.deepEqual(sync("queue-session:get").data, q.saved());
  assert.ok(sync("queue-session:get", null, {}).error);
  assert.equal(await invoke("queue-session:confirm-clear", 1), false);
  await assert.rejects(invoke("queue-session:confirm-clear", 0));
  await assert.rejects(
    handlers.get("queue-session:confirm-clear")({ sender: {} }, 1),
  );
  assert.equal(await invoke("queue-session:export", q.saved()), true);
  assert.equal(await invoke("queue-session:import", true), null);
  response = 0;
  assert.equal(await invoke("queue-session:confirm-clear", 1), true);
  assert.deepEqual(await invoke("queue-session:import", true), q.saved());
  fs.writeFileSync(selected, "invalid");
  await assert.rejects(invoke("queue-session:import", true));
  assert.deepEqual(sync("queue-session:get").data, q.saved());
});

test("clear pending is saved once, leaves an empty session and is a no-op on empty queue", () => {
  const writes = [],
    q = make((d) => writes.push(d));
  q.add(song("a"));
  q.add(song("b"));
  const before = writes.length;
  assert.equal(q.clearPending(), 2);
  assert.deepEqual(q.saved().entries, []);
  assert.equal(writes.length, before + 1);
  assert.equal(q.clearPending(), 0);
  assert.equal(writes.length, before + 1);
});
test("clear pending preserves current, phase and countdown without pausing", async () => {
  let pauses = 0,
    now = 0;
  const writes = [],
    q = make((d) => writes.push(d), {
      pause: () => pauses++,
      now: () => now,
      prefs: () => ({ mode: "auto", seconds: 20 }),
    });
  q.add(song("a"), { singer: "Ada", rate: 90, key: 2 });
  q.add(song("b"));
  await q.next();
  now = 5000;
  const before = q.snapshot(),
    p = pauses;
  assert.equal(q.clearPending(), 1);
  assert.deepEqual(q.snapshot(), { ...before, pending: [] });
  assert.equal(pauses, p);
  assert.equal(writes.at(-1).entries.length, 1);
  await q.start();
  q.add(song("c"));
  const playing = q.snapshot();
  assert.equal(q.clearPending(), 1);
  assert.deepEqual(q.snapshot(), { ...playing, pending: [] });
  assert.equal(pauses, p);
  await q.next();
  assert.equal(q.phase(), "idle");
  assert.deepEqual(writes.at(-1).entries, []);
});
