const { contextBridge, ipcRenderer, webUtils } = require("electron");
contextBridge.exposeInMainWorld("kara", {
  retainConversions: (entries) =>
    ipcRenderer.invoke("conversion:retain", entries),
  onConversionStates: (fn) =>
    ipcRenderer.on("conversion:states", (_e, d) => fn(d)),
  version: () => ipcRenderer.invoke("app:version"),
  midiStatus: () => ipcRenderer.invoke("settings:midi-status"),
  midiPick: () => ipcRenderer.invoke("settings:midi-pick"),
  midiReset: () => ipcRenderer.invoke("settings:midi-reset"),
  youtubeInspect: (prefs, full) =>
    ipcRenderer.invoke("youtube:inspect", prefs, full),
  youtubePick: () => ipcRenderer.invoke("youtube:pick"),
  youtubeSave: (prefs) => ipcRenderer.invoke("youtube:save", prefs),
  songDuration: (id,sourcePath)=>ipcRenderer.invoke("library:duration",id,sourcePath),
  youtubeResolve: (url) => ipcRenderer.invoke("youtube:resolve", url),
  youtubeRetain: (active, next) =>
    ipcRenderer.invoke("youtube:retain", active, next),
  youtubeCancel: (id) => ipcRenderer.invoke("youtube:cancel", id),
  youtubePlay: (id, title) => ipcRenderer.invoke("youtube:play", id, title),
  breakLoad: () => ipcRenderer.invoke("break:load"),
  breakSave: (value) => ipcRenderer.invoke("break:save", value),
  breakPick: () => ipcRenderer.invoke("break:add", null),
  breakDrop: (files) =>
    ipcRenderer.invoke(
      "break:add",
      files.map((file) => webUtils.getPathForFile(file)).filter(Boolean),
    ),
  confirmClearQueue: (n) =>
    ipcRenderer.invoke("queue-session:confirm-clear", n),
  loadQueueSession: () => ipcRenderer.sendSync("queue-session:get"),
  persistQueueSession: (p) => ipcRenderer.sendSync("queue-session:save", p),
  exportQueueSession: (p) => ipcRenderer.invoke("queue-session:export", p),
  importQueueSession: (replace) =>
    ipcRenderer.invoke("queue-session:import", replace),
  saveLanguage: (language) => ipcRenderer.invoke("settings:language", language),
  settings: () => ipcRenderer.invoke("settings:get"),
  saveSingers: (p) => ipcRenderer.invoke("settings:singers", p),
  saveSingerNicknames: (p) =>
    ipcRenderer.invoke("settings:singer-nicknames", p),
  chooseSingerAvatar: () => ipcRenderer.invoke("settings:singer-avatar"),
  saveBackground: (p) => ipcRenderer.invoke("settings:background", p),
  saveAudio: (p) => ipcRenderer.invoke("settings:audio", p),
  saveLibrary: (p) => ipcRenderer.invoke("settings:library", p),
  saveQueue: (p) => ipcRenderer.invoke("settings:queue", p),
  ticker: (d) => ipcRenderer.send("ticker", d),
  onTicker: (fn) => ipcRenderer.on("ticker", (_e, d) => fn(d)),
  announcement: (d) => ipcRenderer.send("announcement", d),
  onAnnouncement: (fn) => ipcRenderer.on("announcement", (_e, d) => fn(d)),
  saveLyrics: (p) => ipcRenderer.invoke("settings:lyrics", p),
  addDirectories: () => ipcRenderer.invoke("settings:add"),
  removeDirectory: (i) => ipcRenderer.invoke("settings:remove", i),
  scanLibrary: () => ipcRenderer.invoke("library:scan"),
  addToPlaylist: (name, songId) => ipcRenderer.invoke("library:playlist-add", name, songId),
  removeFromPlaylist: (name, songId) =>
    ipcRenderer.invoke("library:playlist-remove", name, songId),
  playLibrary: (id, sourcePath, queued) =>
    ipcRenderer.invoke("library:play", id, sourcePath, queued),
  queueSourceMissing: (base) => ipcRenderer.invoke("queue:source-missing", base),
  resolveQueueSong: (id) => ipcRenderer.invoke("queue:resolve-song", id),
  addExternalFile: (file) =>
    ipcRenderer.invoke("queue:add-file", webUtils.getPathForFile(file)),
  onLibraryProgress: (fn) =>
    ipcRenderer.on("library-progress", (_e, d) => fn(d)),
  onLibraryUpdated: (fn) => ipcRenderer.on("library-updated", (_e, d) => fn(d)),
  open: (kind) => ipcRenderer.invoke("open", kind),
  audience: () => ipcRenderer.invoke("audience"),
  audienceFullscreen: () => ipcRenderer.invoke("audience:fullscreen"),
  clock: (t) => ipcRenderer.send("clock", t),
  onImportProgress: (fn) => ipcRenderer.on("import-progress", (_e, d) => fn(d)),
  onSong: (fn) => ipcRenderer.on("song", (_e, d) => fn(d)),
  onClock: (fn) => ipcRenderer.on("clock", (_e, t) => fn(t)),
});

window.addEventListener("DOMContentLoaded", async () => {
  const query = new URLSearchParams(location.search);
  if (
    query.get("view") !== "operator" ||
    query.get("updates") === "off" ||
    !["win32", "linux"].includes(process.platform)
  )
    return;
  const action = (value) => ipcRenderer.invoke("updates:action", value);
  let initial;
  try {
    initial = await action("status");
  } catch {
    return;
  }
  const card = document.createElement("section");
  card.className = "settings-card";
  const title = document.createElement("h2");
  title.textContent = "Aktualizacje";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const button = document.createElement("button");
  button.textContent = "Sprawdź teraz";
  const label = document.createElement("label");
  const arm = document.createElement("input");
  arm.type = "checkbox";
  label.append(arm, " Zainstaluj przy zamknięciu programu");
  card.append(title, status, button, label);
  document.getElementById("settings-page").append(card);
  const settings = document.getElementById("settings-open");
  function render({ phase, version, armed }) {
    status.textContent = {
      idle: "KaraJoy sprawdza aktualizacje raz dziennie i pobiera je w tle.",
      checking: "Sprawdzanie aktualizacji…",
      current: "Masz aktualną wersję.",
      downloading: "Pobieranie wersji " + version + "…",
      ready: "Wersja " + version + " jest gotowa do instalacji.",
      readonly:
        "Przenieś AppImage do własnego katalogu z prawem zapisu i uruchom ponownie.",
      failed: "Nie udało się sprawdzić, pobrać lub zweryfikować aktualizacji.",
    }[phase];
    button.disabled = ["checking", "downloading", "ready"].includes(phase);
    label.hidden = phase !== "ready";
    arm.checked = armed;
    if (phase === "ready" && !settings.querySelector(".update-dot")) {
      const dot = document.createElement("span");
      dot.className = "update-dot";
      dot.textContent = "●";
      settings.append(dot);
      settings.title = "Ustawienia – dostępna aktualizacja";
    }
  }
  render(initial);
  ipcRenderer.on("updates:state", (_event, state) => render(state));
  button.onclick = () => action("check");
  arm.onchange = () => action(arm.checked);
});
