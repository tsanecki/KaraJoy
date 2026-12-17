const { parentPort, workerData } = require("node:worker_threads");
require("./library.cjs")
  .scan(workerData.directories, (progress) =>
    parentPort.postMessage({ progress }),
  )
  .then(
    (result) => parentPort.postMessage({ result }),
    (error) => parentPort.postMessage({ error: error.message }),
  );
