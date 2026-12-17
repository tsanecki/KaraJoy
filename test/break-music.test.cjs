const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { setTimeout: wait } = require("node:timers/promises");
const Music = require("../src/break-player.js"),
  Files = require("../src/break-files.cjs");
const tracks = ["a", "b", "c", "d"].map((id) => ({
  id,
  title: id,
  url: "kjmedia://break/" + id,
}));
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kj-break-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return {
    dir,
    store: () => Files.createStore(path.join(dir, "break-playlist.json")),
  };
}
test("Playlist survives restart with duplicates, order, shuffle, automatic mode and zero volume", (t) => {
  const { dir, store } = fixture(t),
    s = store();
  assert.equal(s.load().enabled, false);
  const a = path.join(dir, "Łódź 01.OGG"),
    b = path.join(dir, "two.mp3");
  const items = s.add([
    a,
    b,
    a,
    "relative.mp3",
    path.join(dir, "fake.mp3.exe"),
  ]);
  assert.equal(items.length, 3);
  assert.throws(() => s.save({ ids: ["not-registered"] }));
  s.save({
    ids: [items[1].id, items[0].id, items[2].id],
    volume: 0,
    shuffle: true,
    enabled: true,
  });
  const data = store().load();
  assert.deepEqual(
    data.tracks.map((i) => i.title),
    ["two.mp3", "Łódź 01.OGG", "Łódź 01.OGG"],
  );
  assert.deepEqual([data.volume, data.shuffle, data.enabled], [0, true, true]);
  assert.ok(data.tracks.every((i) => !i.url.includes(dir)));
});
test("Only registered local music can be streamed, with range and missing-file handling", async (t) => {
  const { dir, store } = fixture(t),
    s = store(),
    p = path.join(dir, "audio.mp3");
  fs.writeFileSync(p, "0123456789");
  const [a] = s.add([p]);
  const read = (range, url = a.url) =>
    s.stream(
      new Request(url, { headers: range ? { range } : {} }),
      new URL(url),
    );
  const result = await read("bytes=2-5");
  assert.equal(result.status, 206);
  assert.equal(result.headers.get("content-type"), "audio/mpeg");
  assert.equal(await result.text(), "2345");
  assert.equal(await (await read("bytes=-2")).text(), "89");
  assert.equal((await read("bytes=20-")).status, 416);
  assert.equal((await read(null, "kjmedia://break/unknown")).status, 404);
  fs.unlinkSync(p);
  assert.equal((await read()).status, 404);
});
test("Insertion and moving either way retain the active track; removal selects its successor", () => {
  const l = Music.playlist();
  l.insert([tracks[0], tracks[3]]);
  l.insert(tracks.slice(1, 3), 1);
  assert.deepEqual(l.tracks, tracks);
  l.move(0, 4);
  assert.equal(l.position(), 3);
  l.move(3, 0);
  assert.deepEqual(l.tracks, tracks);
  l.remove(0);
  assert.equal(l.current.id, "b");
  l.step(-1);
  assert.equal(l.current.id, "d");
  l.step(1);
  assert.equal(l.current.id, "b");
});
test("Shuffle visits each track once per cycle and Previous follows history", () => {
  const l = Music.playlist(() => 0.51);
  l.insert(tracks);
  l.shuffle = true;
  const played = [l.current.id];
  for (let i = 1; i < tracks.length; i++) {
    l.step(1);
    played.push(l.current.id);
  }
  assert.equal(new Set(played).size, 4);
  l.step(-1);
  assert.equal(l.current.id, played[2]);
  l.step(1);
  assert.equal(l.current.id, played[3]);
  l.step(1);
  assert.notEqual(l.current.id, played[3]);
});
function setup(enabled = true, fadeMs = 0) {
  const media = [],
    messages = [];
  const player = Music.controller({
    createAudio() {
      const a = {
        paused: true,
        currentTime: 0,
        volume: 0,
        play() {
          this.paused = false;
          return Promise.resolve();
        },
        pause() {
          this.paused = true;
        },
        removeAttribute() {},
        load() {},
        setSinkId(id) {
          this.sinkId = id;
        },
      };
      media.push(a);
      return a;
    },
    notify() {},
    report: (s) => messages.push(s),
    fadeMs,
  });
  player.restore({ enabled, volume: 0.6, tracks, shuffle: false });
  return { player, media, messages };
}
test("Startup, pause and queue transitions preserve position; Stop resets", async () => {
  const { player: p, media } = setup();
  const a = media[0];
  a.currentTime = 47;
  p.output("speakers");
  assert.equal(a.sinkId, "speakers");
  await p.beforeKaraoke();
  assert.ok(a.paused);
  assert.equal(a.volume, 0);
  p.queuePhase("playing");
  p.queuePhase("loading");
  assert.ok(a.paused);
  p.queuePhase("waiting");
  await wait(0);
  assert.equal(a.paused, false);
  assert.equal(a.currentTime, 47);
  assert.equal(a.volume, 0.6);
  p.pause();
  await wait(0);
  await p.beforeKaraoke();
  p.waiting();
  assert.ok(a.paused);
  p.play();
  await wait(0);
  assert.equal(media.length, 1);
  p.pause(true);
  await wait(0);
  p.play();
  assert.equal(media[1].currentTime, 0);
});
test("Disabled startup, manual operation and automatic play after adding first track", async () => {
  const { player: p, media } = setup(false);
  assert.equal(media.length, 0);
  while (p.list.current) p.remove(0);
  p.setEnabled(true);
  p.insert([tracks[0]]);
  await wait(0);
  assert.ok(p.playing);
  p.setEnabled(false);
  await wait(0);
  assert.ok(!p.playing);
  p.play();
  await wait(0);
  assert.ok(p.playing);
  media.at(-1).onended();
  await wait(0);
  assert.ok(p.playing);
});
test("Failed tracks are skipped and an all-missing playlist does not spin", async () => {
  const { player: p, media, messages } = setup();
  for (let i = 0; i < 4; i++) {
    media.at(-1).onerror();
    await wait(0);
  }
  assert.equal(media.length, 4);
  assert.ok(!p.wanted);
  assert.match(messages.at(-1), /Sprawdź/);
  p.play();
  await wait(0);
  assert.ok(p.playing);
});
test("Fades finish at zero before karaoke and settle at user volume after resuming", async () => {
  const { player: p, media } = setup(true, 35);
  await wait(100);
  assert.equal(media[0].volume, 0.6);
  const done = p.beforeKaraoke();
  assert.ok(!media[0].paused);
  await done;
  assert.equal(media[0].volume, 0);
  assert.equal(media[0].paused, true);
  p.waiting();
  await wait(100);
  assert.equal(media[0].volume, 0.6);
  p.pause();
  p.play();
  await wait(90);
  assert.equal(media[0].paused, false);
});
test("Shuffle can start on a different first track after restart", () => {
  const list = Music.playlist(() => 0.61);
  list.shuffle = true;
  list.insert(tracks);
  assert.equal(list.current.id, "c");
});
test("Saving volume during a pending file import does not invalidate imported IDs", (t) => {
  const { dir, store } = fixture(t),
    s = store();
  const [a] = s.add([path.join(dir, "one.mp3")]);
  s.save({ ids: [], volume: 0.6 });
  s.save({ ids: [a.id], volume: 0.6 });
  assert.equal(store().load().tracks[0].title, "one.mp3");
});

test('EXT announcement mutes break music immediately and the next native announcement restores it',async()=>{
 const {player:p,media}=setup(),a=media[0];
 a.currentTime=47;
 p.queuePhase('waiting');
 await wait(0);
 assert.equal(a.paused,false);
 p.queuePhase('waiting',true);
 await wait(0);
 assert.equal(p.blocked,true);assert.equal(a.paused,true);assert.equal(a.volume,0);
 p.queuePhase('waiting',true);
 assert.equal(a.paused,true);
 p.queuePhase('waiting',false);
 await wait(0);
 assert.equal(a.paused,false);assert.equal(a.currentTime,47);assert.equal(a.volume,.6);
 p.queuePhase('waiting',true);await wait(0);
 p.queuePhase('idle');await wait(0);assert.equal(a.paused,false);
});
