"use strict";
const BreakMusic = (() => {
  // The list order is independent of the shuffled play order and playback history.
  function playlist(random = Math.random) {
    const tracks = [];
    let id = null,
      shuffle = false,
      bag = [],
      past = [],
      future = [];
    const position = () => tracks.findIndex((t) => t.id === id);
    function reset() {
      bag = [];
      past = [];
      future = [];
    }
    function select(next) {
      if (next !== id && id !== null) {
        past.push(id);
        if (past.length > 5000) past.shift();
      }
      id = next;
      future = [];
      bag = bag.filter((k) => k !== id);
    }
    function step(direction) {
      if (!tracks.length) return;
      if (!shuffle || tracks.length === 1) {
        id =
          tracks[(position() + direction + tracks.length) % tracks.length].id;
      } else if (direction < 0) {
        if (past.length) {
          future.push(id);
          id = past.pop();
        } else {
          future.push(id);
          id = tracks[(position() + tracks.length - 1) % tracks.length].id;
          bag = [];
        }
      } else if (future.length) {
        past.push(id);
        id = future.pop();
      } else {
        if (!bag.length) bag = tracks.map((t) => t.id).filter((k) => k !== id);
        select(bag[Math.floor(random() * bag.length)]);
      }
    }
    function insert(items, index = tracks.length) {
      if (tracks.length + items.length > 5000)
        throw Error("Playlista mieści do 5000 utworów.");
      tracks.splice(index, 0, ...items);
      if (id === null)
        id =
          tracks[shuffle ? Math.floor(random() * tracks.length) : 0]?.id ??
          null;
      reset();
    }
    function move(from, to) {
      if (from < 0 || from >= tracks.length || to < 0 || to > tracks.length)
        return;
      const [item] = tracks.splice(from, 1);
      tracks.splice(to > from ? to - 1 : to, 0, item);
    }
    function remove(index) {
      const [item] = tracks.splice(index, 1);
      if (item?.id === id) id = (tracks[index] || tracks[0])?.id ?? null;
      reset();
    }
    return {
      tracks,
      insert,
      move,
      remove,
      step,
      select,
      position,
      get current() {
        return tracks[position()];
      },
      get shuffle() {
        return shuffle;
      },
      set shuffle(value) {
        shuffle = !!value;
        reset();
      },
    };
  }

  function controller({ createAudio, notify, report, fadeMs = 380, random }) {
    const list = playlist(random);
    let enabled = false,
      wanted = false,
      blocked = false,
      volume = 0.35,
      device = "",
      phase = "idle";
    let media = null,
      source = null,
      fade = null,
      token = 0,
      opening = false,
      stopped = true;
    const broken = new Set();
    function cancelFade() {
      if (fade) {
        clearInterval(fade.timer);
        fade.resolve();
        fade = null;
      }
    }
    function ramp(to) {
      cancelFade();
      if (!media) return Promise.resolve();
      const a = media,
        from = a.volume,
        start = performance.now();
      if (a.paused || !fadeMs || Math.abs(from - to) < 0.001) {
        a.volume = to;
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        const timer = setInterval(() => {
          const f = Math.min(1, (performance.now() - start) / fadeMs);
          a.volume = Math.max(0, Math.min(1, from + (to - from) * f));
          if (f === 1) cancelFade();
        }, 16);
        fade = { timer, resolve };
      });
    }
    function dispose() {
      cancelFade();
      const old = media;
      media = null;
      source = null;
      opening = false;
      if (old) {
        old.onended = old.onerror = old.onplaying = null;
        old.pause();
        old.removeAttribute("src");
        old.load();
      }
    }
    async function route(a) {
      if (!a?.setSinkId) return;
      try {
        await a.setSinkId(device);
      } catch {
        if (a !== media) return;
        try {
          await a.setSinkId("");
        } catch {}
        report("Wybrane wyjście niedostępne. Używam domyślnego.");
      }
    }
    function failed(a, error) {
      if (a !== media) return;
      const bad = source;
      broken.add(bad);
      const name = list.tracks.find((t) => t.id === bad)?.title || "plik";
      dispose();
      if (error?.name === "NotAllowedError") {
        wanted = false;
        report("Naciśnij Odtwórz, aby uruchomić muzykę.");
        notify();
        return;
      }
      const available = list.tracks.filter((t) => !broken.has(t.id));
      if (!available.length) {
        wanted = false;
        report("Nie można odtworzyć plików. Sprawdź playlistę.");
        notify();
        return;
      }
      report("Pominięto: " + name);
      if (list.current?.id === bad) {
        list.step(1);
        if (broken.has(list.current.id)) list.select(available[0].id);
      }
      void sync();
    }
    async function sync() {
      const n = ++token;
      const change = source !== list.current?.id;
      const run = wanted && !blocked && !!list.current;
      if (media && (change || !run)) {
        await ramp(0);
        if (n !== token || !media) return;
        media.pause();
        if (change || stopped) dispose();
      }
      if (!run) {
        notify();
        return;
      }
      if (!media) {
        const a = (media = createAudio());
        source = list.current.id;
        a.volume = 0;
        a.preload = "auto";
        a.onended = () => {
          if (media !== a) return;
          dispose();
          list.step(1);
          void sync();
        };
        a.onerror = () => failed(a);
        a.onplaying = () => {
          if (a === media) {
            broken.clear();
            notify();
          }
        };
        a.src = list.current.url;
        if (device) await route(a);
        if (n !== token) return;
      }
      const a = media;
      if (a.paused || opening) {
        opening = true;
        try {
          await a.play();
        } catch (e) {
          if (n === token) failed(a, e);
          return;
        }
        if (n !== token) return;
        opening = false;
      }
      notify();
      void ramp(volume);
    }
    function waiting() {
      if (!blocked) return;
      blocked = false;
      void sync();
    }
    function beforeKaraoke() {
      blocked = true;
      return sync();
    }
    function queuePhase(next, external = false) {
      const state = next + (external ? ":external" : "");
      if (state === phase) return;
      phase = state;
      if (external && ["loading", "waiting", "starting", "playing"].includes(next))
        void beforeKaraoke();
      else if (["idle", "waiting", "error"].includes(next)) waiting();
    }
    function play(id) {
      if (id) list.select(id);
      wanted = true;
      stopped = false;
      broken.clear();
      void sync();
    }
    function pause(stop = false) {
      wanted = false;
      stopped = stop;
      void sync();
    }
    function setEnabled(value) {
      enabled = value;
      if (enabled) play();
      else pause();
    }
    function setVolume(value) {
      volume = Math.min(1, Math.max(0, value));
      if (
        media &&
        wanted &&
        !blocked &&
        source === list.current?.id &&
        !opening
      ) {
        cancelFade();
        media.volume = volume;
      }
    }
    function restore(data) {
      list.shuffle = data.shuffle;
      list.insert(data.tracks);
      volume = data.volume;
      enabled = wanted = data.enabled;
      stopped = !enabled;
      void sync();
    }
    return {
      list,
      restore,
      waiting,
      beforeKaraoke,
      queuePhase,
      play,
      pause,
      setEnabled,
      setVolume,
      output(id) {
        device = id || "";
        if (media) void route(media);
      },
      insert(items, at) {
        list.insert(items, at);
        if (!media && wanted) void sync();
        else notify();
      },
      remove(index) {
        const current = list.current;
        list.remove(index);
        if (current !== list.current) void sync();
        else notify();
      },
      step(dir) {
        list.step(dir);
        if (list.tracks.length === 1) dispose();
        void sync();
      },
      state() {
        return {
          enabled,
          volume,
          shuffle: list.shuffle,
          ids: list.tracks.map((t) => t.id),
        };
      },
      get blocked() {
        return blocked;
      },
      get wanted() {
        return wanted;
      },
      get playing() {
        return !!media && !media.paused;
      },
      get stopped() {
        return stopped;
      },
    };
  }
  return { playlist, controller };
})();
if (typeof module !== "undefined") module.exports = BreakMusic;
