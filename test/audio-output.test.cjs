const test = require("node:test"),
  assert = require("node:assert/strict"),
  A = require("../src/audio-output.js"),
  S = require("../src/settings.cjs");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
test("audio preferences migrate and normalize", () => {
  assert.deepEqual(S.normalize().audio, {
    deviceId: "",
    hideTrackNames: true,
    delayMs: 0,
  });
  assert.deepEqual(A.normalize({ deviceId: "default", delayMs: 2301 }), {
    deviceId: "",
    hideTrackNames: true,
    delayMs: 2000,
  });
  assert.deepEqual(A.normalize({ deviceId: "a\0b", delayMs: -234 }), {
    deviceId: "",
    hideTrackNames: true,
    delayMs: -230,
  });
  assert.deepEqual(A.normalize({ deviceId: 123, delayMs: "200" }), {
    deviceId: "",
    hideTrackNames: true,
    delayMs: 0,
  });
});
test("visual correction sign, tempo and bounds", () => {
  assert.equal(A.visualTime(1000, 200), 800);
  assert.equal(A.visualTime(1000, -200), 1200);
  assert.equal(A.visualTime(1000, 200, 1.25), 750);
  assert.equal(A.visualTime(100, 200), 0);
  assert.equal(A.visualTime(990, -200, 1, 1000), 1000);
  assert.equal(A.visualTime(1000, 0), 1000);
});
test("output enumeration excludes inputs and duplicates", () => {
  assert.deepEqual(
    A.devices([
      { kind: "audioinput", deviceId: "mic" },
      { kind: "audiooutput", deviceId: "default", label: "Default" },
      { kind: "audiooutput", deviceId: "a", label: "USB" },
      { kind: "audiooutput", deviceId: "a" },
      { kind: "audiooutput", deviceId: "b" },
    ]),
    [
      { deviceId: "", label: "Domyślne urządzenie systemowe" },
      { deviceId: "a", label: "USB" },
      { deviceId: "b", label: "Wyjście audio 2" },
    ],
  );
});
test("routing applies saved device to future audio context, switches and falls back", async () => {
  let context = null,
    events = [],
    calls = [];
  const r = A.createRouter(
    () => context,
    (x) => events.push(x),
  );
  await r.select("usb");
  assert.equal(events.at(-1).state, "pending");
  context = {
    async setSinkId(id) {
      calls.push(id);
      if (id === "missing") throw Error("missing");
    },
  };
  await r.apply();
  assert.equal(events.at(-1).deviceId, "usb");
  await r.select("missing");
  assert.equal(events.at(-1).state, "fallback");
  assert.equal(r.requested, "missing");
  assert.deepEqual(calls, ["usb", "missing", ""]);
  await r.select("");
  assert.equal(events.at(-1).state, "active");
});
test("routing reports unavailable API and unsuccessful fallback", async () => {
  let c = {},
    event;
  const r = A.createRouter(
    () => c,
    (x) => (event = x),
  );
  await r.select("usb");
  assert.equal(event.state, "unsupported");
  c = {
    setSinkId: async () => {
      throw Error("unavailable");
    },
  };
  await r.apply();
  assert.equal(event.state, "error");
});
test("routing serializes concurrent requests, only newest status wins", async () => {
  let release,
    events = [],
    calls = [];
  const c = {
    async setSinkId(id) {
      calls.push(id);
      if (id === "a") await new Promise((r) => (release = r));
    },
  };
  const r = A.createRouter(
    () => c,
    (x) => events.push(x),
  );
  const one = r.select("a");
  await Promise.resolve();
  const two = r.select("b"),
    three = r.select("c");
  release();
  await Promise.all([one, two, three]);
  assert.deepEqual(calls, ["a", "c"]);
  assert.deepEqual(events, [{ state: "active", deviceId: "c" }]);
});
test("audio preferences persist without changing queue/library settings", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kj-audio-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "settings.json"),
    s = S.createStore(file);
  await s.load();
  await s.update((v) => ({
    ...v,
    audio: { deviceId: "usb", hideTrackNames: false, delayMs: 350 },
    queue: { mode: "manual", seconds: 42 },
  }));
  const restored = S.createStore(file);
  await restored.load();
  assert.deepEqual(restored.get().audio, {
    deviceId: "usb",
    hideTrackNames: false,
    delayMs: 350,
  });
  assert.equal(restored.get().queue.mode, "manual");
  assert.equal(restored.get().library.doubleClick, "queue");
});
