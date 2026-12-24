const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const Music = require("../src/break-player.js");
const source = fs.readFileSync(require.resolve("../src/break-ui.js"), "utf8");
const html = fs.readFileSync(require.resolve("../src/index.html"), "utf8");

async function ui(enabled) {
  const elements = new Map(), writes = [];
  function $(id) {
    if (!elements.has(id)) elements.set(id, {
      hidden: id === "break-panel" || id === "break-drawer",
      checked: false,
      children: [],
      classList: { toggle() {}, remove() {} },
      setAttribute() {},
    });
    return elements.get(id);
  }
  const context = {
    $, audience: false,
    window: { kara: {
      breakLoad: async () => ({ enabled, volume: .35, shuffle: false, tracks: [] }),
      settings: async () => ({ audio: {} }),
      breakSave: async (data) => writes.push(data),
    } },
    audio: { addEventListener() {} },
    BreakMusic: Music,
  };
  vm.runInNewContext(source, context);
  assert.equal($("break-panel").hidden, true, "hidden while loading saved settings");
  await new Promise(setImmediate);
  return { $, writes, player: context.breakPlayer };
}

test("break panel starts hidden and restores the saved setting at startup", async () => {
  assert.match(html, /<section[^>]*id="break-panel"[^>]*\bhidden\b/);
  const off = await ui(false);
  assert.equal(off.$("break-panel").hidden, true);
  assert.equal(off.$("break-auto").checked, false);
  assert.equal(off.$("break-auto").disabled, false);
  const on = await ui(true);
  assert.equal(on.$("break-panel").hidden, false);
  assert.equal(on.$("break-auto").checked, true);
});

test("changing automatic background music immediately changes DJ panel visibility", async () => {
  const { $, writes, player } = await ui(false);
  $("break-auto").checked = true;
  $("break-auto").onchange();
  assert.equal($("break-panel").hidden, false);
  assert.equal(writes.at(-1).enabled, true);
  // A temporary stop or karaoke transition must not hide an enabled panel.
  player.pause(true);
  assert.equal($("break-panel").hidden, false);
  await player.beforeKaraoke();
  assert.equal($("break-panel").hidden, false);
  $("break-auto").checked = false;
  $("break-auto").onchange();
  assert.equal($("break-panel").hidden, true);
  assert.equal(writes.at(-1).enabled, false);
  player.waiting();
  assert.equal($("break-panel").hidden, true);
  $("break-auto").checked = true;
  $("break-auto").onchange();
  assert.equal($("break-panel").hidden, false);
});
