const test = require("node:test"),
  assert = require("node:assert/strict");
const { isIdle, create } = require("../src/idle-background.js");
const flush = () => new Promise((r) => setImmediate(r));
function fixture() {
  const events = {},
    layer = { hidden: false };
  const video = {
    hidden: true,
    paused: true,
    readyState: 2,
    playCount: 0,
    addEventListener(n, f) {
      events[n] = f;
    },
    play() {
      this.playCount++;
      this.paused = false;
      events.playing();
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    },
  };
  return { events, layer, video, controller: create(layer, video) };
}
test("idle before and after playback, during pauses and announcements, never during an active song", () => {
  assert.equal(isIdle({ hasSong: false }), true);
  assert.equal(isIdle({ hasSong: true, inactive: true }), true);
  assert.equal(
    isIdle({ hasSong: true, inactive: false, announcement: true }),
    true,
  );
  assert.equal(
    isIdle({ hasSong: true, inactive: false, announcement: false }),
    false,
  );
});
test("only an explicit pause can keep the song on stage", () => {
  const paused = { hasSong: true, inactive: true, pausedByUser: true };
  assert.equal(isIdle(paused), true);
  assert.equal(isIdle({ ...paused, pauseDisplay: "logo" }), true);
  const held = { ...paused, pauseDisplay: "song" };
  assert.equal(isIdle(held), false);
  assert.equal(isIdle({ ...held, announcement: true }), true);
  assert.equal(isIdle({ ...held, hasSong: false }), true);
  assert.equal(isIdle({ ...held, pausedByUser: false }), true);
});
test("idle controller starts muted loop once, pauses when hidden and resumes on return", async () => {
  const { controller: c, video: v, layer: l } = fixture();
  assert.equal(v.loop, true);
  assert.equal(v.muted, true);
  c.show(true);
  await flush();
  assert.equal(v.playCount, 1);
  assert.equal(v.hidden, false);
  assert.equal(l.hidden, false);
  c.show(true);
  await flush();
  assert.equal(v.playCount, 1);
  c.show(false);
  assert.equal(v.paused, true);
  assert.equal(l.hidden, true);
  c.show(true);
  await flush();
  assert.equal(v.playCount, 2);
  c.show(true, false);
  assert.equal(v.paused, true);
  assert.equal(l.hidden, false);
});
test("controller waits for media and preserves static fallback on error", async () => {
  const { controller: c, video: v, layer: l, events: e } = fixture();
  v.readyState = 0;
  c.show(true);
  await flush();
  assert.equal(v.playCount, 0);
  v.readyState = 2;
  e.canplay();
  await flush();
  assert.equal(v.playCount, 1);
  e.error();
  assert.equal(v.hidden, true);
  assert.equal(l.hidden, false);
  c.show(false);
  c.show(true);
  await flush();
  assert.equal(v.playCount, 1);
});
test("controller ignores stale play when switching to karaoke immediately", async () => {
  const { controller: c, video: v, layer: l } = fixture();
  c.show(true);
  c.show(false);
  await flush();
  assert.equal(v.playCount, 0);
  assert.equal(v.paused, true);
  assert.equal(l.hidden, true);
});
