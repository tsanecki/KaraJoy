(function (root) {
  function intervals(layers, durationMs) {
    if (!Number.isFinite(durationMs) || durationMs <= 0) return [];
    const result = [];
    for (const layer of layers || []) {
      if (layer?.type !== "lyrics") continue;
      const lookAhead = Number.isFinite(layer.lookAhead)
        ? Math.max(0, layer.lookAhead)
        : 1000;
      const hold = Number.isFinite(layer.hold) ? Math.max(0, layer.hold) : 200;
      for (const line of layer.lines || []) {
        if (!Number.isFinite(line?.start) || !Number.isFinite(line?.end))
          continue;
        const start = Math.max(0, line.start - lookAhead),
          end = Math.min(durationMs, line.end + hold);
        if (end > start) result.push({ start, end });
      }
    }
    result.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];
    for (const range of result) {
      const last = merged.at(-1);
      if (last && range.start <= last.end)
        last.end = Math.max(last.end, range.end);
      else merged.push({ ...range });
    }
    return merged;
  }
  const api = { intervals };
  if (typeof module !== "undefined") module.exports = api;
  else root.LyricMarkers = api;
})(globalThis);
