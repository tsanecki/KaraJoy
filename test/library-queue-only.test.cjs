const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const LibraryView = require("../src/library-view.js");
const Queue = require("../src/queue.js");

test("library queues while idle, waiting and playing even with a legacy Play preference", async () => {
  const elements = new Map(),
    created = [];
  class Item {
    constructor() {
      this.children = [];
      this.value = "";
      this.classList = { add() {} };
      created.push(this);
    }
    append(...items) {
      this.children.push(...items);
    }
    replaceChildren() {
      this.children = [];
    }
    setAttribute() {}
    querySelectorAll() {
      return [];
    }
    closest(selector) {
      return selector === "." + this.className ? this : null;
    }
    addEventListener(name, fn) {
      this[name] = fn;
    }
    querySelector(selector) { return selector === "input" ? new Item() : null; }
    click(detail = 0) {
      if (!this.disabled) this.onclick({ detail });
    }
  }
  function $(id) {
    if (!elements.has(id)) elements.set(id, new Item());
    return elements.get(id);
  }
  const document = {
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
  assert.deepEqual(
    row.children.map((e) => e.className),
    ["song-title", "format-tag", "song-add"],
  );
  const [title, , add] = row.children;
  title.click(1);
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
});
