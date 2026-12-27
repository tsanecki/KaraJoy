const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

// Exercise real UI handlers in a minimal DOM, without Electron, DSP or network.
test("queue UI handles mixed formats, source substitution and optional autoplay", async () => {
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
  const track = new Element();
  track.append(new Element(), new Element());
  track.getAnimations = () => [];
  el("performance-ticker").firstElementChild = track;
  const retained = [],
    played = [];
  let publishConversions;
  let savedQueueSettings;
  let lastTicker;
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
  window.KaraI18n = { t: (key) => key };
  window.kara = {
    onClock() {},
    onSong() {},
    onImportProgress() {},
    onConversionStates(fn) { publishConversions = fn; },
    announcement() {},
    ticker(packet) { lastTicker = packet; },
    async saveQueue(prefs) { savedQueueSettings = prefs; },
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
      if (key === "deleted") return { missing: true };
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
    ResizeObserver: class { observe() {} },
    MutationObserver: class { observe() {} },
    Event,
    CustomEvent,
    performance,
    queueMicrotask,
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
    LyricPreferences: require("../src/lyric-preferences.js"),
    KaraQueue: require("../src/queue.js"),
    KaraMixer: require("../src/audio-mixer.js"),
    KaraPitch: require("../src/pitch.js"),
  });
  const run = (s) => vm.runInContext(s, context);
  for (const name of ["renderer", "ticker", "queue-ui"])
    run(
      fs.readFileSync(path.join(__dirname, "../src/" + name + ".js"), "utf8"),
    );
  const q = run("performanceQueue");
  run("pitch.prepare=async()=>true;applyQueuePrefs({mode:'manual'})");
  q.add(
    { id: "local", artist: "DJ", title: "Clip", format: "MP4" },
    { key: -2, rate: 115 },
  );
  assert.equal(el("performance-ticker").hidden, true);
  run("applyQueuePrefs({ mode: 'manual', tickerNext: 1 })");
  assert.equal(lastTicker.text, "Kolejne: Clip");
  assert.equal(track.children[0].textContent, lastTicker.text);
  run("applyQueuePrefs({ mode: 'manual' })");
  assert.equal(el("performance-ticker").hidden, true);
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

  window.kara.resolveQueueSong = async (id) => {
    await new Promise((resolve) => setImmediate(resolve));
    return id === "source"
      ? { id: "converted", artist: "DJ", title: "Converted", format: "KJ" }
      : null;
  };
  await run(`Promise.all([
    addToQueue({ id: "source", artist: "DJ", title: "Source", format: "KFN" }),
    addToQueue({ id: "other", artist: "DJ", title: "Other", format: "KJ" }),
    addToQueue({ id: "unmatched", artist: "DJ", title: "Unmatched", format: "KFN" }),
  ])`);
  assert.deepEqual(
    Array.from(q.saved().entries, ({ songId, format }) => [songId, format]),
    [["converted", "KJ"], ["other", "KJ"], ["unmatched", "KFN"]],
  );
  run("setQueueLibraryReady(true); applyQueuePrefs({ mode: 'manual' });");
  const autoplay = el("queue-auto-start-first");
  assert.equal(autoplay.checked, false);
  autoplay.checked = true;
  await autoplay.onchange();
  assert.equal(savedQueueSettings.autoStartFirst, true);
  assert.equal(q.phase(), "idle");
  const restored = q.saved();
  q.clearPending();
  q.restore(restored);
  assert.equal(q.phase(), "idle");
  q.clearPending();

  window.kara.retainConversions = async (entries) =>
    publishConversions(entries.map(({ songId }) => ({ songId, state: "converting" })));
  await run('addToQueue({ id: "prefetch", artist: "DJ", title: "Video", format: "KFN" })');
  assert.equal(q.phase(), "idle");
  assert.equal(el("queue-start").disabled, true);
  publishConversions([{ songId: "prefetch", state: "ready" }]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(q.phase(), "playing", q.snapshot().error);
  assert.deepEqual(played, ["local", id, "prefetch"]);

  await q.next();
  window.kara.retainConversions = undefined;
  for (const id of ["deleted", "deleted", "preview", "available"])
    q.add({ id, title: id, format: "KJ" });
  await q.next();
  assert.equal(q.phase(), "waiting");
  assert.deepEqual(q.saved().entries.map((entry) => entry.songId), ["preview", "available"]);
  assert.deepEqual(played.slice(-2), ["deleted", "preview"]);

  let missingOnStart = true;
  window.kara.queueSourceMissing = async (base) => {
    assert.equal(base, manifest().base);
    const missing = missingOnStart;
    missingOnStart = false;
    return missing;
  };
  await q.start();
  assert.equal(q.phase(), "playing");
  assert.deepEqual(q.saved().entries.map((entry) => entry.songId), ["available"]);

  q.add({ id: "deleted", title: "Deleted", format: "KJ" });
  await q.next();
  assert.equal(q.phase(), "idle");
  assert.deepEqual(q.saved().entries, []);

  // Moving another song ahead of an armed autoplay restores manual start
  // immediately, even before the next conversion status update.
  window.kara.retainConversions = async (entries) =>
    publishConversions(entries.map(({ songId }) => ({
      songId, state: songId === "original" ? "converting" : "queued",
    })));
  await run('addToQueue({ id: "original", title: "Original", format: "KFN" })');
  await run('addToQueue({ id: "promoted", title: "Promoted", format: "KFN" })');
  assert.equal(el("queue-start").disabled, true);
  window.kara.retainConversions = async () => {};
  q.move(q.snapshot().pending[1].id, -1);
  assert.equal(el("queue-start").disabled, false);
  el("queue-start").onclick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(played.at(-1), "promoted");
  assert.equal(q.phase(), "waiting", q.snapshot().error);
});
