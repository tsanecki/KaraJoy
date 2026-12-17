/* One stable master transport (track 0), selected stems share a stereo mix.
 * Secondary media elements are aligned to the master, not independent clocks. */
const KaraMixer = (() => {
  const driftLimit = 0.1;
  function create(
    master,
    {
      makeAudio = () => document.createElement("audio"),
      onError = () => {},
      onChange = () => {},
    } = {},
  ) {
    let tracks = [],
      trackVolumes = [],
      selected = new Set(),
      followers = new Map(),
      volume = 0.8,
      context = null,
      bus = null,
      masterGain = null,
      blocked = false;
    function active() {
      return (
        !blocked &&
        !master.paused &&
        !master.seeking &&
        !master.ended &&
        master.readyState >= 2
      );
    }
    function gainFor(e) {
      const source = context.createMediaElementSource(e),
        gain = context.createGain();
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(bus);
      return { source, gain };
    }
    function updateLevels() {
      const level = (i) =>
        selected.has(i) ? (volume * trackVolumes[i]) / selected.size : 0;
      if (bus) {
        master.muted = false;
        master.volume = 1;
        masterGain.gain.gain.value = level(0);
        for (const [i, f] of followers) {
          f.audio.muted = false;
          f.audio.volume = 1;
          f.graph.gain.gain.value =
            !f.audio.seeking && f.audio.readyState >= 2 ? level(i) : 0;
        }
      } else {
        master.volume = level(0);
        master.muted = !selected.has(0);
        for (const [i, f] of followers) {
          f.audio.volume = level(i);
          f.audio.muted =
            !selected.has(i) || f.audio.seeking || f.audio.readyState < 2;
        }
      }
    }
    function connect(ctx) {
      if (bus) return bus;
      context = ctx;
      bus = ctx.createGain();
      masterGain = gainFor(master);
      for (const f of followers.values()) f.graph = gainFor(f.audio);
      updateLevels();
      return bus;
    }
    function stopFollower(f) {
      f.audio.pause();
    }
    function stopAll() {
      for (const f of followers.values()) stopFollower(f);
    }
    function drop(i) {
      const f = followers.get(i);
      if (!f) return;
      followers.delete(i);
      stopFollower(f);
      f.graph?.source.disconnect();
      f.graph?.gain.disconnect();
      f.audio.removeAttribute("src");
      f.audio.load();
    }
    function align(f, force = false) {
      const e = f.audio;
      if (e.readyState < 1) return false;
      const t = master.currentTime;
      if (Number.isFinite(e.duration) && t >= e.duration) {
        e.pause();
        return false;
      }
      e.preservesPitch = true;
      e.playbackRate = master.playbackRate;
      if (!e.seeking && (force || Math.abs(e.currentTime - t) > driftLimit)) {
        if (Math.abs(e.currentTime - t) > 0.015) e.currentTime = t;
      }
      return !e.seeking && e.readyState >= 2;
    }
    function syncOne(i, f, force = false) {
      if (followers.get(i) !== f) return;
      const ready = align(f, force);
      updateLevels();
      if (!active() || !ready) {
        stopFollower(f);
        return;
      }
      if (f.audio.paused && !f.starting) {
        f.starting = true;
        Promise.resolve(f.audio.play()).then(
          () => {
            f.starting = false;
            if (followers.get(i) !== f || !active()) stopFollower(f);
          },
          (e) => {
            f.starting = false;
            if (followers.get(i) === f && active()) fail(i, e);
          },
        );
      }
    }
    function sync(force = false) {
      for (const [i, f] of followers) syncOne(i, f, force);
    }
    function fail(i, e) {
      if (!followers.has(i)) return;
      selected.delete(i);
      drop(i);
      if (!selected.size) selected.add(0);
      updateLevels();
      onChange([...selected]);
      onError(
        `Nie można odtworzyć ścieżki ${tracks[i]?.name || i + 1}: ${e?.message || e || "błąd audio"}`,
      );
    }
    function add(i) {
      const e = makeAudio(),
        f = { audio: e, graph: null, starting: false };
      e.crossOrigin = "anonymous";
      e.preload = "auto";
      e.preservesPitch = true;
      e.playbackRate = master.playbackRate;
      followers.set(i, f);
      if (bus) f.graph = gainFor(e);
      updateLevels();
      for (const event of ["loadedmetadata", "canplay", "seeked", "playing"])
        e.addEventListener(event, () =>
          syncOne(i, f, event === "loadedmetadata"),
        );
      for (const event of ["seeking", "waiting", "ended"])
        e.addEventListener(event, () => {
          if (followers.get(i) === f) updateLevels();
        });
      e.addEventListener("error", () => {
        if (followers.get(i) === f) fail(i, e.error);
      });
      e.src = tracks[i].url;
      syncOne(i, f, true);
    }
    function load(list) {
      blocked = true;
      master.pause();
      for (const i of [...followers.keys()]) drop(i);
      tracks = list;
      trackVolumes = list.map(() => 1);
      selected = new Set(list.length ? [0] : []);
      master.removeAttribute("src");
      master.onloadedmetadata = () => {
        if (tracks.length) {
          master.currentTime = 0;
          sync(true);
        }
      };
      if (list.length) master.src = list[0].url;
      updateLevels();
      onChange([...selected]);
    }
    function select(i, checked) {
      if (!Number.isInteger(i) || i < 0 || i >= tracks.length) return false;
      if (checked === selected.has(i)) return true;
      if (!checked && selected.size === 1) return false;
      if (checked) {
        selected.add(i);
        if (i !== 0) add(i);
      } else {
        selected.delete(i);
        if (i !== 0) drop(i);
      }
      updateLevels();
      onChange([...selected]);
      return true;
    }
    function setTrackVolume(i, v) {
      if (
        !Number.isInteger(i) ||
        i < 0 ||
        i >= tracks.length ||
        !Number.isFinite(Number(v))
      )
        return false;
      trackVolumes[i] = Math.max(0, Math.min(1, Number(v)));
      updateLevels();
      return true;
    }
    function setVolume(v) {
      volume = Math.max(0, Math.min(1, Number(v) || 0));
      updateLevels();
    }
    for (const event of [
      "pause",
      "waiting",
      "seeking",
      "ended",
      "emptied",
      "error",
    ])
      master.addEventListener(event, () => {
        blocked = true;
        stopAll();
      });
    for (const event of ["playing", "seeked", "canplay"])
      master.addEventListener(event, () => {
        blocked = false;
        sync(true);
      });
    master.addEventListener("ratechange", () => sync(true));
    master.addEventListener("timeupdate", () => sync());
    return {
      load,
      select,
      connect,
      setVolume,
      setTrackVolume,
      sync,
      get trackVolumes() {
        return [...trackVolumes];
      },
      get selected() {
        return [...selected];
      },
      get volume() {
        return volume;
      },
    };
  }
  return { create, driftLimit };
})();
if (typeof module !== "undefined") module.exports = KaraMixer;
