const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync, spawn } = require("node:child_process");
const { MAX } = require("./zip.cjs");
const STALL_TIMEOUT_MS = 15 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
// Import-time conversion. No shell, no external inputs, no audio duplication.
function bundledTool(name) {
  const resources = process.resourcesPath || process.env.KARAJOY_RESOURCES_PATH;
  if (process.platform !== "win32" || !resources) return null;
  const p = path.join(resources, "ffmpeg", name + ".exe");
  return fs.existsSync(p) ? p : null;
}
const ffmpeg = () =>
  process.env.KARAJOY_FFMPEG || bundledTool("ffmpeg") || "ffmpeg";
function inputArgs(input) {
  return [
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "error",
    "-protocol_whitelist",
    "file",
    "-i",
    input,
    "-map",
    "0:v:0",
    "-an",
    "-sn",
    "-dn",
    "-map_metadata",
    "-1",
  ];
}
function args(input, output) {
  return [
    ...inputArgs(input),
    "-vf",
    "scale=w=min(1280\\,iw):h=min(720\\,ih):force_original_aspect_ratio=decrease:force_divisible_by=2",
    "-c:v",
    "libvpx",
    "-deadline",
    "realtime",
    "-cpu-used",
    "5",
    "-threads",
    "4",
    "-b:v",
    "1200k",
    "-crf",
    "12",
    "-fs",
    String(MAX),
    "-f",
    "webm",
    output,
  ];
}
function temp(bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "karajoy-video-"));
  const input = path.join(dir, "input.bin"),
    output = path.join(dir, "output.webm"),
    mp4 = path.join(dir, "output.mp4");
  try {
    fs.writeFileSync(input, bytes);
    return { dir, input, output, mp4 };
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}
function finish(output, extension) {
  const result = fs.readFileSync(output);
  if (
    result.length >= MAX - 1048576 ||
    result.length < 12 ||
    (extension === "mp4"
      ? result.toString("ascii", 4, 8) !== "ftyp"
      : result.readUInt32BE(0) !== 0x1a45dfa3)
  )
    throw Error("Invalid or oversized " + extension);
  return { bytes: result, extension };
}
function remuxVideo(input, output, video) {
  if (
    video?.codec_name !== "h264" ||
    video.pix_fmt !== "yuv420p" ||
    !["Constrained Baseline", "Baseline", "Main", "High"].includes(video.profile) ||
    !(video.width > 0 && video.width <= 1280 && video.height > 0 && video.height <= 720)
  )
    return null;
  const r = spawnSync(
    ffmpeg(),
    [
      "-fflags", "+genpts",
      ...inputArgs(input),
      "-c:v", "copy",
      "-tag:v", "avc1",
      "-movflags", "+faststart",
      "-fs", String(MAX),
      "-f", "mp4",
      output,
    ],
    {
      timeout: 60000,
      killSignal: "SIGKILL",
      maxBuffer: 65536,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  if (r.error || r.status !== 0) return null;
  try {
    return finish(output, "mp4");
  } catch {
    return null;
  }
}
function error(message) {
  return Error("FFmpeg: " + message + " (install FFmpeg with libvpx)");
}
function transcodeVideo(bytes) {
  const { dir, input, output, mp4 } = temp(bytes);
  try {
    const { duration, video } = probeVideo(input);
    const remuxed = remuxVideo(input, mp4, video);
    if (remuxed) return remuxed;
    const r = spawnSync(ffmpeg(), args(input, output), {
      // The synchronous importer cannot observe progress. The app and CLI use the async path.
      timeout: Math.min(
        24 * HOUR_MS,
        Math.max(2 * HOUR_MS, Math.ceil((duration ?? 0) * 10000)),
      ),
      killSignal: "SIGKILL",
      maxBuffer: 1024 * 1024,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (r.error || r.status !== 0)
      throw error(
        r.error?.message || r.stderr?.toString().trim() || "conversion failed",
      );
    return finish(output, "webm");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
function probeVideo(input) {
  const configured = process.env.KARAJOY_FFMPEG;
  const probe =
    process.env.KARAJOY_FFPROBE ||
    (!configured && bundledTool("ffprobe")) ||
    (configured && path.dirname(configured) !== "."
      ? path.join(
          path.dirname(configured),
          process.platform === "win32" ? "ffprobe.exe" : "ffprobe",
        )
      : "ffprobe");
  const r = spawnSync(
    probe,
    [
      "-v",
      "error",
      "-protocol_whitelist",
      "file",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=codec_name,profile,pix_fmt,width,height,duration:format=duration",
      "-of",
      "json",
      input,
    ],
    {
      timeout: 10000,
      maxBuffer: 65536,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  if (r.error || r.status !== 0) return { duration: null };
  try {
    const d = JSON.parse(r.stdout.toString());
    const video = d.streams?.[0];
    const duration = [video?.duration, d.format?.duration]
      .map(Number)
      .find((n) => Number.isFinite(n) && n > 0) ?? null;
    return { video, duration };
  } catch {}
  return { duration: null };
}
// FFmpeg out_time_us and legacy out_time_ms are both microseconds.
// A complete progress record may span multiple stdout chunks.
function progressParser(duration, report) {
  let pending = "",
    fields = {},
    seconds = 0;
  return (chunk) => {
    pending += chunk.toString();
    let i;
    while ((i = pending.indexOf("\n")) !== -1) {
      const line = pending.slice(0, i).trim();
      pending = pending.slice(i + 1);
      const eq = line.indexOf("=");
      if (eq < 0) continue;
      const key = line.slice(0, eq),
        value = line.slice(eq + 1);
      if (key === "progress") {
        const raw = Number(fields.out_time_us ?? fields.out_time_ms);
        if (Number.isFinite(raw)) seconds = Math.max(seconds, raw / 1e6);
        report(
          duration ? Math.min(0.99, seconds / duration) : null,
          seconds,
          duration,
        );
        fields = {};
      } else if (key === "out_time_us" || key === "out_time_ms")
        fields[key] = value;
    }
    if (pending.length > 65536) pending = "";
  };
}
async function transcodeVideoAsync(bytes, report = () => {}) {
  const { dir, input, output, mp4 } = temp(bytes);
  try {
    const { duration, video } = probeVideo(input);
    report(duration ? 0 : null, 0, duration);
    const remuxed = remuxVideo(input, mp4, video);
    if (remuxed) {
      report(1, duration, duration);
      return remuxed;
    }
    await new Promise((resolve, reject) => {
      const child = spawn(
        ffmpeg(),
        [
          "-progress",
          "pipe:1",
          "-stats_period",
          "0.25",
          ...args(input, output),
        ],
        { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
      );
      let stderr = "",
        timedOut = false,
        spawnError = null,
        processed = 0;
      const stallTimer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, STALL_TIMEOUT_MS);
      child.stdout.on(
        "data",
        progressParser(duration, (fraction, seconds, total) => {
          if (seconds > processed) {
            processed = seconds;
            stallTimer.refresh();
          }
          report(fraction, seconds, total);
        }),
      );
      child.stderr.on("data", (b) => {
        stderr = (stderr + b.toString()).slice(-65536);
      });
      child.once("error", (e) => {
        spawnError = e;
      });
      child.once("close", (code) => {
        clearTimeout(stallTimer);
        if (timedOut) reject(Error("FFmpeg: no video progress for 15 minutes"));
        else if (spawnError || code !== 0)
          reject(
            error(spawnError?.message || stderr.trim() || "conversion failed"),
          );
        else resolve();
      });
    });
    const result = finish(output, "webm");
    report(1, duration ?? null, duration);
    return result;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
module.exports = { transcodeVideo, transcodeVideoAsync, progressParser };
