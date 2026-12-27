const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const K = require("../src/kj.cjs"),
  I = require("../src/import.cjs"),
  L = require("../src/library.cjs"),
  V = require("../src/library-view.js"),
  S = require("../src/settings.cjs");
const { pack } = require("../src/zip.cjs");
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "kj-library-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}
async function kj(p, title, artist, genre = "") {
  const k = K.create(title, artist, genre);
  const a = K.asset(k, "test.mp3", Buffer.from([1, 2, 3]));
  k.manifest.audio.push({ asset: a, role: "primary" });
  await fs.writeFile(p, K.encode(k));
}
test("settings persist normalized preferences and multiple unique directories across restart", async (t) => {
  const r = await fixture(t),
    f = path.join(r, "config", "settings.json"),
    s = S.createStore(f);
  assert.equal(await s.load(), null);
  assert.deepEqual(s.get().lyrics, {
    fill: "file",
    guide: "off",
    breakMin: 10,
  });
  await Promise.all([
    s.update((v) => ({ ...v, directories: [r, r, "relative"] })),
    s.update((v) => ({
      ...v,
      lyrics: { fill: "block", guide: "both", ballHit: "word-end", breakMin: 15 },
    })),
  ]);
  const again = S.createStore(f);
  assert.equal(await again.load(), null);
  assert.deepEqual(again.get(), {
    version: 1,
    language: "auto",
    randomSingerNames: true,
    singerNicknames: require("../src/singer-nicknames.js").normalize(),
    directories: [r],
    lyrics: { fill: "block", guide: "both", ballHit: "word-end", breakMin: 15 },
    queue: {
      mode: "auto",
      seconds: 20,
      tickerCurrent: false,
      tickerNext: 0,
      tickerFrequency: "often",
      tickerPosition: "bottom",
      pauseDisplay: "logo",
      autoStartFirst: false,
      backgroundConversion: true,
      conversionPriority: "medium",
    },
    library: { doubleClick: "queue", saveConverted: false, position: "left" },
    audio: { deviceId: "", hideTrackNames: true, delayMs: 0 },
  });
  await again.update((v) => ({
    ...v,
    directories: [],
    lyrics: { fill: "invalid", guide: "invalid", ballHit: "invalid", breakMin: 9 },
  }));
  assert.deepEqual(again.get().lyrics, {
    fill: "file",
    guide: "off",
    breakMin: 10,
  });
});
test("invalid settings use defaults and report error", async (t) => {
  const r = await fixture(t),
    f = path.join(r, "settings.json");
  await fs.writeFile(f, "broken");
  const s = S.createStore(f);
  assert.match(await s.load(), /odczytac/);
  assert.deepEqual(s.get().directories, []);
});
test("library playlists persist concurrent additions and keep each song once per playlist", async (t) => {
  const file = path.join(await fixture(t), "settings.json");
  const store = S.createStore(file);
  const add = (name, id) => {
    let added;
    return store.update((settings) => {
      const playlists = settings.libraryPlaylists || [];
      added = V.addToPlaylist(playlists, name, id);
      return { ...settings, libraryPlaylists: playlists };
    }).then(() => added);
  };
  assert.deepEqual(await Promise.all([
    add(" Łódź na żywo ", "a"),
    add("ŁÓDŹ NA ŻYWO", "a"),
    add("Łódź na żywo", "b"),
    add("Finał", "a"),
  ]), [true, false, true, true]);
  const restarted = S.createStore(file);
  assert.equal(await restarted.load(), null);
  assert.deepEqual(restarted.get().libraryPlaylists, [
    { name: "Łódź na żywo", songIds: ["a", "b"] },
    { name: "Finał", songIds: ["a"] },
  ]);
});
test("removing from a playlist persists only that membership change", async (t) => {
  const file = path.join(await fixture(t), "settings.json");
  const store = S.createStore(file);
  await store.update((settings) => ({
    ...settings,
    libraryPlaylists: [
      { name: "Łódź na żywo", songIds: ["a"] },
      { name: "Finał", songIds: ["a", "b"] },
    ],
  }));
  await Promise.all([
    store.update((settings) => {
      assert.equal(V.removeFromPlaylist(settings.libraryPlaylists, " ŁÓDŹ NA ŻYWO ", "a"), true);
      return settings;
    }),
    store.update((settings) => {
      assert.equal(V.removeFromPlaylist(settings.libraryPlaylists, "Łódź na żywo", "a"), false);
      V.addToPlaylist(settings.libraryPlaylists, "Finał", "c");
      return settings;
    }),
  ]);
  const restarted = S.createStore(file);
  assert.equal(await restarted.load(), null);
  assert.deepEqual(restarted.get().libraryPlaylists, [
    { name: "Łódź na żywo", songIds: [] },
    { name: "Finał", songIds: ["a", "b", "c"] },
  ]);
});
test("playlist search combines name and song fragments and paginates available entries", () => {
  const songs = V.prepare([
    { id: "a", title: "Love Crimes", artist: "Moonspell", path: "/a.kj" },
    { id: "b", title: "Moongate", artist: "Samael", path: "/b.kfn" },
  ]);
  const playlists = [
    { name: "Łódź na żywo", songIds: ["a", "missing", "b"] },
    { name: "Finał", songIds: ["a"] },
  ];
  const view = V.playlistGroups(songs, playlists, "lodz", 1);
  assert.equal(view.total, 2);
  assert.deepEqual(view.groups, [{ label: "Łódź na żywo", songs: [songs[0]] }]);
  assert.equal(V.playlistGroups(songs, playlists, "lodz sama").groups[0].songs[0].id, "b");
  assert.equal(V.playlistGroups(songs.slice(0, 1), playlists, "lodz sama").total, 0);
  assert.equal(V.playlistGroups(songs, playlists, "love").total, 2);
});
test("recursive multi-root index: KJ metadata, KFN INI, CDG case-insensitive audio, errors and overlap", async (t) => {
  const r = await fixture(t),
    sub = path.join(r, "pod"),
    other = path.join(r, "other");
  await fs.mkdir(sub);
  await fs.mkdir(other);
  await kj(path.join(sub, "ignored.KJ"), "Własny tytuł", "Łódź");
  await fs.writeFile(
    path.join(other, "test.KFN"),
    pack(
      new Map([
        ["Song.ini", Buffer.from("[General]\nTitle=Moongate\nArtist=Samael\n")],
        ["sound.mp3", Buffer.from([1, 2, 3])],
      ]),
    ),
  );
  await fs.writeFile(path.join(sub, "Moonspell - Ruin.CDG"), Buffer.alloc(24));
  await fs.writeFile(path.join(sub, "moonspell - ruin.MP3"), Buffer.alloc(12));
  await fs.writeFile(path.join(sub, "orphan.cdg"), Buffer.alloc(24));
  await fs.writeFile(path.join(sub, "bad.kj"), "bad");
  await fs.writeFile(path.join(sub, "unrelated.mp3"), Buffer.alloc(2));
  if (process.platform !== "win32") await fs.symlink(r, path.join(sub, "loop"));
  const steps = [];
  const out = await L.scan([r, sub, path.join(r, "missing")], (p) =>
    steps.push(p),
  );
  assert.equal(out.songs.length, 3);
  assert.equal(out.skipped, 3);
  assert.equal(new Set(out.songs.map((s) => s.id)).size, 3);
  assert.deepEqual(out.songs.find((s) => s.format === "KJ").artist, "Łódź");
  assert.equal(out.songs.find((s) => s.format === "KFN").artist, "Samael");
  const cdg = out.songs.find((s) => s.format === "CDG");
  assert.equal(cdg.title, "Ruin");
  assert.equal(cdg.audio, path.join(sub, "moonspell - ruin.MP3"));
  assert.equal(steps.at(-1).found, 3);
  assert.equal(await L.checkedFile(cdg.path), cdg.path);
});
test("search ignores Polish diacritics and case, groups artist, searches multiple terms and paths", () => {
  const v = V.prepare([
    { artist: "Łódź", title: "Świat", path: "/a", format: "KJ" },
    { artist: "ŁÓDŹ", title: "Życie", path: "/b", format: "KFN" },
    { artist: "Moonspell", title: "Love Crimes", path: "/a", format: "KJ" },
    { artist: "", title: "Unknown", path: "/x", format: "CDG" },
  ]);
  assert.equal(V.groups(v, "lodz SWIAT").total, 1);
  assert.equal(V.groups(v, "Lodz").groups.length, 1);
  assert.equal(V.groups(v, "moon crimes").total, 1);
  assert.equal(V.groups(v, "/a").total, 2);
  assert.equal(V.groups(v, "", 1).total, 4);
  assert.equal(V.groups(v, "", 1).groups[0].songs.length, 1);
  assert.equal(V.groups(v, "unknown").groups[0].label, "Nieznany artysta");
});
test("search treats accented and plain queries alike across library metadata and paths", () => {
  const songs = V.prepare([
    { id: "pl", artist: "Łódź", title: "Dzień", path: "/p/Łódź.kj", format: "KJ" },
    { id: "eu", artist: "Søren", title: "Cœur groß", genre: "Việt", path: "/Đổi/Æon.kj", format: "KJ" },
    { id: "ascii", artist: "Plain", title: "Dzien", path: "/ascii.kj", format: "KJ" },
  ]);
  const matches = (query) =>
    V.groups(songs, query).groups.flatMap((group) => group.songs.map((s) => s.id));
  assert.deepEqual(matches("dzien"), ["pl", "ascii"]);
  assert.deepEqual(matches("DZIEŃ"), matches("dzien"));
  assert.deepEqual(matches("lodz dzien"), ["pl"]);
  assert.deepEqual(matches("soren coeur gross viet doi/aeon"), ["eu"]);
  assert.deepEqual(matches("Søren Cœur groß Việt Đổi/Æon"), ["eu"]);
  assert.equal(V.groups(songs, "soren").groups[0].label, "Søren");
});
test("library can search and group by genre", () => {
  const v = V.prepare([
    { artist: "A", title: "One", genre: "Pop", path: "/a", format: "KJ" },
    { artist: "B", title: "Two", genre: "pop", path: "/b", format: "KFN" },
    { artist: "C", title: "Three", path: "/c", format: "CDG" },
  ]);
  assert.equal(V.groups(v, "pop").total, 2);
  const groups = V.groups(v, "", Infinity, true).groups;
  assert.deepEqual(groups.map((g) => g.label), ["Pop", "Bez gatunku"]);
  assert.equal(groups[0].songs.length, 2);
});
test("filename fallback and incomplete metadata", () => {
  assert.deepEqual(
    L.metadataWithFallback("/songs/Artist - Title.kj", {
      title: "",
      artist: "",
    }),
    { artist: "Artist", title: "Title" },
  );
  assert.deepEqual(
    L.metadataWithFallback("/songs/Artist - Title.kj", {
      title: "Real",
      artist: "Real Artist",
    }),
    { artist: "Real Artist", title: "Real" },
  );
});
test("KJ metadata index preserves genre", async (t) => {
  const r = await fixture(t),
    p = path.join(r, "Artist - Title.kj");
  await kj(p, "Title", "Artist", "Rock");
  const item = await L.indexFile(p);
  assert.equal(item.genre, "Rock");
});
test("indexes one external song file without scanning sibling directories", async (t) => {
  const r = await fixture(t);
  const p = path.join(r, "Artist - Outside.kj");
  await kj(p, "Outside", "Artist");
  const entry = await L.indexFile(p);
  assert.equal(entry.format, "KJ");
  assert.equal(entry.external, true);
  assert.equal(entry.path, p);
  assert.equal((await L.indexFile(p)).id, entry.id);
});
test("same-named KJ candidates must carry the original KFN checksum", async (t) => {
  const root = await fixture(t);
  const elsewhere = path.join(root, "conversions");
  await fs.mkdir(elsewhere);
  const source = path.join(root, "song.kfn");
  const bytes = await fs.readFile(path.join(__dirname, "../examples/demo.kfn"));
  await fs.writeFile(source, bytes);
  const nearby = path.join(root, "song.KJ");
  await kj(nearby, "Old conversion", "");
  assert.equal(await L.matchingKj(source), null);

  const converted = I.importKfn(bytes, "song.kfn");
  converted.manifest.extensions.source.warnings.push("eff1: FFmpeg: conversion timeout");
  await fs.writeFile(nearby, K.encode(converted));
  assert.equal(await L.matchingKj(source), null);
  converted.manifest.extensions.source.warnings.pop();
  const remote = path.join(elsewhere, "song.kj");
  await fs.writeFile(remote, K.encode(converted));
  const catalog = [{ format: "KJ", path: remote }];
  assert.equal((await L.matchingKj(source, catalog)).path, remote);

  await fs.copyFile(remote, nearby);
  assert.equal((await L.matchingKj(source, catalog)).path, nearby);

  const { crc } = require("../src/zip.cjs");
  const legacyMarker = "source-" + crc(bytes).toString(16).padStart(8, "0") + ".crc";
  converted.files.set(legacyMarker, Buffer.alloc(0));
  await fs.writeFile(nearby, K.encode(converted));
  assert.equal((await L.matchingKj(source, catalog)).path, remote);
  converted.files.delete("source-26e34c48c3e6e21b.xxh64");
  await fs.writeFile(nearby, K.encode(converted));
  assert.equal((await L.matchingKj(source, catalog)).path, nearby);

  await fs.appendFile(source, Buffer.from("changed source"));
  assert.equal(await L.matchingKj(source, catalog), null);
});
test("indexes supported video extensions without conversion", async (t) => {
  const r = await fixture(t),
    p = path.join(r, "Artist - Clip.MP4");
  await fs.writeFile(p, Buffer.from("video"));
  const out = await L.scan([r]);
  assert.deepEqual(
    out.songs.map((s) => ({
      format: s.format,
      title: s.title,
      artist: s.artist,
    })),
    [{ format: "MP4", title: "Clip", artist: "Artist" }],
  );
  const entry = await L.indexFile(p);
  assert.equal(entry.format, "MP4");
  assert.equal(entry.size, 5);
  assert.equal(out.songs[0].size, 5);
});
test("worker returns catalog and progress", async (t) => {
  const r = await fixture(t);
  await kj(path.join(r, "a.kj"), "a", "b");
  const w = new Worker(path.join(__dirname, "../src/library-worker.cjs"), {
    workerData: { directories: [r] },
  });
  t.after(() => w.terminate());
  const events = await new Promise((resolve, reject) => {
    const a = [];
    w.on("message", (m) => {
      a.push(m);
      if (m.result) resolve(a);
      else if (m.error) reject(Error(m.error));
    });
    w.on("error", reject);
    w.on("exit", (c) => {
      if (c) reject(Error(String(c)));
    });
  });
  assert.equal(events.at(-1).result.songs.length, 1);
  assert.ok(events.some((e) => e.progress));
});
test("library cache loads unchanged index and invalidates changed files", async (t) => {
  const base = await fixture(t),
    music = path.join(base, "music"),
    cache = path.join(base, "library-index.json");
  await fs.mkdir(music);
  const song = path.join(music, "a.kj");
  await kj(song, "a", "b");
  const scanned = await L.scan([music]);
  const { size } = await fs.stat(song);
  assert.equal(scanned.songs[0].size, size);
  // Simulate an existing index whose song records predate the size field.
  delete scanned.songs[0].size;
  await L.saveCache(cache, [music], scanned);
  const cached = await L.loadCache(cache, [music]);
  assert.equal(cached.songs.length, 1);
  assert.equal(cached.songs[0].size, size);
  await fs.appendFile(song, "changed");
  assert.equal(await L.loadCache(cache, [music]), null);
});
test("limits and unavailable directory are reported", async (t) => {
  const r = await fixture(t);
  await kj(path.join(r, "a.kj"), "a", "b");
  await kj(path.join(r, "b.kj"), "b", "b");
  const out = await L.scan([r], () => {}, { maxSongs: 1 });
  assert.equal(out.songs.length, 1);
  assert.equal(out.truncated, true);
});
test(
  "symlink replacement rejected before playback",
  { skip: process.platform === "win32" },
  async (t) => {
    const r = await fixture(t);
    const a = path.join(r, "a.kj"),
      b = path.join(r, "b.kj");
    await kj(a, "a", "b");
    await kj(b, "b", "b");
    await fs.unlink(a);
    await fs.symlink(b, a);
    await assert.rejects(L.checkedFile(a), /odswiez/);
  },
);
test("KJ metadata index supports deflate without loading audio", async (t) => {
  const r = await fixture(t);
  const p = path.join(r, "compressed.kj");
  const z = require("node:zlib"),
    { crc } = require("../src/zip.cjs");
  const name = Buffer.from("manifest.json"),
    data = Buffer.from(
      JSON.stringify({ format: "KJ", title: "T", artist: "A" }),
    ),
    compressed = z.deflateRawSync(data);
  const local = Buffer.alloc(30),
    central = Buffer.alloc(46),
    end = Buffer.alloc(22);
  local.writeUInt32LE(0x04034b50);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(8, 8);
  central.writeUInt32LE(0x02014b50);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc(data), 16);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + name.length, 12);
  end.writeUInt32LE(30 + name.length + compressed.length, 16);
  await fs.writeFile(
    p,
    Buffer.concat([local, name, compressed, central, name, end]),
  );
  assert.deepEqual(await L.kjMetadata(p, (await fs.stat(p)).size), {
    title: "T",
    artist: "A",
  });
});

