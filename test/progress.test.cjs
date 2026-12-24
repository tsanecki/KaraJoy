const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { Worker } = require("node:worker_threads"),
  { spawnSync } = require("node:child_process"),
  { setTimeout: delay } = require("node:timers/promises");
const { EventEmitter } = require("node:events");
const vm = require("node:vm");
const { convertBackground } = require("../src/background-import.cjs"),
  { create: createConversions } = require("../src/conversion-manager.cjs");
const { progressParser } = require("../src/video.cjs"),
  { describe } = require("../src/progress.js"),
  K = require("../src/kj.cjs"),
  Z = require("../src/zip.cjs");
const workerPath = path.join(__dirname, "../src/import-worker.cjs");
function convert(data) {
  return new Promise((resolve, reject) => {
    const w = new Worker(workerPath, { workerData: data }),
      events = [];
    let terminal = false;
    w.on("message", (m) => {
      if (terminal) return;
      if (m.progress) {
        events.push(m.progress);
        return;
      }
      terminal = true;
      resolve({ events, out: m.out && Buffer.from(m.out), error: m.error });
    });
    w.on("error", reject);
    w.on("exit", (code) => {
      if (!terminal) reject(Error("worker exited " + code));
    });
  });
}
function ordered(events) {
  const values = events.map((e) => e.percent).filter((x) => x !== null);
  assert.ok(
    values.every((v, i) => v >= 0 && v < 100 && (!i || v >= values[i - 1])),
  );
  assert.equal(events.at(-1).stage, "verify");
}
const fixture = () =>
  fs.readFileSync(path.join(__dirname, "../examples/demo.kfn"));
