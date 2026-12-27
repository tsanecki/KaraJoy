const { test } = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../src/queue.js"),
  S = require("../src/settings.cjs");
const fs = require("node:fs/promises"),
  os = require("node:os"),
  path = require("node:path");
const song = (id) => ({
  id,
  artist: "Artist",
  title: "Song " + id,
  format: "KJ",
});
function fixture(p = {}) {
  let t = 0,
    mode = p.mode || "auto",
    seconds = p.seconds ?? 20,
    loaded = [],
    played = [],
    paused = 0,
    events = [];
  const q = Q.create({
    now: () => t,
    prefs: () => ({ mode, seconds }),
    load: async (x) => {
      loaded.push(x);
      if (p.bad === x.songId) throw Error("missing");
    },
    play: async (x) => {
      played.push(x);
      if (p.playError) throw Error("play failed");
    },
    pause: () => paused++,
    change: (s) => events.push(s),
  });
  return {
    q,
    loaded,
    played,
    events,
    advance: async (ms) => {
      t += ms;
      await q.tick();
    },
    setMode: (m) => (mode = m),
  };
}
test("queue settings default and normalized values", () => {
  assert.deepEqual(Q.preferences(), {
    mode: "auto",
    seconds: 20,
    tickerCurrent: false,
    tickerNext: 0,
    tickerFrequency: "often",
    tickerPosition: "bottom",
    pauseDisplay: "logo",
    autoStartFirst: false,
    backgroundConversion: true,
    conversionPriority: "medium",
  });
  assert.deepEqual(Q.preferences({ mode: "manual", seconds: 999 }), {
    mode: "manual",
    seconds: 120,
    tickerCurrent: false,
    tickerNext: 0,
    tickerFrequency: "often",
    tickerPosition: "bottom",
    pauseDisplay: "logo",
    autoStartFirst: false,
    backgroundConversion: true,
    conversionPriority: "medium",
  });
  assert.deepEqual(Q.performance({ singer: "  Ada ", rate: 999, key: -9 }), {
    singer: "Ada",
    rate: 125,
    key: -6,
  });
  assert.deepEqual(S.normalize({ lyrics: { guide: "ball" } }).queue, {
    mode: "auto",
    seconds: 20,
    tickerCurrent: false,
    tickerNext: 0,
    tickerFrequency: "often",
    tickerPosition: "bottom",
    pauseDisplay: "logo",
    autoStartFirst: false,
    backgroundConversion: true,
    conversionPriority: "medium",
  });
  assert.equal(Q.preferences({ pauseDisplay: "other" }).pauseDisplay, "logo");
  assert.equal(Q.preferences({ autoStartFirst: true }).autoStartFirst, true);
  assert.equal(Q.preferences({ autoStartFirst: "true" }).autoStartFirst, false);
});
test("20 second countdown starts after load; first and subsequent shows apply individual values", async () => {
  const { q, played, loaded, advance } = fixture();
  q.add(song("a"), { singer: "Ada", rate: 87, key: 2 });
  q.add(song("b"), { singer: "Jan", rate: 115, key: -3 });
  await q.next();
  assert.equal(q.snapshot().remaining, 20);
  await advance(19999);
  assert.equal(q.snapshot().remaining, 1);
  assert.equal(played.length, 0);
  await advance(1);
  assert.equal(q.phase(), "playing");
  assert.deepEqual(
    [played[0].singer, played[0].rate, played[0].key],
    ["Ada", 87, 2],
  );
  await q.next();
  assert.equal(q.snapshot().remaining, 20);
  await advance(20000);
  assert.equal(played[1].singer, "Jan");
  assert.equal(loaded.length, 2);
  await q.next();
  assert.equal(q.phase(), "idle");
});
test("manual mode never auto plays and PLAY starts exactly once", async () => {
  const { q, played, advance } = fixture({ mode: "manual" });
  q.add(song("a"));
  await q.next();
  assert.equal(q.snapshot().remaining, null);
  await advance(100000);
  assert.equal(played.length, 0);
  await Promise.all([q.start(), q.start()]);
  assert.equal(played.length, 1);
  assert.equal(q.phase(), "playing");
});
test("immediate first playback applies only to the requested performance", async () => {
  for (const mode of ["auto", "manual"]) {
    const { q, played } = fixture({ mode });
    q.add(song("a"));
    q.add(song("b"));
    await q.next({ playImmediately: true });
    assert.equal(q.phase(), "playing");
    assert.deepEqual(played.map((entry) => entry.songId), ["a"]);
    await q.next();
    assert.equal(q.phase(), "waiting");
    assert.equal(q.snapshot().remaining, mode === "auto" ? 20 : null);
    assert.equal(played.length, 1);
  }
  const { q, played } = fixture();
  q.add({ ...song("ext:manual"), format: "EXTERNAL" });
  await q.next({ playImmediately: true });
  assert.equal(q.phase(), "waiting");
  assert.equal(played.length, 0);
});
test("early PLAY and stopping a countdown cancel timer and preserve pending item", async () => {
  const { q, played, advance } = fixture();
  q.add(song("a"));
  q.add(song("b"));
  await q.next();
  await advance(2000);
  q.stop();
  await advance(20000);
  assert.equal(played.length, 0);
  assert.equal(q.snapshot().pending[0].songId, "a");
  await q.next();
  await q.start();
  await advance(30000);
  assert.equal(played.length, 1);
});
test("duplicates, order, editing and deletion are independent", () => {
  const { q } = fixture();
  q.add(song("a"), { singer: "Ada" });
  q.add(song("a"), { singer: "Jan" });
  q.add(song("b"));
  const [a, b, c] = q.snapshot().pending;
  q.edit(b.id, { rate: 95, key: -2 });
  q.move(c.id, -1);
  q.remove(a.id);
  assert.deepEqual(
    q.snapshot().pending.map((x) => [x.songId, x.singer, x.rate, x.key]),
    [
      ["b", "", 100, 0],
      ["a", "Jan", 95, -2],
    ],
  );
});
test("load error halts automatic advance; skip or retry explicitly", async () => {
  const { q, played, advance } = fixture({ bad: "a" });
  q.add(song("a"));
  q.add(song("b"));
  await q.next();
  assert.equal(q.phase(), "error");
  assert.equal(q.snapshot().error, "missing");
  await advance(60000);
  assert.equal(played.length, 0);
  await q.retry();
  assert.equal(q.phase(), "error");
  await q.next();
  await advance(20000);
  assert.equal(q.phase(), "playing");
  assert.equal(played[0].songId, "b");
});
test("play error leaves announcement and stops queue", async () => {
  const { q, advance } = fixture({ playError: true });
  q.add(song("a"));
  await q.next();
  await advance(20000);
  assert.equal(q.phase(), "error");
  assert.equal(q.snapshot().error, "play failed");
});
test("announcement payload sanitized and hidden during playback", () => {
  assert.deepEqual(
    Q.announcement({
      phase: "waiting",
      artist: " A ",
      title: " T ",
      singer: " S ",
      remaining: 20,
    }),
    { phase: "waiting", artist: "A", title: "T", singer: "S", remaining: 20 },
  );
  assert.equal(Q.announcement({ phase: "playing" }), null);
  assert.equal(
    Q.announcement({ phase: "waiting", remaining: null }).remaining,
    null,
  );
});
test("queue preferences persisted with other settings", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kj-q-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, "settings.json"),
    s = S.createStore(file);
  await s.update((v) => ({
    ...v,
    queue: {
      mode: "manual", seconds: 42, autoStartFirst: true, pauseDisplay: "song",
      tickerCurrent: true, tickerNext: 4, tickerPosition: "top", tickerFrequency: "rare",
    },
    lyrics: { guide: "both" },
  }));
  const r = S.createStore(file);
  await r.load();
  assert.deepEqual(r.get().queue, {
    mode: "manual",
    seconds: 42,
    tickerCurrent: true,
    tickerNext: 4,
    tickerFrequency: "rare",
    tickerPosition: "top",
    pauseDisplay: "song",
    autoStartFirst: true,
    backgroundConversion: true,
    conversionPriority: "medium",
  });
  assert.equal(r.get().lyrics.guide, "both");
});
test("settings change applies to next announcement, not current countdown", async () => {
  const { q, advance, setMode, played } = fixture();
  q.add(song("a"));
  q.add(song("b"));
  await q.next();
  setMode("manual");
  await advance(20000);
  assert.equal(played.length, 1);
  await q.next();
  assert.equal(q.snapshot().remaining, null);
});
test("drag reorder inserts before or after by performance ID and preserves duplicates and settings", () => {
  const { q } = fixture();
  q.add(song("a"), { singer: "Ada", rate: 89, key: 3 });
  q.add(song("a"), { singer: "Jan", rate: 110, key: -1 });
  q.add(song("c"));
  q.add(song("d"));
  const [a, b, c, d] = q.snapshot().pending;
  assert.equal(q.reorder(d.id, a.id, "before"), true);
  assert.deepEqual(
    q.snapshot().pending.map((x) => x.id),
    [d.id, a.id, b.id, c.id],
  );
  assert.equal(q.reorder(a.id, c.id, "after"), true);
  assert.deepEqual(q.snapshot().pending, [d, b, c, a]);
  assert.equal(q.reorder(a.id, 99, "before"), false);
  assert.equal(q.reorder(a.id, a.id, "before"), false);
  assert.equal(q.reorder(b.id, a.id, "invalid"), false);
});
test("defer swaps preview with next only, restarts countdown and restores individual settings", async () => {
  const { q, loaded, played, advance } = fixture();
  q.add(song("a"), { singer: "Ada", rate: 89, key: 3 });
  q.add(song("b"), { singer: "Jan", rate: 110, key: -1 });
  q.add(song("c"));
  const [a, b, c] = q.snapshot().pending;
  await q.next();
  await advance(19000);
  await q.defer();
  assert.deepEqual(q.snapshot().current, b);
  assert.deepEqual(q.snapshot().pending, [a, c]);
  assert.equal(q.snapshot().remaining, 20);
  await advance(1000);
  assert.equal(played.length, 0);
  await advance(19000);
  assert.deepEqual(played, [b]);
  await q.next();
  assert.deepEqual(q.snapshot().current, a);
  await q.start();
  assert.deepEqual(played, [b, a]);
  assert.deepEqual(loaded, [a, b, a]);
});
test("manual defer and repeated deferrals keep all entries; next during preview also defers", async () => {
  const { q, played, advance } = fixture({ mode: "manual" });
  q.add(song("a"));
  q.add(song("b"));
  const [a, b] = q.snapshot().pending;
  await q.next();
  await q.defer();
  assert.deepEqual(q.snapshot().current, b);
  await q.next();
  assert.deepEqual(q.snapshot().current, a);
  assert.deepEqual(q.snapshot().pending, [b]);
  await advance(90000);
  assert.equal(played.length, 0);
  await q.start();
  await q.next();
  assert.equal(await q.defer(), false);
  assert.deepEqual(q.snapshot().current, b);
  await q.start();
  assert.equal(await q.next(), false);
  assert.deepEqual(q.snapshot().current, null);
});
test("defer is locked during asynchronous loading and pending reorder never moves active item", async () => {
  let resolve;
  const q = Q.create({
    prefs: () => ({ mode: "manual" }),
    load: () => new Promise((r) => (resolve = r)),
    play: async () => {},
    pause: () => {},
  });
  q.add(song("a"));
  q.add(song("b"));
  q.add(song("c"));
  const [a, b, c] = q.snapshot().pending;
  const first = q.next();
  assert.equal(await q.defer(), false);
  assert.equal(q.reorder(a.id, b.id), false);
  assert.equal(q.reorder(c.id, b.id), true);
  resolve();
  await first;
  const second = q.defer();
  assert.equal(await q.defer(), false);
  resolve();
  await second;
  assert.deepEqual(q.snapshot().current, c);
  assert.deepEqual(q.snapshot().pending, [a, b]);
});