test("fragment search matches artist and title in any order, not unrelated directories", () => {
  const v = V.prepare([
    {
      id: "love",
      artist: "Moonspell",
      title: "Love Crimes",
      path: "/music/metal/a.kfn",
      format: "KFN",
    },
    {
      id: "ruin",
      artist: "Moonspell",
      title: "Ruin & Misery",
      path: "/music/love/b.kj",
      format: "KJ",
    },
    {
      id: "moon",
      artist: "Samael",
      title: "Moongate",
      path: "/music/love/c.kj",
      format: "KJ",
    },
    {
      id: "polish",
      artist: "Łódź",
      title: "Świat",
      path: "C:\\karaoke\\d.cdg",
      format: "CDG",
    },
  ]);
  const ids = (q) =>
    V.groups(v, q).groups.flatMap((g) => g.songs.map((s) => s.id));
  for (const q of [
    "mo lo",
    "lo mo",
    "  MO   lo  ",
    "spell crim",
    "crim spell",
    "moon love KFN",
  ])
    assert.deepEqual(ids(q), ["love"], q);
  assert.deepEqual(ids("lo sw"), ["polish"]);
  assert.deepEqual(ids("mo missing"), []);
  assert.deepEqual(ids("/music/love mo"), ["ruin", "moon"]);
  assert.deepEqual(ids("C:\\karaoke"), ["polish"]);
  assert.equal(ids("  ").length, 4);
});

