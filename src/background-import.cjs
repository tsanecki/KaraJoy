"use strict";
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const { fork } = require("node:child_process");
// The converter acknowledges the request before reading the song. Once it
// starts, allow for synchronous MIDI rendering and FFmpeg's own 15 min limit.
const STARTUP_MS = 30_000;
const SILENCE_MS = 5 * 60_000;
const VIDEO_SILENCE_MS = 16 * 60_000;
async function convertBackground(
  spec,
  report,
  priority,
  utilityProcess,
  resourcesPath,
  onPriority = () => {},
) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "karajoy-convert-")),
    output = path.join(dir, "result.kj");
  let child, timer;
  try {
    await new Promise((resolve, reject) => {
      const modulePath = path.join(__dirname, "import-process.cjs");
      const env = {
        ...process.env,
        ...(resourcesPath ? { KARAJOY_RESOURCES_PATH: resourcesPath } : {}),
      };
      const options = { env, stdio: "ignore" };
      child = utilityProcess
        ? utilityProcess.fork(modulePath, [], {
            ...options,
            serviceName: "KaraJoy background converter",
          })
        : fork(modulePath, [], {
            ...options,
            stdio: ["ignore", "ignore", "ignore", "ipc"],
          });
      let done = false;
      const finish = (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        error ? reject(error) : resolve();
      };
      // One unresponsive child would otherwise block every later queue item.
      const arm = (ms) => {
        clearTimeout(timer);
        timer = setTimeout(() => finish(Error("Proces konwersji nie odpowiada.")), ms);
      };
      arm(STARTUP_MS);
      child.on("message", (m) => {
        if (done) return;
        if (m.progress) {
          arm(m.progress.stage === "video" ? VIDEO_SILENCE_MS : SILENCE_MS);
          report(m.progress);
        } else if (m.priority) {
          arm(SILENCE_MS);
          onPriority(m.priority);
          if (m.priority.warning)
            console.warn("KaraJoy converter priority:", m.priority.warning);
        } else if (m.error) finish(Error(m.error));
        else if (m.done) finish();
      });
      child.once("error", finish);
      child.once("exit", (code) =>
        finish(Error("Proces konwersji zakończył się: " + code)),
      );
      const request = { spec, output, priority };
      if (utilityProcess)
        child.once("spawn", () => {
          if (done) return;
          try {
            child.postMessage(request);
          } catch (e) {
            finish(e);
          }
        });
      else
        child.send(request, (e) => {
          if (e) finish(e);
        });
    });
    return await fs.readFile(output);
  } finally {
    clearTimeout(timer);
    if (child)
      try {
        child.kill();
      } catch {}
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
module.exports = { convertBackground };
