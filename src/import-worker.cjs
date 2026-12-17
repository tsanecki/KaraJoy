const { parentPort, workerData } = require("node:worker_threads");
const { convert } = require("./import-conversion.cjs");
convert(workerData, (progress) => parentPort.postMessage({ progress })).then(
  (out) => parentPort.postMessage({ out }),
  (e) => parentPort.postMessage({ error: e.message }),
);
