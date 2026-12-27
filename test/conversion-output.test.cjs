const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const K = require("../src/kj.cjs"),
  S = require("../src/settings.cjs"),
  V = require("../src/library-view.js"),
  { saveConverted } = require("../src/conversion-output.cjs"),
  { describe } = require("../src/progress.js");
async function dir(t) {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), "kj-output-"));
  t.after(() => fs.rm(d, { recursive: true, force: true }));
  return d;
}
function convert(data) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, "../src/import-worker.cjs"), {
      workerData: data,
    });
    w.on("message", (m) => {
      if (m.error) reject(Error(m.error));
      else if (m.out) resolve(K.decode(Buffer.from(m.out)));
    });
    w.on("error", reject);
    w.on("exit", (c) => {
      if (c) reject(Error("worker " + c));
    });
  });
}
function sample() {
  const k = K.create("Song", "Artist");
  const id = K.asset(k, "test.mp3", Buffer.from([1, 2, 3]));
  k.manifest.audio.push({ asset: id, role: "primary" });
  return k;
}
test("export setting is strictly opt-in, migrates old settings, keeps export choice after retiring direct playback", async (t) => {
  const d = await dir(t),
    file = path.join(d, "settings.json");
  await fs.writeFile(
    file,
    JSON.stringify({ library: { doubleClick: "play" } }),
  );
  let s = S.createStore(file);
  await s.load();
  assert.deepEqual(s.get().library, {
    doubleClick: "queue",
    saveConverted: false,
    position: "left",
  });
  for (const x of [undefined, null, 0, 1, "true", false])
    assert.equal(V.preferences({ saveConverted: x }).saveConverted, false);
  await s.update((v) => ({
    ...v,
    library: { ...v.library, saveConverted: true },
  }));
  s = S.createStore(file);
  await s.load();
  assert.deepEqual(s.get().library, {
    doubleClick: "queue",
    saveConverted: true,
    position: "left",
  });
  await s.update((v) => ({
    ...v,
    library: { ...v.library, doubleClick: "queue" },
  }));
  s = S.createStore(file);
  await s.load();
  assert.deepEqual(s.get().library, {
    doubleClick: "queue",
    saveConverted: true,
    position: "left",
  });
  await s.update((v) => ({
    ...v,
    library: { ...v.library, saveConverted: false },
  }));
  s = S.createStore(file);
  await s.load();
  assert.equal(s.get().library.saveConverted, false);
});
for (const kind of ["kfn", "cdg"])
  test(`${kind} worker conversion plays in memory by default, exports validated KJ only when enabled`, async (t) => {
    const d = await dir(t),
      source = path.join(d, "Artist - Song." + kind),
      b =
        kind === "kfn"
          ? await fs.readFile(path.join(__dirname, "../examples/demo.kfn"))
          : Buffer.alloc(24);
    await fs.writeFile(source, b);
    const k = await convert({
      kind,
      b,
      name: path.basename(source),
      ...(kind === "cdg"
        ? { audio: Buffer.from("abc"), audioName: "Artist - Song.mp3" }
        : {}),
    });
    k.manifest.artist = "Artist";
    k.manifest.title = "Song";
    const events = [];
    assert.deepEqual(
      await saveConverted(source, k, false, (e) => events.push(e)),
      { state: "disabled" },
    );
    assert.deepEqual(await fs.readdir(d), [path.basename(source)]);
    assert.deepEqual(events, []);
    const o = await saveConverted(source, k, true, (e) => events.push(e));
    assert.equal(o.state, "saved");
    assert.equal(o.path, path.join(d, "Artist - Song.kj"));
    const saved = K.decode(await fs.readFile(o.path));
    const marker = kind === "kfn"
      ? "source-26e34c48c3e6e21b.xxh64"
      : "source-bb3302e8a9608868.xxh64";
    assert.deepEqual(saved.files.get(marker), Buffer.alloc(0));
    assert.deepEqual(saved.manifest, k.manifest);
    assert.deepEqual(saved.scene, k.scene);
    assert.deepEqual(await fs.readFile(source), b);
    assert.deepEqual(events, [{ stage: "save", percent: 97 }]);
    assert.match(
      describe({ stage: "done", percent: 100, output: o }).detail,
      /zapisany/,
    );
  });
