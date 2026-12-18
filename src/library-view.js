(function (root) {
  const fold = (s) =>
    String(s ?? "")
      .toLocaleLowerCase("pl")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/ł/g, "l");
  // These letters have no ASCII base in Unicode's canonical decomposition.
  const searchLetters = {
    æ: "ae",
    đ: "d",
    ð: "d",
    ħ: "h",
    ı: "i",
    œ: "oe",
    ø: "o",
    ß: "ss",
    þ: "th",
    ŧ: "t",
  };
  const foldSearch = (s) =>
    fold(s).replace(/[æđðħıœøßþŧ]/g, (letter) => searchLetters[letter]);
  const collator = new Intl.Collator("pl", {
    sensitivity: "base",
    numeric: true,
  });
  function prepare(songs) {
    return songs
      .map((s) => ({
        ...s,
        search: foldSearch([s.artist, s.title, s.genre, s.format].join(" ")),
        pathSearch: foldSearch(s.path),
      }))
      .sort(
        (a, b) =>
          collator.compare(
            a.artist || "Nieznany artysta",
            b.artist || "Nieznany artysta",
          ) ||
          collator.compare(a.title, b.title) ||
          collator.compare(a.path, b.path),
      );
  }
  function groups(songs, query = "", limit = Infinity, groupByGenre = false) {
    const terms = foldSearch(query).trim().split(/\s+/).filter(Boolean);
    // Each fragment is independently required; ordinary fragments never match a directory name.
    // Explicit path fragments (with slash or backslash) still support path lookup.
    const all = songs.filter((s) =>
      terms.every((t) =>
        /[\\/]/.test(t) ? s.pathSearch.includes(t) : s.search.includes(t),
      ),
    );
    const map = new Map();
    for (const song of all.slice(0, limit)) {
      const genre = String(song.genre ?? "").trim();
      const label = groupByGenre
          ? genre || "Bez gatunku"
          : song.artist || "Nieznany artysta",
        key = groupByGenre
          ? genre
            ? fold(genre)
            : "\0"
          : song.artist
            ? fold(song.artist)
            : "\0";
      if (!map.has(key)) map.set(key, { key, label, songs: [] });
      map.get(key).songs.push(song);
    }
    const grouped = [...map.values()];
    if (groupByGenre)
      grouped.sort((a, b) =>
        a.key === "\0"
          ? 1
          : b.key === "\0"
            ? -1
            : collator.compare(a.label, b.label),
      );
    return { total: all.length, groups: grouped };
  }
  // Keep the legacy settings shape, but never restore direct playback.
  function preferences(raw) {
    return { doubleClick: "queue", saveConverted: raw?.saveConverted === true, ...(["left", "bottom"].includes(raw?.position) ? {position: raw.position} : {}) };
  }
  const api = { fold, prepare, groups, preferences };
  if (typeof module !== "undefined") module.exports = api;
  else root.LibraryView = api;
})(globalThis);
