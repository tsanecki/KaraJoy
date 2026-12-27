function queueSongTitle(p){return p.format === "EXTERNAL" ? p.title : `${p.artist || "Nieznany artysta"} – ${p.title}`;}
// Announcement is independent of the song clock; it can be shown before any song is loaded.
function showAnnouncement(value) {
  const a = KaraQueue.announcement(value);
  $("announcement").hidden = !a;
  if (!a) return;
  $("announce-label").textContent =
    a.phase === "error" ? "WYSTĘP WSTRZYMANY" : "NASTĘPNY WYSTĘP";
  $("announce-artist").textContent = a.external ? "" : a.artist || "Nieznany artysta";
  $("announce-artist").hidden = !!a.external;
  $("announce-title").textContent = a.title || "Bez tytułu";
  $("announce-singer").textContent = "Śpiewa: " + (a.singer || "—");
  let media = $("announce-singer-media");
  if (!media) {
    media = document.createElement("div");
    media.id = "announce-singer-media";
    $("announce-singer").before(media);
  }
  media.replaceChildren();
  if (a.singerAvatar) {
    const img = document.createElement("img");
    img.src = a.singerAvatar;
    img.alt = "";
    img.width = 32;
    img.height = 32;
    img.style.cssText =
      "width:32px;height:32px;max-width:32px;max-height:32px;object-fit:cover;border-radius:50%;flex:none";
    media.append(img);
  }
  if (a.singerRank) {
    const rank = document.createElement("span");
    rank.className = "announce-rank";
    rank.textContent =
      a.singerRank <= 3
        ? ["🥇", "🥈", "🥉"][a.singerRank - 1] + " " + a.singerRank
        : a.singerRank;
    rank.style.cssText = "font-size:12px;line-height:1;padding:4px 5px";
    media.append(rank);
  }
  media.hidden = !a.singerAvatar && !a.singerRank;
  $("announce-count").textContent =
    a.phase === "loading"
      ? "Przygotowanie utworu…"
      : a.phase === "starting"
        ? "Rozpoczynamy…"
        : a.phase === "error"
          ? "Oczekiwanie na DJ-a"
          : a.remaining === null
            ? "Oczekiwanie na DJ-a"
            : `Start za ${a.remaining} s`;
}
const showTicker = KaraTicker.create($("performance-ticker"));
if (audience) window.kara.onTicker(showTicker);
if (audience) {
  window.kara.onAnnouncement?.(showAnnouncement);
}
function showAnnouncement(value) {
  const a = KaraQueue.announcement(value);
  $("announcement").hidden = !a;
  if (!a) return;
  $("announce-label").textContent =
    a.phase === "error" ? "WYSTĘP WSTRZYMANY" : "NASTĘPNY WYSTĘP";
  $("announce-artist").textContent = a.external ? "" : a.artist || "Nieznany artysta";
  $("announce-artist").hidden = !!a.external;
  $("announce-title").textContent = a.title || "Bez tytułu";
  $("announce-singer").textContent = a.singerId
    ? "Śpiewa:"
    : "Śpiewa: " + (a.singer || "—");
  let card = $("announce-singer-card");
  if (!card) {
    card = document.createElement("div");
    card.id = "announce-singer-card";
    card.className = "announce-singer-card";
    $("announce-singer").after(card);
  }
  card.replaceChildren();
  if (a.singerId) {
    const frame = document.createElement("div");
    frame.className = "announce-avatar-frame";
    const img = document.createElement("img");
    img.src = a.singerAvatar;
    img.alt = "Avatar śpiewającego";
    frame.append(img);
    if (a.singerRank) {
      const medal = document.createElement("span");
      medal.className = "announce-rank";
      medal.textContent =
        a.singerRank <= 3
          ? ["🥇", "🥈", "🥉"][a.singerRank - 1] + " " + a.singerRank
          : a.singerRank;
      frame.append(medal);
    }
    const name = document.createElement("div");
    name.className = "announce-singer-name";
    name.textContent = a.singer;
    card.append(frame, name);
  }
  card.hidden = !a.singerId;
  $("announce-count").textContent =
    a.phase === "loading"
      ? "Przygotowanie utworu…"
      : a.phase === "starting"
        ? "Rozpoczynamy…"
        : a.phase === "error"
          ? "Oczekiwanie na DJ-a"
          : a.remaining === null
            ? "Oczekiwanie na DJ-a"
            : `Start za ${a.remaining} s`;
}
let queuePrefs = KaraQueue.preferences(),
  performanceQueue = null,
  queueLibraryReady = false,
  queueLibraryError = false;
function singerFor(p) {
  const profiles = globalThis.singerProfiles || [];
  return (
    profiles.find((x) => x.id === p?.singerId) ||
    profiles.find(
      (x) =>
        x.name.toLocaleLowerCase() === p?.singer?.trim().toLocaleLowerCase(),
    ) ||
    null
  );
}
const genericSingerAvatar =
  'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"%3E%3Crect width="64" height="64" rx="32" fill="%23344963"/%3E%3Ccircle cx="32" cy="25" r="12" fill="%23aab8cf"/%3E%3Cpath d="M12 58c2-14 11-21 20-21s18 7 20 21" fill="%23aab8cf"/%3E%3C/svg%3E';
