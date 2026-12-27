const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  protocol,
  screen,
  utilityProcess,
} = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const nativeFs = require("node:fs");
const { Readable } = require("node:stream");
const { randomUUID } = require("node:crypto");
const { Worker } = require("node:worker_threads");
const K = require("./kj.cjs");
const LyricPreferences = require("./lyric-preferences.js");
const { MAX } = require("./zip.cjs");
const MilkDrop = require("./milkdrop.js");
// Both windows participate in playback even when another app covers the DJ.
if (process.platform === "win32") {
  app.commandLine.appendSwitch("disable-renderer-backgrounding");
  app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
}
protocol.registerSchemesAsPrivileged([
  {
    scheme: "kjmedia",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);
let main,
  audience,
  current = null;
const Sessions = require("./queue-session.cjs");
let queueSession;
const Fullscreen = require("./audience-window.cjs");
const Queue = require("./queue.js");
let ticker = { text: "", position: "bottom" };
let announcement = null;
const { createStore } = require("./settings.cjs");
const MidiAudio = require("./midi-audio.cjs");
const { saveWithFallback } = require("./conversion-output.cjs");
const Library = require("./library.cjs");
const LibraryView = require("./library-view.js");
let refreshPrefetch = () => {};
let settings,
  catalog = new Map(),
  externalCatalog = new Map(),
  scanJob = null,
  revision = 0,
  libraryState = null,
  libraryWatchers = new Map(),
  libraryWatchTimers = new Map(),
  libraryUpdateQueue = Promise.resolve();
const Singers = require("./singers.js");
const cacheFile = () =>
  path.join(app.getPath("userData"), "library-index.json");
function stopLibraryWatchers() {
  for (const w of libraryWatchers.values()) w.close();
  libraryWatchers.clear();
  for (const t of libraryWatchTimers.values()) clearTimeout(t);
  libraryWatchTimers.clear();
}
function under(p, dir) {
  return p === dir || p.startsWith(dir + path.sep);
}
function setLibraryWatchers(state) {
  if (!state) return;
  const wanted = new Set(state.directories.map((x) => x.path)),
    ignored = cacheFile();
  for (const [dir, w] of libraryWatchers) {
    if (!wanted.has(dir)) {
      w.close();
      libraryWatchers.delete(dir);
    }
  }
  for (const dir of wanted) {
    if (libraryWatchers.has(dir)) continue;
    try {
      const w = nativeFs.watch(dir, { persistent: false }, (_event, name) => {
        const changed = name ? path.resolve(dir, String(name)) : "";
        if (changed === ignored || changed.startsWith(ignored + ".")) return;
        scheduleLibraryUpdate(dir);
      });
      w.on("error", () => scheduleLibraryUpdate(dir));
      libraryWatchers.set(dir, w);
    } catch {}
  }
}
function updateLibraryState(delta, dir) {
  const dirs = new Map(
    (libraryState?.directories || []).map((x) => [x.path, x]),
  );
  const files = new Map((libraryState?.files || []).map((x) => [x.path, x]));
  for (const p of [...dirs.keys()]) if (under(p, dir)) dirs.delete(p);
  for (const p of [...files.keys()]) if (under(p, dir)) files.delete(p);
  for (const x of delta.cacheState.directories) dirs.set(x.path, x);
  for (const x of delta.cacheState.files) files.set(x.path, x);
  libraryState = {
    directories: [...dirs.values()],
    files: [...files.values()],
  };
}
function rescanSubtree(dir) {
  const worker = new Worker(path.join(__dirname, "library-worker.cjs"), {
    workerData: { directories: [dir] },
  });
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (e, v) => {
      if (done) return;
      done = true;
      e ? reject(e) : resolve(v);
    };
    worker.on("message", (m) => {
      if (m.result) finish(null, m.result);
      else if (m.error) finish(Error(m.error));
    });
    worker.once("error", finish);
    worker.once("exit", (code) => {
      if (!done && code) finish(Error("Skanowanie przerwane: " + code));
    });
  });
}
function scheduleLibraryUpdate(dir) {
  clearTimeout(libraryWatchTimers.get(dir));
  libraryWatchTimers.set(
    dir,
    setTimeout(() => {
      libraryWatchTimers.delete(dir);
      libraryUpdateQueue = libraryUpdateQueue
        .then(async () => {
          const delta = await rescanSubtree(dir);
          for (const p of [...catalog.keys()])
            if (under(catalog.get(p).path, dir)) catalog.delete(p);
          for (const song of delta.songs) catalog.set(song.id, song);
          updateLibraryState(delta, dir);
          const result = {
            songs: [...catalog.values()],
            errors: delta.errors,
            skipped: delta.skipped,
            truncated: delta.truncated,
            cacheState: libraryState,
          };
          await Library.saveCache(
            cacheFile(),
            settings.get().directories,
            result,
          );
          setLibraryWatchers(libraryState);
          if (main && !main.isDestroyed())
            main.webContents.send("library-updated", result);
          refreshPrefetch();
        })
        .catch(() => {});
    }, 300),
  );
}
function invalidate() {
  revision++;
  libraryState = null;
  stopLibraryWatchers();
  if (scanJob?.worker) scanJob.worker.terminate();
  if (scanJob) scanJob = null;
}
function scanLibrary() {
  if (scanJob) return scanJob.promise;
  const rev = revision,
    directories = settings.get().directories,
    job = { worker: null };
  scanJob = job;
  job.promise = (async () => {
    const cached = await Library.loadCache(cacheFile(), directories);
    if (cached) {
      catalog = new Map(cached.songs.map((x) => [x.id, x]));
      libraryState = cached.cacheState;
      setLibraryWatchers(libraryState);
      return cached;
    }
    const worker = new Worker(path.join(__dirname, "library-worker.cjs"), {
      workerData: { directories },
    });
    job.worker = worker;
    const result = await new Promise((resolve, reject) => {
      let done = false;
      const finish = (error, value) => {
        if (done) return;
        done = true;
        error ? reject(error) : resolve(value);
      };
      worker.on("message", (m) => {
        if (rev !== revision)
          return finish(Error("Biblioteka zmienila sie; odswiez liste"));
        if (m.progress) {
          if (main && !main.isDestroyed())
            main.webContents.send("library-progress", m.progress);
          return;
        }
        if (m.error) return finish(Error(m.error));
        if (m.result) return finish(null, m.result);
      });
      worker.once("error", (e) => finish(e));
      worker.once("exit", (code) => {
        if (!done) finish(Error("Skanowanie przerwane: " + code));
      });
    });
    catalog = new Map(result.songs.map((x) => [x.id, x]));
    libraryState = result.cacheState;
    setLibraryWatchers(libraryState);
    await Library.saveCache(cacheFile(), directories, result);
    return result;
  })().finally(() => {
    if (scanJob === job) scanJob = null;
  });
  return job.promise;
}

