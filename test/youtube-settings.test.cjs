const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const T = require("../src/youtube-tools.cjs");
const Y = require("../src/youtube.cjs");
const Settings = require("../src/settings.cjs");
const build = require("../scripts/prepare-youtube.cjs");
const { execFileSync } = require("node:child_process");
async function temp(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "KaraJoy tools "));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}
test("Windows resources, explicit path and PATH priority", () => {
  const context = {
    platform: "win32",
    resources: "C:\\Program Files\\KaraJoy\\resources",
    env: { Path: "D:\\tools" },
  };
  for (const name of ["yt-dlp", "deno", "ffmpeg", "ffprobe"]) {
    const dir = name.startsWith("ff") ? "ffmpeg" : "youtube";
    assert.deepEqual(T.candidates(name, {}, context), [
      path.win32.join(context.resources, dir, name + ".exe"),
      "D:\\tools\\" + name + ".exe",
    ]);
  }
  context.env.KARAJOY_YTDLP = "D:\\env\\yt-dlp.exe";
  assert.equal(
    T.candidates("yt-dlp", {}, context)[0],
    context.env.KARAJOY_YTDLP,
  );
  assert.deepEqual(
    T.candidates("yt-dlp", { path: "C:\\my apps\\yt-dlp.exe" }, context),
    ["C:\\my apps\\yt-dlp.exe"],
  );
  const opts = T.options(
    { deno: "C:\\my apps\\deno.exe", ffmpeg: "D:\\ffmpeg.exe" },
    720,
  );
  assert.equal(opts[1], "deno:C:\\my apps\\deno.exe");
  assert.equal(opts[3], "D:\\ffmpeg.exe");
});
test("all fallback streams respect the limit; invalid settings reset", () => {
  for (const q of [360, 480, 720, 1080, 1440, 2160])
    for (const fmt of T.formats(q).split("/"))
      assert.ok(fmt.includes("[height<=" + q + "]"));
  assert.deepEqual(T.preferences({ path: "../bad", quality: 999 }), {
    path: "",
    quality: 1080,
  });
});
test("auto discovery stays portable, settings survive saving other preferences", async (t) => {
  const dir = await temp(t),
    file = path.join(dir, "settings.json");
  const a = Settings.createStore(file);
  const yt = { path: path.join(dir, "yt-dlp"), quality: 720 };
  await a.update((s) => ({ ...s, youtube: yt }));
  await a.update((s) => ({ ...s, queue: { seconds: 15 } }));
  const b = Settings.createStore(file);
  await b.load();
  assert.deepEqual(b.get().youtube, yt);
  await b.update((s) => ({ ...s, youtube: { path: "", quality: 480 } }));
  assert.equal(b.get().youtube.path, "");
});
test(
  "test local commands, missing executable and incompatible Deno",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = await temp(t);
    const old = { ...process.env };
    t.after(() => {
      for (const k of Object.keys(process.env))
        if (!(k in old)) delete process.env[k];
      Object.assign(process.env, old);
    });
    process.env.HOME = dir;
    process.env.PATH = dir;
    for (const k of ["KARAJOY_YTDLP", "KARAJOY_FFMPEG", "KARAJOY_FFPROBE"])
      delete process.env[k];
    const write = (name, body) =>
      fs.writeFile(path.join(dir, name), "#!/bin/sh\n" + body, { mode: 0o700 });
    await write(
      "yt-dlp",
      'case "$*" in *--list-extractors*) echo Youtube;; *) echo 2026.12.12;; esac',
    );
    await write("deno", "echo deno 2.9.9");
    for (const name of ["ffmpeg", "ffprobe"])
      await write(name, "echo " + name + " version 7");
    const result = await T.inspect({}, true);
    assert.ok(result.ok);
    assert.equal(result.detected, path.join(dir, "yt-dlp"));
    await write("deno", "echo deno 2.2.0");
    assert.equal((await T.inspect({}, true)).ok, false);
    assert.equal(
      (await T.inspect({ path: path.join(dir, "missing") })).rows[0].ok,
      false,
    );
  },
);
test("refresh prefetch without releasing active performance", async (t) => {
  const root = await temp(t),
    calls = [];
  const cache = Y.createCache(root, async (key, dir) => {
    calls.push(key);
    await fs.writeFile(path.join(dir, "video.mp4"), "x");
  });
  const a = "yt:12345678901",
    b = "yt:12345678902";
  cache.retain(a, b);
  const playing = await cache.get(a),
    pending = await cache.get(b);
  cache.refreshPending();
  assert.notEqual((await cache.get(b)).path, pending.path);
  assert.equal((await cache.get(a)).path, playing.path);
  await fs.access(playing.path);
  assert.equal(calls.filter((k) => k === a).length, 1);
  await cache.close();
});
test(
  "Windows build staging, hashes, x64 checks, offline reuse and corrupt download",
  { skip: process.platform !== "linux" },
  async (t) => {
    const root = await temp(t),
      binary = path.join(root, "binary");
    const data = Buffer.alloc(128);
    data.write("MZ");
    data.writeUInt32LE(64, 60);
    data.write("PE", 64);
    data.writeUInt16LE(0x8664, 68);
    await fs.writeFile(binary, data);
    const archive = path.join(root, "test.zip");
    execFileSync("python3", [
      "-c",
      "import zipfile,sys;zipfile.ZipFile(sys.argv[1],'w').write(sys.argv[2],'deno.exe')",
      archive,
      binary,
    ]);
    const sync = require("node:fs");
    const fake = (url, file) => {
      if (url.endsWith(".sha256sum"))
        sync.writeFileSync(file, build.sha(archive) + "  deno.zip");
      else sync.copyFileSync(url.endsWith(".zip") ? archive : binary, file);
    };
    build.prepare(root, fake, build.sha(binary));
    build.prepare(
      root,
      () => assert.fail("cache should be used"),
      build.sha(binary),
    );
    assert.equal(
      build.sha(path.join(root, "youtube", "deno.exe")),
      build.sha(binary),
    );
    await fs.access(path.join(root, "youtube", "licenses", "Deno.txt"));
    assert.throws(() => build.prepare(root, fake, "0".repeat(64)), /SHA-256/);
    data.writeUInt16LE(0x014c, 68);
    await fs.writeFile(binary, data);
    assert.throws(() => build.pe(binary), /x64/);
  },
);
test("settings panel fills auto path, saves selection and quality, tests and resets", async () => {
  const els = new Map();
  function $(id) {
    if (!els.has(id))
      els.set(id, {
        classList: { toggle() {} },
        addEventListener(n, f) {
          this[n] = f;
        },
      });
    return els.get(id);
  }
  let prefs = { path: "", quality: 1080 },
    tested = false;
  const kara = {
    async youtubeInspect(p, full) {
      tested = full;
      return {
        prefs,
        detected: "/auto/yt-dlp",
        ok: true,
        rows: [
          { name: "yt", version: "2026.12.12", ok: true },
          { name: "deno", version: "deno 2.9.9", ok: true },
        ],
      };
    },
    async youtubeSave(p) {
      prefs = p;
      return p;
    },
    async youtubePick() {
      return "/new/yt-dlp";
    },
  };
  vm.runInNewContext(
    await fs.readFile(
      path.join(__dirname, "../src/youtube-settings-ui.js"),
      "utf8",
    ),
    { window: { kara }, audience: false, $ },
  );
  $("settings-open").click();
  await new Promise((r) => setImmediate(r));
  assert.equal($("yt-path").value, "/auto/yt-dlp");
  assert.equal($("yt-version-deno").textContent, "2.9.9");
  await $("yt-browse").onclick();
  assert.equal(prefs.path, "/new/yt-dlp");
  $("yt-quality").value = "720";
  await $("yt-quality").onchange();
  assert.equal(prefs.quality, 720);
  await $("yt-check").onclick();
  assert.equal(tested, true);
  await $("yt-detect").onclick();
  assert.equal(prefs.path, "");
  assert.equal($("yt-path").value, "/auto/yt-dlp");
});
