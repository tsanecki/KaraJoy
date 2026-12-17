"use strict";
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const exec = require("node:util").promisify(
  require("node:child_process").execFile,
);
const heights = [360, 480, 720, 1080, 1440, 2160];
function preferences(value) {
  const file = value?.path;
  return {
    path:
      typeof file === "string" &&
      file.length < 4096 &&
      !file.includes("\0") &&
      path.isAbsolute(file)
        ? file
        : "",
    quality: heights.includes(+value?.quality) ? +value.quality : 1080,
  };
}
function candidates(tool, prefs, context = {}) {
  const platform = context.platform || process.platform;
  const windows = platform === "win32",
    p = windows ? path.win32 : path.posix;
  const env = context.env || process.env,
    home = context.home || os.homedir();
  const resources = context.resources || process.resourcesPath;
  const name = tool + (windows ? ".exe" : "");
  if (tool === "yt-dlp") {
    const chosen = prefs.path || env.KARAJOY_YTDLP;
    if (chosen) {
      if (!p.isAbsolute(chosen)) throw Error("Podaj pełną ścieżkę do yt-dlp.");
      return [chosen];
    }
  }
  const dirs = [];
  if (windows && resources)
    dirs.push(p.join(resources, tool.startsWith("ff") ? "ffmpeg" : "youtube"));
  if (!windows) {
    if (tool === "deno") dirs.push(p.join(home, ".deno", "bin"));
    dirs.push(p.join(home, ".local", "bin"));
  }
  if (tool === "deno" && context.yt) dirs.push(p.dirname(context.yt));
  if (!windows && platform === "darwin")
    dirs.push("/opt/homebrew/bin", "/usr/local/bin");
  dirs.push(...(env.PATH || env.Path || "").split(p.delimiter));
  const result = dirs
    .filter((dir) => p.isAbsolute(dir))
    .map((dir) => p.join(dir, name));
  const explicit = env["KARAJOY_" + tool.toUpperCase()];
  if (tool.startsWith("ff") && !windows && explicit && p.isAbsolute(explicit))
    result.unshift(explicit);
  return [...new Set(result)];
}
async function locate(name, prefs, context) {
  for (const file of candidates(name, prefs, context)) {
    try {
      if (!(await fs.stat(file)).isFile()) continue;
      await fs.access(file, fs.constants.X_OK);
      return file;
    } catch {}
  }
  return "";
}
async function resolve(input) {
  const prefs = preferences(input);
  const yt = await locate("yt-dlp", prefs);
  const [deno, ffmpeg, ffprobe] = await Promise.all(
    ["deno", "ffmpeg", "ffprobe"].map((name) => locate(name, prefs, { yt })),
  );
  return { yt, deno, ffmpeg, ffprobe };
}
function formats(quality) {
  const max = preferences({ quality }).quality;
  const h = "[height<=" + max + "]";
  // High resolutions are often offered in VP9/AV1 only.
  return [
    ...(max > 1080
      ? [
          "bv[ext=webm][height>1080]" + h + "+ba[ext=webm]",
          "bv[ext=mp4][height>1080]" + h + "+ba[ext=m4a]",
        ]
      : []),
    "bv[ext=mp4][vcodec^=avc1]" + h + "+ba[ext=m4a]",
    "bv[ext=webm]" + h + "+ba[ext=webm]",
    "bv[ext=mp4]" + h + "+ba[ext=m4a]",
    "b[ext=mp4]" + h,
    "b[ext=webm]" + h,
  ].join("/");
}
function options(tools, quality) {
  const args = [];
  if (tools.deno) args.push("--js-runtimes", "deno:" + tools.deno);
  if (tools.ffmpeg) args.push("--ffmpeg-location", tools.ffmpeg);
  return [...args, "-f", formats(quality)];
}
async function inspect(input, full = false) {
  const prefs = preferences(input),
    tools = await resolve(prefs);
  const rows = await Promise.all(
    Object.entries(tools).map(async ([name, file]) => {
      if (!file) return { name, file, ok: false, version: "Nie znaleziono" };
      const run = async (args) =>
        (
          await exec(file, args, {
            timeout: 12000,
            windowsHide: true,
            maxBuffer: 1024 * 1024,
          })
        ).stdout;
      try {
        const output = await run(
          name === "yt"
            ? ["--ignore-config", "--version"]
            : [name === "deno" ? "--version" : "-version"],
        );
        const version = output.split(/\r?\n/)[0].trim().slice(0, 100);
        if (name === "deno") {
          const match = /^deno (\d+)\.(\d+)/i.exec(version);
          if (!match || +match[1] < 2 || (+match[1] === 2 && +match[2] < 3))
            return {
              name,
              file,
              ok: false,
              version: version + " (wymagane Deno ≥ 2.3)",
            };
        } else if (name === "yt") {
          if (!/^\d{4}\.\d+\.\d+/.test(version)) throw Error();
          if (full) {
            const list = await run([
              "--ignore-config",
              ...options(tools, prefs.quality),
              "--list-extractors",
            ]);
            if (!/^youtube\s*$/im.test(list)) throw Error();
          }
        } else if (!version.toLowerCase().startsWith(name + " version"))
          throw Error();
        return { name, file, version, ok: true };
      } catch (e) {
        return {
          name,
          file,
          ok: false,
          version: e.killed
            ? "Przekroczono czas testu"
            : "Błąd uruchomienia lub niezgodna wersja",
        };
      }
    }),
  );
  return { prefs, detected: tools.yt, rows, ok: rows.every((r) => r.ok) };
}
module.exports = {
  preferences,
  candidates,
  resolve,
  options,
  formats,
  inspect,
};
