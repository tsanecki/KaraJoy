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
  const searchTerms = (query) => foldSearch(query).trim().split(/\s+/).filter(Boolean);
  // Only explicit path fragments can match a directory name.
  const matchesSong = (s, term) =>
    /[\\/]/.test(term) ? s.pathSearch.includes(term) : s.search.includes(term);
  function groups(songs, query = "", limit = Infinity, groupByGenre = false) {
    const terms = searchTerms(query);
    const all = songs.filter((s) => terms.every((term) => matchesSong(s, term)));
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
  const playlistNameLimit = 120;
  const playlistName = (value) => typeof value === "string" ? value.trim().normalize("NFC") : "";
  const playlistKey = (name) => name.toLocaleLowerCase("pl");
  function normalizePlaylists(raw) {
    const playlists = new Map();
    for (const entry of Array.isArray(raw) ? raw : []) {
      const name = playlistName(entry?.name);
      if (!name || name.length > playlistNameLimit || !Array.isArray(entry.songIds)) continue;
      const key = playlistKey(name);
      if (!playlists.has(key)) playlists.set(key, { name, songIds: new Set() });
      const { songIds } = playlists.get(key);
      for (const id of entry.songIds) {
        if (typeof id === "string" && id) songIds.add(id);
      }
    }
    return [...playlists.values()].map(({ name, songIds }) => ({ name, songIds: [...songIds] }));
  }
  function addToPlaylist(playlists, name, songId) {
    name = playlistName(name);
    if (!name || name.length > playlistNameLimit) throw Error("Nieprawidłowa nazwa playlisty.");
    const key = playlistKey(name);
    const playlist = playlists.find((entry) => playlistKey(entry.name) === key);
    if (playlist?.songIds.includes(songId)) return false;
    if (playlist) playlist.songIds.push(songId);
    else playlists.push({ name, songIds: [songId] });
    return true;
  }
  function removeFromPlaylist(playlists, name, songId) {
    const key = playlistKey(playlistName(name));
    const playlist = playlists.find((entry) => playlistKey(entry.name) === key);
    const index = playlist?.songIds.indexOf(songId) ?? -1;
    if (index === -1) return false;
    playlist.songIds.splice(index, 1);
    return true;
  }
  function playlistGroups(songs, playlists, query = "", limit = Infinity) {
    const byId = new Map(songs.map((song) => [song.id, song]));
    const terms = searchTerms(query);
    const groups = [];
    let total = 0;
    for (const { name, songIds } of [...playlists].sort((a, b) => collator.compare(a.name, b.name))) {
      const nameSearch = foldSearch(name);
      const songTerms = terms.filter((term) => !nameSearch.includes(term));
      const visible = [];
      for (const id of songIds) {
        const song = byId.get(id);
        if (!song || !songTerms.every((term) => matchesSong(song, term))) continue;
        if (total < limit) visible.push(song);
        total++;
      }
      if (visible.length) groups.push({ label: name, songs: visible });
    }
    return { total, groups };
  }
  // Keep the doubleClick field for compatibility with saved settings.
  function preferences(raw) {
    return {
      doubleClick: "queue",
      saveConverted: raw?.saveConverted === true,
      position: ["right", "bottom"].includes(raw?.position) ? raw.position : "left",
    };
  }
  const api = { fold, prepare, groups, preferences, playlistNameLimit, normalizePlaylists, addToPlaylist, removeFromPlaylist, playlistGroups };
  if (typeof module !== "undefined") module.exports = api;
  else root.LibraryView = api;
})(globalThis);
