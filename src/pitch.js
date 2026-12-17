/* Operator-only audio graph. The media element remains the master transport. */
const KaraPitch = (() => {
  const clamp = (n) => Math.min(6, Math.max(-6, Math.round(Number(n) || 0)));
  const format = (n) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : "0");
  function create(audio, onError, mixer, onOutputStatus) {
    let context = null,
      source = null,
      node = null,
      gate = null,
      analyser = null,
      init = null,
      key = 0,
      failed = false,
      tail = null;
    const output = (
      typeof AudioOutput !== "undefined"
        ? AudioOutput
        : require("./audio-output.js")
    ).createRouter(() => context || (failed ? {} : null), onOutputStatus);
    const reset = () => {
      clearTimeout(tail);
      tail = null;
      node?.port.postMessage("reset");
    };
    const updateGate = () => {
      if (gate)
        gate.gain.value =
          audio.paused || audio.seeking || audio.ended || audio.readyState < 2
            ? 0
            : 1;
    };
    function fallback(e) {
      failed = true;
      node?.disconnect();
      source?.disconnect();
      gate?.disconnect();
      analyser?.disconnect();
      analyser = null;
      node = null;
      gate = null;
      if (source && context) {
        source.connect(context.destination);
        try {
          analyser = context.createAnalyser();
          source.connect(analyser);
        } catch {
          analyser = null;
        }
      } else if (context) {
        context.close().catch(() => {});
        context = null;
      }
      if (!context) output.apply();
      onError(e);
      return false;
    }
    async function prepare() {
      if (failed) {
        try {
          if (context?.state === "suspended") await context.resume();
          await output.apply();
        } catch (e) {
          onError(e);
        }
        return false;
      }
      if (!init)
        init = (async () => {
          try {
            context = new AudioContext({ latencyHint: "interactive" });
            if (context.state === "suspended") await context.resume();
            await output.apply();
            source = mixer
              ? mixer.connect(context)
              : context.createMediaElementSource(audio);
            // The module is served by a fixed, whitelisted local Electron protocol route.
            await context.audioWorklet.addModule(
              "kjmedia://engine/pitch-worklet.js",
            );
            node = new AudioWorkletNode(context, "kara-pitch", {
              numberOfInputs: 1,
              numberOfOutputs: 1,
              outputChannelCount: [2],
              channelCount: 2,
              channelCountMode: "explicit",
            });
            gate = context.createGain();
            gate.gain.value = 0;
            node.parameters.get("semitones").value = key;
            node.onprocessorerror = () =>
              fallback(Error("Błąd procesora zmiany tonacji"));
            source.connect(node);
            node.connect(gate);
            gate.connect(context.destination);
            try {
              analyser = context.createAnalyser();
              analyser.fftSize = 2048;
              gate.connect(analyser);
            } catch {
              analyser = null;
            }
            updateGate();
            return true;
          } catch (e) {
            return fallback(e);
          }
        })();
      try {
        const ok = await init;
        if (ok && context?.state === "suspended") await context.resume();
        return ok && !failed;
      } catch (e) {
        return fallback(e);
      }
    }
    function set(n) {
      key = clamp(n);
      if (node) node.parameters.get("semitones").value = key;
      return key;
    }
    const stop = () => {
      if (gate) gate.gain.value = 0;
      reset();
    };
    for (const ev of ["seeking", "emptied", "waiting"])
      audio.addEventListener(ev, stop);
    audio.addEventListener("pause", () => {
      if (!audio.ended) stop();
    });
    audio.addEventListener("ended", () => {
      if (gate) {
        clearTimeout(tail);
        tail = setTimeout(stop, 95);
      } else stop();
    });
    for (const ev of ["playing", "seeked", "canplay"])
      audio.addEventListener(ev, () => {
        if (tail !== null) reset();
        updateGate();
      });
    return {
      prepare,
      set,
      reset,
      output,
      get analyser() {
        return analyser;
      },
      get available() {
        return !!node && !failed;
      },
      get key() {
        return key;
      },
      // Fixed DSP delay; device latency is not included (also exists without DSP).
      time() {
        const pos = audio.currentTime;
        return Math.max(
          0,
          pos -
            (node &&
            !audio.paused &&
            !audio.ended &&
            !audio.seeking &&
            audio.readyState >= 2
              ? 0.065 * audio.playbackRate
              : 0),
        );
      },
    };
  }
  return { create, clamp, format };
})();
if (typeof module !== "undefined") module.exports = KaraPitch;
