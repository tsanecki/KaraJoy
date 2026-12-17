/* Shared settings validation, visual clock correction and serialized Web Audio routing. */
const AudioOutput = (() => {
  const limit = 2000,
    step = 10;
  function normalize(raw = {}) {
    const id = raw?.deviceId;
    const deviceId =
      typeof id === "string" &&
      id.length <= 512 &&
      !/[\x00-\x1f\x7f]/.test(id) &&
      id !== "default"
        ? id
        : "";
    const n =
      typeof raw?.delayMs === "number" && Number.isFinite(raw.delayMs)
        ? raw.delayMs
        : 0;
    return {
      deviceId,
      hideTrackNames: raw?.hideTrackNames !== false,
      delayMs: Math.max(-limit, Math.min(limit, Math.round(n / step) * step)),
    };
  }
  // Delay is real-world milliseconds: positive means picture follows late sound.
  function visualTime(ms, delayMs, rate = 1, duration = Infinity) {
    return Math.max(
      0,
      Math.min(
        Number.isFinite(duration) && duration >= 0 ? duration : Infinity,
        (Number.isFinite(ms) ? ms : 0) -
          normalize({ delayMs }).delayMs *
            (Number.isFinite(rate) && rate > 0 ? rate : 1),
      ),
    );
  }
  function devices(list) {
    const seen = new Set(["", "default"]);
    return [
      { deviceId: "", label: "Domyślne urządzenie systemowe" },
      ...Array.from(list || [])
        .filter(
          (d) =>
            d.kind === "audiooutput" &&
            typeof d.deviceId === "string" &&
            normalize({ deviceId: d.deviceId }).deviceId &&
            !seen.has(d.deviceId) &&
            seen.add(d.deviceId),
        )
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Wyjście audio ${i + 1}`,
        })),
    ];
  }
  function createRouter(getContext, onStatus = () => {}) {
    let requested = "",
      chain = Promise.resolve(),
      revision = 0;
    function select(id) {
      requested = normalize({ deviceId: id }).deviceId;
      return apply();
    }
    function apply() {
      const rev = ++revision,
        id = requested;
      const job = chain.then(async () => {
        if (rev !== revision) return;
        const context = getContext();
        let result;
        if (!context) result = { state: "pending", deviceId: id };
        else if (typeof context.setSinkId !== "function")
          result = { state: id ? "unsupported" : "active", deviceId: "" };
        else
          try {
            if (context.sinkId !== id) await context.setSinkId(id);
            result = { state: "active", deviceId: id };
          } catch (e) {
            try {
              await context.setSinkId("");
              result = { state: "fallback", deviceId: "", error: e.message };
            } catch (f) {
              result = { state: "error", deviceId: null, error: f.message };
            }
          }
        if (rev === revision) onStatus(result);
        return result;
      });
      chain = job.catch(() => {});
      return job;
    }
    return {
      select,
      apply,
      get requested() {
        return requested;
      },
    };
  }
  return { normalize, visualTime, devices, createRouter, limit, step };
})();
if (typeof module !== "undefined") module.exports = AudioOutput;
