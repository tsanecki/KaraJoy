"use strict";
if (!audience && window.kara.breakLoad) {
  const api = window.kara;
  const panel = $("break-panel"),
    drawer = $("break-drawer"),
    toggle = $("break-toggle");
  const rows = $("break-list"),
    auto = $("break-auto"),
    volume = $("break-volume");
  const message = (text) => {
    $("break-notice").textContent = text;
  };
  const player = BreakMusic.controller({
    createAudio: () => new Audio(),
    notify: render,
    report: message,
  });
  globalThis.breakPlayer = player;
  const list = player.list;
  let ready = false,
    busy = false,
    drag = null,
    rendered = "",
    saveSeq = 0;
  function persist() {
    if (!ready) return;
    const seq = ++saveSeq;
    $("break-settings-status").textContent = "Zapisywanie…";
    api
      .breakSave(player.state())
      .then(() => {
        if (seq === saveSeq)
          $("break-settings-status").textContent = "Zapisano.";
      })
      .catch((e) => {
        if (seq !== saveSeq) return;
        const error = "Nie zapisano playlisty: " + e.message;
        message(error);
        $("break-settings-status").textContent = error;
      });
  }
  function button(label, title, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = title;
    b.setAttribute("aria-label", title);
    b.onclick = fn;
    return b;
  }
  function build() {
    const frag = document.createDocumentFragment();
    list.tracks.forEach((track, index) => {
      const row = document.createElement("li");
      row.dataset.index = index;
      row.draggable = true;
      const grip = document.createElement("span");
      grip.textContent = "⠿";
      grip.title = "Przeciągnij, aby zmienić kolejność";
      const title = button(track.title, "Odtwórz " + track.title, () => {
        message("");
        player.play(track.id);
        render();
      });
      title.className = "break-title";
      const remove = button("×", "Usuń z playlisty: " + track.title, () => {
        player.remove(index);
        render();
        persist();
      });
      row.append(grip, title, remove);
      row.ondragstart = (e) => {
        drag = index;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", track.title);
      };
      row.ondragend = () => {
        drag = null;
        clearDrop();
      };
      row.onkeydown = (e) => {
        if (!e.altKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const to = index + (e.key === "ArrowUp" ? -1 : 1);
        if (to < 0 || to >= list.tracks.length) return;
        list.move(index, to > index ? to + 1 : to);
        render();
        persist();
        rows.children[to].querySelector("button").focus();
      };
      frag.append(row);
    });
    rows.replaceChildren(frag);
  }
  function render() {
    // Visibility follows the persistent setting, not temporary pause/stop
    // or whether the playlist currently contains tracks.
    panel.hidden = !ready || !auto.checked;
    const track = list.current;
    const label = !track
      ? "Pusta playlista"
      : player.blocked && player.wanted
        ? "Po występie"
        : player.playing
          ? "Teraz"
          : player.stopped
            ? "Stop"
            : "Pauza";
    const now = $("break-now");
    now.textContent = track ? label + " · " + track.title : label;
    now.title = now.textContent;
    now.classList.toggle("live", player.playing);
    $("break-count").textContent = list.tracks.length;
    $("break-shuffle").setAttribute("aria-pressed", String(list.shuffle));
    $("break-play").disabled =
      !ready || !track || (player.wanted && !player.blocked && player.playing);
    $("break-stop").disabled = !ready || !track;
    $("break-pause").disabled = !ready || !track || !player.wanted;
    for (const key of ["next", "previous"])
      $("break-" + key).disabled = !ready || !track;
    $("break-add").disabled = !ready || busy;
    const key = list.tracks.map((t) => t.id).join(",");
    if (key !== rendered) {
      rendered = key;
      build();
    }
    const index = list.position();
    for (const row of rows.children)
      row.classList.toggle("current", Number(row.dataset.index) === index);
  }
  function expand(value) {
    drawer.hidden = !value;
    toggle.setAttribute("aria-expanded", String(value));
  }
  toggle.onclick = () => expand(drawer.hidden);
  function clearDrop() {
    panel.classList.remove("over");
    for (const r of rows.querySelectorAll(".before,.after"))
      r.classList.remove("before", "after");
  }
  function target(e) {
    const row = e.target.closest("#break-list li");
    if (!row) return list.tracks.length;
    const rect = row.getBoundingClientRect(),
      after = e.clientY > rect.top + rect.height / 2;
    row.classList.add(after ? "after" : "before");
    return Number(row.dataset.index) + (after ? 1 : 0);
  }
  async function add(files, index) {
    if (!ready || busy) return;
    busy = true;
    render();
    message("");
    try {
      const items = await (files ? api.breakDrop(files) : api.breakPick());
      if (items === null) return;
      if (!items.length) throw Error("Wybierz pliki MP3 lub OGG.");
      player.insert(items, index);
      if (files && items.length < files.length)
        message("Pominięto pliki inne niż MP3 lub OGG.");
      persist();
      expand(true);
    } catch (e) {
      message(e.message);
    } finally {
      busy = false;
      render();
    }
  }
  panel.ondragover = (e) => {
    if (drag === null && !e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    e.stopPropagation();
    clearDrop();
    panel.classList.add("over");
    e.dataTransfer.dropEffect = drag === null ? "copy" : "move";
    target(e);
  };
  panel.ondragleave = (e) => {
    if (!panel.contains(e.relatedTarget)) clearDrop();
  };
  panel.ondrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const at = target(e);
    clearDrop();
    if (drag !== null) {
      list.move(drag, at);
      drag = null;
      render();
      persist();
    } else if (e.dataTransfer.files.length)
      add(Array.from(e.dataTransfer.files), at);
  };
  $("break-add").onclick = () => add(null, list.tracks.length);
  $("break-shuffle").onclick = () => {
    list.shuffle = !list.shuffle;
    render();
    persist();
  };
  $("break-play").onclick = () => {
    message("");
    player.play();
    render();
  };
  $("break-stop").onclick = () => {
    player.pause(true);
    render();
  };
  $("break-pause").onclick = () => {
    player.pause();
    render();
  };
  $("break-next").onclick = () => {
    player.step(1);
    render();
  };
  $("break-previous").onclick = () => {
    player.step(-1);
    render();
  };
  auto.onchange = () => {
    message("");
    player.setEnabled(auto.checked);
    render();
    persist();
  };
  volume.oninput = () => {
    player.setVolume(+volume.value / 100);
    $("break-level").textContent = volume.value + "%";
  };
  volume.onchange = () => {
    volume.oninput();
    persist();
  };

  audio.addEventListener("play", () => {
    if (!player.blocked) void player.beforeKaraoke();
  });
  audio.addEventListener("ended", () => player.waiting());
  audio.addEventListener("error", () => player.waiting());
  Promise.all([api.breakLoad(), api.settings()])
    .then(([data, settings]) => {
      player.output(settings.audio?.deviceId || "");
      ready = true;
      auto.checked = data.enabled;
      volume.value = Math.round(data.volume * 100);
      $("break-level").textContent = volume.value + "%";
      auto.disabled = volume.disabled = $("break-shuffle").disabled = false;
      player.restore(data);
      render();
    })
    .catch((e) => {
      message(e.message);
      $("break-settings-status").textContent = e.message;
    });
}
