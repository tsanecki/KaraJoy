(function (root) {
  const clamp = (n, min, max, def) =>
    Number.isFinite(Number(n))
      ? Math.max(min, Math.min(max, Math.round(Number(n))))
      : def;
  const str = (v, n = 240) =>
    typeof v === "string" ? v.trim().slice(0, n) : "";
  function preferences(v) {
    return {
      mode: v?.mode === "manual" ? "manual" : "auto",
      seconds: clamp(v?.seconds ?? 20, 0, 120, 20),
      tickerCurrent: v?.tickerCurrent === true,
      tickerNext: clamp(v?.tickerNext, 0, 5, 0),
      tickerFrequency: ["medium", "rare"].includes(v?.tickerFrequency)
        ? v.tickerFrequency
        : "often",
      tickerPosition: v?.tickerPosition === "top" ? "top" : "bottom",
      pauseDisplay: v?.pauseDisplay === "song" ? "song" : "logo",
      autoStartFirst: v?.autoStartFirst === true,
      backgroundConversion: v?.backgroundConversion !== false,
      conversionPriority: ["high", "medium", "low"].includes(
        v?.conversionPriority,
      )
        ? v.conversionPriority
        : "medium",
    };
  }
  function performance(v) {
    const singerId = str(v?.singerId, 80);
    return {
      singer: str(v?.singer, 100),
      ...(singerId ? { singerId } : {}),
      rate: clamp(v?.rate ?? 100, 75, 125, 100),
      key: clamp(v?.key ?? 0, -6, 6, 0),
    };
  }
  function announcement(v) {
    if (!v || !["loading", "waiting", "starting", "error"].includes(v.phase))
      return null;
    const singerId = str(v.singerId, 80),
      avatar = str(v.singerAvatar, 3000000),
      rank = v.singerRank == null ? null : clamp(v.singerRank, 1, 1000, 1);
    return {
      phase: v.phase,
      artist: str(v.artist),
      ...(v.format === "EXTERNAL" || v.external === true ? {external: true} : {}),
      title: str(v.title),
      singer: str(v.singer, 100),
      ...(singerId ? { singerId } : {}),
      ...(avatar ? { singerAvatar: avatar } : {}),
      ...(rank ? { singerRank: rank } : {}),
      remaining: v.remaining == null ? null : clamp(v.remaining, 0, 120, 20),
    };
  }
  // Library IDs are persisted; external entries also retain their source path and are revalidated before playback.
  const SESSION_MAX = 1001;
  const formats = new Set([
    "KJ",
    "KFN",
    "CDG",
    "KAR",
    "MP4",
    "MOV",
    "MKV",
    "AVI",
    "WEBM",
    "WMV",
    "YOUTUBE",
    "EXTERNAL",
  ]);
  function session(raw) {
    if (
      !raw ||
      raw.version !== 1 ||
      !Array.isArray(raw.entries) ||
      raw.entries.length > SESSION_MAX
    )
      throw Error("Nieprawidłowy format kolejki (wymagana wersja 1).");
    const entries = raw.entries.map((x) => {
      if (
        !x ||
        typeof x.songId !== "string" ||
        !x.songId ||
        x.songId.length > 256 ||
        !formats.has(x.format) ||
        typeof x.artist !== "string" ||
        x.artist.length > 240 ||
        typeof x.title !== "string" ||
        x.title.length > 240 ||
        typeof x.singer !== "string" ||
        x.singer.length > 100 ||
        (x.sourcePath !== undefined &&
          (typeof x.sourcePath !== "string" || x.sourcePath.length > 4096)) ||
        !Number.isInteger(x.rate) ||
        x.rate < 75 ||
        x.rate > 125 ||
        !Number.isInteger(x.key) ||
        x.key < -6 ||
        x.key > 6
      )
        throw Error("Nieprawidłowa pozycja kolejki.");
      if (
        x.format === "YOUTUBE" &&
        (!/^yt:[\w-]{11}$/.test(x.songId) || x.sourcePath !== undefined)
      )
        throw Error("Nieprawidłowa pozycja YouTube.");
      if (x.format === "EXTERNAL" && (!/^ext:[a-zA-Z0-9-]+$/.test(x.songId) || !x.title.trim() || x.sourcePath !== undefined))
        throw Error("Nieprawidłowa pozycja zewnętrzna.");
      return {
        songId: x.songId,
        artist: str(x.artist),
        title: str(x.title),
        format: x.format,
        ...performance(x),
        ...(x.sourcePath ? { sourcePath: str(x.sourcePath, 4096) } : {}),
      };
    });
    return { version: 1, entries };
  }
  // All scheduling uses monotonic time. Async transitions are guarded by phase and generation.
  function create({
    now = () => performanceNow(),
    load,
    play,
    pause,
    change = () => {},
    persist = () => {},
    prefs = () => preferences(),
  } = {}) {
    let pending = [],
      current = null,
      phase = "idle",
      deadline = null,
      error = "",
      generation = 0,
      serial = 0;
    function snapshot() {
      return {
        pending: pending.map((x) => ({ ...x })),
        current: current && { ...current },
        phase,
        error,
        remaining:
          phase === "waiting" && deadline !== null
            ? Math.max(0, Math.ceil((deadline - now()) / 1000))
            : null,
      };
    }
    function saved() {
      return session({
        version: 1,
        entries: [...(current ? [current] : []), ...pending],
      });
    }
    let lastSaved = JSON.stringify(saved());
    function persistChanges() {
      const data = saved(),
        key = JSON.stringify(data);
      if (key !== lastSaved) {
        lastSaved = key;
        persist(data);
      }
    }
    const emit = () => {
      persistChanges();
      change(snapshot());
    };
    function restore(data, notify = true) {
      if (phase !== "idle") return false;
      const clean = session(data);
      pending = clean.entries.map((x) => ({ ...x, id: ++serial }));
      if (!notify) lastSaved = JSON.stringify(saved());
      emit();
      return true;
    }
    function add(song, p) {
      if (pending.length >= 1000) return false;
      pending.push({
        id: ++serial,
        songId: song.id,
        artist: str(song.artist),
        title: str(song.title),
        format: song.format,
        ...performance(p),
        ...(song.external ? { sourcePath: str(song.path, 4096) } : {}),
      });
      emit();
      return true;
    }
    function edit(id, p, notify = true) {
      const i = pending.findIndex((x) => x.id === id);
      if (i < 0) return false;
      pending[i] = { ...pending[i], ...performance({ ...pending[i], ...p }) };
      if (notify) emit();
      else persistChanges();
      return true;
    }
    function move(id, delta) {
      const i = pending.findIndex((x) => x.id === id),
        j = i + delta;
      if (i < 0 || ![-1, 1].includes(delta) || j < 0 || j >= pending.length)
        return false;
      [pending[i], pending[j]] = [pending[j], pending[i]];
      emit();
      return true;
    }
    // Reorder by performance identity, not song ID or a stale list index.
    function reorder(id, targetId, position = "before") {
      if (id === targetId || !["before", "after"].includes(position))
        return false;
      const i = pending.findIndex((x) => x.id === id),
        j = pending.findIndex((x) => x.id === targetId);
      if (i < 0 || j < 0) return false;
      const [item] = pending.splice(i, 1);
      const target = pending.findIndex((x) => x.id === targetId);
      pending.splice(target + (position === "after" ? 1 : 0), 0, item);
      emit();
      return true;
    }
    function shuffle() {
      if (pending.length < 2) return false;
      const singer = x => x.singerId ? "id:" + x.singerId :
        x.singer.trim() ? "name:" + x.singer.trim().normalize("NFKC").toLocaleLowerCase() : "unknown:" + x.id;
      const groups = new Map();
      for (const item of pending) {
        const key = singer(item);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      }
      // Randomize songs within each singer's group, then schedule the largest
      // available group first to avoid leaving an avoidable repeated tail.
      for (const items of groups.values()) for (let i=items.length-1;i>0;i--) {
        const j=Math.floor(Math.random()*(i+1));
        [items[i],items[j]]=[items[j],items[i]];
      }
      const result=[];
      let previous=current ? singer(current) : null;
      while (groups.size) {
        let choices=[...groups.keys()].filter(key=>key!==previous);
        if (!choices.length) choices=[...groups.keys()];
        const largest=Math.max(...choices.map(key=>groups.get(key).length));
        choices=choices.filter(key=>groups.get(key).length===largest);
        const key=choices[Math.floor(Math.random()*choices.length)],items=groups.get(key);
        result.push(items.pop());
        if (!items.length) groups.delete(key);
        previous=key;
      }
      pending=result;
      emit();
      return true;
    }
    function remove(id) {
      pending = pending.filter((x) => x.id !== id);
      emit();
    }
    function clearPending() {
      const count = pending.length;
      if (count) {
        pending = [];
        emit();
      }
      return count;
    }
    function fail(e) {
      if (!["loading", "starting", "playing", "waiting"].includes(phase))
        return;
      generation++;
      pause();
      phase = "error";
      deadline = null;
      error = String(e?.message || e || "Nie można odtworzyć utworu");
      emit();
    }
    function skipMissing(playImmediately) {
      pending = pending.filter((item) => item.songId !== current.songId);
      return advance(playImmediately);
    }
    async function prepare(playImmediately = false) {
      const token = ++generation;
      phase = "loading";
      deadline = null;
      error = "";
      pause();
      emit();
      try {
        const result = await load({ ...current });
        if (token !== generation) return;
        if (result?.missing === true) {
          await skipMissing(playImmediately);
          return;
        }
        phase = "waiting";
        const p = preferences(prefs());
        const delay = playImmediately ? 0 : p.mode === "auto" ? p.seconds : null;
        deadline = current.format !== "EXTERNAL" && delay !== null
          ? now() + delay * 1000
          : null;
        emit();
        if (deadline !== null && deadline <= now()) await start();
      } catch (e) {
        if (token === generation) fail(e);
      }
    }
    // Explicit deferral works during the preview or an active (including paused) performance.
    // Replace the first pending item with the current one; prepare pauses and reloads from zero.
    async function defer() {
      if (
        !["waiting", "playing"].includes(phase) ||
        !current ||
        !pending.length
      )
        return false;
      const previous = current;
      current = pending[0];
      pending[0] = previous;
      await prepare();
      return true;
    }
    async function advance(playImmediately) {
      pause();
      current = pending.shift() || null;
      deadline = null;
      error = "";
      if (!current) {
        generation++;
        phase = "idle";
        emit();
        return false;
      }
      await prepare(playImmediately);
      return true;
    }
    async function next({ playImmediately = false } = {}) {
      if (phase === "waiting") return defer();
      if (!["idle", "playing", "error"].includes(phase)) return false;
      return advance(playImmediately);
    }
    async function start() {
      if (phase !== "waiting") return false;
      const token = generation;
      phase = "starting";
      deadline = null;
      emit();
      try {
        const result = await play({ ...current });
        if (token !== generation) return false;
        if (result?.missing === true) {
          await skipMissing(true);
          return false;
        }
        phase = "playing";
        emit();
        return true;
      } catch (e) {
        if (token === generation) fail(e);
        return false;
      }
    }
    async function tick() {
      if (phase !== "waiting") return;
      if (deadline !== null && now() >= deadline) await start();
      else emit();
    }
    async function retry() {
      if (phase === "error" && current) await prepare();
    }
    function stop() {
      if (["loading", "starting"].includes(phase)) return false;
      generation++;
      pause();
      if (current && phase !== "playing") pending.unshift(current);
      current = null;
      phase = "idle";
      deadline = null;
      error = "";
      emit();
      return true;
    }
    return {
      snapshot,
      saved,
      restore,
      phase: () => phase,
      add,
      edit,
      move,
      reorder,
      shuffle,
      remove,
      clearPending,
      next,
      defer,
      start,
      tick,
      retry,
      stop,
      fail,
    };
  }
  function performanceNow() {
    return globalThis.performance.now();
  }
  const api = { preferences, performance, announcement, session, create };
  if (typeof module !== "undefined") module.exports = api;
  else root.KaraQueue = api;
})(globalThis);
