"use strict";
// Build-time only, Windows x64. Keep the unmodified official FluidSynth
// distribution and all DLLs outside app.asar. No download during playback.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { createHash } = require("node:crypto"),
  { execFileSync } = require("node:child_process");
const { unpack, valid } = require("../src/zip.cjs");
const version = "2.5.7";
const url =
  "https://github.com/FluidSynth/fluidsynth/releases/download/v2.5.7/fluidsynth-v2.5.7-win10-x64-glib.zip";
const digest =
  "84a7fd3e3c9795edeb1619e358ac3a4094b728915f9c64a264222782474fcb64";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const root = path.resolve(__dirname, "../vendor/fluidsynth");
function pe64(b) {
  return (
    b.length >= 64 &&
    b.readUInt16LE(0) === 0x5a4d &&
    b.readUInt32LE(60) <= b.length - 6 &&
    b.readUInt32LE(b.readUInt32LE(60)) === 0x4550 &&
    b.readUInt16LE(b.readUInt32LE(60) + 4) === 0x8664
  );
}
function payload(entries) {
  const matches = [...entries.keys()].filter((n) =>
    /(^|\/)fluidsynth\.exe$/i.test(n),
  );
  if (matches.length !== 1)
    throw Error(
      "Nie znaleziono jednoznacznego fluidsynth.exe w oficjalnym ZIP.",
    );
  const exe = matches[0],
    parts = exe.split("/"),
    bin = parts.at(-2)?.toLowerCase() === "bin",
    prefix = parts.slice(0, bin ? -2 : -1).join("/");
  const out = new Map();
  for (const [name, bytes] of entries) {
    // If the archive encloses the distribution in one top-level folder,
    // retain its directory structure, including licenses and runtime libraries.
    let rel =
      prefix && name.startsWith(prefix + "/")
        ? name.slice(prefix.length + 1)
        : name;
    if (!bin) rel = "bin/" + rel;
    if (!valid(rel) || rel.includes(":") || out.has(rel))
      throw Error("Niepoprawna ścieżka w ZIP FluidSynth: " + rel);
    out.set(rel, bytes);
  }
  if (!out.has("bin/fluidsynth.exe") || !pe64(out.get("bin/fluidsynth.exe")))
    throw Error("Oczekiwano bin/fluidsynth.exe Windows x64.");
  return out;
}
function verify(folder) {
  const meta = JSON.parse(
    fs.readFileSync(path.join(folder, "versions.json"), "utf8"),
  );
  if (
    meta.version !== version ||
    meta.archiveSha256 !== digest ||
    !meta.files ||
    !meta.files["bin/fluidsynth.exe"]
  )
    throw Error("Nieprawidłowy manifest FluidSynth.");
  for (const [name, hash] of Object.entries(meta.files)) {
    if (
      !valid(name) ||
      !/^[a-f0-9]{64}$/.test(hash) ||
      sha(fs.readFileSync(path.join(folder, name))) !== hash
    )
      throw Error("Niezgodna suma: " + name);
  }
  if (!pe64(fs.readFileSync(path.join(folder, "bin/fluidsynth.exe"))))
    throw Error("Nieprawidłowy plik FluidSynth Windows x64.");
  return true;
}
function prepare() {
  try {
    verify(root);
    console.log("FluidSynth " + version + " już przygotowany.");
    return;
  } catch {}
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "karajoy-fluidsynth-"));
  try {
    const zip = process.env.KARAJOY_FLUIDSYNTH_ZIP
      ? path.resolve(process.env.KARAJOY_FLUIDSYNTH_ZIP)
      : path.join(tmp, "fluidsynth.zip");
    if (!process.env.KARAJOY_FLUIDSYNTH_ZIP)
      execFileSync(
        process.platform === "win32" ? "curl.exe" : "curl",
        [
          "-q",
          "--fail",
          "--location",
          "--retry",
          "3",
          "--connect-timeout",
          "20",
          "--max-time",
          "600",
          "--proto",
          "=https",
          "--proto-redir",
          "=https",
          "--output",
          zip,
          url,
        ],
        { stdio: "inherit" },
      );
    if (fs.statSync(zip).size > 16 * 1024 * 1024)
      throw Error("Za duże archiwum FluidSynth.");
    const bytes = fs.readFileSync(zip);
    if (sha(bytes) !== digest)
      throw Error("Niezgodny SHA-256 archiwum FluidSynth.");
    const files = payload(unpack(bytes));
    files.set(
      "licenses/KaraJoy-FluidSynth-LICENSE.txt",
      fs.readFileSync(path.join(__dirname, "licenses/FluidSynth.txt")),
    );
    files.set(
      "licenses/KaraJoy-FluidSynth-SOURCE.txt",
      Buffer.from(
        "Unmodified FluidSynth " +
          version +
          " official Windows release\n" +
          url +
          "\nSHA-256: " +
          digest +
          "\nSource: https://github.com/FluidSynth/fluidsynth/tree/v" +
          version +
          "\nSource archive: https://github.com/FluidSynth/fluidsynth/archive/refs/tags/v" +
          version +
          ".tar.gz\nReview the included LGPL and third-party licenses before redistribution.\n",
      ),
    );
    const dest = path.join(tmp, "staged");
    fs.mkdirSync(dest);
    const hashes = {};
    for (const [n, b] of files) {
      const p = path.join(dest, n);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, b);
      hashes[n] = sha(b);
    }
    fs.writeFileSync(
      path.join(dest, "versions.json"),
      JSON.stringify(
        { version, archiveSha256: digest, files: hashes },
        null,
        2,
      ) + "\n",
    );
    verify(dest);
    fs.rmSync(root, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(root), { recursive: true });
    fs.cpSync(dest, root, { recursive: true });
    verify(root);
    console.log("Przygotowano FluidSynth " + version + ".");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
if (require.main === module)
  try {
    if (process.argv[2] === "--check") {
      verify(
        path.join(path.resolve(process.argv[3]), "resources", "fluidsynth"),
      );
      console.log("FluidSynth w paczce: OK");
    } else prepare();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
module.exports = { version, url, digest, payload, pe64, verify };
