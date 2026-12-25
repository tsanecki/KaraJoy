const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const Y = require("../src/youtube.cjs");
const Q = require("../src/queue.js");
const id = "aB2_45-7890",
  key = "yt:" + id,
  link = "https://youtu.be/" + id;
test("canonical video only, no extra query, credentials, lookalikes or playlists", () => {
  for (const url of [
    link + "?si=123",
    "http://youtube.com/watch?v=" + id + "&list=abc",
    "https://m.youtube.com/shorts/" + id,
    "https://www.youtube.com/embed/" + id,
    "https://music.youtube.com/watch?v=" + id,
    "https://youtube.com/live/" + id,
  ])
    assert.equal(Y.videoId(url), id);
  for (const url of [
    null,
    link + "a",
    link + "/evil",
    "file:///xyz",
    "https://youtube.com.evil/watch?v=" + id,
    "https://youtube.com@evil.com/" + id,
    "https://foo@youtu.be/" + id,
    "https://youtube.com/watch?v=" + id + "&v=" + id,
    "https://youtube.com/playlist?list=" + id,
    "https://youtu.be:88/" + id,
    "https://youtube.com/watch?v=abc",
    "javascript:alert(1)",
  ])
    assert.throws(() => Y.videoId(url));
  assert.equal(Y.canonical(key), "https://www.youtube.com/watch?v=" + id);
  assert.throws(() => Y.canonical(key + "&list=xx"));
});
test("oEmbed title and failures", async () => {
  const entry = await Y.resolve(link, async (url) => {
    assert.equal(url.origin, "https://www.youtube.com");
    assert.equal(url.searchParams.get("url"), Y.canonical(key));
    return Response.json({ title: " Song " });
  });
  assert.equal(entry.title, "Song");
  await assert.rejects(
    Y.resolve(link, async () => new Response(null, { status: 404 })),
  );
  const q = Q.create();
  q.add(entry, { rate: 115, key: -3, singer: "Anna" });
  const data = q.saved();
  assert.equal(data.entries[0].songId, key);
  q.restore(data);
  assert.deepEqual(q.saved(), data);
  assert.throws(() =>
    Q.session({
      version: 1,
      entries: [{ ...data.entries[0], sourcePath: "/tmp/a" }],
    }),
  );
  assert.throws(() =>
    Q.session({
      version: 1,
      entries: [{ ...data.entries[0], songId: "https://evil" }],
    }),
  );
});
async function temp(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kj-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}
test("reuse pending download, remove when skipped or closed, retain active", async (t) => {
  const dir = await temp(t);
  let calls = 0;
  const c = Y.createCache(dir, async (k, d) => {
    calls++;
    await fs.writeFile(path.join(d, "video.mp4"), "media");
  });
  c.retain(null, key);
  const a = c.get(key);
  assert.equal(a, c.get(key));
  const file = await a;
  assert.equal(calls, 1);
  const other = "yt:12345678901";
  c.retain(key, other);
  await c.get(other);
  await fs.access(file.path);
  c.retain(other, null);
  await c.close();
  assert.deepEqual(await fs.readdir(dir), []);
});
test("abort pending, delete partial and failed downloads, retry", async (t) => {
  const dir = await temp(t);
  let start;
  const started = new Promise((resolve) => (start = resolve));
  const c = Y.createCache(dir, async (k, d, signal) => {
    await fs.writeFile(path.join(d, "video.part"), "x");
    await new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => reject(Error("stop")));
      start();
    });
  });
  const result = assert.rejects(c.get(key), /stop/);
  await started;
  c.retain(null, null);
  await result;
  await c.close();
  assert.deepEqual(await fs.readdir(dir), []);
  let n = 0;
  const retry = Y.createCache(dir, async (k, d) => {
    if (n++) await fs.writeFile(path.join(d, "video.webm"), "ok");
  });
  await assert.rejects(retry.get(key));
  assert.equal((await retry.get(key)).format, "WEBM");
  await retry.close();
  assert.deepEqual(await fs.readdir(dir), []);
});
test(
  "subprocess uses canonical URL and private cwd, no shell; file removed on close",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = await temp(t);
    const previous = process.env.KARAJOY_YTDLP;
    process.env.KARAJOY_YTDLP = path.join(dir, "yt-dlp");
    t.after(() => {
      if (previous === undefined) delete process.env.KARAJOY_YTDLP;
      else process.env.KARAJOY_YTDLP = previous;
    });
    const old = process.env.PATH;
    t.after(() => {
      process.env.PATH = old;
    });
    await fs.writeFile(
      path.join(dir, "yt-dlp"),
      `#!/usr/bin/env node
const fs=require('node:fs');
fs.writeFileSync('video.mp4',JSON.stringify(process.argv.slice(2)));
`,
      { mode: 0o700 },
    );
    process.env.PATH = dir + path.delimiter + old;
    const c = Y.createCache(dir);
    const file = await c.get(key);
    const args = JSON.parse(await fs.readFile(file.path));
    assert.deepEqual(args.slice(-2), ["--", Y.canonical(key)]);
    assert.ok(
      args.includes("--ignore-config") && args.includes("--no-playlist"),
    );
    assert.equal(path.dirname(path.dirname(file.path)), dir);
    await c.close();
    assert.deepEqual(await fs.readdir(dir), ["yt-dlp"]);
  },
);
test(
  "yt-dlp diagnostics include exit status and cause, redact URLs, distinguish skipped files",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = await temp(t);
    const previous = process.env.KARAJOY_YTDLP;
    process.env.KARAJOY_YTDLP = path.join(dir, "yt-dlp");
    t.after(() => {
      if (previous === undefined) delete process.env.KARAJOY_YTDLP;
      else process.env.KARAJOY_YTDLP = previous;
    });
    const old = process.env.PATH;
    t.after(() => {
      process.env.PATH = old;
    });
    process.env.PATH = dir + path.delimiter + old;
    const c = Y.createCache(dir);
    const bin = path.join(dir, "yt-dlp");
    const fake = (messages, code = 0) =>
      fs.writeFile(
        bin,
        `#!/usr/bin/env node
const { writeSync } = require("node:fs");
for (const [fd, line] of ${JSON.stringify(messages)}) writeSync(fd, line + "\\n");
process.exitCode = ${code};
`,
        { mode: 0o700 },
      );
    await fake(
      [[2, "ERROR: no such option: --example https://example.com/?secret=123"]], 2,
    );
    await assert.rejects(
      c.get(key),
      (e) =>
        /kod 2.*no such option: --example/.test(e.message) &&
        !e.message.includes("secret"),
    );
    await fake([[1, "File is larger than max-filesize. Aborting."]]);
    await assert.rejects(c.get(key), /przekracza limit/);
    await fake([[1, "Skipped by filter"]]);
    await assert.rejects(c.get(key), /Skipped by filter/);
    await fake(
      [[2, "WARNING: something"], [2, "ERROR: Requested format is not available"]], 1,
    );
    await assert.rejects(c.get(key), /kod 1.*Requested format/);
    await c.close();
    assert.deepEqual(await fs.readdir(dir), ["yt-dlp"]);
  },
);
