// Operator-side singer library. Profiles are kept in the same local settings file as the app preferences.
(function () {
  const $ = (id) => document.getElementById(id);
  const page = document.createElement("main");
  page.id = "singers-page";
  page.hidden = true;
  page.innerHTML =
    '<div class="settings-heading"><div><h1>Śpiewający</h1><p>Profile, avatary i ranking zaśpiewanych piosenek.</p></div><button id="singers-back">← Ekran DJ-a</button></div><section class="settings-card singers-card"><div class="singers-toolbar"><button id="singer-add">＋ Dodaj śpiewającego</button><label>Sortuj <select id="singer-sort"><option value="rank">Ranking</option><option value="name">Imię</option></select></label></div><form id="singer-form" hidden><input id="singer-id" type="hidden"><label>Imię<input id="singer-name" maxlength="100" required></label><div class="singer-avatar-edit"><img id="singer-avatar-preview" alt="" hidden><button type="button" id="singer-avatar">Wybierz avatar…</button><button type="button" id="singer-avatar-clear">Usuń avatar</button></div><div><button type="submit">Zapisz</button><button type="button" id="singer-cancel">Anuluj</button></div></form><p id="singer-status" role="status"></p><div id="singer-list"></div></section>';
  document.body.insertBefore(page, $("settings-page"));
  const open = $("singers-open") || document.createElement("button");
  open.id = "singers-open";
  open.className = "header-icon";
  open.type = "button";
  open.title = "Biblioteka śpiewających";
  open.setAttribute("aria-label", "Biblioteka śpiewających");
  open.setAttribute("aria-pressed", "false");
  if (!open.firstChild)
    open.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.3"/><path d="M3 19c.6-3 2.5-4.5 6-4.5s5.4 1.5 6 4.5M14 15.2c3-.5 5.2.8 6 3.8"/></svg>';
  $("settings-open").before(open);
  let singers = [],
    avatar = "";
  const status = $("singer-status");
  Object.defineProperty(globalThis, "singerProfiles", {
    configurable: true,
    get: () => singers,
  });
  function ranked() {
    return singers
      .slice()
      .sort(
        (a, b) =>
          b.songs - a.songs ||
          a.name.localeCompare(b.name, "pl", { sensitivity: "base" }),
      );
  }
  function show(which) {
    $("dj-page").hidden = which !== "dj";
    $("settings-page").hidden = which !== "settings";
    page.hidden = which !== "singers";
    open.setAttribute("aria-pressed", String(which === "singers"));
    $("settings-open").setAttribute(
      "aria-pressed",
      String(which === "settings"),
    );
    if (which === "singers") render();
  }
  function avatarUrl(s) {
    return (
      s.avatar ||
      'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"%3E%3Crect width="64" height="64" rx="32" fill="%23344963"/%3E%3Ccircle cx="32" cy="25" r="12" fill="%23aab8cf"/%3E%3Cpath d="M12 58c2-14 11-21 20-21s18 7 20 21" fill="%23aab8cf"/%3E%3C/svg%3E'
    );
  }
  function render() {
    const root = $("singer-list");
    root.replaceChildren();
    let items =
      $("singer-sort").value === "name"
        ? singers
            .slice()
            .sort((a, b) =>
              a.name.localeCompare(b.name, "pl", { sensitivity: "base" }),
            )
        : ranked();
    const ranks = new Map(ranked().map((x, i) => [x.id, i + 1]));
    if (!items.length) {
      root.innerHTML =
        "<p>Brak profili. W kolejce nadal można wpisać samo imię.</p>";
      return;
    }
    items.forEach((s, i) => {
      const row = document.createElement("div");
      row.className = "singer-row";
      const img = document.createElement("img");
      img.src = avatarUrl(s);
      img.alt = "";
      const rank = document.createElement("strong");
      rank.className = "singer-rank";
      const position = ranks.get(s.id) || i + 1;
      rank.textContent =
        position <= 3
          ? ["🥇", "🥈", "🥉"][position - 1] + " " + position + "."
          : position + ".";
      const info = document.createElement("div");
      info.className = "singer-info";
      const name = document.createElement("b");
      name.textContent = s.name;
      const count = document.createElement("small");
      count.textContent = `${s.songs} zaśpiewanych piosenek`;
      info.append(name, count);
      const edit = document.createElement("button");
      edit.textContent = "Edytuj";
      edit.onclick = () => editSinger(s);
      row.append(img, rank, info, edit);
      root.append(row);
    });
  }
  function editSinger(s) {
    $("singer-form").hidden = false;
    $("singer-id").value = s.id;
    $("singer-name").value = s.name;
    avatar = s.avatar || "";
    $("singer-avatar-preview").src = avatar || "";
    $("singer-avatar-preview").hidden = !avatar;
  }
  function newSinger() {
    editSinger({ id: "", name: "", avatar: "", songs: 0 });
  }
  $("singer-add").onclick = newSinger;
  $("singer-cancel").onclick = () => {
    $("singer-form").hidden = true;
  };
  $("singer-sort").onchange = render;
  $("singers-back").onclick = () => show("dj");
  open.onclick = () => show("singers");
  $("settings-open").addEventListener("click", () => show("settings"));
  $("settings-back").addEventListener("click", () => show("dj"));
  $("singer-avatar").onclick = async () => {
    try {
      avatar = (await window.kara.chooseSingerAvatar()) || avatar;
      $("singer-avatar-preview").src = avatar;
      $("singer-avatar-preview").hidden = !avatar;
    } catch (e) {
      status.textContent = e.message;
    }
  };
  $("singer-avatar-clear").onclick = () => {
    avatar = "";
    $("singer-avatar-preview").hidden = true;
  };
  $("singer-form").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("singer-name").value.trim();
    if (!name) return;
    const id = $("singer-id").value || "singer-" + Date.now().toString(36);
    const old = singers.find((x) => x.id === id);
    const next = { id, name, avatar, songs: old?.songs || 0 };
    singers = [...singers.filter((x) => x.id !== id), next];
    try {
      await window.kara.saveSingers(singers);
      $("singer-form").hidden = true;
      status.textContent = "Zapisano.";
      render();
    } catch (err) {
      status.textContent = "Nie zapisano: " + err.message;
    }
  };
  window.kara
    .settings()
    .then((s) => {
      singers = s.singers || [];
      globalThis.singerProfiles = singers;
      render();
    })
    .catch((e) => (status.textContent = e.message));
  window.addEventListener("singers-loaded", (e) => {
    singers = e.detail || [];
    render();
  });
  window.addEventListener("singer-add-request", (e) => {
    show("singers");
    const name = (e.detail || "").trim(),
      existing = singers.find(
        (x) => x.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
      );
    editSinger(existing || { id: "", name, avatar: "", songs: 0 });
    if (existing)
      status.textContent =
        "Taki śpiewający już istnieje — edytujesz jego profil.";
  });
  $("singer-form").addEventListener(
    "submit",
    (e) => {
      const id = $("singer-id").value,
        name = $("singer-name").value.trim().toLocaleLowerCase();
      if (
        singers.some(
          (x) => x.id !== id && x.name.trim().toLocaleLowerCase() === name,
        )
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        status.textContent = "Śpiewający o tym imieniu już istnieje.";
      }
    },
    true,
  );
})();
