const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { inflateRawSync } = require("node:zlib");
const { MAX, crc } = require("./zip.cjs");
const { sourceHashName, sourceHashPattern } = require("./kj.cjs");
const XXH64 = require("./xxh64.cjs");
const I = require("./import.cjs");
const Meta = require("./kfn-metadata.cjs");
const Kar = require("./kar.cjs");
const audioExt = [".mp3", ".wav", ".ogg", ".flac", ".m4a", ".opus", ".aac"];
const songExt = new Set([".kj", ".kfn", ".cdg", ".kar", ".mid"]);
// MIDI files share the KAR importer, metadata, queue format and settings.
const midiExt = (ext) => ext === ".kar" || ext === ".mid";
const formatFor = (ext) => (midiExt(ext) ? "KAR" : ext.slice(1).toUpperCase());
// Invalidate pre-MID catalogues even when the song directories did not change.
const INDEX_VERSION = 4;
const videoExt = new Set([".mp4", ".mov", ".mkv", ".avi", ".webm", ".wmv"]);
const maxMetadata = 4 * 1024 * 1024;
const idFor = (p) => createHash("sha256").update(p).digest("hex");
function filenameMetadata(p) {
  const name = path.basename(p, path.extname(p)),
    i = name.indexOf(" - ");
  return i > 0
    ? {
        artist: name.slice(0, i).trim(),
        title: name.slice(i + 3).trim() || name,
      }
    : { artist: "", title: name };
}
const clean = (x) => (typeof x === "string" ? x.trim().slice(0, 512) : "");
function metadataWithFallback(p, m) {
  const f = filenameMetadata(p);
  const rawGenre = m.genre ?? m.genreid ?? m.extensions?.kfnMetadata?.genre ?? m.extensions?.kfnMetadata?.genreid;
  const genre = typeof rawGenre === 'string' || typeof rawGenre === 'number' ? String(rawGenre).trim().slice(0, 128) : '';
  return {
    ...(genre && !['-1', '4294967295'].includes(genre) ? { genre } : {}),
    artist: clean(m.artist) || f.artist,
    title: clean(m.title) || f.title,
  };
}
async function readAt(h, n, pos) {
  const b = Buffer.alloc(n);
  let off = 0;
  while (off < n) {
    const { bytesRead } = await h.read(b, off, n - off, pos + off);
    if (!bytesRead) throw Error("Niepelny plik");
    off += bytesRead;
  }
  return b;
}
async function kjDirectory(h, size) {
  if (size < 22 || size > MAX) throw Error("Nieprawidlowy rozmiar KJ");
  const tail = await readAt(
    h,
    Math.min(size, 65557),
    Math.max(0, size - 65557),
  );
  let e = -1;
  for (let i = tail.length - 22; i >= 0; i--)
    if (
      tail.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + tail.readUInt16LE(i + 20) === tail.length
    ) {
      e = i;
      break;
    }
  if (e < 0) throw Error("Brak katalogu ZIP");
  const count = tail.readUInt16LE(e + 10),
    len = tail.readUInt32LE(e + 12),
    start = tail.readUInt32LE(e + 16);
  if (
    tail.readUInt32LE(e + 4) !== 0 ||
    tail.readUInt16LE(e + 8) !== count ||
    count > 4096 ||
    len > maxMetadata ||
    start + len !== size - tail.length + e
  )
    throw Error("Nieobslugiwany katalog ZIP");
  const dir = await readAt(h, len, start);
  const entries = [];
  let off = 0;
  for (let i = 0; i < count; i++) {
    if (off + 46 > len || dir.readUInt32LE(off) !== 0x02014b50)
      throw Error("Bledny wpis ZIP");
    const nl = dir.readUInt16LE(off + 28),
      xl = dir.readUInt16LE(off + 30),
      cl = dir.readUInt16LE(off + 32),
      end = off + 46 + nl + xl + cl;
    if (end > len) throw Error("Bledny wpis ZIP");
    entries.push({
      name: dir.subarray(off + 46, off + 46 + nl).toString("utf8"),
      flags: dir.readUInt16LE(off + 8),
      method: dir.readUInt16LE(off + 10),
      crc: dir.readUInt32LE(off + 16),
      z: dir.readUInt32LE(off + 20),
      n: dir.readUInt32LE(off + 24),
      at: dir.readUInt32LE(off + 42),
    });
    off = end;
  }
  if (off !== len) throw Error("Bledny wpis ZIP");
  return { entries, start };
}
// ZIP central directory + manifest only; no audio/graphics inflation during indexing.
async function kjMetadata(p, size) {
  const h = await fs.open(p, "r");
  try {
    const manifest = await readKjManifest(h, await kjDirectory(h, size));
    return metadataWithFallback(p, manifest);
  } finally {
    await h.close();
  }
}
async function readKjManifest(h, { entries, start }) {
  const manifests = entries.filter((entry) => entry.name === "manifest.json");
  if (manifests.length > 1) throw Error("Powtorzony manifest");
  const [found] = manifests;
  if (
    !found ||
    found.n > maxMetadata ||
    found.z > maxMetadata ||
    found.at + 30 > start ||
    found.flags & 1 ||
    ![0, 8].includes(found.method)
  )
    throw Error("Brak poprawnego manifestu");
  const local = await readAt(h, 30, found.at);
  const pos = found.at + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
  if (local.readUInt32LE(0) !== 0x04034b50 || pos + found.z > start)
    throw Error("Bledny naglowek ZIP");
  const raw = await readAt(h, found.z, pos),
    b =
      found.method === 0
        ? raw
        : inflateRawSync(raw, { maxOutputLength: Math.max(1, found.n) });
  if (b.length !== found.n || crc(b) !== found.crc)
    throw Error("Bledna suma manifestu");
  const m = JSON.parse(b.toString("utf8"));
  if (m.format !== "KJ" || typeof m.title !== "string")
    throw Error("Nieprawidlowy manifest KJ");
  return m;
}
const sameFile = (a, b) =>
  a.dev === b.dev &&
  a.ino === b.ino &&
  a.size === b.size &&
  a.mtimeMs === b.mtimeMs &&
  a.ctimeMs === b.ctimeMs;