test("FFmpeg records survive split chunks, CRLF, legacy microseconds and backwards timestamps", () => {
  const p = [],
    parse = progressParser(10, (...v) => p.push(v));
  parse("out_time_us=20");
  parse(
    "00000\r\nprogress=continue\r\nout_time_ms=5000000\nprogress=continue\n",
  );
  parse(
    "out_time_us=1000000\nprogress=continue\nout_time_us=12000000\nprogress=end\n",
  );
  assert.deepEqual(p, [
    [0.2, 2, 10],
    [0.5, 5, 10],
    [0.5, 5, 10],
    [0.99, 12, 10],
  ]);
});
test("unknown movie duration is indeterminate, not invented", () => {
  let value;
  progressParser(
    null,
    (...v) => (value = v),
  )("out_time_us=2000000\nprogress=continue\n");
  assert.deepEqual(value, [null, 2, null]);
  const d = describe({
    stage: "video",
    percent: null,
    index: 1,
    total: 1,
    name: "movie.avi",
    seconds: 2,
    duration: null,
  });
  assert.equal(d.value, null);
  assert.equal(d.percent, "");
  assert.match(d.detail, /nieznana/);
});
test("video conversion times out only if FFmpeg stops making progress", async () => {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  let now = 0;
  let killed = false;
  child.kill = () => {
    killed = true;
    child.emit("close", null);
  };
  const timers = new Set();
  const module = { exports: {} };
  const videoPath = require.resolve("../src/video.cjs");
  const loadVideoDependency = require("node:module").createRequire(videoPath);
  vm.runInNewContext(fs.readFileSync(videoPath, "utf8"), {
    module, process, Buffer,
    require: (id) => id === "node:child_process" ? {
      spawn: () => child,
      spawnSync: () => ({
        status: 0,
        stdout: Buffer.from('{"streams":[{"duration":"30"}]}'),
      }),
    } : loadVideoDependency(id),
    setTimeout(callback, interval) {
      const handle = { callback, refresh() { this.deadline = now + interval; } };
      handle.refresh();
      timers.add(handle);
      return handle;
    },
    clearTimeout: (handle) => timers.delete(handle),
  });
  const result = assert.rejects(
    module.exports.transcodeVideoAsync(Buffer.from("video")),
    /no video progress for 15 minutes/,
  );
  const advance = (minutes) => {
    now += minutes * 60 * 1000;
    for (const timer of timers)
      if (timer.deadline <= now) timer.callback();
  };
  const progress = (seconds) => child.stdout.emit(
    "data", Buffer.from(`out_time_us=${seconds * 1e6}\nprogress=continue\n`),
  );
  for (let second = 1; second <= 7; second++) {
    advance(10);
    progress(second);
    assert.equal(killed, false);
  }
  advance(10);
  progress(7);
  assert.equal(killed, false);
  advance(5);
  assert.equal(killed, true);
  await result;
});
test("progress presentation distinguishes approximate total, success and error", () => {
  assert.equal(
    describe({
      stage: "video",
      percent: 45.9,
      index: 1,
      total: 2,
      name: "a.avi",
      seconds: 5,
      duration: 10,
    }).percent,
    "~ 45,9%",
  );
  assert.equal(describe({ stage: "pack", percent: 100 }).value, 99);
  assert.equal(describe({ stage: "done", percent: 100 }).percent, "100,0%");
  assert.equal(describe({ stage: "error", percent: null }).value, null);
  assert.match(
    describe({ stage: "done", percent: 100, warnings: 1 }).detail,
    /uwagi/,
  );
});
test("KFN worker delivers multiple progress messages before result", async () => {
  const r = await convert({ kind: "kfn", b: fixture(), name: "demo.kfn" });
  assert.ifError(r.error);
  ordered(r.events);
  assert.ok(r.events.some((e) => e.stage === "lyrics"));
  assert.ok(r.events.some((e) => e.stage === "pack"));
  assert.ok(K.decode(r.out).scene.layers.length);
});
test("CDG worker reports progress and preserves original graphics", async () => {
  const graphics = Buffer.alloc(24);
  const r = await convert({
    kind: "cdg",
    b: graphics,
    audio: Buffer.from("abc"),
    name: "test.cdg",
    audioName: "test.mp3",
  });
  assert.ifError(r.error);
  ordered(r.events);
  assert.ok(r.events.some((e) => e.stage === "cdg"));
  const k = K.decode(r.out);
  assert.deepEqual(
    k.files.get(
      k.manifest.assets.find((a) => a.mime === "application/x-cdg").path,
    ),
    graphics,
  );
});
test("failed worker returns error without false completion", async () => {
  const r = await convert({
    kind: "kfn",
    b: Buffer.from("invalid"),
    name: "bad.kfn",
  });
  assert.ok(r.error);
  assert.equal(r.out, undefined);
  assert.ok(r.events.every((e) => e.percent !== 100));
});
const ffmpeg = process.env.KARAJOY_FFMPEG || "ffmpeg";
test("KFN keeps compatible H.264 video in MP4 without its embedded audio", {
  skip: !spawnSync(ffmpeg, ["-hide_banner", "-encoders"]).stdout?.includes("libx264") ||
    spawnSync("ffprobe", ["-version"]).status !== 0,
}, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kj-h264-"));
  try {
    const source = path.join(dir, "source.avi");
    const encode = spawnSync(ffmpeg, [
      "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=64x48:r=12:d=1",
      "-f", "lavfi", "-i", "sine=duration=1", "-c:v", "libx264",
      "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le", source,
    ]);
    assert.equal(encode.status, 0, encode.stderr?.toString());
    const packed = Z.pack(new Map([
      ["Song.ini", Buffer.from(
        "[Eff1]\nVideoFile=source.avi\n[Eff2]\nVideoFile=source.avi\nZoomScale=80\n[Eff3]\nText0=Test\nSync0=100",
      )],
      ["song.mp3", Buffer.from("abc")],
      ["source.avi", fs.readFileSync(source)],
    ]));
    const result = await convert({ kind: "kfn", b: packed, name: "video.kfn" });
    assert.ifError(result.error);
    const k = K.decode(result.out);
    const layers = k.scene.layers.filter((l) => l.type === "video");
    assert.equal(layers.length, 2);
    assert.equal(layers[0].asset, layers[1].asset);
    assert.equal(layers[1].scaleX, 0.8);
    const assets = k.manifest.assets.filter((a) => a.mime.startsWith("video/"));
    assert.equal(assets.length, 1);
    const [asset] = assets;
    assert.equal(asset.mime, "video/mp4");
    assert.equal(asset.id, layers[0].asset);
    assert.ok(![...k.files.keys()].some((name) => name.endsWith(".avi")));
    assert.ok(result.events.filter((e) => e.stage === "video").every((e) => e.total === 1));
    const output = path.join(dir, "output.mp4");
    fs.writeFileSync(output, k.files.get(asset.path));
    const streams = spawnSync("ffprobe", [
      "-v", "error", "-show_entries", "stream=codec_name,codec_type", "-of", "json", output,
    ]);
    assert.equal(streams.status, 0, streams.stderr?.toString());
    assert.deepEqual(JSON.parse(streams.stdout).streams, [
      { codec_name: "h264", codec_type: "video" },
    ]);
    assert.equal(k.manifest.audio.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test(
  "background prefetch transcodes all video layers before playback reuses the result",
  {
    skip:
      spawnSync(ffmpeg, ["-version"]).status !== 0 ||
      spawnSync("ffprobe", ["-version"]).status !== 0,
  },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kj-progress-"));
    const events = [];
    let runs = 0, states;
    const conversions = createConversions(
      path.join(dir, "cache"),
      (spec, report, { background }) => {
        assert.equal(background, true);
        runs++;
        return convertBackground(spec, (event) => {
          events.push(event);
          report(event);
        }, "high");
      },
      (value) => { states = value; },
    );
    try {
      const file = path.join(dir, "sample.avi");
      const p = spawnSync(ffmpeg, [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=s=320x240:r=24:d=3",
        "-c:v",
        "mpeg4",
        "-vtag",
        "xvid",
        file,
      ]);
      assert.equal(p.status, 0, p.stderr?.toString());
      const v = fs.readFileSync(file),
        ini = Buffer.from(
          "[Eff1]\nVideoFile=a.avi\n[Eff2]\nVideoFile=b.avi\n[Eff3]\nText0=Test\nSync0=100",
        );
      const b = Z.pack(
        new Map([
          ["Song.ini", ini],
          ["sample.mp3", Buffer.from("abc")],
          ["a.avi", v],
          ["b.avi", v],
        ]),
      );
      const source = path.join(dir, "video.kfn");
      const spec = { kind: "kfn", p: source, key: "video", songId: "video" };
      fs.writeFileSync(source, b);
      conversions.retain([spec]);
      for (let i = 0; i < 1000 && states[0].state === "converting"; i++)
        await delay(10);
      assert.equal(states[0].state, "ready", states[0].error);
      ordered(events);
      for (const index of [1, 2]) {
        const e = events.filter(
          (e) => e.stage === "video" && e.index === index,
        );
        assert.ok(e.some((x) => x.percent === null));
        assert.ok(
          e.some((x) => x.seconds > 0 && x.duration > 0 && x.percent !== null),
        );
        assert.ok(
          e.some((x) => x.seconds > 0 && x.percent < 20 + (60 * index) / 2),
        );
        assert.equal(e.at(-1).percent, 20 + (60 * index) / 2);
        assert.ok(e.every((x) => x.total === 2));
      }
      const playback = await conversions.get(spec, () => {
        assert.fail("Playback started conversion despite the ready result");
      }, { background: true });
      const k = K.decode(playback);
      const videoLayers = k.scene.layers.filter((l) => l.type === "video");
      assert.equal(videoLayers.length, 2);
      for (const layer of videoLayers)
        assert.equal(k.manifest.assets.find((a) => a.id === layer.asset).mime, "video/webm");
      assert.equal(runs, 1);
    } finally {
      await conversions.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
test("bad video is skipped with explicit progress and original retained", async () => {
  const b = Z.pack(
    new Map([
      [
        "Song.ini",
        Buffer.from("[Eff1]\nVideoFile=bad.avi\n[Eff2]\nText0=Test\nSync0=100"),
      ],
      ["test.mp3", Buffer.from("abc")],
      ["bad.avi", Buffer.from("not video")],
    ]),
  );
  const r = await convert({ kind: "kfn", b, name: "bad-video.kfn" });
  assert.ifError(r.error);
  ordered(r.events);
  assert.ok(r.events.some((e) => e.stage === "videoSkipped"));
  const k = K.decode(r.out);
  assert.ok(k.manifest.assets.some((a) => a.name === "bad.avi"));
  assert.ok(!k.scene.layers.some((l) => l.type === "video"));
  assert.equal(k.manifest.extensions.source.videoConversionIncomplete, true);
});
