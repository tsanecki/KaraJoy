const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const {
  toggleFullscreen,
  bindFullscreenKeys,
} = require("../src/audience-window.cjs");
function fixture() {
  let full = false;
  const calls = [];
  const win = {
    webContents: new EventEmitter(),
    isDestroyed: () => false,
    isFullScreen: () => full,
    setFullScreen: (v) => {
      full = v;
      calls.push(v);
    },
  };
  bindFullscreenKeys(win);
  const key = (key, extra = {}) => {
    let prevented = false;
    win.webContents.emit(
      "before-input-event",
      {
        preventDefault() {
          prevented = true;
        },
      },
      { type: "keyDown", key, ...extra },
    );
    return prevented;
  };
  return { win, calls, key };
}
test("F11 toggles native audience fullscreen in both directions", () => {
  const { win, calls, key } = fixture();
  assert.equal(key("F11"), true);
  assert.equal(win.isFullScreen(), true);
  assert.equal(key("F11"), true);
  assert.deepEqual(calls, [true, false]);
});
test("Escape leaves fullscreen without closing window; windowed Escape is not intercepted", () => {
  const { win, calls, key } = fixture();
  assert.equal(key("Escape"), false);
  toggleFullscreen(win);
  assert.equal(key("Escape"), true);
  assert.equal(key("Escape"), false);
  assert.deepEqual(calls, [true, false]);
});
test("ignore key-up, modifiers, repeated F11 and unrelated keys", () => {
  const { calls, key } = fixture();
  assert.equal(key("F11", { type: "keyUp" }), false);
  assert.equal(key("F11", { control: true }), false);
  assert.equal(key("Space"), false);
  assert.equal(key("F11"), true);
  assert.equal(key("F11", { isAutoRepeat: true }), true);
  assert.deepEqual(calls, [true]);
});
test("toggle safely ignores absent or destroyed windows", () => {
  assert.equal(toggleFullscreen(null), false);
  assert.equal(toggleFullscreen({ isDestroyed: () => true }), false);
});