const legacySourcePattern = /^source-[0-9a-f]{8}\.crc$/;
async function fileSourceMarker(p, legacy) {
  const h = await fs.open(await checkedFile(p), "r");
  try {
    const before = await h.stat();
    if (!before.isFile() || before.size > MAX) return null;
    const chunk = Buffer.allocUnsafe(256 * 1024);
    const hash = legacy ? null : new XXH64();
    let checksum = 0;
    let offset = 0;
    while (offset < before.size) {
      const { bytesRead } = await h.read(
        chunk,
        0,
        Math.min(chunk.length, before.size - offset),
        offset,
      );
      if (!bytesRead) return null;
      const bytes = chunk.subarray(0, bytesRead);
      if (hash) hash.update(bytes);
      else checksum = crc(bytes, checksum);
      offset += bytesRead;
    }
    if (!sameFile(before, await fs.stat(p))) return null;
    return hash
      ? sourceHashName(hash.digest())
      : "source-" + checksum.toString(16).padStart(8, "0") + ".crc";
  } finally {
    await h.close();
  }
}
async function* kjCandidates(source, catalog) {
  const { dir, name } = path.parse(source);
  const stem = name.toLowerCase();
  const sameName = (file) => {
    const candidate = path.parse(file);
    return candidate.ext.toLowerCase() === ".kj" &&
      candidate.name.toLowerCase() === stem;
  };
  yield path.join(dir, name + ".kj");
  const siblings = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const sibling of siblings)
    if (sibling.isFile() && sameName(sibling.name))
      yield path.join(dir, sibling.name);
  for (const entry of catalog)
    if (entry.format === "KJ" && sameName(entry.path)) yield entry.path;
}
async function matchingKj(source, catalog = []) {
  if (path.extname(source).toLowerCase() !== ".kfn") return null;
  const seen = new Set();
  const checksums = new Map();
  for await (const p of kjCandidates(source, catalog)) {
    if (seen.has(p)) continue;
    seen.add(p);
    try {
      const h = await fs.open(await checkedFile(p), "r");
      try {
        const stat = await h.stat();
        const dir = await kjDirectory(h, stat.size);
        const markers = dir.entries.filter((entry) =>
          sourceHashPattern.test(entry.name) || legacySourcePattern.test(entry.name),
        );
        const [marker] = markers;
        if (
          markers.length !== 1 ||
          marker.n !== 0 ||
          marker.crc !== 0 ||
          marker.flags & 1 ||
          ![0, 8].includes(marker.method) ||
          !dir.entries.some((entry) => entry.name === "scene.json")
        )
          continue;
        const legacy = legacySourcePattern.test(marker.name);
        if (!checksums.has(legacy))
          checksums.set(legacy, await fileSourceMarker(source, legacy).catch(() => null));
        const checksum = checksums.get(legacy);
        if (!checksum) return null;
        if (marker.name !== checksum) continue;
        const manifest = await readKjManifest(h, dir);
        const origin = manifest.extensions?.source;
        if (
          origin?.format === "KFN" &&
          (origin.videoConversionIncomplete === true ||
            (Array.isArray(origin.warnings) &&
              origin.warnings.some(
                (warning) => typeof warning === "string" &&
                  /: (?:FFmpeg: |Invalid or oversized WebM)/.test(warning),
              )))
        )
          continue;
        if (sameFile(stat, await fs.stat(p)))
          return {
            ...metadataWithFallback(p, manifest),
            id: idFor(p),
            path: p,
            size: stat.size,
            format: "KJ",
            external: true,
          };
      } finally {
        await h.close();
      }
    } catch {
      // An unreadable or malformed alternate must not block adding the KFN.
    }
  }
  return null;
}
async function kfnMetadata(p, size) {
  if (size > MAX) throw Error("KFN za duzy");
  const { header, entries } = I.readKfnContainer(
    await fs.readFile(p),
    (n) => n.replace(/\\/g, "/").split("/").pop().toLowerCase() === "song.ini",
  );
  const song = entries[0];
  if (!song || song.data.length > maxMetadata)
    throw Error("Brak lub za duzy Song.ini");
  const g = I.sections(I.iniText(song.data)).get("general") || new Map();
  return metadataWithFallback(p, Meta.metadata(header, g).fields);
}
async function karMetadata(p, size) {
  if (size > Kar.MAX_KAR) throw Error("KAR przekracza 16 MiB");
  return metadataWithFallback(
    p,
    Kar.metadata(Kar.parse(await fs.readFile(p)), p),
  );
}
async function scan(directories, progress = () => {}, limits = {}) {
  const songs = [],
    errors = [],
    seenDirs = new Set(),
    seenFiles = new Set(),
    fingerprintDirs = [],
    fingerprintFiles = [],
    maxSongs = limits.maxSongs ?? 50000,
    maxDirs = limits.maxDirs ?? 20000;
  let skipped = 0,
    visited = 0,
    truncated = false;
  const warn = (p, e) => {
    skipped++;
    if (errors.length < 100)
      errors.push({ path: p, message: e.message || String(e) });
  };
  for (const root of directories) {
    const stack = [root];
    while (stack.length) {
      if (songs.length >= maxSongs || seenDirs.size >= maxDirs) {
        truncated = true;
        break;
      }
      const dir = stack.pop();
      let real, entries;
      try {
        real = await fs.realpath(dir);
        if (seenDirs.has(real)) continue;
        seenDirs.add(real);
        const dirStat = await fs.stat(real);
        fingerprintDirs.push({ path: real, mtimeMs: dirStat.mtimeMs });
        entries = await fs.readdir(real, { withFileTypes: true });
      } catch (e) {
        warn(dir, e);
        continue;
      }
      const byName = new Map();
      for (const e of entries) {
        if (e.isFile()) {
          const key = e.name.toLowerCase();
          if (!byName.has(key)) byName.set(key, []);
          byName.get(key).push(e.name);
        }
      }
      for (const e of entries) {
        if (e.isDirectory()) {
          stack.push(path.join(real, e.name));
          continue;
        }
        if (!e.isFile()) continue;
        const ext = path.extname(e.name).toLowerCase();
        if (!songExt.has(ext) && !audioExt.includes(ext) && !videoExt.has(ext))
          continue;
        if (
          (songExt.has(ext) || videoExt.has(ext)) &&
          songs.length >= maxSongs
        ) {
          truncated = true;
          break;
        }
        const p = path.join(real, e.name);
        if (seenFiles.has(p)) continue;
        seenFiles.add(p);
        visited++;
        try {
          const st = await fs.stat(p);
          if (!st.isFile() || (st.size > MAX && !videoExt.has(ext)))
            throw Error("Nieprawidlowy rozmiar pliku");
          fingerprintFiles.push({
            path: p,
            size: st.size,
            mtimeMs: st.mtimeMs,
          });
          if (!songExt.has(ext) && !videoExt.has(ext)) continue;
          let m, audio;
          if (ext === ".kj") m = await kjMetadata(p, st.size);
          else if (ext === ".kfn") m = await kfnMetadata(p, st.size);
          else if (midiExt(ext)) m = await karMetadata(p, st.size);
          else if (videoExt.has(ext)) m = filenameMetadata(p);
          else {
            const stem = path
              .basename(e.name, path.extname(e.name))
              .toLowerCase();
            for (const a of audioExt) {
              const names = byName.get(stem + a);
              if (names?.length === 1) {
                audio = path.join(real, names[0]);
                break;
              }
            }
            if (!audio) throw Error("Brak podkladu audio o tej samej nazwie");
            if (st.size % 24) throw Error("Nieprawidlowe pakiety CDG");
            m = filenameMetadata(p);
          }
          songs.push({
            id: idFor(p),
            path: p,
            size: st.size,
            format: formatFor(ext),
            ...m,
            ...(audio ? { audio } : {}),
          });
        } catch (err) {
          warn(p, err);
        }
        if (visited % 20 === 0)
          progress({ visited, found: songs.length, skipped });
      }
    }
    if (truncated) break;
  }
  progress({ visited, found: songs.length, skipped });
  return {
    songs,
    errors,
    skipped,
    truncated,
    cacheState: { directories: fingerprintDirs, files: fingerprintFiles },
  };
}
async function indexFile(p) {
  const real = await fs.realpath(p),
    st = await fs.stat(real);
  const ext = path.extname(real).toLowerCase();
  if (!st.isFile() || (st.size > MAX && !videoExt.has(ext)))
    throw Error("Nieprawidlowy rozmiar pliku");
  if (!songExt.has(ext) && !videoExt.has(ext))
    throw Error(
      "Obsługiwane są pliki KJ, KFN, CDG, KAR, MID, MP4, MOV, MKV, AVI, WebM i WMV",
    );
  let m, audio;
  if (ext === ".kj") m = await kjMetadata(real, st.size);
  else if (ext === ".kfn") m = await kfnMetadata(real, st.size);
  else if (midiExt(ext)) m = await karMetadata(real, st.size);
  else if (videoExt.has(ext)) m = filenameMetadata(real);
  else {
    if (st.size % 24) throw Error("Nieprawidlowe pakiety CDG");
    const entries = await fs.readdir(path.dirname(real), {
        withFileTypes: true,
      }),
      stem = path.basename(real, path.extname(real)).toLowerCase();
    for (const e of entries) {
      if (!e.isFile() || !audioExt.includes(path.extname(e.name).toLowerCase()))
        continue;
      if (
        e.name.slice(0, -path.extname(e.name).length).toLowerCase() === stem
      ) {
        if (audio) throw Error("Wiele podkladow audio o tej samej nazwie");
        audio = path.join(path.dirname(real), e.name);
      }
    }
    if (!audio) throw Error("Brak podkladu audio o tej samej nazwie");
    m = filenameMetadata(real);
  }
  return {
    id: idFor(real),
    path: real,
    size: st.size,
    format: formatFor(ext),
    ...m,
    ...(audio ? { audio } : {}),
    external: true,
  };
}
async function loadCache(file, directories) {
  try {
    const cache = JSON.parse(await fs.readFile(file, "utf8"));
    if (
      cache.version !== INDEX_VERSION ||
      JSON.stringify(cache.directories) !== JSON.stringify(directories) ||
      !cache.result ||
      !cache.state
    )
      return null;
    for (const d of cache.state.directories) {
      const s = await fs.stat(d.path);
      if (!s.isDirectory() || s.mtimeMs !== d.mtimeMs) return null;
    }
    for (const f of cache.state.files) {
      const s = await fs.stat(f.path);
      if (!s.isFile() || s.size !== f.size || s.mtimeMs !== f.mtimeMs)
        return null;
    }
    const songs = cache.result.songs;
    if (songs.some((song) => song.size === undefined)) {
      // Older indexes already store file sizes in their validated fingerprints.
      const sizes = new Map(cache.state.files.map((file) => [file.path, file.size]));
      for (const song of songs) song.size ??= sizes.get(song.path);
    }
    return { ...cache.result, cacheState: cache.state };
  } catch {
    return null;
  }
}
async function saveCache(file, directories, result) {
  const data = JSON.stringify({
    version: INDEX_VERSION,
    directories,
    result: { ...result, cacheState: undefined },
    state: result.cacheState,
  });
  const tmp = file + ".tmp";
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(tmp, data + "\n", { mode: 0o600 });
    await fs.rename(tmp, file);
  } catch {
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}
// A catalog entry is a capability, not a path supplied by a renderer. Reject changed symlinks.
async function checkedFile(p) {
  const real = await fs.realpath(p);
  if (real !== p || !(await fs.stat(real)).isFile())
    throw Error("Plik zmienil polozenie; odswiez biblioteke");
  return real;
}
module.exports = {
  scan,
  indexFile,
  loadCache,
  saveCache,
  filenameMetadata,
  metadataWithFallback,
  kjMetadata,
  kfnMetadata,
  karMetadata,
  checkedFile,
  matchingKj,
};