test("library always queues, including after loading legacy direct playback settings", async (t) => {
  const r = await fixture(t),
    f = path.join(r, "settings.json");
  await fs.writeFile(
    f,
    JSON.stringify({
      version: 1,
      directories: [r],
      queue: { mode: "manual", seconds: 42 },
      lyrics: { guide: "ball" },
    }),
  );
  const s = S.createStore(f);
  await s.load();
  assert.deepEqual(s.get().library, {
    doubleClick: "queue",
    saveConverted: false,
    position: "left",
  });
  for (const invalid of [
    undefined,
    null,
    {},
    { doubleClick: "other" },
    { doubleClick: 1 },
  ])
    assert.deepEqual(V.preferences(invalid), {
      doubleClick: "queue",
      saveConverted: false,
      position: "left",
    });
  await s.update((v) => ({ ...v, library: { doubleClick: "play" } }));
  const again = S.createStore(f);
  await again.load();
  assert.deepEqual(again.get().library, {
    doubleClick: "queue",
    saveConverted: false,
    position: "left",
  });
  assert.deepEqual(again.get().directories, [r]);
  assert.equal(again.get().queue.mode, "manual");
  assert.equal(again.get().lyrics.guide, "ball");
  await again.update((v) => ({ ...v, library: { doubleClick: "queue" } }));
  const third = S.createStore(f);
  await third.load();
  assert.equal(third.get().library.doubleClick, "queue");
});

test("library defaults to the left and restores a saved position", async (t) => {
  const file = path.join(await fixture(t), "settings.json");
  const store = S.createStore(file);
  assert.equal(store.get().library.position, "left");
  assert.equal(V.preferences({ position: "invalid" }).position, "left");
  for (const position of ["right", "bottom", "left"]) {
    await store.update((s) => ({ ...s, library: { ...s.library, position } }));
    const restarted = S.createStore(file);
    assert.equal(await restarted.load(), null);
    assert.equal(restarted.get().library.position, position);
  }
});