test("existing KJ is never overwritten, including simultaneous exports", async (t) => {
  const d = await dir(t),
    source = path.join(d, "song.kfn"),
    target = path.join(d, "song.kj");
  const original = Buffer.from("existing file");
  await fs.writeFile(target, original);
  assert.equal((await saveConverted(source, sample(), true)).state, "exists");
  assert.deepEqual(await fs.readFile(target), original);
  await fs.unlink(target);
  const result = await Promise.all([
    saveConverted(source, sample(), true),
    saveConverted(source, sample(), true),
  ]);
  assert.deepEqual(result.map((x) => x.state).sort(), ["exists", "saved"]);
  assert.equal(K.decode(await fs.readFile(target)).manifest.title, "Song");
});
test("export failure preserves the playable conversion and reports truthful progress", async (t) => {
  const d = await dir(t),
    k = sample(),
    o = await saveConverted(path.join(d, "absent", "song.cdg"), k, true);
  assert.equal(o.state, "error");
  assert.equal(K.validate(k), k);
  assert.match(
    describe({ stage: "done", percent: 100, output: o }).detail,
    /nie udało się/,
  );
  assert.match(
    describe({ stage: "done", percent: 100, output: { state: "disabled" } })
      .detail,
    /bez zapisu/,
  );
  assert.match(
    describe({
      stage: "done",
      percent: 100,
      output: { state: "exists", path: "x.kj" },
    }).detail,
    /bez zmian/,
  );
});

