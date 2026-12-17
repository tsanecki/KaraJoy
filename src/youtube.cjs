"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");

function videoId(input) {
  const invalid = () => {
    throw Error("Wklej link do jednego filmu z YouTube.");
  };
  if (typeof input !== "string" || input.length > 4096) invalid();
  const raw = input.trim();
  if (!/^https?:\/\//i.test(raw) || /[\s\\]/.test(raw)) invalid();
  let u;
  try {
    u = new URL(raw);
  } catch {
    invalid();
  }
  if (u.username || u.password || u.port) invalid();
  let id;
  if (["youtu.be", "www.youtu.be"].includes(u.hostname)) {
    id = /^\/([\w-]{11})\/?$/.exec(u.pathname)?.[1];
  } else if (
    [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
    ].includes(u.hostname)
  ) {
    if (u.pathname === "/watch" && u.searchParams.getAll("v").length === 1)
      id = u.searchParams.get("v");
    else id = /^\/(?:shorts|embed|live)\/([\w-]{11})\/?$/.exec(u.pathname)?.[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id)) invalid();
  return id;
}
function canonical(key) {
  if (typeof key !== "string" || !/^yt:[\w-]{11}$/.test(key))
    throw Error("Nieprawidłowy identyfikator YouTube.");
  return "https://www.youtube.com/watch?v=" + key.slice(3);
}
async function resolve(input, request = fetch) {
  const id = "yt:" + videoId(input);
  try {
    const url = new URL("https://www.youtube.com/oembed");
    url.searchParams.set("url", canonical(id));
    url.searchParams.set("format", "json");
    const response = await request(url, {
      signal: AbortSignal.timeout(12000),
      redirect: "error",
    });
    if (!response.ok) throw Error();
    const { title } = await response.json();
    if (typeof title !== "string" || !title.trim()) throw Error();
    return {
      id,
      format: "YOUTUBE",
      artist: "YouTube",
      title: title.trim().slice(0, 240),
    };
  } catch {
    throw Error(
      "YouTube nie potwierdził filmu. Sprawdź link, dostępność filmu i połączenie.",
    );
  }
}

function diagnostic(text) {
  const lines = text
    .replace(/\x1b\[[0-9;]*m/g, "")
    .replace(/https?:\/\/[^\s]+/gi, "[URL]")
    .replace(/(?:authorization|cookie|token|password)\s*[:=].*/gi, "[ukryto]")
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const errors = lines.filter((line) =>
    /error:|no such option|permission denied/i.test(line),
  );
  return (errors.length ? errors : lines).slice(-2).join(" · ").slice(-700);
}

const Tools = require("./youtube-tools.cjs");

// Only a reconstructed watch URL ever reaches the subprocess. No shell or user config.
async function download(key, dir, signal, prefs = {}) {
  const url = canonical(key);
  const tools = await Tools.resolve(prefs);
  const bin = tools.yt;
  if (!bin) throw Error("Nie znaleziono yt-dlp. Sprawdź Ustawienia → YouTube.");
  signal.throwIfAborted();
  console.info("[KaraJoy YT] " + bin);
  return new Promise((resolve, reject) => {
    const args = [
      "--ignore-config",
      "--verbose",
      "--no-cache-dir",
      "--no-playlist",
      "--no-progress",
      "--match-filter",
      "!is_live & !is_upcoming",
      "--socket-timeout",
      "20",
      "--retries",
      "2",
      "--fragment-retries",
      "2",
      "--max-filesize",
      "1G",
      "--abort-on-unavailable-fragments",
      ...Tools.options(tools, prefs.quality),
      "-o",
      "video.%(ext)s",
      "--",
      url,
    ];
    const child = spawn(bin, args, {
      cwd: dir,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });
    // Keep bounded tails only. yt-dlp sometimes exits successfully after skipping a file.
    let stderr = "",
      stdout = "",
      timedOut = false;
    let partial = "",
      version = "",
      runtime = "";
    const warnings = new Set();
    function collect(line) {
      if (/^\[debug\] yt-dlp version /i.test(line)) version = diagnostic(line);
      if (/^\[debug\] JS runtimes:/i.test(line)) runtime = diagnostic(line);
      if (/^WARNING:/i.test(line) && warnings.size < 6)
        warnings.add(diagnostic(line));
    }
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      stderr = (stderr + chunk).slice(-8192);
      const lines = (partial + chunk).split(/[\r\n]+/);
      partial = lines.pop().slice(-2048);
      lines.forEach(collect);
    });
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      stdout = (stdout + chunk).slice(-4096);
    });
    function cancel() {
      if (!child.pid || child.exitCode !== null) return;
      if (process.platform === "win32") child.kill();
      else
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill();
        }
    }
    const timer = setTimeout(
      () => {
        timedOut = true;
        cancel();
      },
      15 * 60 * 1000,
    );
    signal.addEventListener("abort", cancel, { once: true });
    let failure;
    child.on("error", (e) => {
      failure = e;
    });
    child.on("close", (code, reason) => {
      clearTimeout(timer);
      collect(partial);
      if (version) console.info("[KaraJoy YT] " + version);
      if (runtime) console.info("[KaraJoy YT] " + runtime);
      if (code !== 0 && !signal.aborted)
        for (const warning of warnings) console.warn("[KaraJoy YT] " + warning);
      signal.removeEventListener("abort", cancel);
      if (signal.aborted) reject(Error("Anulowano pobieranie."));
      else if (failure?.code === "ENOENT")
        reject(Error("Nie znaleziono yt-dlp w PATH."));
      else if (timedOut) reject(Error("yt-dlp: przekroczono limit 15 minut."));
      else if (failure)
        reject(
          Error(
            "Nie można uruchomić yt-dlp: " + (failure.code || failure.message),
          ),
        );
      else if (code !== 0) {
        const detail =
          diagnostic(stderr.replace(/^\[debug\].*$/gm, "")) ||
          diagnostic(stdout) ||
          "brak komunikatu procesu";
        reject(
          Error(
            "yt-dlp (" +
              (reason || "kod " + code) +
              "): " +
              detail +
              " [" +
              bin +
              " " +
              version +
              "]",
          ),
        );
      } else if (
        /larger than max.filesize|exceeds max.filesize/i.test(
          stdout + " " + stderr,
        )
      ) {
        reject(Error("yt-dlp: film przekracza limit 1 GiB."));
      } else resolve(diagnostic(stdout) || diagnostic(stderr));
    });
  });
}

