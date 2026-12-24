const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const AudioOutput = require("./audio-output.js");
const MidiAudio = require("./midi-audio.cjs");
const LyricPreferences = require("./lyric-preferences.js");
const SongBackground = require("./background.js");
const Queue = require("./queue.js");
const LibraryView = require("./library-view.js");
const Singers = require("./singers.js");
const SingerNicknames = require("./singer-nicknames.js");
function normalize(raw = {}) {
  const directories = [
    ...new Set(
      (Array.isArray(raw?.directories) ? raw.directories : [])
        .filter(
          (p) =>
            typeof p === "string" && path.isAbsolute(p) && !p.includes("\0"),
        )
        .map((p) => path.normalize(p)),
    ),
  ].slice(0, 128);
  // Migrate only the discontinued minimal preference, keeping the selected
  // visualization mode. LyricGuides.normalize drops the obsolete field.
  const background =
    raw?.lyrics?.kfnPresentation === "minimal" &&
    raw?.background?.source == null
      ? SongBackground.normalize({ ...raw?.background, source: "none" })
      : raw?.background == null
        ? null
        : SongBackground.normalize(raw.background);
  const midi = MidiAudio.preferences(raw?.midi);
  const libraryPlaylists = LibraryView.normalizePlaylists(raw?.libraryPlaylists);
  return {
    version: 1,
    language: ["pl", "en-US", "en-GB", "de", "uk", "it"].includes(raw?.language) ? raw.language : "auto",
    directories,
    ...(raw?.singers ? { singers: Singers.list(raw.singers) } : {}),
    singerNicknames: SingerNicknames.normalize(raw?.singerNicknames),
    randomSingerNames: raw?.randomSingerNames !== false,
    ...(midi.soundfont ? { midi } : {}),
    ...(raw?.youtube
      ? { youtube: require("./youtube-tools.cjs").preferences(raw.youtube) }
      : {}),
    ...(background === null ? {} : { background }),
    lyrics: LyricPreferences.normalize(raw?.lyrics),
    queue: Queue.preferences({
      ...raw?.queue,
      backgroundConversion:
        raw?.queue?.backgroundConversion ?? raw?.library?.backgroundConversion,
    }),
    library: LibraryView.preferences(raw?.library),
    ...(libraryPlaylists.length ? { libraryPlaylists } : {}),
    audio: AudioOutput.normalize(raw?.audio),
  };
}
function createStore(file) {
  let value = normalize(),
    queue = Promise.resolve();
  return {
    get: () => structuredClone(value),
    async load() {
      try {
        value = normalize(JSON.parse(await fs.readFile(file, "utf8")));
        return null;
      } catch (e) {
        return e.code === "ENOENT"
          ? null
          : "Nie mozna odczytac ustawien: " + e.message;
      }
    },
    update(fn) {
      const job = queue.then(async () => {
        const next = normalize(fn(structuredClone(value)));
        await fs.mkdir(path.dirname(file), { recursive: true });
        const tmp = file + "." + randomUUID() + ".tmp";
        try {
          await fs.writeFile(tmp, JSON.stringify(next, null, 2) + "\n", {
            mode: 0o600,
          });
          await fs.rename(tmp, file);
        } finally {
          await fs.rm(tmp, { force: true }).catch(() => {});
        }
        value = next;
        return structuredClone(value);
      });
      queue = job.catch(() => {});
      return job;
    },
  };
}
module.exports = { normalize, createStore };