test("main IPC honors export setting for library playback and legacy open without a save dialog", async (t) => {
  const root = await dir(t),
    songs = path.join(root, "songs"),
    config = path.join(root, "config");
  await fs.mkdir(songs);
  await fs.mkdir(config);
  const source = path.join(songs, "demo.kfn"),
    audio = path.join(songs, "Artist - Title.mp3"),
    cdg = path.join(songs, "Artist - Title.cdg");
  await fs.copyFile(path.join(__dirname, "../examples/demo.kfn"), source);
  await fs.writeFile(audio, "abc");
  await fs.writeFile(cdg, Buffer.alloc(24));
  await fs.writeFile(
    path.join(config, "settings.json"),
    JSON.stringify({ directories: [songs] }),
  );
  const Module = require("node:module"),
    original = Module._load,
    handlers = new Map(),
    events = [];
  let ready, main, selected;
  class Window {
    constructor() {
      main = this;
      this.webContents = {
        setWindowOpenHandler() {},
        on() {},
        once() {},
        send(name, d) {
          events.push({ name, d });
        },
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
      getPath: () => config,
      quit() {
        appEvents.emit("quit");
      },
    }),
    BrowserWindow: Window,
    dialog: {
      showOpenDialog: async () => ({ canceled: false, filePaths: [selected] }),
      showSaveDialog: async () => {
        throw Error("unexpected save dialog");
      },
    },
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), on() {} },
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
  const invoke = (name, ...args) =>
      handlers.get(name)({ sender: main.webContents }, ...args),
    done = () =>
      events
        .filter((x) => x.name === "import-progress" && x.d.stage === "done")
        .at(-1)?.d.output;
  assert.equal((await invoke("settings:get")).library.saveConverted, false);
  const library = await invoke("library:scan"),
    kfn = library.songs.find((s) => s.format === "KFN"),
    cd = library.songs.find((s) => s.format === "CDG");
  assert.ok(kfn && cd);
  const beforePrefetch = events.filter(
    (x) => x.name === "import-progress",
  ).length;
  await invoke("conversion:retain", [
    { songId: kfn.id },
    { songId: cd.id },
    { songId: kfn.id },
  ]);
  const states = () =>
    events.filter((x) => x.name === "conversion:states").at(-1)?.d || [];
  for (let i = 0; i < 1000 && !states().every((s) => s.state === "ready"); i++)
    await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(
    states().map((x) => [x.songId, x.state]),
    [
      [kfn.id, "ready"],
      [cd.id, "ready"],
    ],
  );
  assert.equal(
    events.filter((x) => x.name === "import-progress").length,
    beforePrefetch,
  );
  assert.equal(
    await fs
      .stat(path.join(config, "conversion-temp"))
      .then((s) => s.isDirectory()),
    true,
  );
  const beforeLoad = events.length;
  await invoke("library:play", kfn.id);
  assert.equal(
    events
      .slice(beforeLoad)
      .some((x) => x.name === "import-progress" && x.d.stage === "pack"),
    false,
  );
  assert.equal(done().state, "disabled");
  await assert.rejects(fs.stat(path.join(songs, "demo.kj")), {
    code: "ENOENT",
  });
  await invoke("settings:library", {
    doubleClick: "queue",
    saveConverted: true,
  });
  await fs.writeFile(audio, "changed audio");
  const beforeChanged = events.length;
  const loaded = await invoke("library:play", cd.id);
  assert.ok(
    events
      .slice(beforeChanged)
      .some((x) => x.name === "import-progress" && x.d.stage === "pack"),
  );
  assert.equal(done().state, "saved");
  const output = path.join(songs, "Artist - Title.kj");
  assert.equal(
    K.decode(await fs.readFile(output)).manifest.title,
    loaded.manifest.title,
  );
  assert.equal(loaded.manifest.artist, "Artist");
  await invoke("library:play", cd.id);
  assert.equal(done().state, "exists");
  const scanned = await invoke("library:scan"),
    kj = scanned.songs.find((s) => s.format === "KJ");
  assert.ok(kj);
  const before = events.length;
  await invoke("library:play", kj.id);
  assert.equal(events.length, before);
  selected = source;
  await invoke("open", "kfn");
  assert.equal(done().state, "saved");
  const matched = await invoke("queue:resolve-song", kfn.id);
  assert.equal(matched.format, "KJ");
  assert.equal(matched.path, path.join(songs, "demo.kj"));
  assert.equal((await invoke("queue:add-file", source)).id, matched.id);
  const beforeMatched = events.filter((x) => x.name === "import-progress").length;
  const preview = await invoke("library:play", matched.id, matched.path, true);
  assert.equal(events.filter((x) => x.name === "import-progress").length, beforeMatched);
  assert.equal(await invoke("queue:source-missing", preview.base), false);
  await fs.unlink(matched.path);
  assert.equal(await invoke("queue:source-missing", preview.base), true);
  assert.deepEqual(await invoke("library:play", matched.id, matched.path, true), { missing: true });
  assert.deepEqual(await invoke("library:play", "restored", matched.path, true), { missing: true });
  assert.equal(await invoke("queue:resolve-song", kfn.id), null);
  assert.equal((await invoke("queue:add-file", source)).format, "KFN");
  await invoke("settings:library", {
    doubleClick: "queue",
    saveConverted: false,
  });
  await invoke("open", "kfn");
  assert.equal(done().state, "disabled");
  await assert.rejects(fs.stat(path.join(songs, "demo.kj")), {
    code: "ENOENT",
  });
  await invoke("settings:queue", {
    backgroundConversion: false,
    conversionPriority: "low",
  });
  assert.deepEqual(states(), []);
  assert.equal(
    (await invoke("settings:get")).queue.backgroundConversion,
    false,
  );
  await invoke("settings:library", { saveConverted: true });
  const second = path.join(songs, "Fresh.cdg");
  await fs.writeFile(second, Buffer.alloc(24));
  await fs.writeFile(path.join(songs, "Fresh.mp3"), "audio");
  const fresh = await invoke("queue:add-file", second);
  await invoke("conversion:retain", [
    { songId: fresh.id, sourcePath: fresh.path },
  ]);
  assert.deepEqual(states(), []);
  const foregroundBefore = events.filter(
    (x) => x.name === "import-progress",
  ).length;
  await invoke("settings:queue", {
    backgroundConversion: true,
    conversionPriority: "low",
  });
  for (let i = 0; i < 200 && states()[0]?.state !== "ready"; i++)
    await new Promise((r) => setTimeout(r, 10));
  assert.equal(states()[0]?.state, "ready");
  const sidecar = path.join(songs, "Fresh.kj");
  assert.equal(
    K.decode(await fs.readFile(sidecar)).manifest.title,
    fresh.title,
  );
  assert.equal(
    events.filter((x) => x.name === "import-progress").length,
    foregroundBefore,
  );
  await invoke("conversion:retain", []);
  assert.ok((await fs.stat(sidecar)).isFile());
  await fs.unlink(path.join(songs, "Fresh.mp3"));
  assert.deepEqual(await invoke("library:play", fresh.id, fresh.path, true), { missing: true });
  await fs.unlink(kj.path);
  const rescanned = await invoke("library:scan");
  assert.ok(!rescanned.songs.some((song) => song.id === kj.id));
  assert.deepEqual(await invoke("library:play", kj.id, undefined, true), { missing: true });
  await assert.rejects(invoke("library:play", kj.id), /nie ma w bibliotece/);
});
