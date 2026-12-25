"use strict";
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  fsp = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const Kar = require("../src/kar.cjs"),
  I = require("../src/import.cjs"),
  K = require("../src/kj.cjs"),
  XXH64 = require("../src/xxh64.cjs"),
  Midi = require("../src/midi-audio.cjs"),
  L = require("../src/library.cjs"),
  Q = require("../src/queue.js"),
  S = require("../src/settings.cjs");
const { saveConverted } = require("../src/conversion-output.cjs"),
  { Worker } = require("node:worker_threads");
const u16 = (n) => {
    const b = Buffer.alloc(2);
    b.writeUInt16BE(n);
    return b;
  },
  u32 = (n) => {
    const b = Buffer.alloc(4);
    b.writeUInt32BE(n);
    return b;
  };
function vlq(n) {
  const a = [n & 127];
  while ((n >>= 7)) a.unshift((n & 127) | 128);
  return Buffer.from(a);
}
const chunk = (name, b) => Buffer.concat([Buffer.from(name), u32(b.length), b]);
const meta = (d, type, text) => {
  const b = Buffer.from(text);
  return Buffer.concat([vlq(d), Buffer.from([255, type]), vlq(b.length), b]);
};
const evt = (d, ...data) => Buffer.concat([vlq(d), Buffer.from(data)]);
const eot = (d) => meta(d, 47, []);
const tempo = (d, v) => meta(d, 81, [(v >> 16) & 255, (v >> 8) & 255, v & 255]);
const track = (...events) => chunk("MTrk", Buffer.concat(events));
const smf = (format, tracks, division = 480) =>
  Buffer.concat([
    chunk(
      "MThd",
      Buffer.concat([u16(format), u16(tracks.length), u16(division)]),
    ),
    ...tracks,
  ]);