const rawAnnouncement = KaraQueue.announcement;
KaraQueue.announcement = (v) => {
  const a = rawAnnouncement(v);
  if (!a) return a;
  const s = singerFor(a),
    profiles = (globalThis.singerProfiles || [])
      .slice()
      .sort(
        (x, y) =>
          y.songs - x.songs ||
          x.name.localeCompare(y.name, "pl", { sensitivity: "base" }),
      );
  return {
    ...a,
    singerAvatar: a.singer
      ? a.singerAvatar || s?.avatar || genericSingerAvatar
      : "",
    singerRank: a.singer
      ? a.singerRank ||
        (s && profiles.findIndex((x) => x.id === s.id) + 1) ||
        null
      : null,
  };
};
async function countSinger(p) {
  if (!p?.singerId || !window.kara.settings || !window.kara.saveSingers) return;
  try {
    const s = await window.kara.settings(),
      list = (s.singers || []).map((x) =>
        x.id === p.singerId ? { ...x, songs: (x.songs || 0) + 1 } : x,
      );
    await window.kara.saveSingers(list);
    window.dispatchEvent(new CustomEvent("singers-loaded", { detail: list }));
  } catch {}
}
function setQueueLibraryReady(ready, failed = false) {
  queueLibraryReady = ready;
  queueLibraryError = failed;
  window.dispatchEvent(new Event("kara-busy"));
}
function applyQueuePrefs(p) {
  queuePrefs = KaraQueue.preferences(p);
  $("ticker-current").checked = queuePrefs.tickerCurrent;
  $("ticker-next").value = String(queuePrefs.tickerNext);
  $("ticker-frequency").value = queuePrefs.tickerFrequency;
  $("ticker-position").value = queuePrefs.tickerPosition;
  queueTransport?.refreshTicker();
  $("queue-mode").value = queuePrefs.mode;
  $("queue-pause-display").value = queuePrefs.pauseDisplay;
  $("queue-seconds").value = queuePrefs.seconds;
  $("queue-seconds").disabled = queuePrefs.mode === "manual";
  $("queue-auto-start-first").checked = queuePrefs.autoStartFirst;
  $("queue-background-conversion").checked = queuePrefs.backgroundConversion;
  $("queue-conversion-priority").value = queuePrefs.conversionPriority;
  $("queue-conversion-priority").disabled = !queuePrefs.backgroundConversion;
}
let queueAdditions = Promise.resolve();
function addToQueue(s) {
  const addition = queueAdditions.then(async () => {
    if (queueTransport?.sessionBusy()) return false;
    let entry = s;
    if (s.format === "KFN" && !s.external && window.kara.resolveQueueSong)
      entry = (await window.kara.resolveQueueSong(s.id).catch(() => null)) || s;
    if (queueTransport?.sessionBusy()) return false;
    if (!queueTransport?.add(entry, { singer: "", rate: 100, key: 0 })) {
      status("Kolejka jest pełna.");
      return false;
    }
    return true;
  });
  queueAdditions = addition.catch(() => {});
  return addition;
}