const read = async (p) => {
  if ((await fs.stat(p)).size > MAX) throw Error("Plik przekracza 256 MiB");
  return fs.readFile(p);
};
const missingPath = (p) =>
  fs.stat(p).then(
    () => false,
    (e) => e.code === "ENOENT" || e.code === "ENOTDIR",
  );
async function missingSource(entry) {
  return (await missingPath(entry.path)) ||
    (!!entry.audio && await missingPath(entry.audio));
}
function make(view) {
  const w = new BrowserWindow({
    width: 1150,
    height: 790,
    backgroundColor: "#101624",
    icon: path.join(__dirname, "assets", "karajoy-icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  // Resolve availability before loading the operator preload script.
  const query = { view };
  if (view === "operator") {
    query.updates = "off";
    if (app.isPackaged) {
      try {
        if (require("./updates.cjs").attach(w, app, ipcMain, trusted))
          query.updates = "on";
      } catch (err) {
        console.warn("Updates unavailable", err.message);
      }
    }
  } else {
    query.language = settings.get().language;
  }
  w.loadFile(path.join(__dirname, "index.html"), { query });
  return w;
}
const SongBackground = require("./background.js");
ipcMain.handle("settings:background", (e, value) => {
  trusted(e, main);
  return settings.update((s) => ({
    ...s,
    background: SongBackground.normalize(value),
  }));
});
function info() {
  if (!current) return null;
  return {
    background: settings.get().background,
    manifest: current.k.manifest,
    scene: current.k.scene,
    base: "kjmedia://song/" + current.token + "/",
  };
}
function install(k, queueSource = null) {
  K.validate(k);
  current = { k, token: randomUUID(), queueSource };
  const d = info();
  audience?.webContents.send("song", d);
  return d;
}
const videoMime = {
  MP4: "video/mp4",
  MOV: "video/quicktime",
  MKV: "video/x-matroska",
  AVI: "video/x-msvideo",
  WEBM: "video/webm",
  WMV: "video/x-ms-wmv",
};
async function installVideo(entry, youtube = null, queueSource = null) {
  const p = await Library.checkedFile(entry.path),
    mime = videoMime[entry.format];
  if (!mime) throw Error("Nieobsługiwany format video");
  const asset = {
    id: "a0",
    path: "assets/a0." + entry.format.toLowerCase(),
    name: path.basename(p),
    mime,
    size: (await fs.stat(p)).size,
  };
  const k = {
    manifest: {
      format: "KJ",
      version: "1.3",
      title: entry.title,
      artist: entry.artist,
      scene: "scene.json",
      assets: [asset],
      audio: [{ asset: "a0", role: "primary", gain: 1 }],
      requiredFeatures: [],
      extensions: {
        source: {
          format: "VIDEO",
          name: path.basename(p),
          ...(youtube ? { youtube } : {}),
        },
      },
    },
    scene: {
      width: 1280,
      height: 720,
      background: "#10182c",
      layers: [
        {
          id: "video",
          type: "video",
          asset: "a0",
          x: 640,
          y: 360,
          width: 1280,
          height: 720,
          fit: "contain",
        },
      ],
    },
    files: new Map(),
  };
  current = { k, token: randomUUID(), videoPath: p, youtube, queueSource };
  const d = info();
  audience?.webContents.send("song", d);
  return d;
}
function convert(data, report) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, "import-worker.cjs"), {
      workerData: data,
    });
    let done = false;
    worker.on("message", (m) => {
      if (done) return;
      if (m.progress) {
        report(m.progress);
        return;
      }
      done = true;
      if (m.error) reject(Error(m.error));
      else if (m.out) resolve(Buffer.from(m.out));
      else reject(Error("Invalid import worker response"));
    });
    worker.once("error", (e) => {
      done = true;
      reject(e);
    });
    worker.once("exit", (code) => {
      if (!done) reject(Error("Import worker exited: " + code));
    });
  });
}
const ConversionManager = require("./conversion-manager.cjs");
const { convertBackground } = require("./background-import.cjs");
const ConversionCache = require("./conversion-cache.cjs");
const conversionVersion = require("../package.json").version + ":source-xxh64";
async function fileIdentity(p) {
  const st = await fs.stat(p);
  return [p, st.size, st.mtimeMs, st.ctimeMs];
}
async function conversionSpec(kind, p, a, songId, midi, metadata = null) {
  const files = await Promise.all([
    fileIdentity(p),
    a ? fileIdentity(a) : null,
    midi?.soundfont
      ? fileIdentity(midi.soundfont).catch(() => [
          midi.soundfont,
          "unavailable",
        ])
      : null,
  ]);
  return {
    key: JSON.stringify([
      // Invalidate only KFN conversions created by the previous importer.
      kind === "kfn" ? conversionVersion + ":kfn-motion-media-6-zoom" : conversionVersion,
      kind,
      files,
      midi || null,
      metadata,
    ]),
    kind,
    p,
    a,
    songId,
    midi,
    metadata,
  };
}
async function convertSpec(spec, report, { background = false } = {}) {
  const { kind, p, a, midi, metadata } = spec;
  report({ stage: "read", percent: 0 });
  const out = background
    ? await convertBackground(
        spec,
        report,
        settings.get().queue.conversionPriority,
        utilityProcess,
        process.resourcesPath,
      )
    : await convert(
        {
          kind,
          b: await read(p),
          name: path.basename(p),
          midi,
          metadata,
          ...(a ? { audio: await read(a), audioName: path.basename(a) } : {}),
        },
        report,
      );
  if (
    (await conversionSpec(kind, p, a, spec.songId, midi, metadata)).key !==
    spec.key
  )
    throw Error("Plik zmienił się podczas konwersji. Ponów występ.");
  return out;
}
function midiOptions(kind) {
  return kind === "kar"
    ? { ...settings.get().midi, resourcesPath: process.resourcesPath }
    : null;
}
async function entrySpec(entry) {
  const p = await Library.checkedFile(entry.path),
    a = entry.audio ? await Library.checkedFile(entry.audio) : null,
    kind = entry.format.toLowerCase();
  return conversionSpec(kind, p, a, entry.id, midiOptions(kind), {
    artist: entry.artist,
    title: entry.title,
    genre: entry.genre || "",
  });
}
let opening = false;
function trusted(e, w) {
  if (!w || e.sender !== w.webContents) throw Error("Unauthorized IPC");
}
const Youtube = require("./youtube.cjs");
app.whenReady().then(async () => {
  const root = path.join(app.getPath("userData"), "youtube-temp");
  const Tools = require("./youtube-tools.cjs");
  const cache = Youtube.createCache(root, (key, dir, signal) =>
    Youtube.download(key, dir, signal, settings.get().youtube),
  );
  const ready = Youtube.sweep(root).then(
    () => true,
    () => false,
  );
  const diskCache = ConversionCache.create(
    path.join(app.getPath("userData"), "conversion-cache"),
  );
  const persistConversion = (spec, data, enabled, report) =>
    saveWithFallback(spec.p, data, enabled, diskCache, spec.key, report);
  const conversions = ConversionManager.create(
    path.join(app.getPath("userData"), "conversion-temp"),
    async (spec, report, options) => {
      if (settings.get().library.saveConverted) {
        if (options.background) {
          const cachePath = await diskCache.candidate(spec.key);
          return convertSpec({ ...spec, cachePath }, report, options);
        }
        const cached = await diskCache.read(spec.key);
        if (cached) return cached;
      }
      return convertSpec(spec, report, options);
    },
    (states) => {
      if (main && !main.isDestroyed())
        main.webContents.send("conversion:states", states);
    },
    async (spec, data, report) => {
      const output = await persistConversion(
        spec,
        data,
        settings.get().library.saveConverted,
        report,
      );
      return ["saved", "cached"].includes(output.state) ? output.path : null;
    },
  );
  let conversionEntries = [],
    conversionRevision = 0;
  async function refreshConversions() {
    const rev = ++conversionRevision;
    if (settings.get().queue.backgroundConversion === false) {
      conversions.retain([]);
      return;
    }
    const specs = [];
    for (const item of conversionEntries) {
      if (rev !== conversionRevision) return;
      try {
        let entry =
          catalog.get(item.songId) || externalCatalog.get(item.songId);
        if (!entry && item.sourcePath) {
          entry = await Library.indexFile(item.sourcePath);
          if (entry.id !== item.songId) continue;
          externalCatalog.set(entry.id, entry);
        }
        if (entry && ConversionManager.supported(entry.format))
          specs.push(await entrySpec(entry));
      } catch {} // Missing/changed files are reported by the normal playback path.
    }
    if (rev === conversionRevision) conversions.retain(specs);
  }
  refreshPrefetch = () => {
    refreshConversions().catch(() => {});
  };
  ipcMain.handle("conversion:retain", async (e, entries) => {
    trusted(e, main);
    if (
      !Array.isArray(entries) ||
      entries.length > ConversionManager.LOOKAHEAD + 1
    )
      throw Error("Nieprawidłowa lista konwersji.");
    conversionEntries = entries
      .filter(
        (x) =>
          x &&
          typeof x.songId === "string" &&
          x.songId.length <= 256 &&
          (!x.sourcePath ||
            (typeof x.sourcePath === "string" && x.sourcePath.length <= 4096)),
      )
      .map((x) => ({ songId: x.songId, sourcePath: x.sourcePath }));
    await refreshConversions();
  });
  let closing = false;
  app.on("before-quit", (e) => {
    if (closing) return;
    e.preventDefault();
    closing = true;
    conversionRevision++;
    Promise.allSettled([cache.close(), conversions.close()]).finally(() =>
      app.quit(),
    );
  });
  ipcMain.handle("youtube:resolve", (e, url) => {
    trusted(e, main);
    return Youtube.resolve(url);
  });
  ipcMain.handle("youtube:retain", async (e, active, next) => {
    trusted(e, main);
    if (!(await ready) || closing) return;
    if (current?.youtube && current.youtube !== active) {
      current = null;
      audience?.webContents.send("song", null);
    }
    cache.retain(active, next);
  });
  ipcMain.handle("youtube:cancel", (e, id) => {
    trusted(e, main);
    Youtube.canonical(id);
    cache.release(id);
  });
  ipcMain.handle("youtube:play", async (e, id, title) => {
    trusted(e, main);
    Youtube.canonical(id);
    if (!(await ready) || closing)
      throw Error("Katalog tymczasowy niedostępny.");
    if (opening) throw Error("Trwa wczytywanie utworu.");
    opening = true;
    try {
      const file = await cache.get(id);
      return await installVideo(
        { ...file, artist: "YouTube", title: String(title).slice(0, 240) },
        id,
      );
    } finally {
      opening = false;
    }
  });
  settings = createStore(path.join(app.getPath("userData"), "settings.json"));
  const settingsWarning = await settings.load();
  queueSession = Sessions.createStore(
    path.join(app.getPath("userData"), "queue-session.json"),
  );
  const breakFiles = require("./break-files.cjs").createStore(
    path.join(app.getPath("userData"), "break-playlist.json"),
  );
  ipcMain.handle("break:load", (e) => {
    trusted(e, main);
    return breakFiles.load();
  });
  ipcMain.handle("break:save", (e, value) => {
    trusted(e, main);
    breakFiles.save(value);
  });
  ipcMain.handle("break:add", async (e, paths) => {
    trusted(e, main);
    if (paths === null) {
      const result = await dialog.showOpenDialog(main, {
        title: "Dodaj muzykę na przerwy",
        properties: ["openFile", "multiSelections"],
        filters: [{ name: "Muzyka", extensions: ["mp3", "ogg"] }],
      });
      if (result.canceled) return null;
      paths = result.filePaths;
    }
    return breakFiles.add(paths);
  });
  protocol.handle("kjmedia", (req) => {
    const u = new URL(req.url);
    if (u.hostname === "break") return breakFiles.stream(req, u);
    if (
      u.hostname === "engine" &&
      u.pathname === "/pitch-worklet.js" &&
      req.method === "GET"
    )
      return fs
        .readFile(path.join(__dirname, "pitch-worklet.js"))
        .then(
          (b) =>
            new Response(b, {
              headers: {
                "Content-Type": "text/javascript; charset=utf-8",
                "Access-Control-Allow-Origin": "*",
                "X-Content-Type-Options": "nosniff",
              },
            }),
        );
    const [, token, id] = u.pathname.split("/");
    const a =
      current?.token === token &&
      current.k.manifest.assets.find((a) => a.id === id);
    if (!a || u.hostname !== "song" || !["GET", "HEAD"].includes(req.method))
      return new Response(null, { status: 404 });
    if (current.videoPath) {
      const s = nativeFs.statSync(current.videoPath);
      let start = 0,
        end = s.size - 1,
        statusCode = 200;
      const range = req.headers.get("range");
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (m && m[1]) {
          start = +m[1];
          end = m[2] ? Math.min(+m[2], s.size - 1) : s.size - 1;
        } else if (m && m[2]) {
          start = Math.max(0, s.size - +m[2]);
          end = s.size - 1;
        }
        if (
          !Number.isSafeInteger(start) ||
          !Number.isSafeInteger(end) ||
          start < 0 ||
          start > end ||
          start >= s.size
        )
          return new Response(null, {
            status: 416,
            headers: { "Content-Range": `bytes */${s.size}` },
          });
        statusCode = 206;
      }
      const vh = {
        "Content-Type": a.mime,
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "Content-Length": String(end - start + 1),
        "X-Content-Type-Options": "nosniff",
        "Access-Control-Allow-Origin": "null",
        ...(statusCode === 206
          ? { "Content-Range": `bytes ${start}-${end}/${s.size}` }
          : {}),
      };
      return new Response(
        req.method === "HEAD"
          ? null
          : Readable.toWeb(
              nativeFs.createReadStream(current.videoPath, { start, end }),
            ),
        { status: statusCode, headers: vh },
      );
    }
    const b = current.k.files.get(a.path);
    const h = {
      "Content-Type": a.mime,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "null",
    };
    const r = req.headers.get("range");
    if (r) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(r);
      let start, end;
      if (m && m[1]) {
        start = +m[1];
        end = m[2] ? Math.min(+m[2], b.length - 1) : b.length - 1;
      } else if (m && m[2]) {
        start = Math.max(0, b.length - +m[2]);
        end = b.length - 1;
      }
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start > end ||
        start >= b.length
      )
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${b.length}` },
        });
      return new Response(
        req.method === "HEAD" ? null : b.subarray(start, end + 1),
        {
          status: 206,
          headers: {
            ...h,
            "Content-Range": `bytes ${start}-${end}/${b.length}`,
            "Content-Length": String(end - start + 1),
          },
        },
      );
    }
    return new Response(req.method === "HEAD" ? null : b, {
      headers: { ...h, "Content-Length": String(b.length) },
    });
  });
  main = make("operator");
  main.on("closed", () => {
    invalidate();
    audience?.close();
    main = null;
    app.quit();
  });
  // Synchronous, bounded atomic snapshots acknowledge edits before the window can close.
  ipcMain.on("queue-session:get", (e) => {
    try {
      trusted(e, main);
      e.returnValue = queueSession.load();
    } catch (err) {
      e.returnValue = { error: err.message };
    }
  });
  ipcMain.on("queue-session:save", (e, data) => {
    try {
      trusted(e, main);
      queueSession.save(data);
      e.returnValue = { ok: true };
    } catch (err) {
      e.returnValue = { error: err.message };
    }
  });
  ipcMain.handle("queue-session:confirm-clear", async (e, count) => {
    trusted(e, main);
    if (!Number.isInteger(count) || count < 1 || count > 1000)
      throw Error("Nieprawidłowa liczba występów");
    const answer = await dialog.showMessageBox(main, {
      type: "warning",
      buttons: ["Wyczyść", "Anuluj"],
      defaultId: 1,
      cancelId: 1,
      message: "Wyczyścić kolejkę?",
      detail: `Usunięte zostaną wszystkie oczekujące występy (${count}). Bieżący występ i pliki utworów pozostaną bez zmian.`,
    });
    return answer.response === 0;
  });
  ipcMain.handle("queue-session:export", async (e, data) => {
    trusted(e, main);
    const clean = Queue.session(data);
    const d = await dialog.showSaveDialog(main, {
      title: "Zapisz kolejkę występów",
      defaultPath: "KaraJoy-kolejka.kjq",
      filters: [{ name: "Kolejka KaraJoy", extensions: ["kjq"] }],
    });
    if (d.canceled || !d.filePath) return false;
    Sessions.write(d.filePath, clean);
    return true;
  });
  ipcMain.handle("queue-session:import", async (e, replace) => {
    trusted(e, main);
    const d = await dialog.showOpenDialog(main, {
      title: "Wczytaj kolejkę występów",
      properties: ["openFile"],
      filters: [{ name: "Kolejka KaraJoy", extensions: ["kjq", "json"] }],
    });
    if (d.canceled) return null;
    const data = Sessions.read(d.filePaths[0]);
    if (replace === true) {
      const answer = await dialog.showMessageBox(main, {
        type: "question",
        buttons: ["Wczytaj i zastąp", "Anuluj"],
        defaultId: 1,
        cancelId: 1,
        message: "Zastąpić bieżącą kolejkę wczytaną kolejką?",
        detail: "Dotychczasowe oczekujące występy zostaną zastąpione.",
      });
      if (answer.response !== 0) return null;
    }
    return data;
  });
  // Only a native file selection can introduce a new executable path.
  let pickedYoutube = "";
  function youtubePrefs(e, value) {
    trusted(e, main);
    const saved = Tools.preferences(settings.get().youtube);
    if (value == null) return saved;
    const prefs = Tools.preferences(value);
    if (prefs.path && prefs.path !== pickedYoutube && prefs.path !== saved.path)
      throw Error("Wybierz program przyciskiem „Wybierz plik”.");
    return prefs;
  }
  ipcMain.handle("youtube:pick", async (e) => {
    trusted(e, main);
    const d = await dialog.showOpenDialog(main, {
      title: "Wybierz yt-dlp",
      properties: ["openFile"],
      ...(process.platform === "win32"
        ? { filters: [{ name: "yt-dlp", extensions: ["exe"] }] }
        : {}),
    });
    if (d.canceled) return null;
    const file = d.filePaths[0];
    if (!/^yt-dlp(?:[_-][a-z0-9._-]+)?(?:\.exe)?$/i.test(path.basename(file)))
      throw Error("Wybierz plik wykonywalny yt-dlp lub yt-dlp.exe.");
    pickedYoutube = file;
    return file;
  });
  ipcMain.handle("youtube:inspect", (e, value, full) =>
    Tools.inspect(youtubePrefs(e, value), full === true),
  );
  ipcMain.handle("youtube:save", async (e, value) => {
    const prefs = youtubePrefs(e, value);
    const before = Tools.preferences(settings.get().youtube);
    await settings.update((s) => ({ ...s, youtube: prefs }));
    if (before.path !== prefs.path || before.quality !== prefs.quality)
      cache.refreshPending();
    return prefs;
  });
  ipcMain.handle("app:version", () => app.getVersion());
  ipcMain.handle("settings:get", (e) => {
    trusted(e, main);
    return { ...settings.get(), warning: settingsWarning };
  });
  ipcMain.handle("settings:midi-status", (e) => {
    trusted(e, main);
    return MidiAudio.configuration(settings.get().midi);
  });
  ipcMain.handle("settings:midi-pick", async (e) => {
    trusted(e, main);
    const d = await dialog.showOpenDialog(main, {
      title: "Wybierz SoundFont",
      properties: ["openFile"],
      filters: [
        { name: "Bank dźwięków MIDI", extensions: ["sf2", "sf3", "dls"] },
      ],
    });
    if (d.canceled) return null;
    const p = MidiAudio.validateBank(await fs.realpath(d.filePaths[0]));
    const next = await settings.update((s) => ({
      ...s,
      midi: { soundfont: p },
    }));
    await refreshConversions();
    return MidiAudio.configuration(next.midi);
  });
  ipcMain.handle("settings:midi-reset", async (e) => {
    trusted(e, main);
    const next = await settings.update((s) => ({
      ...s,
      midi: { soundfont: "" },
    }));
    await refreshConversions();
    return MidiAudio.configuration(next.midi);
  });
  ipcMain.handle("settings:audio", (e, value) => {
    trusted(e, main);
    return settings.update((s) => ({
      ...s,
      audio: require("./audio-output.js").normalize(value),
    }));
  });
  ipcMain.handle("settings:language", (e, language) => {
    trusted(e, main);
    return settings.update((s) => ({ ...s, language }));
  });
  ipcMain.handle("settings:lyrics", (e, value) => {
    trusted(e, main);
    return settings.update((s) => ({
      ...s,
      lyrics: LyricPreferences.normalize(value),
    }));
  });
  ipcMain.handle("settings:library", async (e, value) => {
    trusted(e, main);
    const next = await settings.update((s) => ({
      ...s,
      library: LibraryView.preferences(value),
    }));
    await refreshConversions();
    return next;
  });
  ipcMain.handle("settings:queue", async (e, value) => {
    trusted(e, main);
    const next = await settings.update((s) => ({
      ...s,
      queue: Queue.preferences(value),
    }));
    await refreshConversions();
    return next;
  });
  ipcMain.handle("settings:singer-nicknames", async (e, value) => {
    trusted(e, main);
    const Nicknames = require("./singer-nicknames.js"),
      list = Array.isArray(value) ? value : value?.list;
    return settings.update((s) => ({
      ...s,
      singerNicknames: Nicknames.normalize(list),
      randomSingerNames:
        value && typeof value === "object" && "randomize" in value
          ? value.randomize !== false
          : s.randomSingerNames !== false,
    }));
  });
  ipcMain.handle("settings:singers", async (e, value) => {
    trusted(e, main);
    const raw = Array.isArray(value) ? value : [],
      names = new Set();
    for (const singer of raw) {
      const name =
        typeof singer?.name === "string"
          ? singer.name.trim().toLocaleLowerCase()
          : "";
      if (name && names.has(name))
        throw Error("Śpiewający o tym imieniu już istnieje.");
      if (name) names.add(name);
    }
    return settings.update((s) => ({ ...s, singers: Singers.list(raw) }));
  });
  ipcMain.handle("settings:singer-avatar", async (e) => {
    trusted(e, main);
    const d = await dialog.showOpenDialog(main, {
      title: "Wybierz avatar śpiewającego",
      properties: ["openFile"],
      filters: [
        { name: "Obrazy", extensions: ["png", "jpg", "jpeg", "webp", "gif"] },
      ],
    });
    if (d.canceled || !d.filePaths[0]) return null;
    const p = d.filePaths[0],
      b = await fs.readFile(p);
    if (b.length > Singers.MAX_AVATAR * 0.75)
      throw Error("Avatar jest za duży (maksymalnie około 2 MB).");
    const ext = path.extname(p).toLowerCase();
    const mime = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".gif": "image/gif",
    }[ext];
    return `data:${mime};base64,${b.toString("base64")}`;
  });
  ipcMain.on("ticker", (e, value) => {
    if (e.sender !== main?.webContents || typeof value?.text !== "string") return;
    ticker = {
      text: value.text.slice(0, 4096),
      frequency: Queue.preferences({ tickerFrequency: value.frequency }).tickerFrequency,
      startedAt: Number.isSafeInteger(value.startedAt) ? value.startedAt : Date.now(),
      position: value.position === "top" ? "top" : "bottom",
    };
    if (audience && !audience.isDestroyed())
      audience.webContents.send("ticker", ticker);
  });
  ipcMain.on("announcement", (e, value) => {
    if (e.sender !== main?.webContents) return;
    announcement = Queue.announcement(value);
    if (audience && !audience.isDestroyed())
      audience.webContents.send("announcement", announcement);
  });
  ipcMain.handle("settings:add", async (e) => {
    trusted(e, main);
    const d = await dialog.showOpenDialog(main, {
      title: "Dodaj katalogi utworow",
      properties: ["openDirectory", "multiSelections"],
    });
    if (d.canceled) return settings.get();
    const roots = [];
    for (const p of d.filePaths) {
      const real = await fs.realpath(p);
      if ((await fs.stat(real)).isDirectory()) roots.push(real);
    }
    const before = settings.get().directories;
    const next = await settings.update((s) => ({
      ...s,
      directories: [...s.directories, ...roots],
    }));
    if (JSON.stringify(before) !== JSON.stringify(next.directories))
      invalidate();
    return next;
  });
  ipcMain.handle("settings:remove", async (e, index) => {
    trusted(e, main);
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= settings.get().directories.length
    )
      throw Error("Nieprawidlowy katalog");
    const next = await settings.update((s) => ({
      ...s,
      directories: s.directories.filter((_, i) => i !== index),
    }));
    invalidate();
    return next;
  });
  ipcMain.handle("library:scan", async (e) => {
    trusted(e, main);
    const result = await scanLibrary();
    refreshPrefetch();
    return result;
  });
  ipcMain.handle("library:playlist-add", async (e, name, songId) => {
    trusted(e, main);
    if (!catalog.has(songId)) throw Error("Utworu nie ma w bibliotece.");
    let added;
    const next = await settings.update((s) => {
      const playlists = s.libraryPlaylists || [];
      added = LibraryView.addToPlaylist(playlists, name, songId);
      return { ...s, libraryPlaylists: playlists };
    });
    return { added, playlists: next.libraryPlaylists };
  });
  ipcMain.handle("library:playlist-remove", async (e, name, songId) => {
    trusted(e, main);
    if (typeof songId !== "string" || !songId) throw Error("Nieprawidłowy utwór.");
    const next = await settings.update((s) => {
      const playlists = s.libraryPlaylists || [];
      LibraryView.removeFromPlaylist(playlists, name, songId);
      return { ...s, libraryPlaylists: playlists };
    });
    return next.libraryPlaylists || [];
  });
  const durationCache = new Map();
  ipcMain.handle("library:duration", async(e,id,sourcePath)=>{
    trusted(e,main);
    let entry=catalog.get(id)||externalCatalog.get(id);
    if(!entry&&sourcePath){entry=await Library.indexFile(sourcePath);if(entry.id!==id)return null;}
    if(!entry)return null;
    const stat=await fs.stat(entry.audio||entry.path),key=id+":"+stat.mtimeMs+":"+stat.size;
    if(!durationCache.has(key))durationCache.set(key,require('./song-duration.cjs').duration(entry).catch(()=>null));
    return durationCache.get(key);
  });
  ipcMain.handle("library:play", async (e, id, sourcePath, queued) => {
    trusted(e, main);
    let entry = catalog.get(id) || externalCatalog.get(id);
    if (!entry && sourcePath) {
      try {
        entry = await Library.indexFile(sourcePath);
      } catch (err) {
        if (queued === true && await missingPath(sourcePath))
          return { missing: true };
        throw err;
      }
      externalCatalog.set(entry.id, entry);
    }
    if (!entry) {
      if (queued === true && libraryState) return { missing: true };
      throw Error(
        "Utworu nie ma w bibliotece. Sprawdz katalogi i odswiez biblioteke.",
      );
    }
    if (opening) throw Error("Import already running");
    opening = true;
    const queueSource = queued === true ? entry : null;
    const saveOutput = settings.get().library.saveConverted;
    const report = (progress) => {
      if (main && !main.isDestroyed())
        main.webContents.send("import-progress", progress);
    };
    try {
      const p = await Library.checkedFile(entry.path),
        kind = entry.format.toLowerCase();
      if (kind === "kj") {
        const k = K.decode(await read(p));
        if (!k.manifest.artist) k.manifest.artist = entry.artist;
        return install(k, queueSource);
      }
      if (videoMime[entry.format])
        return await installVideo(entry, null, queueSource);
      report({ stage: "read", percent: 0 });
      const spec = await entrySpec(entry);
      const out = await conversions.get(spec, report, {
        background: queued === true && settings.get().queue.backgroundConversion,
      });
      const k = K.decode(out);
      if (!k.manifest.artist) k.manifest.artist = entry.artist;
      if (kind === "cdg") k.manifest.title = entry.title;
      const output = await persistConversion(spec, out, saveOutput, report);
      report({ stage: "load", percent: 99 });
      const d = install(k, queueSource);
      report({
        stage: "done",
        percent: 100,
        output,
        warnings: k.manifest.extensions.source?.warnings?.length || 0,
      });
      return d;
    } catch (err) {
      if (queueSource && await missingSource(queueSource))
        return { missing: true };
      if (entry.format !== "KJ") report({ stage: "error", percent: null });
      throw err;
    } finally {
      opening = false;
    }
  });
  ipcMain.handle("queue:source-missing", async (e, base) => {
    trusted(e, main);
    if (!current?.queueSource || base !== info().base) return false;
    return missingSource(current.queueSource);
  });
  async function queuedKj(source) {
    const matched = await Library.matchingKj(source, catalog.values());
    if (!matched) return null;
    const indexed = catalog.get(matched.id);
    if (indexed) return indexed;
    externalCatalog.set(matched.id, matched);
    return matched;
  }
  ipcMain.handle("queue:resolve-song", async (e, id) => {
    trusted(e, main);
    const entry = catalog.get(id);
    return entry?.format === "KFN" ? queuedKj(entry.path) : null;
  });
  ipcMain.handle("queue:add-file", async (e, file) => {
    trusted(e, main);
    const source = await fs.realpath(file);
    const alternate = await queuedKj(source);
    if (alternate) return alternate;
    const entry = await Library.indexFile(source);
    externalCatalog.set(entry.id, entry);
    return entry;
  });
  ipcMain.handle("open", async (e, kind) => {
    trusted(e, main);
    if (!["kj", "kfn", "cdg", "kar"].includes(kind))
      throw Error("Invalid format");
    if (opening) throw Error("Import already running");
    opening = true;
    const saveOutput = settings.get().library.saveConverted;
    const report = (progress) => {
      if (main && !main.isDestroyed())
        main.webContents.send("import-progress", progress);
    };
    try {
      const d = await dialog.showOpenDialog(main, {
        properties: ["openFile"],
        filters: [
          {
            name: kind === "kar" ? "KAR / MIDI" : kind.toUpperCase(),
            extensions: kind === "kar" ? ["kar", "mid"] : [kind],
          },
        ],
      });
      if (d.canceled) return null;
      const p = d.filePaths[0];
      if (kind === "kj") return install(K.decode(await read(p)));
      let a;
      if (kind === "cdg") {
        const selected = await dialog.showOpenDialog(main, {
          title: "Wybierz podklad audio do CDG",
          properties: ["openFile"],
          filters: [
            {
              name: "Audio",
              extensions: ["mp3", "wav", "ogg", "flac", "m4a", "opus"],
            },
          ],
        });
        if (selected.canceled) return null;
        a = selected.filePaths[0];
      }
      report({ stage: "read", percent: 0 });
      const spec = await conversionSpec(kind, p, a, null, midiOptions(kind));
      const out = await conversions.get(spec, report);
      const k = K.decode(out),
        output = await persistConversion(spec, out, saveOutput, report);
      report({ stage: "load", percent: 99 });
      const result = install(k);
      report({
        stage: "done",
        percent: 100,
        output,
        warnings: k.manifest.extensions.source?.warnings?.length || 0,
      });
      return result;
    } catch (err) {
      if (kind !== "kj") report({ stage: "error", percent: null });
      throw err;
    } finally {
      opening = false;
    }
  });
  function openAudience(forceFullscreen = false) {
    const w = make("audience");
    audience = w;
    Fullscreen.bindFullscreenKeys(w);
    const display = screen
      .getAllDisplays()
      .find((d) => d.id !== screen.getPrimaryDisplay().id);
    if (display) w.setBounds(display.bounds);
    if (display || forceFullscreen) w.setFullScreen(true);
    w.webContents.on("did-finish-load", () => {
      if (w.isDestroyed()) return;
      if (current) w.webContents.send("song", info());
      w.webContents.send("ticker", ticker);
      w.webContents.send("announcement", announcement);
    });
    w.on("closed", () => {
      if (audience === w) audience = null;
    });
    return w;
  }
  ipcMain.handle("audience", (e) => {
    trusted(e, main);
    if (audience && !audience.isDestroyed()) {
      audience.focus();
      return;
    }
    openAudience();
  });
  ipcMain.handle("audience:fullscreen", (e) => {
    if (e.sender === main?.webContents) {
      if (!audience || audience.isDestroyed()) openAudience(true);
      else Fullscreen.toggleFullscreen(audience);
      return;
    }
    trusted(e, audience);
    Fullscreen.toggleFullscreen(audience);
  });
  ipcMain.on("clock", (e, d) => {
    if (
      e.sender === main?.webContents &&
      d &&
      current &&
      d.songBase === "kjmedia://song/" + current.token + "/" &&
      Number.isFinite(d.t) &&
      d.t >= 0 &&
      typeof d.playing === "boolean" &&
      Number.isFinite(d.rate) &&
      d.rate >= 0.5 &&
      d.rate <= 2
    )
      audience?.webContents.send("clock", {
        background: SongBackground.normalize(d.background),
        samples: SongBackground.samples(d.samples),
        t: d.t,
        playing: d.playing,
        stageIdle: typeof d.stageIdle === "boolean" ? d.stageIdle : !d.playing,
        rate: d.rate,
        lyricPreferences: LyricPreferences.normalize(d.lyricPreferences),
        durationMs:
          Number.isFinite(d.durationMs) && d.durationMs > 0
            ? d.durationMs
            : null,
        songBase: d.songBase,
        ...(d.visualAudio
          ? { visualAudio: MilkDrop.audioFrame(d.visualAudio) }
          : {}),
      });
  });
  const startup = process.argv
    .slice(1)
    .find((p) => p.toLowerCase().endsWith(".kj"));
  if (startup)
    main.webContents.once("did-finish-load", async () => {
      try {
        main?.webContents.send("song", install(K.decode(await read(startup))));
      } catch (e) {
        dialog.showErrorBox("KaraJoy", e.message);
      }
    });
});