const remove = (dir) =>
  fs
    .rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 180 })
    .catch((e) =>
      console.warn("KaraJoy: nie usunięto plików tymczasowych", e.message),
    );
async function sweep(root) {
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  for (const name of await fs.readdir(root)) {
    const match = /^(\d+)-[a-zA-Z0-9]{6}$/.exec(name);
    if (!match) continue;
    try {
      process.kill(Number(match[1]), 0);
    } catch (e) {
      if (e.code === "ESRCH") await remove(path.join(root, name));
    }
  }
}
function createCache(root, run = download) {
  const jobs = new Map(),
    disposing = new Set();
  let activeKey = null,
    nextKey = null;
  function refreshPending() {
    if (nextKey && nextKey !== activeKey) {
      release(nextKey);
      get(nextKey).catch(() => {});
    }
  }
  function release(key) {
    const job = jobs.get(key);
    if (!job) return;
    jobs.delete(key);
    job.controller.abort();
    const done = job.promise
      .catch(() => {})
      .then(() => job.dir && remove(job.dir));
    disposing.add(done);
    done.finally(() => disposing.delete(done));
  }
  function get(key) {
    canonical(key);
    if (jobs.has(key)) return jobs.get(key).promise;
    const job = { controller: new AbortController() };
    jobs.set(key, job);
    job.promise = (async () => {
      job.dir = await fs.mkdtemp(path.join(root, process.pid + "-"));
      const { signal } = job.controller;
      signal.throwIfAborted();
      const report = await run(key, job.dir, signal);
      signal.throwIfAborted();
      for (const format of ["MP4", "WEBM"]) {
        const file = path.join(job.dir, "video." + format.toLowerCase());
        const stat = await fs.lstat(file).catch(() => null);
        if (stat?.isFile() && stat.size > 0 && stat.size <= 2 ** 30)
          return { path: await fs.realpath(file), format };
      }
      throw Error(
        "Brak poprawnego pliku wideo do 1 GiB." +
          (typeof report === "string" && report ? " " + report : ""),
      );
    })().catch(async (e) => {
      if (jobs.get(key) === job) jobs.delete(key);
      if (job.dir) await remove(job.dir);
      throw e;
    });
    return job.promise;
  }
  function retain(active, next) {
    if (active) canonical(active);
    if (next) canonical(next);
    activeKey = active;
    nextKey = next;
    for (const key of jobs.keys())
      if (key !== active && key !== next) release(key);
    if (next && next !== active) get(next).catch(() => {}); // retry on demand
  }
  async function close() {
    retain(null, null);
    await Promise.all([...disposing]);
  }
  return { get, retain, release, close, refreshPending };
}
module.exports = { videoId, canonical, resolve, createCache, sweep, download };
