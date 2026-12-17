const test = require("node:test"),
  assert = require("node:assert/strict"),
  { create } = require("../src/audio-mixer.js");
class Audio extends EventTarget {
  constructor() {
    super();
    this.paused = true;
    this.seeking = false;
    this.ended = false;
    this.readyState = 4;
    this.duration = 100;
    this.currentTime = 0;
    this.playbackRate = 1;
    this.volume = 1;
    this.muted = false;
    this.src = "";
  }
  emit(name) {
    this.dispatchEvent(new Event(name));
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
  removeAttribute() {
    this.src = "";
  }
  load() {
    this.released = true;
  }
}
function graph() {
  const sources = [],
    gains = [];
  return {
    sources,
    gains,
    createMediaElementSource(audio) {
      const n = {
        audio,
        connect(target) {
          this.target = target;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      sources.push(n);
      return n;
    },
    createGain() {
      const n = {
        gain: { value: 1 },
        connect(target) {
          this.target = target;
        },
        disconnect() {
          this.disconnected = true;
        },
      };
      gains.push(n);
      return n;
    },
  };
}
function setup() {
  const master = new Audio(),
    others = [],
    errors = [],
    changes = [];
  const m = create(master, {
    makeAudio: () => {
      const a = new Audio();
      others.push(a);
      return a;
    },
    onError: (e) => errors.push(e),
    onChange: (a) => changes.push(a),
  });
  const tracks = [
    { url: "a", name: "Instrumental" },
    { url: "b", name: "Vocal" },
    { url: "c", name: "Backing" },
  ];
  m.load(tracks);
  return { master, others, m, tracks, errors, changes };
}
test("first track is default, multiple checkboxes and never zero selected", () => {
  const { m, master, others } = setup();
  assert.deepEqual(m.selected, [0]);
  assert.equal(m.select(0, false), false);
  assert.equal(m.select(1, true), true);
  assert.deepEqual(m.selected, [0, 1]);
  assert.equal(master.volume, 0.4);
  assert.equal(others[0].volume, 0.4);
  m.select(0, false);
  assert.equal(master.muted, true);
  assert.equal(others[0].volume, 0.8);
  assert.equal(m.select(1, false), false);
  assert.equal(m.select(8, true), false);
});
test("mix sources share bus, gain and volume; removing track disconnects source", () => {
  const { m, master, others } = setup();
  m.select(1, true);
  const c = graph(),
    bus = m.connect(c);
  assert.equal(c.sources.length, 2);
  assert.equal(c.sources[0].target.target, bus);
  assert.equal(c.sources[1].target.target, bus);
  assert.equal(c.sources[0].target.gain.value, 0.4);
  assert.equal(c.sources[1].target.gain.value, 0.4);
  m.select(0, false);
  assert.equal(c.sources[0].target.gain.value, 0);
  assert.equal(master.muted, false);
  m.setVolume(0.6);
  assert.equal(c.sources[1].target.gain.value, 0.6);
  m.select(2, true);
  assert.equal(c.sources[2].target.gain.value, 0.3);
  m.select(1, false);
  assert.equal(c.sources[1].disconnected, true);
  assert.equal(others[0].released, true);
  assert.equal(c.sources[2].target.gain.value, 0.6);
  assert.equal(m.connect(c), bus);
});
test("followers track play, pause, seek, rate, drift, shorter duration and end", async () => {
  const { m, master, others } = setup();
  m.select(1, true);
  const a = others[0];
  master.currentTime = 10;
  await master.play();
  master.emit("playing");
  await Promise.resolve();
  assert.equal(a.paused, false);
  assert.equal(a.currentTime, 10);
  master.currentTime = 11;
  a.currentTime = 10.4;
  m.sync();
  assert.equal(a.currentTime, 11);
  master.playbackRate = 1.2;
  master.emit("ratechange");
  assert.equal(a.playbackRate, 1.2);
  master.seeking = true;
  master.emit("seeking");
  assert.equal(a.paused, true);
  master.currentTime = 32;
  master.seeking = false;
  master.emit("seeked");
  await Promise.resolve();
  assert.equal(a.currentTime, 32);
  assert.equal(a.paused, false);
  master.pause();
  master.emit("pause");
  assert.equal(a.paused, true);
  await master.play();
  master.emit("playing");
  await Promise.resolve();
  a.duration = 35;
  master.currentTime = 40;
  m.sync();
  assert.equal(a.paused, true);
  master.ended = true;
  master.emit("ended");
  assert.equal(a.paused, true);
});
test("secondary decode error removes only failed stem, new song clears old sources", () => {
  const { m, master, others, errors } = setup();
  m.select(1, true);
  m.select(0, false);
  others[0].error = { message: "decode" };
  others[0].emit("error");
  assert.deepEqual(m.selected, [0]);
  assert.match(errors[0], /Vocal.*decode/);
  assert.equal(master.muted, false);
  m.select(2, true);
  m.load([{ url: "new" }]);
  assert.equal(others[1].released, true);
  assert.deepEqual(m.selected, [0]);
  assert.equal(master.src, "new");
});
test("secondary buffering or seeking mutes it without changing master clock", () => {
  const { m, master, others } = setup();
  m.select(1, true);
  const c = graph();
  m.connect(c);
  const a = others[0];
  master.currentTime = 5;
  a.seeking = true;
  a.emit("seeking");
  assert.equal(c.sources[1].target.gain.value, 0);
  a.seeking = false;
  a.currentTime = 5;
  a.emit("seeked");
  assert.equal(c.sources[1].target.gain.value, 0.4);
  assert.equal(master.currentTime, 5);
});
test("individual levels in fallback preserve other stems, mute and restore", () => {
  const { m, master, others } = setup();
  m.select(1, true);
  assert.deepEqual(m.trackVolumes, [1, 1, 1]);
  assert.equal(m.setTrackVolume(1, 0.25), true);
  assert.equal(master.volume, 0.4);
  assert.equal(others[0].volume, 0.1);
  m.setTrackVolume(1, 0);
  assert.equal(others[0].volume, 0);
  assert.deepEqual(m.selected, [0, 1]);
  m.setTrackVolume(1, 0.6);
  m.select(1, false);
  m.select(1, true);
  assert.equal(others[1].volume, 0.24);
  m.setVolume(0.5);
  assert.equal(master.volume, 0.25);
  assert.equal(others[1].volume, 0.15);
});
test("individual levels carry into Web Audio, survive seek and toggle, reset on new song", () => {
  const { m, master, others, tracks } = setup();
  m.select(1, true);
  m.setTrackVolume(0, 0.5);
  m.setTrackVolume(1, 0.25);
  const c = graph();
  m.connect(c);
  assert.equal(c.sources[0].target.gain.value, 0.2);
  assert.equal(c.sources[1].target.gain.value, 0.1);
  m.setTrackVolume(1, 0.75);
  assert.equal(c.sources[0].target.gain.value, 0.2);
  assert.ok(Math.abs(c.sources[1].target.gain.value - 0.3) < 1e-10);
  others[0].seeking = true;
  others[0].emit("seeking");
  assert.equal(c.sources[1].target.gain.value, 0);
  others[0].seeking = false;
  others[0].emit("seeked");
  assert.ok(Math.abs(c.sources[1].target.gain.value - 0.3) < 1e-10);
  m.select(1, false);
  m.select(1, true);
  assert.ok(Math.abs(c.sources[2].target.gain.value - 0.3) < 1e-10);
  m.load(tracks);
  assert.deepEqual(m.trackVolumes, [1, 1, 1]);
  assert.equal(c.sources[0].target.gain.value, 0.8);
});
test("individual level validation clamps values and rejects invalid indices", () => {
  const { m } = setup();
  assert.equal(m.setTrackVolume(0, -1), true);
  assert.equal(m.trackVolumes[0], 0);
  assert.equal(m.setTrackVolume(0, 2), true);
  assert.equal(m.trackVolumes[0], 1);
  assert.equal(m.setTrackVolume(0, NaN), false);
  assert.equal(m.setTrackVolume(0, Infinity), false);
  assert.equal(m.setTrackVolume(-1, 0.5), false);
  assert.equal(m.setTrackVolume(3, 0.5), false);
  const copy = m.trackVolumes;
  copy[0] = 0;
  assert.equal(m.trackVolumes[0], 1);
});
