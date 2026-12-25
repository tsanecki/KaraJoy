"use strict";
// Build-time only. Keep the two Windows programs outside app.asar.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const yt = "2026.12.12",
  deno = "v2.9.9";
const ytURL =
  "https://github.com/yt-dlp/yt-dlp/releases/download/" + yt + "/yt-dlp.exe";
const denoURL =
  "https://github.com/denoland/deno/releases/download/" +
  deno +
  "/deno-x86_64-pc-windows-msvc.zip";
const ytHash =
  "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6";
function sha(file) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(file))
    .digest("hex");
}
function parseChecksum(bytes) {
  // Windows Deno releases may use PowerShell Get-FileHash | Format-List.
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf16le" : "utf8";
  const lines = bytes
    .toString(encoding)
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (lines.length === 1) {
    const unix = /^([a-f0-9]{64})(?:\s+\*?\S.*)?$/i.exec(lines[0]);
    if (unix) return unix[1].toLowerCase();
  }
  const fields = lines.filter((x) => !/^Path\s*:/i.test(x));
  if (fields.length === 2 && /^Algorithm\s*:\s*SHA256$/i.test(fields[0])) {
    const hash = /^Hash\s*:\s*([a-f0-9]{64})$/i.exec(fields[1]);
    if (hash) return hash[1].toLowerCase();
  }
  throw Error(
    "Nie rozpoznano jednoznacznej sumy SHA-256 w pliku .sha256sum Deno.",
  );
}
function verify(file, expected) {
  if (!/^[a-f0-9]{64}$/.test(expected))
    throw Error("Nieprawidłowy format SHA-256: " + file);
  const actual = sha(file);
  if (actual !== expected)
    throw Error(
      "Niezgodna suma SHA-256: " +
        file +
        "\nOczekiwana: " +
        expected +
        "\nObliczona:  " +
        actual,
    );
}
function pe(file) {
  const fd = fs.openSync(file, "r");
  try {
    const b = Buffer.alloc(64);
    if (
      fs.readSync(fd, b, 0, 64, 0) !== 64 ||
      b.readUInt16LE(0) !== 0x5a4d ||
      fs.readSync(fd, b, 0, 6, b.readUInt32LE(60)) !== 6 ||
      b.readUInt32LE(0) !== 0x4550 ||
      b.readUInt16LE(4) !== 0x8664
    )
      throw Error("Oczekiwano Windows x64: " + file);
  } finally {
    fs.closeSync(fd);
  }
}
function download(url, file) {
  console.log("Pobieranie " + url);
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
      file,
      url,
    ],
    { stdio: "inherit" },
  );
}
function extract(archive, out) {
  if (process.platform === "win32") {
    execFileSync("tar.exe", ["-xf", archive, "-C", out, "deno.exe"], {
      stdio: "inherit",
    });
  } else {
    execFileSync(
      "python3",
      [
        "-c",
        "import zipfile,sys;zipfile.ZipFile(sys.argv[1]).extract('deno.exe',sys.argv[2])",
        archive,
        out,
      ],
      { stdio: ["ignore", "inherit", "inherit"] },
    );
  }
}
function prepare(
  root = path.join(__dirname, "..", "vendor"),
  fetchFile = download,
  expectedYt = ytHash,
) {
  const dest = path.join(root, "youtube"),
    cache = path.join(root, "youtube-cache", deno);
  fs.mkdirSync(cache, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(root, ".prepare-"));
  try {
    const exe = path.join(tmp, "yt-dlp.exe"),
      old = path.join(dest, "yt-dlp.exe");
    if (fs.existsSync(old) && sha(old) === expectedYt)
      fs.copyFileSync(old, exe);
    else fetchFile(ytURL, exe);
    verify(exe, expectedYt);
    pe(exe);
    const archive = path.join(cache, "deno.zip"),
      checksum = archive + ".sha256sum";
    const readSum = (file) => parseChecksum(fs.readFileSync(file));
    let expected = "";
    if (fs.existsSync(checksum)) {
      try {
        expected = readSum(checksum);
      } catch {
        console.warn(
          "Nieczytelna suma w pamięci podręcznej. Pobieram ponownie.",
        );
      }
    }
    if (!expected || !fs.existsSync(archive) || sha(archive) !== expected) {
      const zip = path.join(tmp, "deno.zip");
      fetchFile(denoURL + ".sha256sum", zip + ".sha256sum");
      expected = readSum(zip + ".sha256sum");
      fetchFile(denoURL, zip);
      verify(zip, expected);
      fs.copyFileSync(zip, archive);
      fs.writeFileSync(checksum, expected + "\n");
    }
    verify(archive, expected);
    extract(archive, tmp);
    pe(path.join(tmp, "deno.exe"));
    fs.mkdirSync(dest, { recursive: true });
    for (const name of ["yt-dlp.exe", "deno.exe"])
      fs.copyFileSync(path.join(tmp, name), path.join(dest, name));
    fs.cpSync(path.join(__dirname, "licenses"), path.join(dest, "licenses"), {
      recursive: true,
    });
    const manifest = {
      yt,
      deno,
      ytURL,
      denoURL,
      archiveSha256: expected,
      files: Object.fromEntries(
        ["yt-dlp.exe", "deno.exe"].map((n) => [n, sha(path.join(dest, n))]),
      ),
    };
    fs.writeFileSync(
      path.join(dest, "versions.json"),
      JSON.stringify(manifest, null, 2) + "\n",
    );
    console.log("Windows x64: yt-dlp " + yt + ", Deno " + deno);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
function check(folder) {
  const dir = path.join(folder, "resources", "youtube");
  const data = JSON.parse(
    fs.readFileSync(path.join(dir, "versions.json"), "utf8"),
  );
  if (
    data.yt !== yt ||
    data.deno !== deno ||
    data.files["yt-dlp.exe"] !== ytHash
  )
    throw Error("Wersje narzędzi nie zgadzają się.");
  for (const name of ["yt-dlp.exe", "deno.exe"]) {
    const file = path.join(dir, name);
    pe(file);
    verify(file, data.files[name]);
  }
  for (const name of ["ffmpeg.exe", "ffprobe.exe"])
    pe(path.join(folder, "resources", "ffmpeg", name));
  for (const name of fs.readdirSync(path.join(__dirname, "licenses")))
    fs.accessSync(path.join(dir, "licenses", name));
}
if (require.main === module) {
  if (process.argv[2] === "--check") check(process.argv[3]);
  else prepare();
}
module.exports = { parseChecksum, prepare, verify, pe, sha, check };