test("defer during playback stops current and reloads next, preserving identity and settings", async () => {
  const { q, loaded, played, advance, events } = fixture();
  q.add(song("a"), { singer: "Ada", rate: 88, key: 2 });
  q.add(song("b"), { singer: "Jan", rate: 105, key: -1 });
  q.add(song("c"));
  const [a, b, c] = q.snapshot().pending;
  await q.next();
  await q.start();
  assert.equal(q.phase(), "playing");
  assert.equal(await q.defer(), true);
  assert.deepEqual(q.snapshot().current, b);
  assert.deepEqual(q.snapshot().pending, [a, c]);
  assert.equal(q.snapshot().remaining, 20);
  assert.equal(events.at(-2).phase, "loading");
  assert.deepEqual(played, [a]);
  await advance(20000);
  assert.deepEqual(played, [a, b]);
  await q.next();
  assert.deepEqual(loaded, [a, b, a]);
  await q.start();
  assert.deepEqual(played, [a, b, a]);
});
test("defer during paused or playing queue has identical semantics in manual mode; last item cannot be deferred", async () => {
  const { q, played, advance } = fixture({ mode: "manual" });
  q.add(song("a"));
  q.add(song("b"));
  const [a, b] = q.snapshot().pending;
  await q.next();
  await q.start();
  await q.defer();
  assert.deepEqual(q.snapshot().current, b);
  assert.deepEqual(q.snapshot().pending, [a]);
  await advance(120000);
  assert.deepEqual(played, [a]);
  await q.start();
  await q.next();
  await q.start();
  const before = q.snapshot();
  assert.equal(await q.defer(), false);
  assert.deepEqual(q.snapshot(), before);
});
test("deferral pauses before loading, blocks double clicks and does not discard on load failure", async () => {
  let calls = [],
    release;
  const q = Q.create({
    prefs: () => ({ mode: "manual" }),
    pause: () => calls.push("pause"),
    load: async (p) => {
      calls.push("load:" + p.songId);
      if (p.songId === "b") {
        await new Promise((r) => (release = r));
        throw Error("missing");
      }
    },
    play: async () => calls.push("play"),
  });
  q.add(song("a"));
  q.add(song("b"));
  const [a, b] = q.snapshot().pending;
  await q.next();
  await q.start();
  const next = q.defer();
  assert.deepEqual(calls.slice(-2), ["pause", "load:b"]);
  assert.equal(q.phase(), "loading");
  assert.equal(await q.defer(), false);
  release();
  await next;
  assert.equal(q.phase(), "error");
  assert.deepEqual(q.snapshot().current, b);
  assert.deepEqual(q.snapshot().pending, [a]);
});

