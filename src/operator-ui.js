// Operator-only controls; audience receives preferences via the existing clock IPC.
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
if (!audience) {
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
  function updateBallControls(guide) {
    const disabled = guide !== "ball" && guide !== "both";
    $("lyric-ball-style").disabled = disabled;
    $("lyric-ball-hit").disabled = disabled;
  }
  function applySettings(s) {
    dirs = s.directories;
    const p = LyricGuides.normalize(s.lyrics);
    $("lyric-fill").value = p.fill;
    $("lyric-guide").value = p.guide;
    $("lyric-ball-style").value = p.ballStyle || "classic";
    $("lyric-ball-hit").value = p.ballHit || LyricGuides.defaultBallHit;
    $("lyric-automatic-particles").checked = p.automaticParticles === true;
    updateBallControls(p.guide);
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
    $("library-position").value = prefs.position || "right";
    if (document.body?.dataset) {
      document.body.dataset.libraryPosition = prefs.position || "right";
      const library = $("library-panel");
      const parent = prefs.position ? $("dj-page") : document.querySelector(".dj-side");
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
    return LyricGuides.normalize({
      fill: $("lyric-fill").value,
      guide: $("lyric-guide").value,
      ballStyle: $("lyric-ball-style").value,
      ballHit: $("lyric-ball-hit").value,
      automaticParticles: $("lyric-automatic-particles").checked,
      breakMin: Number($("break-min").value),
    });
  }
  for (const id of [
    "lyric-fill", "lyric-guide", "lyric-ball-style", "lyric-ball-hit",
    "lyric-automatic-particles", "break-min",
  ])
    $(id).onchange = async () => {
      const p = readPrefs(),
        seq = ++saveSequence;
      applyLyrics(p);
      updateBallControls(p.guide);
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
  let groupByGenre = false;
  const genreToggle = document.getElementById?.("library-group-genre");
  if (genreToggle) genreToggle.onclick = () => {
    groupByGenre = !groupByGenre;
    genreToggle.setAttribute("aria-pressed", String(groupByGenre));
    renderSongs();
  };
  function renderSongs() {
    const filters = document.querySelectorAll('#library-filter input[type="checkbox"]');
    const selected = new Set(Array.from(filters).filter(input => input.checked).map(input => input.value));
    const filtered = filters.length ? songs.filter(song => {
      const extension = song.path?.split('.').pop().toUpperCase();
      return selected.has(extension || song.format);
    }) : songs;
    const v = LibraryView.groups(filtered, search.value, limit, groupByGenre);
    list.replaceChildren();
    if (!scanning)
      $("library-status").textContent = scanError
        ? "Błąd biblioteki: " + scanError
        : dirs.length
          ? `${v.total} z ${songs.length} utworów${result?.skipped ? " · pominięto " + result.skipped : ""}${result?.truncated ? " · osiągnięto limit skanowania" : ""}`
          : "Dodaj katalog w ustawieniach.";
    for (const group of v.groups) {
      const box = document.createElement("section");
      box.className = "artist-group";
      const h = document.createElement("h3");
      h.textContent = group.label;
      box.append(h);
      for (const s of group.songs) {
        const row = document.createElement("div");
        row.className = "song-row";
        if (s.id === activeId) row.classList.add("current-song");
        const add = button("＋", () => addToQueue(s));
        add.className = "song-add";
        add.title = "Dodaj do kolejki";
        add.setAttribute(
          "aria-label",
          "Dodaj do kolejki: " + s.artist + " – " + s.title,
        );
        const title = button(s.title, (e) => {
          if (e.detail === 0) add.click();
        });
        title.className = "song-title";
        if (s.format !== "KJ") title.classList.add("song-title-imported");
        title.title = "Dwuklik lub Enter dodaje do kolejki\n" + s.path;
        title.setAttribute(
          "aria-description",
          "Dwuklik, Enter lub spacja dodaje utwór do kolejki.",
        );
        const fmt = document.createElement("span");
        fmt.className = "format-tag";
        fmt.textContent = s.format;
        row.addEventListener("dblclick", (e) => {
          if (!e.target.closest(".song-add")) add.click();
        });
        row.append(title, fmt, add);
        box.append(row);
      }
      list.append(box);
    }
    if (!v.total && dirs.length && !scanning) {
      const p = document.createElement("p");
      p.textContent = search.value
        ? "Brak pasujących utworów."
        : "Nie znaleziono utworów.";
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
  const formatFilter = document.getElementById?.("library-filter");
  if (formatFilter) formatFilter.onchange = () => {
    limit = 300;
    const boxes = document.querySelectorAll('#library-filter input[type="checkbox"]');
    formatFilter.classList.toggle("active", Array.from(boxes).some(input => !input.checked));
    renderSongs();
  };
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
  busy();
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
      applySettings(s);
      if (s.warning) $("settings-status").textContent = s.warning;
      refresh();
    })
    .catch((e) => {
      $("library-status").textContent = e.message;
    });
}
