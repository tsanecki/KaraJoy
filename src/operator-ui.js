// Operator-only controls; audience receives preferences via the existing clock IPC.
if (!audience) {
  const actions = document.querySelector?.(".header-actions"),
    settingsButton = document.getElementById?.("settings-open");
  if (actions && settingsButton && !document.getElementById("singers-open")) {
    const b = document.createElement("button");
    b.id = "singers-open";
    b.className = "header-icon";
    b.type = "button";
    b.title = "Biblioteka śpiewających";
    b.setAttribute("aria-label", "Biblioteka śpiewających");
    b.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.3"/><path d="M3 19c.6-3 2.5-4.5 6-4.5s5.4 1.5 6 4.5M14 15.2c3-.5 5.2.8 6 3.8"/></svg>';
    actions.insertBefore(b, settingsButton);
  }
  const script = document.createElement("script");
  script.src = "singer-ui.js";
  if (document.head?.append) document.head.append(script);

  let dirs = [],
    songs = [],
    result = null,
    limit = 300,
    scanning = false,
    scanAgain = false,
    folderBusy = false,
    settingsReady = false,
    saveSequence = 0,
    activeId = null,
    scanError = null;
  let librarySaveSequence = 0;
  const list = $("library-list"),
    search = $("library-search"),
    more = $("library-more"),
    dirList = $("directory-list");
  const formatFilter = $("library-filter"),
    formatBoxes = Array.from(formatFilter.querySelectorAll('input[type="checkbox"]'));
  let playlists = [],
    playlistSong = null,
    savingPlaylist = false;
  const playlistDialog = $("library-playlist-dialog"),
    playlistName = $("library-playlist-name"),
    playlistOptions = $("library-playlist-names"),
    playlistSubmit = $("library-playlist-add"),
    playlistCancel = $("library-playlist-cancel"),
    playlistError = $("library-playlist-error"),
    playlistStatus = $("library-playlist-status");
  function button(text, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.onclick = fn;
    return b;
  }
  function page(settings) {
    $("dj-page").hidden = settings;
    $("settings-page").hidden = !settings;
    if (!settings && typeof resetStageSurface === "function")
      resetStageSurface();
    $("settings-open").setAttribute("aria-pressed", String(settings));
    (settings ? $("settings-back") : search).focus();
  }
  $("settings-open").onclick = () => page($("settings-page").hidden);
  $("settings-back").onclick = () => page(false);
  $("library-settings").onclick = () => page(true);
  $("library-collapse").onclick = () => {
    const collapsed=document.body.dataset.libraryCollapsed!=="true";
    document.body.dataset.libraryCollapsed=String(collapsed);
    const b=$("library-collapse");b.textContent=collapsed?"▸":"▾";
    b.title=collapsed?"Przywróć bibliotekę":"Zwiń bibliotekę";
    b.setAttribute("aria-label",b.title);b.setAttribute("aria-expanded",String(!collapsed));
  };
  function busy() {
    const blocked = !settingsReady || !!queueTransport?.sessionBusy();
    for (const b of document.querySelectorAll(".song-add,.song-title"))
      b.disabled = blocked;
    $("library-save-converted").disabled = !settingsReady;
    $("library-position").disabled = !settingsReady;
    $("directory-add").disabled = folderBusy || !settingsReady;
    for (const b of dirList.querySelectorAll("button")) b.disabled = folderBusy;
    $("library-refresh").disabled = scanning || folderBusy || !settingsReady;
  }
  window.addEventListener("kara-busy", busy);
  function renderDirs() {
    $("library-settings").hidden = dirs.length > 0;
    dirList.replaceChildren();
    if (!dirs.length) {
      const p = document.createElement("p");
      p.textContent = "Nie dodano jeszcze żadnego katalogu.";
      dirList.append(p);
    }
    dirs.forEach((dir, i) => {
      const row = document.createElement("div");
      row.className = "directory-row";
      const label = document.createElement("span");
      label.textContent = dir;
      const remove = button("Usuń", () =>
        changeFolders(() => window.kara.removeDirectory(i)),
      );
      remove.setAttribute("aria-label", "Usuń katalog " + dir);
      row.append(label, remove);
      dirList.append(row);
    });
    busy();
  }
  function updateBallControls(guide, partyMode) {
    const disabled = guide !== "ball" && guide !== "both";
    $("lyric-ball-style").disabled = disabled || partyMode === true;
    $("lyric-party-mode").disabled = disabled;
    $("lyric-ball-hit").disabled = disabled;
    $("lyric-bar-position").disabled = guide !== "start" && guide !== "both";
  }
  function applySettings(s) {
    dirs = s.directories;
    const p = LyricPreferences.normalize(s.lyrics);
    $("lyric-fill").value = p.fill;
    $("lyric-guide").value = p.guide;
    $("lyric-bar-position").value = p.barPosition || LyricGuides.defaultBarPosition;
    $("lyric-ball-style").value = p.ballStyle || "classic";
    $("lyric-ball-hit").value = p.ballHit || LyricGuides.defaultBallHit;
    $("lyric-party-mode").checked = p.partyMode === true;
    $("lyric-automatic-particles").checked = p.automaticParticles === true;
    updateBallControls(p.guide, p.partyMode);
    $("break-min").value = String(p.breakMin);
    applyLyrics(p);
    applyQueuePrefs(s.queue);
    applyLibraryPrefs(s.library);
    applyAudioSettings(s.audio);
    renderDirs();
  }
  function applyLibraryPrefs(p) {
    const prefs = LibraryView.preferences(p);
    $("library-save-converted").checked = prefs.saveConverted;
    $("library-position").value = prefs.position;
    if (document.body?.dataset) {
      document.body.dataset.libraryPosition = prefs.position;
      const library = $("library-panel");
      const parent = prefs.position === "right"
        ? document.querySelector(".dj-side")
        : $("dj-page");
      if (library && parent && library.parentElement !== parent) parent.append(library);
    }
    busy();
  }
  $("library-position").onchange = $("library-save-converted").onchange = async () => {
    const p = LibraryView.preferences({
        saveConverted: $("library-save-converted").checked,
        position: $("library-position").value,
      }),
      seq = ++librarySaveSequence;
    applyLibraryPrefs(p);
    $("library-prefs-status").textContent = "Zapisywanie…";
    try {
      await window.kara.saveLibrary(p);
      if (seq === librarySaveSequence)
        $("library-prefs-status").textContent = "Zapisano.";
    } catch (e) {
      if (seq === librarySaveSequence)
        $("library-prefs-status").textContent =
          "Nie zapisano ustawień: " + e.message;
    }
  };
  function readPrefs() {
    return LyricPreferences.normalize({
      fill: $("lyric-fill").value,
      guide: $("lyric-guide").value,
      barPosition: $("lyric-bar-position").value,
      ballStyle: $("lyric-ball-style").value,
      ballHit: $("lyric-ball-hit").value,
      partyMode: $("lyric-party-mode").checked,
      automaticParticles: $("lyric-automatic-particles").checked,
      breakMin: Number($("break-min").value),
    });
  }
  for (const id of [
    "lyric-fill", "lyric-guide", "lyric-bar-position", "lyric-ball-style", "lyric-ball-hit",
    "lyric-party-mode", "lyric-automatic-particles", "break-min",
  ])
    $(id).onchange = async () => {
      const p = readPrefs(),
        seq = ++saveSequence;
      applyLyrics(p);
      updateBallControls(p.guide, p.partyMode);
      $("settings-status").textContent = "Zapisywanie…";
      try {
        await window.kara.saveLyrics(p);
        if (seq === saveSequence)
          $("settings-status").textContent = "Zapisano.";
      } catch (e) {
        if (seq === saveSequence)
          $("settings-status").textContent =
            "Nie zapisano ustawień: " + e.message;
      }
    };
  let groupByGenre = false,
    showPlaylists = false;
  const genreToggle = document.getElementById?.("library-group-genre"),
    playlistToggle = $("library-group-playlists");
  function updateGrouping() {
    genreToggle?.setAttribute("aria-pressed", String(groupByGenre && !showPlaylists));
    playlistToggle.setAttribute("aria-pressed", String(showPlaylists));
    search.placeholder = showPlaylists
      ? "Szukaj utworu lub playlisty…"
      : "Szukaj fragmentów, np. mo lo…";
    search.title = showPlaylists
      ? "Wpisz fragment nazwy playlisty, artysty lub tytułu"
      : "Wpisz fragmenty artysty i tytułu oddzielone spacjami, w dowolnej kolejności";
    limit = 300;
    renderSongs();
  }
  if (genreToggle) genreToggle.onclick = () => {
    groupByGenre = showPlaylists || !groupByGenre;
    showPlaylists = false;
    updateGrouping();
  };
  playlistToggle.onclick = () => {
    showPlaylists = !showPlaylists;
    updateGrouping();
  };
  playlistName.maxLength = LibraryView.playlistNameLimit;
  function openPlaylistDialog(song) {
    if (savingPlaylist) return;
    playlistSong = song;
    $("library-playlist-song").textContent = song.artist ? song.artist + " – " + song.title : song.title;
    playlistName.value = "";
    playlistError.textContent = "";
    playlistStatus.textContent = "";
    playlistOptions.replaceChildren();
    for (const { name } of playlists) {
      const option = document.createElement("option");
      option.value = name;
      playlistOptions.append(option);
    }
    playlistDialog.showModal();
  }
  playlistCancel.onclick = () => playlistDialog.close();
  playlistDialog.oncancel = (e) => {
    if (savingPlaylist) e.preventDefault();
  };
  $("library-playlist-form").onsubmit = async (e) => {
    e.preventDefault();
    if (savingPlaylist || !playlistSong) return;
    const name = playlistName.value.trim();
    if (!name) {
      playlistError.textContent = "Wpisz nazwę playlisty.";
      playlistName.focus();
      return;
    }
    savingPlaylist = true;
    playlistSubmit.disabled = playlistCancel.disabled = true;
    playlistName.readOnly = true;
    playlistError.textContent = "";
    try {
      const next = await window.kara.addToPlaylist(name, playlistSong.id);
      playlists = next.playlists;
      playlistDialog.close();
      if (showPlaylists && next.added) {
        renderSongs();
        playlistToggle.focus();
      }
      playlistStatus.textContent = next.added
        ? "Dodano utwór do playlisty."
        : "Ten utwór jest już na playliście.";
    } catch (e) {
      playlistError.textContent = "Nie udało się dodać utworu do playlisty.";
      playlistName.focus();
    } finally {
      savingPlaylist = false;
      playlistSubmit.disabled = playlistCancel.disabled = false;
      playlistName.readOnly = false;
    }
  };
  async function removeFromPlaylist(name, songId) {
    if (savingPlaylist) return;
    savingPlaylist = true;
    playlistStatus.textContent = "";
    try {
      playlists = await window.kara.removeFromPlaylist(name, songId);
      if (showPlaylists) {
        const restoreFocus = list.contains(document.activeElement);
        renderSongs();
        if (restoreFocus) playlistToggle.focus();
      }
      playlistStatus.textContent = "Usunięto utwór z playlisty.";
    } catch (e) {
      playlistStatus.textContent = "Nie udało się usunąć utworu z playlisty.";
    } finally {
      savingPlaylist = false;
    }
  }
  function formatFileSize(bytes, numberFormat) {
    const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
    let unit = 0;
    while (bytes >= 1024 && unit < units.length - 1) {
      bytes /= 1024;
      unit++;
    }
    return numberFormat.format(bytes) + " " + units[unit];
  }
  function renderSongs() {
    const selected = new Set(formatBoxes.filter(input => input.checked).map(input => input.value));
    const filtered = formatBoxes.length ? songs.filter(song => {
      const extension = song.path?.split('.').pop().toUpperCase();
      return selected.has(extension || song.format);
    }) : songs;
    const v = showPlaylists
      ? LibraryView.playlistGroups(filtered, playlists, search.value, limit)
      : LibraryView.groups(filtered, search.value, limit, groupByGenre);
    list.replaceChildren();
    if (!scanning)
      $("library-status").textContent = scanError
        ? "Błąd biblioteki: " + scanError
        : dirs.length
          ? (showPlaylists
              ? `${window.KaraI18n?.t("Utwory na playlistach") || "Utwory na playlistach"} · ${v.total}`
              : `${v.total} z ${songs.length} utworów`) +
            (result?.skipped ? " · pominięto " + result.skipped : "") +
            (result?.truncated ? " · osiągnięto limit skanowania" : "")
          : "Dodaj katalog w ustawieniach.";
    const translate = window.KaraI18n?.t || ((message) => message);
    const queueHint = translate("Dwuklik lub Enter dodaje do kolejki");
    const filePathLabel = translate("Ścieżka do pliku");
    const fileSizeLabel = translate("Rozmiar pliku");
    const songActions = ".song-add,.song-playlist-add,.song-playlist-remove";
    const numberFormat = new Intl.NumberFormat(document.documentElement?.lang || undefined, {
      maximumFractionDigits: 2,
    });
    for (const group of v.groups) {
      const box = document.createElement("section");
      box.className = "artist-group";
      if (showPlaylists) box.classList.add("playlist-group");
      const h = document.createElement("h3");
      h.textContent = group.label;
      box.append(h);
      for (const s of group.songs) {
        const row = document.createElement("div");
        row.className = "song-row";
        const hint = [queueHint];
        if (Number.isFinite(s.size)) {
          hint.push(fileSizeLabel + ": " + formatFileSize(s.size, numberFormat));
        }
        hint.push(filePathLabel + ": " + s.path);
        row.title = hint.join("\n");
        if (s.id === activeId) row.classList.add("current-song");
        const add = button("＋", () => addToQueue(s));
        add.className = "song-add";
        add.title = "Dodaj do kolejki";
        add.setAttribute(
          "aria-label",
          "Dodaj do kolejki: " + s.artist + " – " + s.title,
        );
        const title = button(showPlaylists && s.artist ? s.artist + " – " + s.title : s.title, (e) => {
          if (e.detail === 0) add.click();
        });
        title.className = "song-title";
        if (s.format !== "KJ") title.classList.add("song-title-imported");
        title.setAttribute(
          "aria-description",
          "Dwuklik, Enter lub spacja dodaje utwór do kolejki.",
        );
        const fmt = document.createElement("span");
        fmt.className = "format-tag";
        fmt.textContent = s.format;
        const playlistAdd = button("", () => openPlaylistDialog(s));
        playlistAdd.className = "song-playlist-add";
        playlistAdd.title = "Dodaj do playlisty";
        playlistAdd.setAttribute("aria-label", "Dodaj do playlisty");
        playlistAdd.innerHTML =
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h16M3 10h12M3 15h8m7 6v-8m-4 4h8"/></svg>';
        row.addEventListener("dblclick", (e) => {
          if (!e.target.closest(songActions)) add.click();
        });
        row.append(title, fmt, playlistAdd);
        if (showPlaylists) {
          const removeSong = () => removeFromPlaylist(group.label, s.id);
          const remove = button("", removeSong);
          remove.className = "song-playlist-remove";
          remove.title = "Usuń z playlisty (Del)";
          remove.setAttribute("aria-label", "Usuń z playlisty");
          remove.setAttribute("aria-keyshortcuts", "Delete");
          remove.innerHTML =
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h16M3 10h12M3 15h8m3 2h8"/></svg>';
          row.append(remove);
          row.addEventListener("click", (e) => {
            if (!e.target.closest(songActions)) title.focus();
          });
          title.onkeydown = (e) => {
            if (
              e.key !== "Delete" || e.defaultPrevented || e.repeat ||
              e.ctrlKey || e.altKey || e.metaKey || e.shiftKey
            ) return;
            e.preventDefault();
            return removeSong();
          };
        }
        row.append(add);
        box.append(row);
      }
      list.append(box);
    }
    if (!v.total && dirs.length && !scanning) {
      const p = document.createElement("p");
      const message = showPlaylists && !playlists.length
        ? "Brak playlist."
        : search.value
          ? "Brak pasujących utworów."
          : "Nie znaleziono utworów.";
      p.textContent = window.KaraI18n?.t(message) || message;
      list.append(p);
    }
    more.hidden = v.total <= limit;
    busy();
  }
  function renderErrors() {
    const el = $("library-errors");
    el.replaceChildren();
    el.hidden = !result?.skipped;
    if (el.hidden) return;
    const d = document.createElement("details"),
      summary = document.createElement("summary");
    summary.textContent = `Pominięte pliki lub katalogi (${result.skipped})`;
    d.append(summary);
    for (const err of result.errors) {
      const p = document.createElement("p");
      p.textContent = err.path + " — " + err.message;
      d.append(p);
    }
    el.append(d);
  }
  async function refresh() {
    if (scanning) {
      scanAgain = true;
      return;
    }
    scanning = true;
    scanError = null;
    const hadLibrary = !!result || songs.length > 0;
    if (!hadLibrary) setQueueLibraryReady(false);
    busy();
    $("library-status").textContent = "Aktualizowanie biblioteki…";
    try {
      const next = await window.kara.scanLibrary();
      result = next;
      songs = LibraryView.prepare(next.songs);
      limit = 300;
      renderErrors();
    } catch (e) {
      if (!scanAgain) {
        scanError = e.message;
        renderErrors();
        $("directory-status").textContent = "Błąd biblioteki: " + e.message;
      }
    } finally {
      scanning = false;
      if (!scanError || hadLibrary)
        setQueueLibraryReady(true, !!scanError && !hadLibrary);
      renderSongs();
      if (scanAgain) {
        scanAgain = false;
        refresh();
      }
    }
  }
  window.kara.onLibraryProgress((p) => {
    if (scanning)
      $("library-status").textContent =
        `Skanowanie… ${p.visited} plików · znaleziono ${p.found}`;
  });
  window.kara.onLibraryUpdated((next) => {
    if (scanning) return;
    result = next;
    songs = LibraryView.prepare(next.songs);
    limit = 300;
    scanError = null;
    renderErrors();
    renderSongs();
  });
  async function changeFolders(action) {
    if (folderBusy) return;
    folderBusy = true;
    busy();
    try {
      const s = await action();
      if (JSON.stringify(dirs) === JSON.stringify(s.directories)) return;
      dirs = s.directories;
      renderDirs();
      $("directory-status").textContent = "Zapisano katalogi.";
      await refresh();
    } catch (e) {
      $("directory-status").textContent = e.message;
    } finally {
      folderBusy = false;
      busy();
    }
  }
  $("directory-add").onclick = () =>
    changeFolders(() => window.kara.addDirectories());
  $("library-refresh").onclick = refresh;
  function applyFormatFilter() {
    limit = 300;
    formatFilter.classList.toggle("active", formatBoxes.some(input => !input.checked));
    renderSongs();
  }
  function setAllFormats(checked) {
    for (const input of formatBoxes) input.checked = checked;
    applyFormatFilter();
  }
  formatFilter.onchange = applyFormatFilter;
  $("library-filter-select-all").onclick = () => setAllFormats(true);
  $("library-filter-clear-all").onclick = () => setAllFormats(false);
  search.oninput = () => {
    limit = 300;
    renderSongs();
  };
  more.onclick = () => {
    limit += 300;
    renderSongs();
  };
  window.addEventListener("kara-queue-track", (e) => {
    activeId = e.detail;
    renderSongs();
  });
  window.addEventListener("kara-loaded", (e) => {
    if (!e.detail.fromLibrary) {
      activeId = null;
      renderSongs();
    }
  });
  if (!document.getElementById("singer-nickname-settings")) {
    const card = document.createElement("section");
    card.className = "settings-card";
    card.id = "singer-nickname-settings";
    card.innerHTML =
      '<h2>Nicki do zapowiedzi</h2><label>Lista śmiesznych nicków (po jednym w wierszu)<textarea id="singer-nicknames" rows="8" maxlength="12000" spellcheck="false"></textarea></label><small>Gdy śpiewający nie poda imienia, KaraJoy losuje nick z tej listy. Zmiany zapisują się automatycznie.</small><p id="singer-nicknames-status" role="status"></p>';
    $("settings-page")?.append(card);
    let timer = 0,
      sequence = 0;
    const save = async () => {
      const seq = ++sequence,
        field = $("singer-nicknames"),
        status = $("singer-nicknames-status");
      if (!field || !window.kara.saveSingerNicknames) return;
      status.textContent = "Zapisywanie…";
      try {
        const next = await window.kara.saveSingerNicknames(
          field.value.split(/\r?\n/),
        );
        globalThis.singerNicknames = next.singerNicknames || [];
        queueTransport?.refreshTicker();
        field.value = globalThis.singerNicknames.join("\n");
        if (seq === sequence) status.textContent = "Zapisano.";
      } catch (e) {
        if (seq === sequence)
          status.textContent = "Nie zapisano ustawień: " + e.message;
      }
    };
    window.addEventListener("singer-nicknames-loaded", (e) => {
      const list = e.detail || [];
      globalThis.singerNicknames = list;
      if ($("singer-nicknames")) $("singer-nicknames").value = list.join("\n");
    });
    $("singer-nicknames").addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    });
  }
  const randomNames = document.createElement("label");
  randomNames.className = "nickname-toggle";
  randomNames.innerHTML =
    '<input id="random-singer-names" type="checkbox"><span>Losuj imiona, gdy śpiewający się nie przedstawi</span>';
  $("singer-nickname-settings")?.querySelector("h2")?.after(randomNames);
  randomNames.querySelector("input").onchange = async () => {
    const input = $("random-singer-names"),
      status = $("singer-nicknames-status");
    status.textContent = "Zapisywanie…";
    try {
      const next = await window.kara.saveSingerNicknames({
        list: ($("singer-nicknames")?.value || "").split(/\r?\n/),
        randomize: input.checked,
      });
      globalThis.randomSingerNames = next.randomSingerNames !== false;
      status.textContent = "Zapisano.";
      window.dispatchEvent(new Event("kara-busy"));
    } catch (e) {
      status.textContent = "Nie zapisano ustawień: " + e.message;
      input.checked = !input.checked;
    }
  };
  applyLibraryPrefs();
  window.kara
    .settings()
    .then((s) => {
      globalThis.singerNicknames = s.singerNicknames || [];
      globalThis.randomSingerNames = s.randomSingerNames !== false;
      $("random-singer-names").checked = globalThis.randomSingerNames;
      window.dispatchEvent(
        new CustomEvent("singer-nicknames-loaded", {
          detail: globalThis.singerNicknames,
        }),
      );
      window.dispatchEvent(new Event("kara-busy"));
      settingsReady = true;
      playlists = s.libraryPlaylists || [];
      applySettings(s);
      if (s.warning) $("settings-status").textContent = s.warning;
      refresh();
    })
    .catch((e) => {
      $("library-status").textContent = e.message;
    });
}
