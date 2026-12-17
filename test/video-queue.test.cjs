const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

// Exercise real UI handlers in a minimal DOM, without Electron, DSP or network.
test("paste, drag, persistence, mixed MP4 and YouTube controls and cleanup", async () => {
  class Element extends EventTarget {
    constructor() {
      super();
      this.children = [];
      this.dataset = {};
      this.classList = { add() {}, remove() {}, toggle() {} };
    }
    getContext() {
      return {};
    }
    closest() {
      return this;
    }
    querySelector() {
      return this;
    }
    querySelectorAll() {
      return [];
    }
    setAttribute() {}
    append(...items) {
      this.children.push(...items);
    }
    replaceChildren() {
      this.children = [];
    }
    showModal() {
      this.open = true;
    }
    close() {
      this.open = false;
      this.onclose?.();
    }
    reset() {}
    pause() {
      this.paused = true;
    }
    async play() {
      this.paused = false;
    }
    load() {}
    removeAttribute() {}
  }
  const elements = new Map();
  function el(id) {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  }
  const retained = [],
    played = [];
  const id = "yt:aB2_45-7890";
  const manifest = (youtube = null) => ({
    base: "kjmedia://song/test/",
    manifest: {
      title: "test",
      artist: "DJ",
      audio: [{ asset: "v" }],
      extensions: { source: { format: "VIDEO", youtube } },
    },
    scene: {
      width: 1280,
      height: 720,
      layers: [{ type: "video", id: "v", asset: "v" }],
    },
  });
  const window = new EventTarget();
  window.kara = {
    onClock() {},
    onSong() {},
    onImportProgress() {},
    announcement() {},
    async youtubeResolve(url) {
      assert.equal(url, "https://youtu.be/" + id.slice(3));
      return { id, title: "Song", artist: "YouTube", format: "YOUTUBE" };
    },
    async youtubeRetain(a, b) {
      retained.push([a, b]);
    },
    async youtubePlay(key) {
      played.push(key);
      return manifest(key);
    },
    async playLibrary(key) {
      played.push(key);
      return manifest();
    },
  };
  const context = vm.createContext({
    window,
    document: {
      body: el("body"),
      getElementById: el,
      querySelector: el,
      createElement: () => new Element(),
      addEventListener() {},
    },
    location: { search: "" },
    URLSearchParams,
    HTMLVideoElement: Element,
    Event,
    CustomEvent,
    performance,
    setInterval() {},
    requestAnimationFrame() {},
    IdleBackground: { create() {} },
    MilkDrop: { silence() {} },
    InstrumentalBreaks: { compile() {} },
    ImportProgress: {
      timingSummary() {
        return "";
      },
    },
    AudioOutput: require("../src/audio-output.js"),
    LyricGuides: require("../src/lyric-guides.js"),
    KaraQueue: require("../src/queue.js"),
    KaraMixer: require("../src/audio-mixer.js"),
    KaraPitch: require("../src/pitch.js"),
  });
  const run = (s) => vm.runInContext(s, context);
  for (const name of ["renderer", "queue-ui"])
    run(
      fs.readFileSync(path.join(__dirname, "../src/" + name + ".js"), "utf8"),
    );
  const q = run("performanceQueue");
  run("pitch.prepare=async()=>true;queuePrefs={mode:'manual'}");
  q.add(
    { id: "local", artist: "DJ", title: "Clip", format: "MP4" },
    { key: -2, rate: 115 },
  );
  el("yt-open").onclick();
  el("yt-url").value = "https://youtu.be/" + id.slice(3);
  el("yt-singer").value = "Anna";
  await el("yt-form").onsubmit({ preventDefault() {} });
  assert.equal(
    q.saved().entries[1]?.singer,
    "Anna",
    el("yt-message").textContent,
  );
  const drop = new Event("drop");
  drop.dataTransfer = {
    types: ["text/uri-list"],
    getData: () => el("yt-url").value,
  };
  el("queue-panel").dispatchEvent(drop);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(q.saved().entries.length, 3);
  q.remove(q.snapshot().pending.at(-1).id);
  q.edit(q.snapshot().pending[1].id, { key: 3, rate: 90 });
  await q.next();
  await q.start();
  assert.equal(q.phase(), "playing", q.snapshot().error);
  assert.equal(run("pitch.key"), -2);
  assert.equal(el("audio").playbackRate, 1.15);
  assert.equal(el("pitch-up").disabled, false);
  assert.equal(el("rate").disabled, false);
  el("pitch-up").onclick();
  assert.equal(run("pitch.key"), -1);
  await q.next();
  await q.start();
  assert.equal(q.phase(), "playing", q.snapshot().error);
  assert.deepEqual(played, ["local", id]);
  assert.equal(run("pitch.key"), 3);
  assert.equal(el("audio").playbackRate, 0.9);
  await q.next();
  assert.deepEqual(retained.at(-1), [null, null]);
  assert.equal(run("song"), null);
});