test('external performances persist and wait for explicit completion even in automatic mode',async()=>{
 let clock=0,loads=0,plays=0;
 const q=Q.create({now:()=>clock,load:async()=>{loads++;},play:async()=>{plays++;},pause(){},prefs:()=>({mode:'auto',seconds:0})});
 q.add({id:'ext:test-1',title:'External song',artist:'',format:'EXTERNAL'},{singer:'Singer'});
 assert.equal(Q.session(q.saved()).entries[0].format,'EXTERNAL');
 await q.next();assert.equal(q.phase(),'waiting');assert.equal(q.snapshot().remaining,null);
 clock=1000000;await q.tick();assert.equal(q.phase(),'waiting');assert.equal(plays,0);assert.equal(loads,1);
 await q.start();await q.next();assert.equal(q.phase(),'idle');assert.equal(plays,1);
});

test('shuffle preserves current performance and every queued item while separating singers',async()=>{
 for(let attempt=0;attempt<30;attempt++){
  const q=Q.create({load:async()=>{},play:async()=>{},pause(){},prefs:()=>({mode:'manual'})});
  q.add(song('current'),{singerId:'a',singer:'Anna'});await q.next();
  for(const [i,singer] of ['a','a','b','b','c','c'].entries())q.add(song(String(i)),{singerId:singer,singer});
  const current=q.snapshot().current,ids=q.snapshot().pending.map(p=>p.id).sort();
  assert.equal(q.shuffle(),true);assert.deepEqual(q.snapshot().current,current);
  assert.deepEqual(q.snapshot().pending.map(p=>p.id).sort(),ids);
  const all=[current,...q.snapshot().pending];for(let i=1;i<all.length;i++)assert.notEqual(all[i].singerId,all[i-1].singerId);
  assert.equal(q.saved().entries.length,7);
 }
});
test('shuffle tolerates unavoidable repetitions and treats normalized names as one singer',()=>{
 const q=Q.create({pause(){}});
 assert.equal(q.shuffle(),false);
 for(const [i,singer] of [' Anna ','ANNA','anna','Bob'].entries())q.add(song(String(i)),{singer});
 q.shuffle();const names=q.snapshot().pending.map(x=>x.singer.toLowerCase());
 assert.equal(names.slice(1).filter((x,i)=>x===names[i]).length,1);
});