if (!audience) {
  let sessionDialog = false;
  let listKey = "",
    lastAnnouncement = "",
    lastActive = false,
    settingsSeq = 0,
    dragId = null,
    selectedId = null,
    editorId = null,
    renderedSelection = null;
  function clearDrop() {
    for (const r of $("queue-list").querySelectorAll(
      ".drop-before,.drop-after",
    ))
      r.classList.remove("drop-before", "drop-after");
  }
  function endDrag() {
    dragId = null;
    clearDrop();
    for (const r of $("queue-list").querySelectorAll(".dragging"))
      r.classList.remove("dragging");
  }
  function dragPosition(e, row) {
    const rect = row.getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? "before" : "after";
  }
  function wireDrag(row, handle, p) {
    handle.draggable = true;
    handle.addEventListener("dragstart", (e) => {
      dragId = p.id;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(p.id));
      row.classList.add("dragging");
    });
    handle.addEventListener("dragend", endDrag);
    row.addEventListener("dragover", (e) => {
      if (dragId === null || dragId === p.id) {
        clearDrop();
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      clearDrop();
      row.classList.add("drop-" + dragPosition(e, row));
    });
    row.addEventListener("dragleave", (e) => {
      if (!row.contains(e.relatedTarget))
        row.classList.remove("drop-before", "drop-after");
    });
    row.addEventListener("drop", (e) => {
      if (dragId === null) return;
      e.preventDefault();
      e.stopPropagation();
      const id = dragId,
        position = dragPosition(e, row);
      endDrag();
      performanceQueue.reorder(id, p.id, position);
    });
  }
  document.addEventListener("dragend", endDrag);
  const queueDrop = $("queue-panel");
  queueDrop.addEventListener("dragover", (e) => {
    if (dragId !== null || !e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    queueDrop.classList.add("file-drop-active");
  });
  queueDrop.addEventListener("dragleave", (e) => {
    if (!queueDrop.contains(e.relatedTarget))
      queueDrop.classList.remove("file-drop-active");
  });
  queueDrop.addEventListener("drop", async (e) => {
    if (dragId !== null || !e.dataTransfer?.files?.length) return;
    e.preventDefault();
    queueDrop.classList.remove("file-drop-active");
    const files = [...e.dataTransfer.files];
    for (const file of files) {
      try {
        const entry = await window.kara.addExternalFile(file);
        await addToQueue(entry);
      } catch (err) {
        saveStatus(`${file.name}: ${err.message}`, true);
      }
    }
  });

  const ytOpen = $("yt-open");
  ytOpen.textContent = "+YT";
  document.querySelector(".queue-file-actions").append(ytOpen);
  const extOpen = document.createElement("button");
  extOpen.textContent = "+EXT";
  extOpen.title = "Dodaj utwór odtwarzany w zewnętrznej aplikacji";
  document.querySelector(".queue-file-actions").append(extOpen);
  extOpen.onclick = () => {
    if (sessionDialog) return;
    const modal=document.createElement("dialog"), form=document.createElement("form"), label=document.createElement("label"), input=document.createElement("input"), add=document.createElement("button"), cancel=document.createElement("button");
    modal.id="ext-dialog";modal.setAttribute("aria-labelledby","ext-heading");form.id="ext-form";
    const heading=document.createElement("h3"),hint=document.createElement("p"),actions=document.createElement("div");heading.id="ext-heading";heading.textContent="Dodaj utwór zewnętrzny";hint.textContent="Odtwórz utwór w innej aplikacji. Po występie wybierz Koniec w KaraJoy.";hint.className="ext-hint";input.placeholder="Tytuł utworu";
    label.textContent="Tytuł utworu";input.required=true;input.maxLength=240;input.type="text";label.append(input);
    add.id="ext-add";add.textContent="Dodaj do kolejki";add.type="submit";cancel.textContent="Anuluj";cancel.type="button";
    cancel.onclick=()=>modal.close();actions.append(cancel,add);form.append(heading,hint,label,actions);modal.append(form);document.body.append(modal);
    modal.addEventListener("close",()=>modal.remove());
    form.onsubmit=async e=>{e.preventDefault();const title=input.value.trim();if(!title)return;
      if(await addToQueue({id:"ext:"+crypto.randomUUID(),title,artist:"",format:"EXTERNAL"})){
        selectPending(performanceQueue.snapshot().pending.at(-1).id);modal.close();
      }
    };
    modal.showModal();input.focus();
  };
  const dialog = $("yt-dialog"),
    form = $("yt-form");
  let request = 0,
    retained = "",
    allowPrefetch = false;
  ytOpen.onclick = () => {
    form.reset();
    $("yt-message").textContent = "";
    $("yt-add").disabled = false;
    dialog.showModal();
  };
  $("yt-cancel").onclick = () => {
    const s = performanceQueue.snapshot();
    if (s.phase === "loading" && s.current?.format === "YOUTUBE")
      window.kara
        .youtubeCancel(s.current.songId)
        .catch((err) => saveStatus(err.message, true));
  };
  $("yt-close").onclick = () => dialog.close();
  dialog.onclose = () => {
    request++;
  };
  async function insertVideo(url, singer = "", ticket = null) {
    const entry = await window.kara.youtubeResolve(url);
    if (ticket !== null && (!dialog.open || request !== ticket)) return;
    if (sessionDialog)
      throw Error("Zakończ operację na kolejce i spróbuj ponownie.");
    allowPrefetch = true;
    if (!queueTransport.add(entry, { singer }))
      throw Error("Kolejka jest pełna.");
    const item = performanceQueue.snapshot().pending.at(-1);
    selectPending(item.id);
    if (ticket !== null) dialog.close();
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const ticket = ++request;
    $("yt-add").disabled = true;
    $("yt-message").textContent = "Sprawdzanie filmu…";
    try {
      await insertVideo($("yt-url").value, $("yt-singer").value, ticket);
    } catch (err) {
      if (ticket === request) $("yt-message").textContent = err.message;
    } finally {
      if (ticket === request) $("yt-add").disabled = false;
    }
  };
  function isLink(e) {
    const t = e.dataTransfer?.types;
    return (
      dragId === null &&
      t &&
      !t.includes("Files") &&
      (t.includes("text/uri-list") || t.includes("text/plain"))
    );
  }
  queueDrop.addEventListener("dragover", (e) => {
    if (!isLink(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    queueDrop.classList.add("file-drop-active");
  });
  queueDrop.addEventListener("drop", async (e) => {
    if (!isLink(e)) return;
    e.preventDefault();
    queueDrop.classList.remove("file-drop-active");
    const data = e.dataTransfer;
    const urls = (data.getData("text/uri-list") || data.getData("text/plain"))
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter((x) => x && !x.startsWith("#"));
    for (const url of urls) {
      saveStatus("Sprawdzanie linku YouTube…");
      try {
        await insertVideo(url);
        saveStatus("Dodano film z YouTube.");
      } catch (err) {
        saveStatus(err.message, true);
      }
    }
  });
  function syncYoutube(s) {
    $("yt-cancel").hidden =
      s.phase !== "loading" || s.current?.format !== "YOUTUBE";
    if (s.phase !== "idle") allowPrefetch = true;
    const active = s.current?.format === "YOUTUBE" ? s.current.songId : null;
    const next = allowPrefetch
      ? s.pending.find((p) => p.format === "YOUTUBE")?.songId || null
      : null;
    const key = JSON.stringify([active, next]);
    if (key === retained) return;
    retained = key;
    if (song?.manifest.extensions?.source?.youtube !== active) unloadYoutube();
    window.kara
      .youtubeRetain?.(active, next)
      .catch((err) => saveStatus(err.message, true));
  }
  // Sync only on a change of identity/order, never on countdown ticks or edits.
  let conversionKey = "",
    conversionRequest = null,
    conversionStates = new Map();
  let autoStartId = null;
  const needsConversion = (p) => p && ["KFN", "CDG", "KAR"].includes(p.format);
  function syncConversions(s) {
    if (!window.kara.retainConversions) return;
    const items = [],
      seen = new Set();
    const limit = needsConversion(s.current) ? 6 : 5;
    for (const p of [s.current, ...s.pending]) {
      if (
        !needsConversion(p) ||
        seen.has(p.songId) ||
        (!queueLibraryReady && !p.sourcePath)
      )
        continue;
      seen.add(p.songId);
      items.push({
        songId: p.songId,
        ...(p.sourcePath ? { sourcePath: p.sourcePath } : {}),
      });
      if (items.length >= limit) break;
    }
    const key = JSON.stringify(items);
    if (key === conversionKey) return;
    conversionKey = key;
    const request = new Set(items.map((item) => item.songId));
    conversionRequest = request;
    window.kara.retainConversions(items)
      .catch(() => {
        if (conversionRequest === request) conversionKey = "";
      })
      .finally(() => {
        if (conversionRequest !== request) return;
        conversionRequest = null;
        renderQueueStart(performanceQueue.snapshot());
      });
  }
  function renderQueueStart(s) {
    const button = $("queue-start");
    const first = s.pending[0];
    const state = conversionStates.get(first?.songId);
    const preparing =
      s.phase === "idle" &&
      queuePrefs.backgroundConversion &&
      needsConversion(first) &&
      (state?.state === "queued" ||
        state?.state === "converting" ||
        (!state && conversionRequest?.has(first.songId)));
    button.hidden = s.phase !== "idle" && s.phase !== "error";
    button.textContent =
      s.phase === "error" ? "Ponów występ" : "▶ Uruchom kolejkę";
    // Cancel a pending autoplay before checking the new first item. Manual
    // starts can prioritize a queued conversion or join a running one.
    if (!queuePrefs.autoStartFirst || s.phase !== "idle" || first?.id !== autoStartId)
      autoStartId = null;
    button.disabled =
      operatorBusy || sessionDialog || !queueLibraryReady ||
      (autoStartId !== null && preparing) || (!s.current && !first);
    if (s.phase !== "idle") return;
    $("queue-status").textContent = !first
      ? "Kolejka jest pusta."
      : !queueLibraryReady
        ? queueLibraryError
          ? "Błąd skanowania. Odśwież bibliotekę."
          : "Oczekiwanie na przeskanowanie biblioteki…"
        : preparing
          ? state?.stage === "video"
            ? "Konwersja wideo pierwszego utworu…"
            : "Przygotowywanie pierwszego utworu…"
          : "Gotowa do uruchomienia.";
    if (autoStartId !== null && !preparing && !button.disabled) {
      const id = autoStartId;
      queueMicrotask(() => {
        if (autoStartId !== id || button.disabled) return;
        autoStartId = null;
        startQueue(true);
      });
    }
  }
  function renderConversionStates(s) {
    const byId = new Map(s.pending.map((p) => [p.id, p]));
    for (const row of $("queue-list").children) {
      const p = byId.get(Number(row.dataset.queueId)),
        badge = row.querySelector(".queue-conversion");
      if (!p || !badge) continue;
      const state = conversionStates.get(p.songId);
      badge.hidden = !state;
      badge.dataset.state = state?.state || "";
      badge.textContent = state
        ? {
            queued: "Oczekuje",
            converting:
              state.percent == null
                ? "Konwersja…"
                : ImportProgress.formatPercent(state.percent),
            ready: "Gotowy",
            error: "Błąd",
          }[state.state] || ""
        : "";
      badge.title = state?.error ||
        (state?.state === "converting" && state.stage === "video"
          ? "Przygotowanie wideo"
          : badge.textContent);
    }
  }
  window.kara.onConversionStates?.((states) => {
    conversionStates = new Map(states.map((s) => [s.songId, s]));
    if (performanceQueue) {
      const snapshot = performanceQueue.snapshot();
      renderConversionStates(snapshot);
      renderQueueStart(snapshot);
    }
  });
  function deferCurrent() {
    if (
      operatorBusy ||
      !["waiting", "playing"].includes(performanceQueue.phase())
    )
      return;
    document.activeElement?.blur();
    performanceQueue.defer();
  }
  function button(label, fn, disabled = false) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = fn;
    b.disabled = disabled;
    return b;
  }
  // The list holds only the performance identity and title; the editor is a separate,
  // stable DOM subtree so countdown ticks, edits and drag/drop never interrupt typing.
  function selectPending(id) {
    selectedId = id;
    renderPending(performanceQueue.snapshot());
  }
  function renderEditor(s) {
    const panel = $("queue-editor"),
      i = s.pending.findIndex((p) => p.id === selectedId),
      p = s.pending[i];
    if (!p) {
      selectedId = null;
      editorId = null;
      panel.hidden = true;
      panel.replaceChildren();
      return;
    }
    panel.hidden = false;
    if (editorId !== p.id) {
      editorId = p.id;
      panel.replaceChildren();
      const head = document.createElement("div");
      head.className = "queue-editor-heading";
      const heading = document.createElement("h3");
      heading.textContent = "Ustawienia występu";
      const close = button("×", () => {
        const id = selectedId;
        selectPending(null);
        $("queue-list")
          .querySelector(`[data-queue-id="${id}"] .queue-select`)
          ?.focus();
      });
      close.setAttribute("aria-label", "Zamknij ustawienia występu");
      head.append(heading, close);
      panel.append(head);
      const title = document.createElement("p");
      title.className = "queue-editor-title";
      title.textContent = queueSongTitle(p);
      title.title = title.textContent;
      panel.append(title);
      const fields = document.createElement("div");
      fields.className = "queue-fields";
      function field(label, input) {
        const l = document.createElement("label");
        l.textContent = label;
        l.append(input);
        fields.append(l);
      }
      function edit(values) {
        performanceQueue.edit(p.id, values, false);
      }
      const singer = document.createElement("input");
      singer.id = "singer-" + p.id;
      singer.type = "text";
      singer.maxLength = 100;
      singer.placeholder = "Imię śpiewającego";
      singer.value = p.singer;
      const datalist = document.createElement("datalist");
      datalist.id = "singer-options-" + p.id;
      (globalThis.singerProfiles || []).forEach((x) => {
        const o = document.createElement("option");
        o.value = x.name;
        datalist.append(o);
      });
      singer.setAttribute("list", datalist.id);
      singer.oninput = () => {
        const match = singerFor({ singer: singer.value });
        edit({ singer: singer.value, singerId: match?.id || "" });
      };
      singer.onchange = () => {
        refreshTicker();
        singer.value = KaraQueue.performance({ singer: singer.value }).singer;
      };
      const addProfile = button("＋", () =>
        window.dispatchEvent(
          new CustomEvent("singer-add-request", { detail: singer.value }),
        ),
      );
      addProfile.title = "Dodaj profil do biblioteki";
      const singerWrap = document.createElement("div");
      singerWrap.className = "singer-autocomplete";
      singerWrap.append(singer, addProfile, datalist);
      field("Śpiewa", singerWrap);
      if (p.format !== "EXTERNAL") {
      const rate = document.createElement("input");
      rate.id = "queue-rate-" + p.id;
      rate.type = "range";
      rate.min = 75;
      rate.max = 125;
      rate.step = 1;
      rate.value = p.rate;
      rate.setAttribute("aria-label", "Tempo występu");
      const rateValue = document.createElement("output");
      rateValue.htmlFor = rate.id;
      rateValue.className = "queue-rate-value";
      const showRate = () => {
        const text = rate.value + "%";
        rateValue.textContent = text;
        rate.setAttribute("aria-valuetext", text);
      };
      rate.oninput = rate.onchange = () => {
        showRate();
        edit({ rate: +rate.value });
      };
      showRate();
      const rateLabel = document.createElement("label");
      rateLabel.className = "queue-tempo";
      rateLabel.htmlFor = rate.id;
      const rateHead = document.createElement("span");
      rateHead.className = "queue-tempo-heading";
      rateHead.append("Tempo", rateValue);
      rateLabel.append(rateHead, rate);
      fields.append(rateLabel);
      const keyInput = document.createElement("input");
      keyInput.type = "number";
      keyInput.min = -6;
      keyInput.max = 6;
      keyInput.step = 1;
      keyInput.value = p.key;
      keyInput.oninput = () => edit({ key: keyInput.value || 0 });
      keyInput.onchange = () => {
        keyInput.value = KaraQueue.performance({
          key: keyInput.value || 0,
        }).key;
      };
      field("Tonacja (półtony)", keyInput);
      }
      panel.append(fields);
      const actions = document.createElement("div");
      actions.className = "queue-editor-actions";
      const up = button("↑", () => performanceQueue.move(p.id, -1));
      up.id = "queue-editor-up";
      up.setAttribute("aria-label", "Przesuń występ wyżej");
      up.title = "Przesuń wyżej";
      const down = button("↓", () => performanceQueue.move(p.id, 1));
      down.id = "queue-editor-down";
      down.setAttribute("aria-label", "Przesuń występ niżej");
      down.title = "Przesuń niżej";
      const remove = button("Usuń", () => performanceQueue.remove(p.id));
      remove.setAttribute("aria-label", "Usuń występ " + p.title);
      remove.setAttribute("aria-keyshortcuts", "Delete");
      remove.title = "Usuń występ (Delete)";
      actions.append(up, down, remove);
      panel.append(actions);
    }
    $("queue-editor-up").disabled = i === 0;
    $("queue-editor-down").disabled = i === s.pending.length - 1;
  }
  function renderPending(s) {
    if (!s.pending.some((p) => p.id === selectedId)) selectedId = null;
    const key = JSON.stringify(s.pending.map((p) => [p.id, p.artist, p.title]));
    const list = $("queue-list"),
      changed = key !== listKey;
    if (changed) {
      listKey = key;
      endDrag();
      const scroll = list.scrollTop;
      list.replaceChildren();
      s.pending.forEach((p, i) => {
        const row = document.createElement("article");
        row.className = "queue-row";
        row.dataset.queueId = p.id;
        const handle = document.createElement("span");
        handle.className = "queue-grip";
        handle.textContent = "⠿";
        handle.title = "Przeciągnij, aby zmienić kolejność";
        handle.setAttribute("aria-hidden", "true");
        wireDrag(row, handle, p);
        const title = button("", () => selectPending(p.id));
        title.className = "queue-select";
        title.setAttribute("aria-controls", "queue-editor");
        title.title = queueSongTitle(p);
        const number = document.createElement("span");
        number.className = "queue-number";
        number.textContent = `${i + 1}.`;
        const text = document.createElement("span");
        text.className = "queue-song-title";
        text.textContent = title.title;
        title.append(number, text);
        const badge = document.createElement("span");
        badge.className = "queue-conversion";
        badge.hidden = true;
        row.append(handle, title, badge);
        list.append(row);
      });
      list.scrollTop = scroll;
    }
    if (changed || renderedSelection !== selectedId) {
      for (const row of list.children) {
        const selected = Number(row.dataset.queueId) === selectedId;
        row.classList.toggle("selected", selected);
        row
          .querySelector(".queue-select")
          .setAttribute("aria-pressed", String(selected));
      }
      renderedSelection = selectedId;
    }
    renderEditor(s);
    renderConversionStates(s);
  }
  function saveStatus(message, failed = false) {
    const el = $("queue-save-status");
    el.textContent = message;
    el.classList.toggle("failed", failed);
  }
  function persistSession(data) {
    if (!window.kara.persistQueueSession) return;
    try {
      const result = window.kara.persistQueueSession(data);
      if (!result?.ok)
        throw Error(result?.error || "Brak potwierdzenia zapisu");
      saveStatus("Kolejka zapisana automatycznie.");
    } catch (e) {
      saveStatus("Nie zapisano kolejki: " + e.message, true);
    }
  }
  const queueDurations=new Map();let probingDurations=false;
  async function probeQueueDurations(){
    if(probingDurations||!window.kara.songDuration)return;
    probingDurations=true;
    try{for(const p of performanceQueue.snapshot().pending){
      if(p.format==='EXTERNAL'||queueDurations.has(p.songId))continue;
      queueDurations.set(p.songId,null);
      try{queueDurations.set(p.songId,await window.kara.songDuration(p.songId,p.sourcePath));}catch{}
      renderQueue(performanceQueue.snapshot());
    }}finally{probingDurations=false;}
  }
  function queueTime(items){
    let ms=0,unknown=0;for(const p of items){const d=p.format==='EXTERNAL'?180000:queueDurations.get(p.songId);if(d>0)ms+=d/(p.format==='EXTERNAL'?1:p.rate/100);else unknown++;}
    const minutes=Math.floor(ms/60000),seconds=Math.floor(ms/1000)%60;
    return minutes+':'+String(seconds).padStart(2,'0')+(unknown?' + ?':'');
  }
  function renderQueue(s) {
    refreshTicker(s);
    void probeQueueDurations();
    syncYoutube(s);
    syncConversions(s);
    globalThis.breakPlayer?.queuePhase(s.phase, s.current?.format === "EXTERNAL");
    const active = s.phase !== "idle";
    const current = s.current;
    $("queue-count").textContent = `${s.pending.length} w kolejce (${queueTime(s.pending)})`;
    if (active) $("queue-status").textContent = {
      loading:
        current?.format === "YOUTUBE"
          ? "Pobieranie filmu z YouTube…"
          : "Wczytywanie następnego utworu…",
      waiting:
        s.remaining === null
          ? (current?.format === "EXTERNAL" ? "Utwór w zewnętrznej aplikacji — naciśnij Koniec po występie." : "Naciśnij PLAY lub spację.")
          : `Start za ${s.remaining} s`,
      starting: "Rozpoczynanie odtwarzania…",
      playing: "Trwa występ.",
      error: "Błąd: " + s.error + " — ponów lub pomiń.",
    }[s.phase];
    $("queue-current").hidden = !current;
    $("queue-current").textContent = current
      ? `${queueSongTitle(current)} · Śpiewa: ${current.singer || "—"}${current.format === "EXTERNAL" ? "" : ` · ${current.rate}% · ${KaraPitch.format(current.key)} półtonów`}`
      : "";
    renderQueueStart(s);
    $("queue-shuffle").disabled = sessionDialog || s.pending.length < 2;
    $("queue-export").disabled =
      sessionDialog || !window.kara.exportQueueSession;
    $("queue-import").disabled =
      sessionDialog ||
      active ||
      operatorBusy ||
      !window.kara.importQueueSession;
    $("queue-clear").disabled =
      sessionDialog || !s.pending.length || !window.kara.confirmClearQueue;
    $("queue-stop").hidden = !active;
    $("queue-stop").disabled = ["loading", "starting"].includes(s.phase);
    $("queue-next").hidden = !["playing", "error"].includes(s.phase);
    $("queue-next").disabled = operatorBusy || $("queue-next").hidden;
    const canDefer =
      ["waiting", "playing"].includes(s.phase) &&
      !!current &&
      s.pending.length > 0 &&
      !operatorBusy;
    $("transport-defer").disabled = !canDefer;
    $("transport-defer").title = canDefer
      ? "Przełóż występ na następną pozycję; przy powrocie zacznie się od początku"
      : !current
        ? "Brak aktywnego występu z kolejki"
        : !s.pending.length
          ? "Brak kolejnego występu"
          : "Odłożenie chwilowo niedostępne";
    const locked = ["loading", "waiting", "starting", "error"].includes(
      s.phase,
    );
    const external = current?.format === "EXTERNAL";
    $("playback-sliders").hidden = !active;
    $("playback-tracks").hidden = !active;
    $("transport-actions").hidden = !active;
    $("rate").closest(".tempo-control").hidden = !active || external;
    $("pitch-down").closest(".pitch-control").hidden = !active || external;
    $("seek").disabled = locked;
    $("track").disabled = ["loading", "starting", "error"].includes(s.phase);
    $("rate").disabled = locked;
    $("play").disabled =
      operatorBusy || ["loading", "starting", "error"].includes(s.phase);
    $("pitch-down").disabled = locked || pitchFailed || pitch.key <= -6;
    $("pitch-up").disabled = locked || pitchFailed || pitch.key >= 6;
    $("pitch-reset").disabled = locked || pitchFailed || pitch.key === 0;
    renderPending(s);
    const a = KaraQueue.announcement(
      current && { ...current, phase: s.phase, remaining: s.remaining },
    );
    const key = JSON.stringify(a);
    if (key !== lastAnnouncement) {
      lastAnnouncement = key;
      showAnnouncement(a);
      window.kara.announcement?.(a);
    }
    if (active !== lastActive) {
      lastActive = active;
      window.dispatchEvent(new Event("kara-busy"));
    }
  }
  const originalAnnouncement = KaraQueue.announcement;
  KaraQueue.announcement = (value) => {
    const a = originalAnnouncement(value);
    return a && { ...a, singer: displaySinger(value, a.singer) };
  };
  function displaySinger(value, singer) {
    if (singer || globalThis.randomSingerNames === false) return singer;
    const list = Array.isArray(globalThis.singerNicknames)
      ? globalThis.singerNicknames.filter(Boolean)
      : [];
    if (!list.length) return singer;
    const id = String(value.id || value.title);
    let hash = 0;
    for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
    return list[hash % list.length];
  }

  let lastTicker;
  function refreshTicker(state = performanceQueue.snapshot()) {
    const { phase, current, pending } = state;
    let active = null;
    if (queuePrefs.tickerCurrent) {
      if (phase === "playing" || (phase === "waiting" && current?.format === "EXTERNAL"))
        active = current;
      else if (phase === "idle" && song && !audio.ended && (!audio.paused || pausedByUser))
        active = { title: song.manifest.title };
    }
    const text = KaraTicker.text(active, pending, queuePrefs, window.KaraI18n.t,
      (p) => p.id ? displaySinger(p, p.singer) : p.singer);
    const position = queuePrefs.tickerPosition;
    const frequency = queuePrefs.tickerFrequency;
    const samePeriod = lastTicker?.frequency === frequency;
    if (samePeriod && lastTicker.text === text && lastTicker.position === position) return;
    // Keep both screens on the same cycle through queue edits and window changes.
    const startedAt = samePeriod && lastTicker.text ? lastTicker.startedAt : Date.now();
    lastTicker = { text, position, frequency, startedAt };
    showTicker(lastTicker);
    window.kara.ticker(lastTicker);
  }
  let singerPlayback = null,
    singerCountInFlight = false;
  performanceQueue = KaraQueue.create({
    prefs: () => queuePrefs,
    change: renderQueue,
    persist: persistSession,
    pause: () => pauseKaraoke(),
    load: async (p) => {
      singerPlayback = null;
      if (p.format === "EXTERNAL") { pauseKaraoke(); return; }
      const ok = await openOperator(
        () =>
          p.format === "YOUTUBE"
            ? window.kara.youtubePlay(p.songId, p.title)
            : window.kara.playLibrary(p.songId, p.sourcePath, true),
        needsConversion(p),
        false,
        true,
      );
      if (ok?.missing === true) return ok;
      if (!ok)
        throw Error(
          $("status").textContent ||
            "Nie udało się otworzyć utworu. Odśwież bibliotekę.",
        );
      setTempo(p.rate / 100);
      setPitch(p.key);
      window.dispatchEvent(
        new CustomEvent("kara-queue-track", { detail: p.songId }),
      );
    },
    play: async (p) => {
      if (p.format === "EXTERNAL") return;
      const ok = await pitch.prepare();
      if (
        p.format !== "YOUTUBE" &&
        await window.kara.queueSourceMissing?.(song?.base)
      )
        return { missing: true };
      if (p.key !== 0 && (!ok || pitchFailed))
        throw Error(
          "Zmiana tonacji niedostępna. Zatrzymaj kolejkę i zmień tonację występu.",
        );
      setTempo(p.rate / 100);
      setPitch(p.key);
      singerPlayback = p;
      singerCountInFlight = false;
      await playKaraoke();
    },
  });
  queueTransport = {
    refreshTicker,
    pauseDisplay: () => queuePrefs.pauseDisplay,
    sessionBusy: () => sessionDialog,
    add: (entry, preferences) => {
      const before = performanceQueue.snapshot();
      const autoStart = queuePrefs.autoStartFirst &&
        before.phase === "idle" && !before.pending.length;
      if (!performanceQueue.add(entry, preferences)) return false;
      if (autoStart) {
        const snapshot = performanceQueue.snapshot();
        autoStartId = snapshot.pending[0].id;
        renderQueueStart(snapshot);
      }
      return true;
    },
    locked: () =>
      ["loading", "waiting", "starting", "error"].includes(
        performanceQueue.phase(),
      ),
    active: () => performanceQueue.phase() !== "idle",
    label: () =>
      (performanceQueue.snapshot().current?.format === "EXTERNAL" && performanceQueue.phase() === "waiting" ? "Koniec" : null) ||
      ({
        loading: "Wczytywanie…",
        waiting: "▶ Rozpocznij występ",
        starting: "Uruchamianie…",
        error: "Występ wstrzymany",
      })[performanceQueue.phase()],
    handlePlay: () => {
      const phase = performanceQueue.phase();
      if (phase === "waiting" && performanceQueue.snapshot().current?.format === "EXTERNAL") {
        const p = performanceQueue.snapshot().current;
        void (async()=>{if(await performanceQueue.start()){await countSinger(p);if(performanceQueue.snapshot().current?.id===p.id)await performanceQueue.next();}})();
        return true;
      }
      if (phase === "waiting") {
        performanceQueue.start();
        return true;
      }
      return ["loading", "starting", "error"].includes(phase);
    },
    audioError: (message) => {
      if (["waiting", "playing"].includes(performanceQueue.phase()))
        performanceQueue.fail(message);
    },
  };
  $("queue-shuffle").onclick = () => {
    if (!sessionDialog) performanceQueue.shuffle();
  };
  function startQueue(playImmediately = false) {
    if ($("queue-start").disabled) return;
    if (!playImmediately) document.activeElement?.blur();
    pitch.prepare().catch(() => {});
    if (performanceQueue.phase() === "error") performanceQueue.retry();
    else performanceQueue.next({ playImmediately });
  }
  $("queue-start").onclick = () => startQueue();
  $("transport-defer").onclick = deferCurrent;
  $("queue-next").onclick = () => {
    if (operatorBusy) return;
    if (!["playing", "error"].includes(performanceQueue.phase())) return;
    document.activeElement?.blur();
    performanceQueue.next();
  };
  $("queue-stop").onclick = () => {
    document.activeElement?.blur();
    performanceQueue.stop();
  };
  for (const event of ["play", "pause", "ended", "emptied", "error"])
    audio.addEventListener(event, () => refreshTicker());
  new MutationObserver(() => refreshTicker()).observe(document.documentElement, {
    attributes: true, attributeFilter: ["lang"],
  });
  audio.addEventListener("ended", () => {
    if (performanceQueue.phase() === "playing") performanceQueue.next();
  });
  audio.addEventListener("timeupdate", () => {
    const p = singerPlayback;
    if (
      !p ||
      singerCountInFlight ||
      performanceQueue.phase() !== "playing" ||
      audio.seeking ||
      !Number.isFinite(audio.duration) ||
      audio.duration <= 0 ||
      audio.currentTime < audio.duration / 2
    )
      return;
    singerCountInFlight = true;
    void countSinger(p);
  });
  document.querySelector(".queue-workspace").addEventListener("keydown", (e) => {
    if (
      e.key !== "Delete" ||
      e.defaultPrevented ||
      e.repeat ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.shiftKey ||
      sessionDialog ||
      selectedId === null ||
      e.target.isContentEditable ||
      e.target.closest("input,textarea,select")
    )
      return;
    e.preventDefault();
    performanceQueue.remove(selectedId);
  });
  window.addEventListener("keydown", (e) => {
    if (
      e.code !== "Space" ||
      e.repeat ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.shiftKey ||
      !$("settings-page").hidden ||
      e.target.closest?.("input,textarea,select,button,[contenteditable=true]")
    )
      return;
    e.preventDefault();
    if (!$("play").disabled) $("play").click();
  });
  window.addEventListener("kara-busy", () =>
    renderQueue(performanceQueue.snapshot()),
  );
  setInterval(() => performanceQueue.tick(), 200);
  for (const id of [
    "queue-mode",
    "ticker-current",
    "ticker-next",
    "ticker-frequency",
    "ticker-position",
    "queue-pause-display",
    "queue-seconds",
    "queue-auto-start-first",
    "queue-background-conversion",
    "queue-conversion-priority",
  ])
    $(id).onchange = async () => {
      applyQueuePrefs({
        mode: $("queue-mode").value,
        tickerCurrent: $("ticker-current").checked,
        tickerNext: $("ticker-next").value,
        tickerFrequency: $("ticker-frequency").value,
        tickerPosition: $("ticker-position").value,
        pauseDisplay: $("queue-pause-display").value,
        seconds: $("queue-seconds").value,
        autoStartFirst: $("queue-auto-start-first").checked,
        backgroundConversion: $("queue-background-conversion").checked,
        conversionPriority: $("queue-conversion-priority").value,
      });
      renderQueueStart(performanceQueue.snapshot());
      const seq = ++settingsSeq;
      $("queue-settings-status").textContent = "Zapisywanie…";
      try {
        await window.kara.saveQueue(queuePrefs);
        if (seq === settingsSeq)
          $("queue-settings-status").textContent = "Zapisano.";
      } catch (e) {
        if (seq === settingsSeq)
          $("queue-settings-status").textContent = "Nie zapisano: " + e.message;
      }
    };
  // Read the previous session before the library becomes interactive. Never auto-start on restore.
  if (window.kara.loadQueueSession) {
    try {
      const restored = window.kara.loadQueueSession();
      if (restored?.error) throw Error(restored.error);
      performanceQueue.restore(restored.data, false);
      if (restored.warning) saveStatus(restored.warning, true);
      else if (restored.data.entries.length)
        saveStatus(
          `Przywrócono kolejkę (${restored.data.entries.length} występów).`,
        );
    } catch (e) {
      saveStatus("Nie przywrócono kolejki: " + e.message, true);
    }
  }
  async function fileAction(action) {
    if (sessionDialog) return;
    sessionDialog = true;
    window.dispatchEvent(new Event("kara-busy"));
    try {
      await action();
    } catch (e) {
      saveStatus(e.message, true);
    } finally {
      sessionDialog = false;
      window.dispatchEvent(new Event("kara-busy"));
    }
  }
  $("queue-clear").onclick = () =>
    fileAction(async () => {
      const pending = performanceQueue.snapshot().pending;
      if (!pending.length) return;
      if (!(await window.kara.confirmClearQueue(pending.length))) return;
      if (
        JSON.stringify(performanceQueue.snapshot().pending) !==
        JSON.stringify(pending)
      )
        throw Error(
          "Kolejka zmieniła się podczas potwierdzania. Spróbuj ponownie.",
        );
      performanceQueue.clearPending();
    });
  $("queue-export").onclick = () =>
    fileAction(async () => {
      if (await window.kara.exportQueueSession(performanceQueue.saved()))
        saveStatus("Zapisano kopię kolejki.");
    });
  $("queue-import").onclick = () => {
    if (operatorBusy || performanceQueue.phase() !== "idle") return;
    fileAction(async () => {
      const before = JSON.stringify(performanceQueue.saved()),
        data = await window.kara.importQueueSession(
          performanceQueue.saved().entries.length > 0,
        );
      if (!data) return;
      if (
        operatorBusy ||
        performanceQueue.phase() !== "idle" ||
        JSON.stringify(performanceQueue.saved()) !== before
      )
        throw Error(
          "Kolejka zmieniła się podczas wczytywania. Spróbuj ponownie.",
        );
      selectPending(null);
      performanceQueue.restore(data);
    });
  };
  renderQueue(performanceQueue.snapshot());
}
