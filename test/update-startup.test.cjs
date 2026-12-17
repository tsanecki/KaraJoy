const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = (name) =>
  fs.readFileSync(path.join(__dirname, "../src", name + ".cjs"), "utf8");
const main = source("main");
const makeCode = main.slice(
  main.indexOf("function make(view)"),
  main.indexOf("return w}", main.indexOf("function make(view)")) +
    "return w}".length,
);
async function startup(view, attach, isPackaged) {
  const events = [];
  class BrowserWindow {
    constructor() {
      this.webContents = { setWindowOpenHandler() {}, on() {} };
    }
    loadFile(file, { query }) {
      events.push("load");
      this.search = "?" + new URLSearchParams(query);
    }
  }
  const win = vm.runInNewContext(makeCode + ";make(view)", {
    view,
    BrowserWindow,
    path,
    __dirname,
    app: { isPackaged },
    ipcMain: {},
    trusted() {},
    console: { warn() {} },
    require(name) {
      assert.equal(name, "./updates.cjs");
      return {
        attach(...args) {
          events.push("attach");
          return attach(...args);
        },
      };
    },
  });
  let ready;
  vm.runInNewContext(source("preload"), {
    process: { platform: "linux" },
    URLSearchParams,
    location: { search: win.search },
    window: {
      addEventListener(name, fn) {
        if (name === "DOMContentLoaded") ready = fn;
      },
    },
    require: () => ({
      contextBridge: { exposeInMainWorld() {} },
      ipcRenderer: {
        async invoke(name, action) {
          events.push([name, action]);
          throw Error("stop after first request");
        },
      },
    }),
  });
  await ready();
  return events;
}
test("npm start sends no updates IPC, even with no handler", async () => {
  const events = await startup(
    "operator",
    require("../src/updates.cjs").attach,
    false,
  );
  assert.deepEqual(events, ["load"]);
});
test("unavailable or failed updater never triggers status", async () => {
  for (const attach of [
    () => undefined,
    () => {
      throw Error("missing key");
    },
  ]) {
    assert.deepEqual(await startup("operator", attach, true), [
      "attach",
      "load",
    ]);
  }
});
test("only an operator with a ready updater requests status, after attach", async () => {
  assert.deepEqual(await startup("operator", () => true, true), [
    "attach",
    "load",
    ["updates:action", "status"],
  ]);
  assert.deepEqual(await startup("audience", () => true, true), ["load"]);
});
