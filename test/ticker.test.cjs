const test = require("node:test");
const assert = require("node:assert/strict");
const { text } = require("../src/ticker.js");
const { preferences, create } = require("../src/queue.js");

const current = { title: "Sen", singer: "Ada" };
const pending = [
  { title: "Noc", singer: "Jan" },
  { title: "Dzień", singer: "Ewa" },
  { title: "Deszcz" },
];

test("current and upcoming performances can be enabled independently", () => {
  const format = (options) => text(current, pending, preferences(options));
  assert.equal(format(), "");
  assert.equal(format({ tickerCurrent: true }), "Aktualny utwór: Sen śpiewa: Ada");
  assert.equal(format({ tickerNext: "1" }), "Kolejne: Noc - Jan");
  assert.equal(format({ tickerCurrent: true, tickerNext: 2 }),
    "Aktualny utwór: Sen śpiewa: Ada, kolejne: Noc - Jan, Dzień - Ewa");
  assert.equal(format({ tickerNext: 5 }), "Kolejne: Noc - Jan, Dzień - Ewa, Deszcz");
});

test("ticker handles missing names, queue limits and empty data", () => {
  const prefs = preferences({ tickerCurrent: true, tickerNext: 8, tickerPosition: "x" });
  assert.equal(prefs.tickerPosition, "bottom");
  assert.equal(prefs.tickerNext, 5);
  assert.equal(preferences({ tickerNext: -1 }).tickerNext, 0);
  assert.equal(text(null, [], prefs), "");
  assert.equal(text({ title: "Solo" }, [], prefs), "Aktualny utwór: Solo");
  assert.equal(text(null, [...pending, ...pending], prefs),
    "Kolejne: Noc - Jan, Dzień - Ewa, Deszcz, Noc - Jan, Dzień - Ewa");
});

test("ticker follows live queue edits, moves and removal", () => {
  const queue = create({ change() {}, pause() {}, load() {}, play() {} });
  for (const p of pending) queue.add({ id: p.title, title: p.title, format: "KJ" }, p);
  const line = () => text(null, queue.snapshot().pending, preferences({ tickerNext: 1 }));
  const second = queue.snapshot().pending[1].id;
  queue.move(second, -1);
  assert.equal(line(), "Kolejne: Dzień - Ewa");
  queue.edit(second, { singer: "Ola" }, false);
  assert.equal(line(), "Kolejne: Dzień - Ola");
  queue.remove(second);
  assert.equal(line(), "Kolejne: Noc - Jan");
});

test("stage repeats plain text, changes position and hides an empty ticker", () => {
  let resize;
  const vm = require("node:vm");
  const source = require("node:fs").readFileSync(require.resolve("../src/ticker.js"), "utf8");
  const context = {
    ResizeObserver: class { constructor(fn) { resize = fn; } observe() {} },
    getComputedStyle: () => ({ fontSize: "20px" }),
  };
  vm.runInNewContext(source, context);
  const first = { offsetWidth: 680 }, copy = {};
  const track = { children: [first, copy], style: {}, getAnimations: () => [] };
  const bar = { classList: { toggle() {} }, firstElementChild: track, dataset: {} };
  const show = context.KaraTicker.create(bar);
  show({ text: "Sen <3", position: "top" });
  resize();
  assert.equal(track.style.animationDuration, "10s");
  assert.equal(first.textContent, "Sen <3");
  assert.equal(copy.textContent, first.textContent);
  assert.equal(bar.hidden, false);
  assert.equal(bar.dataset.position, "top");
  show({ text: "Sen <3", position: "bottom" });
  assert.equal(bar.dataset.position, "bottom");
  show({ text: "", position: "bottom" });
  assert.equal(bar.hidden, true);
});

test("periodic ticker makes one pass, hides the bar and keeps the cycle on edits", () => {
  let now = 1000;
  const running = new Set();
  function animate(frames, timing) {
    const animation = { frames, timing, cancel: () => running.delete(animation) };
    running.add(animation);
    return animation;
  }
  const context = {
    Date: { now: () => now },
    ResizeObserver: class { observe() {} },
    getComputedStyle: () => ({ fontSize: "20px" }),
  };
  require("node:vm").runInNewContext(
    require("node:fs").readFileSync(require.resolve("../src/ticker.js"), "utf8"), context,
  );
  const first = { offsetWidth: 340 };
  const track = { animate, children: [first, {}], style: {}, getAnimations: () => [] };
  const bar = {
    animate, clientWidth: 680, firstElementChild: track, dataset: {},
    classList: { toggle(_, enabled) { bar.periodic = enabled; } },
  };
  const show = context.KaraTicker.create(bar);
  const packet = { text: "Sen", position: "top", frequency: "rare", startedAt: now };
  show(packet);
  assert.equal(bar.periodic, true);
  const [move, visibility] = running;
  assert.equal(move.timing.duration, 60000);
  assert.equal(move.timing.iterations, Infinity);
  assert.equal(move.frames[0].transform, "translateX(680px)");
  assert.equal(move.frames[1].transform, "translateX(-100%)");
  assert.equal(move.frames[1].offset, 0.25);
  assert.equal(visibility.frames[1].offset, 0.25);
  assert.equal(visibility.frames[1].opacity, 0);
  now += 82000;
  show({ ...packet, text: "Noc" });
  assert.equal(running.size, 2);
  for (const animation of running) assert.equal(animation.currentTime, 22000);
  first.offsetWidth = 10000;
  show({ ...packet, frequency: "medium", startedAt: now });
  for (const animation of running) {
    assert.equal(animation.timing.duration, 30000);
    assert.equal(animation.frames[1].offset, 0.9);
  }
  show({ ...packet, frequency: "often" });
  assert.equal(bar.periodic, false);
  assert.equal(running.size, 0);
  show(packet);
  show({ ...packet, text: "" });
  assert.equal(bar.hidden, true);
  assert.equal(running.size, 0);
});
