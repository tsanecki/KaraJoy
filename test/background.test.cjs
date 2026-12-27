const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const B = require("../src/background.js");
const MilkDrop = require("../src/milkdrop.js");
const settings = require("../src/settings.cjs");
const source = (name) =>
  fs.readFileSync(path.join(__dirname, "../src", name + ".js"), "utf8");
const env = vm.createContext(
  { MilkDrop, SongBackground: B, Uint8Array },
  { codeGeneration: { strings: false, wasm: false } },
);
vm.runInContext(
  source("butterchurn/presets") +
    "\n" +
    source("song-visuals") +
    "\nthis.collection=KaraPresets",
  env,
);
const names = Object.keys(env.collection);

test("Existing settings default to plasma and selections survive a restart", async (t) => {
  assert.equal(B.normalize(settings.normalize({}).background).mode, "plasma");
  assert.equal(B.normalize({ mode: "x" }).mode, "plasma");
  const dir = fs.mkdtempSync(path.join(__dirname, "bg-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "settings.json");
  const expected = { mode: "preset", preset: names[15] };
  await settings
    .createStore(file)
    .update((s) => ({ ...s, background: expected }));
  const next = settings.createStore(file);
  await next.load();
  assert.deepEqual(next.get().background, expected);
});
test("Author backgrounds are preserved for the entire timeline", () => {
  for (const type of ["image", "video", "visualization", "cdg", "solid"])
    assert.equal(B.eligible({ layers: [{ type, start: 15000 }] }), false);
  assert.ok(B.eligible({ layers: [{ type: "lyrics" }, { type: "sprite" }] }));
});
test("The song token selects a stable preset in both windows", () => {
  assert.equal(names.length, 100);
  const pick = (token) => B.choose({ mode: "random" }, token, names).preset;
  assert.equal(pick("same"), pick("same"));
  assert.ok(new Set(names.map(pick)).size > 10);
  assert.equal(B.choose({ mode: "none" }, "x", names).mode, "none");
  assert.equal(
    B.choose({ mode: "preset", preset: names[3] }, "x", names).preset,
    names[3],
  );
  assert.equal(
    B.choose({ mode: "preset", preset: "unknown" }, "x", names).mode,
    "plasma",
  );
  for (const name of names)
    assert.equal(typeof env.collection[name]().init_eqs, "function");
});
test("Audio packet rejects malformed data", () => {
  assert.equal(B.samples([1]), null);
  assert.equal(B.samples(Array(1024).fill(256)), null);
  assert.equal(B.samples(Array(1024).fill(128)).length, 1024);
});
test("Embedded presets use numeric equations only", () => {
  const parse = (text) =>
    env.butterPreset(
      MilkDrop.parsePreset("[preset00]\nfDecay=0.93\n" + text, {
        butterchurn: true,
      }),
    );
  const result = parse(
    "per_frame_1=rot=bass*2;\nper_pixel_1=zoom=x+1;\nshapecode_0_enabled=1\nshape_0_per_frame1=r=mid;",
  );
  assert.equal(result.frame_eqs({ bass: 3 }).rot, 6);
  assert.equal(result.pixel_eqs({ x: 1 }).zoom, 2);
  assert.equal(result.shapes[0].frame_eqs({ mid: 0.4 }).r, 0.4);
  assert.equal(parse("warp_1=unsupported"), null);
  assert.equal(parse("per_frame_1=alert(1)"), null);
});
test("WebGL failure is cached and falls back without interrupting the stage", () => {
  const errors = [];
  env.document = { createElement: () => ({ getContext: () => null }) };
  const v = env.createSongVisuals((e) => errors.push(e));
  for (let i = 0; i < 3; i++)
    assert.equal(v.frame("a", "1", env.collection[names[0]], i * 33), null);
  assert.equal(errors.length, 1);
});

test("Legacy settings retain their exact shape until the user chooses a background", async (t) => {
  const dir = fs.mkdtempSync(path.join(__dirname, "settings-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "settings.json");
  const expected = {
    version: 1,
    language: "auto",
    randomSingerNames: true,
    singerNicknames: require("../src/singer-nicknames.js").normalize(),
    directories: [dir],
    lyrics: { fill: "block", guide: "both", breakMin: 15 },
    queue: {
      mode: "auto",
      seconds: 20,
      tickerCurrent: false,
      tickerNext: 0,
      tickerFrequency: "often",
      tickerPosition: "bottom",
      pauseDisplay: "logo",
      autoStartFirst: false,
      backgroundConversion: true,
      conversionPriority: "medium",
    },
    library: { doubleClick: "queue", saveConverted: false, position: "left" },
    audio: { deviceId: "", hideTrackNames: true, delayMs: 0 },
  };
  await settings
    .createStore(file)
    .update((s) => ({
      ...s,
      lyrics: expected.lyrics,
      directories: [dir, dir],
    }));
  const next = settings.createStore(file);
  await next.load();
  assert.deepEqual(next.get(), expected);
});
test("Canvas reports four unsupported blocks independently of the GPU parser", () => {
  const text =
    "[preset00]\nwarp_1=shader\nper_pixel_1=zoom=x;\nshapecode_0_enabled=1\nper_frame_1=q1=unknown(time);";
  assert.equal(MilkDrop.parsePreset(text).warnings.length, 4);
  assert.equal(
    MilkDrop.parsePreset(text, { butterchurn: true }).warnings.length,
    2,
  );
});
const isolated = (name) => require("./source-function.cjs")(source("renderer"), name);
function stage() {
  let depth = 0,
    images = 0;
  const ctx = new Proxy(
    {
      save() {
        depth++;
      },
      restore() {
        depth--;
      },
      drawImage() {
        images++;
      },
    },
    { get: (target, key) => target[key] ?? (() => {}) },
  );
  const canvas = { width: 1280, height: 720, getContext: () => ctx };
  return {
    ctx,
    canvas,
    depth: () => depth,
    images: () => images,
    document: { createElement: () => ({ ...canvas }) },
    song: { scene: { layers: [] } },
    media: new Map(),
    Timeline: {
      state: () => ({
        x: 0,
        y: 0,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
      }),
    },
  };
}
for (const type of ["lyrics", "image", "sprite"])
  test("Isolated render without visualizer: " + type, () => {
    const s = stage();
    s.song.scene.layers.push({
      id: "layer",
      type,
      start: 20,
      end: 40,
      mediaEffects: type === "image" ? {} : null,
    });
    s.media.set("layer", { width: 10, height: 10 });
    Object.assign(s, {
      text: () => true,
      Sprite: { state: () => ({ visible: true, opacity: 1 }) },
      MediaEffects: { state: () => ({}) },
      drawMediaImages: () => s.ctx.drawImage(),
    });
    vm.runInNewContext(isolated("render"), s);
    assert.equal(s.render(30, true, 1), type === "lyrics");
    assert.equal(s.render(0, true, 1), false);
    assert.equal(s.depth(), 0);
    assert.equal(s.images(), type === "lyrics" ? 0 : 1);
  });
test("Isolated operator and audience loops keep the gap timing without a visualizer", () => {
  const calls = [];
  for (const audience of [false, true]) {
    const s = Object.assign(stage(), {
      audience,
      clock: 1000,
      clockReceivedAt: 100,
      remoteStageIdle: false,
      remotePlaying: true,
      remoteDuration: 5000,
      remoteRate: 1.2,
      mixer: { sync() {} },
      pitch: { time: () => 1 },
      AudioOutput: { visualTime: (t) => t },
      audioPreferences: { delayMs: 0 },
      audio: { duration: 5, readyState: 4, playbackRate: 1.2 },
      lastSent: 0,
      $: () => ({ hidden: true }),
      IdleBackground: { isIdle: () => false },
      idleBackground: { show() {} },
      lyricPreferences: { breakMin: 15 },
      breakTimeline: [],
      renderStage: () => true,
      requestAnimationFrame() {},
      InstrumentalBreaks: {
        state: (_, t, opts) => {
          calls.push([t, opts.durationMs, opts.rate, opts.visibleLyrics]);
        },
      },
      status: (m) => assert.fail(m),
      window: { kara: { clock() {} } },
      queueTransport: null,
      pausedByUser: false,
      fmt: String,
    });
    vm.runInNewContext(isolated("loop"), s);
    s.loop(100);
  }
  assert.deepEqual(calls, [
    [1000, 5000, 1.2, true],
    [1000, 5000, 1.2, true],
  ]);
});
test("Isolated MilkDrop canvas draws a filtered wave and handles rewind", () => {
  const s = Object.assign(stage(), { MilkDrop });
  vm.runInNewContext(
    source("milkdrop-render") + "\nthis.engine=MilkDropRender;",
    s,
  );
  const preset = MilkDrop.parsePreset(
    "[preset00]\nwavecode_0_enabled=1\nwave_0_per_point1=x=sample;",
  );
  const m = s.engine.create(new Map([["a", preset]]));
  const layer = {
    visualization: {
      events: [],
      presetAsset: "a",
      tint: "#123456",
      grayscale: 0.5,
      opacity: 1,
      zoom: 1,
      aspect: 1,
    },
  };
  for (const t of [900, 0])
    s.engine.draw(s.ctx, layer, t, 640, 360, m, MilkDrop.silence(), true);
  assert.equal(s.depth(), 0);
  assert.ok(s.images() >= 4);
});