function fixture({ lyricType = 1, encoding = "utf8", missing = false } = {}) {
  const lyrics = [
    meta(0, 3, "Words"),
    meta(0, 1, "@KMIDI KARAOKE FILE"),
    meta(0, 1, "@LPOL"),
    meta(0, 1, "@TTest KAR"),
    meta(0, 1, "@TAda"),
    ...(missing
      ? []
      : [
          meta(480, lyricType, "/Ka"),
          meta(240, lyricType, "ra"),
          meta(240, lyricType, "o"),
          meta(240, lyricType, "ke"),
          meta(
            240,
            lyricType,
            encoding === "cp1250"
              ? Buffer.from([92, 0xaf, 0xf3, 0xb3, 0xe6])
              : "\\Żółć",
          ),
          meta(240, lyricType, " tu"),
        ]),
    eot(480),
  ];
  return smf(1, [
    track(tempo(0, 500000), tempo(960, 1000000), eot(1440)),
    track(
      evt(0, 0xc0, 0),
      evt(0, 0x90, 60, 90),
      evt(480, 60, 0),
      evt(0, 64, 90),
      evt(480, 64, 0),
      evt(0, 67, 90),
      evt(960, 67, 0),
      evt(0, 72, 90),
      evt(480, 72, 0),
      eot(0),
    ),
    track(...lyrics),
  ]);
}
function folder(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "karajoy-kar-test-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}
function bank(d) {
  const p = path.join(d, "custom bank.sf2"),
    b = Buffer.alloc(12);
  b.write("RIFF");
  b.writeUInt32LE(4, 4);
  b.write("sfbk", 8);
  fs.writeFileSync(p, b);
  return p;
}
function wave(ms = 5000) {
  const samples = Math.round((ms / 1000) * 44100) * 4,
    b = Buffer.alloc(44 + samples);
  b.write("RIFF");
  b.writeUInt32LE(b.length - 8, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(44100, 24);
  b.writeUInt32LE(176400, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples, 40);
  b.writeInt16LE(1000, 44);
  return b;
}
function convertedWorker(data, env) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, "../src/import-worker.cjs"), {
      workerData: data,
      env,
    });
    const reports = [];
    w.on("message", (m) => {
      if (m.progress) reports.push(m.progress);
      else if (m.error) reject(Error(m.error));
      else if (m.out) resolve({ k: K.decode(Buffer.from(m.out)), reports });
    });
    w.on("error", reject);
    w.on("exit", (c) => {
      if (c) reject(Error("worker " + c));
    });
  });
}
test("Soft Karaoke text, running status, metadata and global tempo changes", () => {
  const info = I.inspectKar(fixture(), "fallback.kar");
  assert.equal(info.title, "Test KAR");
  assert.equal(info.artist, "Ada");
  assert.equal(info.language, "POL");
  assert.equal(info.lyricEvent, "text");
  assert.equal(info.durationMs, 4000);
  assert.equal(info.notes, 4);
  assert.deepEqual(
    info.lines.map((r) => r.segments.map((s) => s.text)),
    [
      ["Ka", "ra", "o", "ke"],
      ["Żółć", " tu"],
    ],
  );
  assert.deepEqual(
    info.lines.flatMap((r) => r.segments.map((s) => s.start)),
    [500, 750, 1000, 1500, 2000, 2500],
  );
  assert.equal(info.lines[0].end, 2000);
  assert.equal(info.lines[1].end, 4000);
  assert.deepEqual(
    I.inspectKar(fixture({ encoding: "cp1250" }), "x.kar").lines,
    info.lines,
  );
});
test("MIDI lyric events and SMPTE/format 2/truncated input rejection", () => {
  const info = Kar.inspect(fixture({ lyricType: 5 }), "test.kar");
  assert.equal(info.lyricEvent, "lyric");
  assert.equal(info.lines.length, 2);
  const one = smf(0, [
    track(
      evt(0, 0x90, 64, 100),
      meta(0, 5, "/Hi"),
      evt(480, 0x80, 64, 0),
      eot(0),
    ),
  ]);
  assert.equal(Kar.inspect(one, "Artist - Title.KAR").title, "Title");
  assert.equal(Kar.inspect(one, "Artist - Title.KAR").artist, "Artist");
  for (const b of [
    Buffer.alloc(17),
    fixture().subarray(0, -1),
    smf(2, [track(eot(0))]),
    smf(0, [track(eot(0))], 0xe728),
    smf(0, [track(Buffer.from([0x81, 0x81, 0x81, 0x81, 0x00, 0xff, 0x2f, 0]))]),
  ])
    assert.throws(() => Kar.parse(b), /KAR\/MIDI/);
  const tooLong = smf(0, [track(evt(0, 0x90, 64, 100), eot(480 * 60 * 60))]);
  assert.throws(() => Kar.parse(tooLong), /20 minut/);
});
test("unmarked instrumental track comments never become lyrics; blank song is allowed for metadata", () => {
  assert.equal(
    Kar.inspect(fixture({ missing: true }), "x.kar").lines.length,
    0,
  );
  const b = smf(0, [
    track(
      meta(0, 1, "Copyright 2026"),
      evt(0, 0x90, 60, 100),
      evt(480, 0x80, 60, 0),
      eot(0),
    ),
  ]);
  assert.equal(Kar.inspect(b, "x.kar").lines.length, 0);
});
test("native lyric/PCM archive retains exact KAR source without embedding SoundFont", () => {
  const b = fixture(),
    info = Kar.inspect(b, "x.kar"),
    k = K.decode(
      K.encode(
        Kar.build(b, "x.kar", info, {
          filename: "midi.wav",
          bytes: wave(),
          synth: "FluidSynth",
          soundfont: "test.sf2",
        }),
      ),
    );
  assert.equal(k.manifest.extensions.source.format, "KAR");
  assert.deepEqual(k.files.get("source/original.kar"), b);
  const marker = K.sourceHashName(new XXH64().update(b).digest());
  assert.deepEqual(k.files.get(marker), Buffer.alloc(0));
  assert.equal(k.manifest.assets.length, 1);
  assert.equal(k.manifest.assets[0].mime, "audio/wav");
  assert.deepEqual(k.scene.layers[0].lines, info.lines);
  assert.equal(k.scene.layers[0].pagination.preview, true);
  const studio = process.env.KARAJOY_STUDIO_ROOT;
  if (studio) {
    const codec = require(path.resolve(studio, "src/kj.cjs"));
    assert.deepEqual(codec.decode(K.encode(k)).scene, k.scene);
  }
});
test("KAR is indexed without synthesizing, restored in queue, and invalidates old caches", async (t) => {
  const d = folder(t),
    p = path.join(d, "song.KAR");
  await fsp.writeFile(p, fixture());
  await fsp.writeFile(path.join(d, "bad.kar"), "bad");
  const result = await L.scan([d]);
  assert.equal(result.songs.length, 1);
  assert.equal(result.skipped, 1);
  const entry = await L.indexFile(p);
  assert.equal(entry.format, "KAR");
  assert.equal(entry.title, "Test KAR");
  assert.equal(entry.audio, undefined);
  const session = {
    version: 1,
    entries: [
      {
        songId: entry.id,
        format: entry.format,
        title: entry.title,
        artist: entry.artist,
        singer: "Jan",
        rate: 100,
        key: 0,
        sourcePath: p,
      },
    ],
  };
  assert.equal(Q.session(session).entries[0].format, "KAR");
  const cache = path.join(d, "cache.json");
  await fsp.writeFile(
    cache,
    JSON.stringify({
      version: 1,
      directories: [d],
      result: { songs: [] },
      state: { files: [], directories: [] },
    }),
  );
  assert.equal(await L.loadCache(cache, [d]), null);
});
test("custom SoundFont is validated and persisted; reset returns to compatible defaults", async (t) => {
  const d = folder(t),
    p = bank(d),
    f = path.join(d, "config.json"),
    s = S.createStore(f);
  assert.equal(Midi.validateBank(p), p);
  assert.throws(
    () => Midi.validateBank(path.join(d, "missing.sf2")),
    /Nie znaleziono/,
  );
  const invalid = path.join(d, "invalid.sf2");
  fs.writeFileSync(invalid, "not a bank");
  assert.throws(() => Midi.validateBank(invalid), /nagłówek/);
  await s.update((v) => ({ ...v, midi: { soundfont: p } }));
  const restarted = S.createStore(f);
  await restarted.load();
  assert.equal(restarted.get().midi.soundfont, p);
  assert.equal(Midi.configuration(restarted.get().midi).bank, p);
  await restarted.update((v) => ({ ...v, midi: { soundfont: "" } }));
  assert.equal(restarted.get().midi, undefined);
  assert.equal(Midi.configuration().automatic, true);
  assert.deepEqual(Midi.preferences({ soundfont: "relative.sf2" }), {
    soundfont: "",
  });
  assert.ok(
    Midi.systemBanks({
      platform: "win32",
      env: { WINDIR: "C:\\Windows" },
      home: "C:\\Users\\Test",
    }).candidates.some((p) => p === "C:\\Windows\\System32\\drivers\\gm.dls"),
  );
  assert.ok(
    Midi.systemBanks({
      platform: "linux",
      env: {},
      home: "/home/test",
    }).candidates.includes("/usr/share/sounds/sf2/default-GM.sf2"),
  );
});
test("WAV validation rejects truncated, silent and wrong audio", () => {
  assert.ok(Midi.waveInfo(wave()).durationMs === 5000);
  const silent = wave();
  silent.fill(0, 44);
  assert.throws(() => Midi.waveInfo(silent), /ciszę/);
  assert.throws(() => Midi.waveInfo(wave().subarray(0, -1)), /Niepełny/);
});
test(
  "worker exports portable KJ, honors selected bank and never overwrites existing KJ",
  { skip: process.platform === "win32" },
  async (t) => {
    const d = folder(t),
      p = bank(d),
      fake = path.join(d, "fake fluidsynth"),
      audio = path.join(d, "fixture.wav"),
      log = path.join(d, "args.json");
    fs.writeFileSync(audio, wave());
    fs.writeFileSync(
      fake,
      `#!/usr/bin/env node\nconst fs=require('node:fs');const a=process.argv.slice(2);fs.writeFileSync(${JSON.stringify(log)},JSON.stringify(a));fs.copyFileSync(${JSON.stringify(audio)},a[a.indexOf('-F')+1]);\n`,
      { mode: 0o700 },
    );
    const env = {
      ...process.env,
      KARAJOY_FLUIDSYNTH: fake,
      KARAJOY_FFMPEG: path.join(d, "missing ffmpeg"),
    };
    const b = fixture(),
      r = await convertedWorker(
        { kind: "kar", b, name: "song.kar", midi: { soundfont: p } },
        env,
      );
    assert.equal(
      r.k.manifest.extensions.karMetadata.soundfont,
      path.basename(p),
    );
    assert.ok(JSON.parse(fs.readFileSync(log)).includes(p));
    assert.ok(r.reports.some((x) => x.stage === "midi" && x.percent === null));
    assert.ok(r.reports.some((x) => x.stage === "verify"));
    const source = path.join(d, "song.kar");
    fs.writeFileSync(source, b);
    assert.equal((await saveConverted(source, r.k, false)).state, "disabled");
    assert.equal((await saveConverted(source, r.k, true)).state, "saved");
    assert.equal((await saveConverted(source, r.k, true)).state, "exists");
    assert.deepEqual(
      K.decode(fs.readFileSync(path.join(d, "song.kj"))).files.get(
        "source/original.kar",
      ),
      b,
    );
    await assert.rejects(
      convertedWorker(
        {
          kind: "kar",
          b,
          name: "song.kar",
          midi: { soundfont: path.join(d, "deleted.sf2") },
        },
        env,
      ),
      /Nie znaleziono/,
    );
    await assert.rejects(
      convertedWorker(
        { kind: "kar", b, name: "song.kar" },
        { ...env, KARAJOY_FLUIDSYNTH: path.join(d, "missing") },
      ),
      /FluidSynth/,
    );
  },
);
test(
  "optional real synthesis with installed FluidSynth + system bank",
  { skip: !process.env.KARAJOY_TEST_MIDI },
  () => {
    const info = Midi.configuration();
    assert.ok(info.engine);
    const k = I.importKar(
      fixture(),
      "real.kar",
      process.env.KARAJOY_TEST_SOUNDFONT
        ? { soundfont: process.env.KARAJOY_TEST_SOUNDFONT }
        : {},
    );
    const out = K.decode(K.encode(k));
    const a = out.manifest.assets[0],
      b = out.files.get(a.path);
    assert.ok(b.length > 1000);
    assert.ok(["audio/flac", "audio/wav"].includes(a.mime));
    if (a.mime === "audio/wav") assert.ok(Midi.waveInfo(b).durationMs >= 4000);
    assert.equal(out.scene.layers[0].lines[0].segments[0].start, 500);
  },
);
test("Windows staging retains runtime DLLs, validates x64 and rejects tampering", (t) => {
  const B = require("../scripts/prepare-fluidsynth.cjs"),
    { createHash } = require("node:crypto"),
    d = folder(t),
    pe = Buffer.alloc(128);
  pe.writeUInt16LE(0x5a4d, 0);
  pe.writeUInt32LE(64, 60);
  pe.writeUInt32LE(0x4550, 64);
  pe.writeUInt16LE(0x8664, 68);
  const entries = new Map([
    ["release/bin/fluidsynth.exe", pe],
    ["release/bin/libfluidsynth-3.dll", pe],
    ["release/LICENSE", Buffer.from("test license")],
  ]);
  const staged = B.payload(entries);
  assert.ok(staged.has("bin/fluidsynth.exe"));
  assert.ok(staged.has("bin/libfluidsynth-3.dll"));
  assert.ok(staged.has("LICENSE"));
  assert.throws(
    () => B.payload(new Map([["bin/fluidsynth.exe", Buffer.alloc(128)]])),
    /x64/,
  );
  const files = {};
  for (const [n, b] of staged) {
    const p = path.join(d, n);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, b);
    files[n] = createHash("sha256").update(b).digest("hex");
  }
  fs.writeFileSync(
    path.join(d, "versions.json"),
    JSON.stringify({ version: B.version, archiveSha256: B.digest, files }),
  );
  assert.equal(B.verify(d), true);
  fs.appendFileSync(path.join(d, "bin/libfluidsynth-3.dll"), "corrupt");
  assert.throws(() => B.verify(d), /Niezgodna suma/);
  assert.ok(
    require("../package.json").build.win.extraResources.some(
      (r) => r.from === "vendor/fluidsynth",
    ),
  );
});
test("SoundFont settings UI shows automatic/custom states and retries errors", async () => {
  const vm = require("node:vm"),
    els = new Map(),
    $ = (id) => {
      if (!els.has(id)) els.set(id, { textContent: "", disabled: false });
      return els.get(id);
    };
  const automatic = {
    soundfont: "",
    bank: "/system/default.sf2",
    engine: "/bin/fluidsynth",
    automatic: true,
  };
  const custom = {
    ...automatic,
    soundfont: "/music/My.sf2",
    bank: "/music/My.sf2",
    automatic: false,
  };
  let fail = false;
  const box = {
    audience: false,
    $,
    window: {
      kara: {
        midiStatus: async () => automatic,
        midiPick: async () => {
          if (fail) throw Error("test failure");
          return custom;
        },
        midiReset: async () => automatic,
      },
    },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../src/midi-settings-ui.js"), "utf8"),
    box,
  );
  await new Promise((r) => setImmediate(r));
  assert.match($("midi-bank").textContent, /system\/default/);
  assert.equal($("midi-reset").disabled, true);
  await $("midi-pick").onclick();
  assert.match($("midi-bank").textContent, /My.sf2/);
  assert.equal($("midi-reset").disabled, false);
  fail = true;
  await $("midi-pick").onclick();
  assert.match($("midi-status").textContent, /test failure/);
  assert.match($("midi-bank").textContent, /My.sf2/);
  await $("midi-reset").onclick();
  assert.equal($("midi-reset").disabled, true);
  assert.match($("midi-bank").textContent, /Automatycznie/);
});
test(
  "main IPC: choose bank, import KAR from the library and direct dialog, save KJ and reset bank",
  { skip: process.platform === "win32" },
  async (t) => {
    const d = folder(t),
      songs = path.join(d, "songs"),
      config = path.join(d, "config");
    fs.mkdirSync(songs);
    fs.mkdirSync(config);
    const source = path.join(songs, "song.kar"),
      mid = path.join(songs, "instrumental.MID"),
      p = bank(d),
      audio = path.join(d, "test.wav"),
      fake = path.join(d, "fluidsynth");
    fs.writeFileSync(source, fixture());
    fs.writeFileSync(mid, fixture({ missing: true }));
    fs.writeFileSync(audio, wave());
    fs.writeFileSync(
      fake,
      `#!/usr/bin/env node\nconst a=process.argv.slice(2);require('node:fs').copyFileSync(${JSON.stringify(audio)},a[a.indexOf('-F')+1]);\n`,
      { mode: 0o700 },
    );
    fs.writeFileSync(
      path.join(config, "settings.json"),
      JSON.stringify({ directories: [songs] }),
    );
    const oldEngine = process.env.KARAJOY_FLUIDSYNTH,
      oldFfmpeg = process.env.KARAJOY_FFMPEG;
    process.env.KARAJOY_FLUIDSYNTH = fake;
    process.env.KARAJOY_FFMPEG = path.join(d, "missing");
    t.after(() => {
      for (const [n, v] of [
        ["KARAJOY_FLUIDSYNTH", oldEngine],
        ["KARAJOY_FFMPEG", oldFfmpeg],
      ]) {
        if (v === undefined) delete process.env[n];
        else process.env[n] = v;
      }
    });
    const Module = require("node:module"),
      original = Module._load,
      handlers = new Map(),
      reports = [];
    let ready,
      main,
      selected = p;
    class Window {
      constructor() {
        main = this;
        this.webContents = {
          setWindowOpenHandler() {},
          on() {},
          once() {},
          send(name, d) {
            if (name === "import-progress") reports.push(d);
          },
        };
      }
      on() {}
      loadFile() {}
      isDestroyed() {
        return false;
      }
    }
    const appEvents = new (require("node:events").EventEmitter)(),
      electron = {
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
          showOpenDialog: async (_w, opts) => {
            if (selected === mid)
              assert.deepEqual(opts.filters[0].extensions, ["kar", "mid"]);
            return { canceled: false, filePaths: [selected] };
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
    t.after(async () => {
      const quit = require("node:events").once(appEvents, "quit", {
        signal: AbortSignal.timeout(5000),
      });
      appEvents.emit("before-quit", { preventDefault() {} });
      await quit;
    });
    const invoke = (name, ...args) =>
      handlers.get(name)({ sender: main.webContents }, ...args);
    assert.equal((await invoke("settings:midi-status")).automatic, true);
    assert.equal((await invoke("settings:midi-pick")).soundfont, p);
    assert.equal((await invoke("settings:get")).midi.soundfont, p);
    await assert.rejects(
      handlers.get("settings:midi-pick")({ sender: {} }),
      /Unauthorized/,
    );
    assert.equal((await invoke("queue:add-file", source)).format, "KAR");
    const list = await invoke("library:scan"),
      entry = list.songs.find((s) => s.path === source);
    assert.equal(entry.format, "KAR");
    assert.equal(list.songs.find((s) => s.path === mid).format, "KAR");
    await invoke("settings:library", { saveConverted: true });
    const background = { mode: "preset", preset: "Alpha" };
    await invoke("settings:background", { ...background, source: "file" });
    const result = await invoke("library:play", entry.id);
    assert.equal(
      result.manifest.extensions.karMetadata.soundfont,
      path.basename(p),
    );
    assert.deepEqual(result.background, background);
    assert.equal(reports.at(-1).output.state, "saved");
    const saved = path.join(songs, "song.kj");
    assert.equal(
      K.decode(fs.readFileSync(saved)).manifest.extensions.source.format,
      "KAR",
    );
    selected = source;
    await invoke("open", "kar");
    assert.equal(reports.at(-1).output.state, "exists");
    const midiItem = await invoke("queue:add-file", mid);
    assert.equal(midiItem.format, "KAR");
    const midiLoaded = await invoke("library:play", midiItem.id);
    assert.equal(midiLoaded.manifest.extensions.source.format, "KAR");
    assert.equal(
      midiLoaded.manifest.extensions.source.name,
      "instrumental.MID",
    );
    assert.equal(midiLoaded.scene.layers.length, 0);
    assert.deepEqual(midiLoaded.background, background);
    assert.equal(
      require("../src/background.js").eligible(
        midiLoaded.scene,
        midiLoaded.background,
        midiLoaded.manifest.extensions.source.format,
      ),
      true,
    );
    assert.equal(reports.at(-1).output.state, "saved");
    const midiSaved = K.decode(
      fs.readFileSync(path.join(songs, "instrumental.kj")),
    );
    assert.deepEqual(
      midiSaved.files.get("source/original.kar"),
      fs.readFileSync(mid),
    );
    assert.equal(
      midiSaved.manifest.extensions.karMetadata.soundfont,
      path.basename(p),
    );
    selected = mid;
    await invoke("open", "kar");
    assert.equal(reports.at(-1).output.state, "exists");
    assert.equal((await invoke("settings:midi-reset")).automatic, true);
    assert.equal((await invoke("settings:get")).midi, undefined);
  },
);
test("MID alias: scan and drag index use KAR, including uppercase and no lyrics, and pre-MID cache expires", async (t) => {
  const d = folder(t),
    music = path.join(d, "music"),
    nested = path.join(music, "sub");
  fs.mkdirSync(nested, { recursive: true });
  const kar = path.join(music, "same.kar"),
    mid = path.join(music, "different.mid"),
    upper = path.join(nested, "instrumental.MID"),
    bad = path.join(music, "bad.mid"),
    cache = path.join(d, "index.json");
  fs.writeFileSync(kar, fixture());
  fs.writeFileSync(mid, fixture());
  fs.writeFileSync(upper, fixture({ missing: true }));
  fs.writeFileSync(bad, "bad");
  const result = await L.scan([music]);
  assert.equal(result.skipped, 1);
  assert.equal(result.songs.length, 3);
  for (const p of [kar, mid, upper]) {
    const item = result.songs.find((s) => s.path === p);
    assert.equal(item.format, "KAR");
    assert.equal(item.title, "Test KAR");
    assert.equal(item.audio, undefined);
    const external = await L.indexFile(p);
    assert.equal(external.format, "KAR");
    assert.equal(external.id, item.id);
    assert.equal(external.path, p);
    const session = {
      version: 1,
      entries: [
        {
          songId: item.id,
          format: item.format,
          title: item.title,
          artist: item.artist,
          singer: "",
          rate: 100,
          key: 0,
          sourcePath: p,
        },
      ],
    };
    assert.equal(Q.session(session).entries[0].format, "KAR");
  }
  const old = {
    version: 2,
    directories: [music],
    result: { songs: [result.songs.find((s) => s.path === kar)] },
    state: result.cacheState,
  };
  fs.writeFileSync(cache, JSON.stringify(old));
  assert.equal(await L.loadCache(cache, [music]), null);
  await L.saveCache(cache, [music], result);
  assert.equal((await L.loadCache(cache, [music])).songs.length, 3);
  assert.equal(JSON.parse(fs.readFileSync(cache, "utf8")).version, 4);
});
test("multiline tick-zero FF 01 credits without lyrics stay metadata, not visible song text", () => {
  const b = smf(1, [
    track(
      meta(0, 3, "Example song"),
      meta(0, 1, "Author Name"),
      meta(0, 1, "Title and artist\n"),
      meta(0, 1, "Arranged with software\n"),
      meta(0, 1, "Non-commercial use only\n"),
      tempo(0, 500000),
      meta(2400, 6, "A"),
      eot(0),
    ),
    track(
      meta(0, 3, "Guitar"),
      evt(0, 0x90, 60, 90),
      evt(2400, 0x80, 60, 0),
      eot(0),
    ),
  ]);
  const info = Kar.inspect(b, "example.kar");
  assert.equal(info.lyricTrack, null);
  assert.equal(info.lines.length, 0);
  const k = K.decode(
    K.encode(
      Kar.build(b, "example.kar", info, {
        filename: "midi.wav",
        bytes: wave(),
        synth: "test",
        soundfont: "test.sf2",
      }),
    ),
  );
  assert.equal(k.scene.layers.length, 0);
  assert.match(
    k.manifest.extensions.source.warnings[0],
    /nie znaleziono.*zsynchronizowanego tekstu.*podkład MIDI/,
  );
});
test("genuine tick-zero lyrics and timed FF 01 tracks still import", () => {
  for (const b of [
    smf(0, [
      track(
        meta(0, 3, "Words"),
        meta(0, 1, "hello"),
        evt(0, 0x90, 60, 90),
        evt(480, 0x80, 60, 0),
        eot(0),
      ),
    ]),
    smf(0, [
      track(
        meta(0, 1, "@KMIDI KARAOKE FILE"),
        meta(0, 1, "/hello"),
        evt(0, 0x90, 60, 90),
        evt(480, 0x80, 60, 0),
        eot(0),
      ),
    ]),
    smf(0, [
      track(
        meta(0, 5, "hello"),
        evt(0, 0x90, 60, 90),
        evt(480, 0x80, 60, 0),
        eot(0),
      ),
    ]),
    smf(0, [
      track(
        evt(0, 0x90, 60, 90),
        meta(240, 1, "/hello"),
        evt(240, 0x80, 60, 0),
        eot(0),
      ),
    ]),
  ])
    assert.equal(Kar.inspect(b, "example.kar").lines.length, 1);
});
test(
  "optional supplied KAR references contain no synchronized lyrics",
  { skip: !process.env.KARAJOY_NO_LYRICS_DIR },
  () => {
    const files = fs
      .readdirSync(process.env.KARAJOY_NO_LYRICS_DIR)
      .filter((name) => /\.(?:kar|mid)$/i.test(name));
    assert.ok(files.length);
    for (const name of files) {
      const b = fs.readFileSync(
          path.join(process.env.KARAJOY_NO_LYRICS_DIR, name),
        ),
        meta = Kar.inspect(b, name);
      assert.equal(meta.lines.length, 0);
      assert.equal(meta.lyricTrack, null);
      assert.ok(meta.notes > 0);
      const k = K.decode(
        K.encode(
          Kar.build(b, name, meta, {
            filename: "midi.wav",
            bytes: wave(),
            synth: "test",
            soundfont: "test.sf2",
          }),
        ),
      );
      assert.equal(k.scene.layers.length, 0);
      assert.ok(k.manifest.assets.every((a) => a.mime.startsWith("audio/")));
      const B = require("../src/background.js");
      for (const source of ["file", "none"])
        for (const mode of ["preset", "random", "plasma", "none"]) {
          const prefs = { source, mode, preset: "Alpha" };
          assert.equal(
            B.eligible(k.scene, prefs, k.manifest.extensions.source.format),
            true,
          );
          assert.equal(
            B.choose(prefs, "song", ["Alpha"]).mode,
            mode === "random" ? "preset" : mode,
          );
        }
    }
  },
);
