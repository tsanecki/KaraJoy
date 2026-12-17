"use strict";
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const { fork } = require("node:child_process");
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
  let child;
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
        error ? reject(error) : resolve();
      };
      child.on("message", (m) => {
        if (done) return;
        if (m.progress) report(m.progress);
        else if (m.priority) {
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
    // The job has finished and closed its output before sending done.
    if (child)
      try {
        child.kill();
      } catch {}
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
module.exports = { convertBackground };
