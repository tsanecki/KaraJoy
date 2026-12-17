/* Local stage diagnostics. No network, lyric text or audio samples; technical error messages can include paths.
   Load before renderer.js so startup errors are recorded as well. F8 opens it. */
const StageDiagnostics = (() => {
  const revision = "stage-2026-12-17-1";
  const data = {
    operatorSoftware: null,
    frames: 0,
    rendered: 0,
    clocks: 0,
    received: 0,
    lastFrame: null,
    phase: "startup",
    t: null,
    idle: null,
    visibleLyrics: null,
  };
  const errors = [];
  function error(where, value) {
    const message = String(value?.message || value || "unknown")
      .replace(/kjmedia:\/\/[^\s]+/g, "[media]")
      .slice(0, 400);
    const last = errors.at(-1);
    if (last?.where === where && last.message === message) {
      last.count++;
      return;
    }
    errors.push({ where, message, count: 1 });
    if (errors.length > 10) errors.shift();
  }
  function tick(now) {
    data.frames++;
    data.lastFrame = now;
    data.phase = "clock";
  }
  function mark(phase, extra) {
    data.phase = phase;
    if (extra) Object.assign(data, extra);
  }
  function rendered(visible) {
    data.rendered++;
    data.visibleLyrics = visible;
  }
  function sent() {
    data.clocks++;
  }
  function received() {
    data.received++;
  }
  function loaded() {
    data.rendered = 0;
    data.visibleLyrics = null;
    data.t = null;
    data.idle = null;
    data.phase = "load";
    errors.length = 0;
  }
  function safe(fn) {
    try {
      return fn();
    } catch (e) {
      return { error: String(e?.message || e).slice(0, 200) };
    }
  }
  function tag(el) {
    return el ? el.id || el.tagName : null;
  }
  function element(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect(),
      s = getComputedStyle(el);
    return {
      hidden: el.hidden ?? false,
      display: s.display,
      visibility: s.visibility,
      opacity: s.opacity,
      zIndex: s.zIndex,
      width: Math.round(r.width),
      height: Math.round(r.height),
      x: Math.round(r.x),
      y: Math.round(r.y),
    };
  }
  function pixels(c) {
    if (!c || !c.width || !c.height) return null;
    const probe = document.createElement("canvas");
    probe.width = 64;
    probe.height = 36;
    const g = probe.getContext("2d", { willReadFrequently: true });
    g.drawImage(c, 0, 0, 64, 36);
    const a = g.getImageData(0, 0, 64, 36).data;
    let min = 255,
      max = 0,
      bright = 0,
      nonblack = 0;
    for (let i = 0; i < a.length; i += 4) {
      const v = Math.max(a[i], a[i + 1], a[i + 2]);
      min = Math.min(min, v);
      max = Math.max(max, v);
      if (v > 180) bright++;
      if (v > 8) nonblack++;
    }
    return { min, max, bright, nonblack, total: a.length / 4 };
  }
  function snapshot() {
    const c = document.getElementById("stage"),
      a = document.getElementById("audio"),
      i = document.getElementById("idle-background"),
      ann = document.getElementById("announcement");
    return {
      revision,
      view: new URLSearchParams(location.search).get("view") || "operator",
      trace: {
        ...data,
        msSinceFrame:
          data.lastFrame === null
            ? null
            : Math.round(performance.now() - data.lastFrame),
      },
      errors: errors.map((e) => ({ ...e })),
      song: safe(() => {
        const s = typeof song === "undefined" ? null : song;
        if (!s) return null;
        const t = data.t ?? a.currentTime * 1000,
          ls = s.scene.layers;
        return {
          format: s.manifest.extensions?.source?.format || "KJ",
          spacing: s.manifest.extensions?.karMetadata?.lyricSpacing || null,
          width: s.scene.width,
          height: s.scene.height,
          layers: ls.map((l) => ({
            type: l.type,
            rows: l.type === "lyrics" ? (l.lines || []).length : undefined,
            x: l.x,
            y: l.y,
            opacity: l.opacity ?? 1,
            firstMs: l.type === "lyrics" ? l.lines?.[0]?.start : undefined,
            lastMs: l.type === "lyrics" ? l.lines?.at(-1)?.end : undefined,
            visibleRows:
              l.type === "lyrics" ? Pagination.layout(l, t).length : undefined,
          })),
          background: safe(
            () => songVisuals?.packet(true)?.background || s.background || null,
          ),
        };
      }),
      audio: a
        ? {
            timeMs: Math.round(a.currentTime * 1000),
            durationMs: Math.round(a.duration * 1000),
            paused: a.paused,
            ended: a.ended,
            seeking: a.seeking,
            readyState: a.readyState,
            networkState: a.networkState,
            error: a.error?.code ?? null,
            rate: a.playbackRate,
          }
        : null,
      stage: safe(() => ({
        width: c.width,
        height: c.height,
        requestedSoftware: safe(() =>
          typeof operatorSoftware === "undefined" ||
          (typeof audience !== "undefined" && audience)
            ? null
            : operatorSoftware,
        ),
        canvas: element(c),
        parent: element(c.parentElement),
        idle: element(i),
        announcement: element(ann),
        settings: element(document.getElementById("settings-page")),
        covering: (() => {
          const r = c.getBoundingClientRect();
          return tag(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          );
        })(),
        contextLost: safe(() => c.getContext("2d")?.isContextLost?.() ?? null),
        contextAttributes: safe(
          () => c.getContext("2d")?.getContextAttributes?.() ?? null,
        ),
        pixels: safe(() => pixels(c)),
      })),
      remote: safe(() => ({
        clock: typeof clock === "undefined" ? null : clock,
        stageIdle:
          typeof remoteStageIdle === "undefined" ? null : remoteStageIdle,
        playing: typeof remotePlaying === "undefined" ? null : remotePlaying,
      })),
      status: safe(() => {
        const v = document.getElementById("status")?.textContent || "";
        return v.replace(/kjmedia:\/\/[^\s]+/g, "[media]").slice(0, 500);
      }),
    };
  }
  function open() {
    let d = document.getElementById("stage-diagnostic-dialog");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "stage-diagnostic-dialog";
      d.className = "stage-diagnostic";
      const h = document.createElement("h2");
      h.textContent = "Diagnostyka obrazu KaraJoy";
      const p = document.createElement("p");
      p.textContent =
        "Raport lokalny. Kliknij Odśwież w trakcie odtwarzania, następnie zaznacz i skopiuj tekst. Raport nie zawiera treści napisów.";
      const field = document.createElement("textarea");
      field.id = "stage-diagnostic-report";
      field.readOnly = true;
      field.rows = 16;
      field.setAttribute("aria-label", "Raport diagnostyczny");
      const actions = document.createElement("div");
      actions.className = "stage-diagnostic-actions";
      const refresh = document.createElement("button");
      refresh.textContent = "Odśwież";
      refresh.onclick = () => fill();
      const select = document.createElement("button");
      select.textContent = "Zaznacz raport";
      select.onclick = () => {
        field.focus();
        field.select();
      };
      const switchMode = document.createElement("button");
      switchMode.textContent = "Przełącz CPU/GPU podglądu DJ-a";
      switchMode.disabled =
        new URLSearchParams(location.search).get("view") === "audience";
      switchMode.onclick = () => {
        if (typeof setOperatorPreviewSoftware === "function")
          setOperatorPreviewSoftware(!operatorSoftware);
        d.close();
      };
      const close = document.createElement("button");
      close.textContent = "Zamknij";
      close.onclick = () => d.close();
      actions.append(refresh, select, switchMode, close);
      d.append(h, p, field, actions);
      document.body.append(d);
    }
    // Snapshot before opening so elementFromPoint sees the real stage.
    fill();
    if (!d.open) d.showModal();
    function fill() {
      const wasOpen = d.open;
      if (wasOpen) d.close();
      const report = snapshot();
      document.getElementById("stage-diagnostic-report").value = JSON.stringify(
        report,
        null,
        2,
      );
      if (wasOpen) d.showModal();
    }
  }
  if (typeof window !== "undefined") {
    window.addEventListener("error", (e) =>
      error("window", e.error || e.message),
    );
    window.addEventListener("unhandledrejection", (e) =>
      error("promise", e.reason),
    );
    window.addEventListener("keydown", (e) => {
      if (e.key === "F8" && !e.repeat) {
        e.preventDefault();
        open();
      }
    });
  }
  return {
    tick,
    mark,
    rendered,
    sent,
    received,
    loaded,
    error,
    snapshot,
    open,
    lastFrame: () => data.lastFrame,
    revision,
  };
})();
