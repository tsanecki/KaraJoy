const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const LibraryView = require("../src/library-view.js");
const Queue = require("../src/queue.js");

test("library keeps queue actions separate from playlist additions and removals", async () => {
  const elements = new Map(),
    created = [];
  class Item {
    constructor() {
      this.children = [];
      this.value = "";
      this.classList = { add() {} };
      this.attributes = new Map();
      created.push(this);
    }
    append(...items) {
      this.children.push(...items);
    }
    replaceChildren() {
      this.children = [];
    }
    setAttribute(name, value) { this.attributes.set(name, value); }
    focus() { document.activeElement = this; }
    contains(item) {
      return this === item || this.children.some((child) => child.contains(item));
    }
    showModal() { this.open = true; }
    close() { this.open = false; }
    querySelectorAll() {
      return [];
    }
    closest(selector) {
      return selector.split(",").includes("." + this.className) ? this : null;
    }
    addEventListener(name, fn) {
      this[name] = fn;
    }
    querySelector(selector) { return selector === "input" ? new Item() : null; }
    click(detail = 0) {
      if (!this.disabled) return this.onclick({ detail });
    }
  }
  function $(id) {
    if (!elements.has(id)) elements.set(id, new Item());
    return elements.get(id);
  }
  const formatBoxes = [
    { value: "KJ", checked: true },
    { value: "KFN", checked: true },
  ];
  const formatFilter = $("library-filter");
  formatFilter.querySelectorAll = () => formatBoxes;
  const filterClasses = new Set();
  formatFilter.classList.toggle = (name, active) =>
    active ? filterClasses.add(name) : filterClasses.delete(name);
  const document = {
    documentElement: { lang: "pl" },
    getElementById: (id) => id === "singer-nickname-settings" ? {} : $(id),
    createElement: () => new Item(),
    querySelectorAll: (sel) =>
      created.filter((e) => sel.split(",").includes("." + e.className)),
  };
  const noop = () => {},
    listeners = {},
    song = {
      artist: "Art",
      title: "Song",
      path: "/demo.kj",
      size: 1536,
      id: "s",
      format: "KJ",
    };
  let locked = false,
    played = 0;
  const queue = Queue.create({
    load: noop,
    pause: noop,
    play: () => played++,
    prefs: () => ({ mode: "manual" }),
  });
  const playlists = [];
  let removeError = false;
  const window = {
    dispatchEvent: (e) => listeners[e.type]?.(e),
    addEventListener: (event, handler) => (listeners[event] = handler),
    kara: {
      onLibraryUpdated: noop,
      onLibraryProgress: noop,
      scanLibrary: async () => ({ songs: [song] }),
      settings: async () => ({
        directories: ["/"],
        library: { doubleClick: "play" },
      }),
      addToPlaylist: async (name, id) => ({
        added: LibraryView.addToPlaylist(playlists, name, id),
        playlists,
      }),
      removeFromPlaylist: async (name, id) => {
        if (removeError) throw Error("Save failed");
        LibraryView.removeFromPlaylist(playlists, name, id);
        return playlists;
      },
    },
  };
  vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, "../src/operator-ui.js"), "utf8"),
    {
      $,
      window,
      document,
      Event: class { constructor(type) { this.type = type; } },
      CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
      audience: false,
      LibraryView,
      LyricGuides: { normalize: () => ({}) },
      LyricPreferences: { normalize: () => ({}) },
      applyLyrics: noop,
      applyQueuePrefs: noop,
      applyAudioSettings: noop,
      setQueueLibraryReady: noop,
      queueTransport: {
        active: () => queue.phase() !== "idle",
        sessionBusy: () => locked,
      },
      addToQueue: (s) => queue.add(s),
    },
  );
  await new Promise((resolve) => setImmediate(resolve));
  const row = created.find((x) => x.className === "song-row");
  assert.equal(row.title, "Dwuklik lub Enter dodaje do kolejki\nRozmiar pliku: 1,5 KiB\nŚcieżka do pliku: /demo.kj");
  assert.deepEqual(
    row.children.map((e) => e.className),
    ["song-title", "format-tag", "song-playlist-add", "song-add"],
  );
  const [title, , playlistAdd, add] = row.children;
  title.click(1);
  row.dblclick({ target: playlistAdd });
  assert.equal(queue.snapshot().pending.length, 0);
  row.dblclick({ target: title });
  assert.equal(queue.snapshot().pending.length, 1);
  await queue.next();
  listeners["kara-busy"]();
  assert.equal(queue.phase(), "waiting");
  title.click(0);
  assert.equal(queue.snapshot().pending.length, 1);
  await queue.start();
  listeners["kara-busy"]();
  const current = queue.snapshot().current;
  add.click(1);
  row.dblclick({ target: add });
  row.dblclick({ target: title });
  assert.equal(queue.snapshot().pending.length, 3);
  assert.deepEqual(queue.snapshot().current, current);
  assert.equal(queue.phase(), "playing");
  assert.equal(played, 1);
  locked = true;
  listeners["kara-busy"]();
  title.click();
  add.click();
  row.dblclick({ target: title });
  assert.equal(queue.snapshot().pending.length, 3);

  const dialog = $("library-playlist-dialog");
  const submitPlaylist = async (name) => {
    $("library-playlist-name").value = name;
    await $("library-playlist-form").onsubmit({ preventDefault() {} });
  };
  playlistAdd.click();
  assert.equal(dialog.open, true);
  assert.equal($("library-playlist-song").textContent, "Art – Song");
  await submitPlaylist("Jazz w Łodzi");
  assert.equal(dialog.open, false);
  playlistAdd.click();
  assert.deepEqual($("library-playlist-names").children.map((option) => option.value), ["Jazz w Łodzi"]);
  await submitPlaylist(" jazz w łodzi ");
  assert.match($("library-playlist-status").textContent, /już/);
  assert.equal(queue.snapshot().pending.length, 3);

  $("library-group-playlists").click();
  assert.equal($("library-group-playlists").attributes.get("aria-pressed"), "true");
  $("library-search").value = "jazz w lodzi";
  $("library-search").oninput();
  const groups = $("library-list").children;
  assert.equal(groups.length, 1);
  assert.equal(groups[0].children.length, 2);
  assert.equal(groups[0].children[0].textContent, "Jazz w Łodzi");
  assert.equal(groups[0].children[1].children[0].textContent, "Art – Song");

  playlistAdd.click();
  await submitPlaylist("Finał");
  $("library-search").value = "";
  $("library-search").oninput();
  locked = false;
  listeners["kara-busy"]();
  const jazzRow = $("library-list").children[1].children[1];
  const [jazzTitle, , , jazzRemove] = jazzRow.children;
  assert.equal(jazzRemove.className, "song-playlist-remove");
  jazzRow.dblclick({ target: jazzRemove });
  assert.equal(queue.snapshot().pending.length, 3);
  jazzRow.click({ target: jazzTitle });
  assert.equal(document.activeElement, jazzTitle);
  let prevented = false;
  const deleteKey = { key: "Delete", preventDefault() { prevented = true; } };
  await jazzTitle.onkeydown({ ...deleteKey, repeat: true });
  assert.equal(prevented, false);
  assert.equal(playlists[0].songIds.length, 1);
  await jazzTitle.onkeydown(deleteKey);
  assert.equal(prevented, true);
  assert.equal(document.activeElement, $("library-group-playlists"));
  assert.deepEqual(playlists.map(({ songIds }) => songIds), [[], [song.id]]);
  assert.equal($("library-list").children.length, 1);
  const finalGroup = $("library-list").children[0];
  assert.equal(finalGroup.children[0].textContent, "Finał");

  const finalRemove = finalGroup.children[1].children[3];
  removeError = true;
  await finalRemove.click();
  assert.match($("library-playlist-status").textContent, /Nie udało się usunąć/);
  assert.deepEqual(playlists[1].songIds, [song.id]);
  removeError = false;
  await finalRemove.click();
  assert.match($("library-playlist-status").textContent, /Usunięto/);
  assert.deepEqual(playlists.map(({ songIds }) => songIds), [[], []]);

  $("library-group-playlists").click();
  assert.equal($("library-group-playlists").attributes.get("aria-pressed"), "false");
  const regularRow = $("library-list").children[0].children[1];
  assert.equal(regularRow.children[0].onkeydown, undefined);
  assert.equal(regularRow.children.some((child) => child.className === "song-playlist-remove"), false);
  $("library-search").value = "jazz w łodzi";
  $("library-search").oninput();
  assert.equal($("library-list").children[0].textContent, "Brak pasujących utworów.");

  $("library-search").value = "";
  $("library-search").oninput();
  $("library-filter-clear-all").click();
  assert.ok(formatBoxes.every((box) => !box.checked));
  assert.ok(filterClasses.has("active"));
  assert.equal($("library-list").children[0].textContent, "Nie znaleziono utworów.");
  $("library-filter-select-all").click();
  assert.ok(formatBoxes.every((box) => box.checked));
  assert.equal(filterClasses.has("active"), false);
  assert.equal($("library-list").children[0].children[1].children[0].textContent, "Song");
});
