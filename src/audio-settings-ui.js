// No microphone capture: show outputs exposed by the operating system / Chromium.
function applyAudioSettings(value) {
  if (!audience) AudioSettingsUI.apply(value);
}
const AudioSettingsUI = audience
  ? null
  : (() => {
      const select = $("audio-device"),
        delay = $("audio-delay"),
        refresh = $("audio-refresh"),
        reset = $("audio-delay-reset"),
        out = $("audio-delay-value"),
        message = $("audio-output-status"),
        saved = $("audio-prefs-status");
      const hideNames = $("audio-hide-track-names");
      hideNames.onchange = () => {
        audioPreferences.hideTrackNames = hideNames.checked;
        updateTrackLabels();
        persist();
      };
      let devices = [],
        ready = false,
        scan = 0,
        save = 0,
        lastResult = null;
      function displayDelay() {
        delay.value = String(audioPreferences.delayMs);
        out.textContent =
          (audioPreferences.delayMs > 0 ? "+" : "") +
          audioPreferences.delayMs +
          " ms";
      }
      function render() {
        select.replaceChildren();
        for (const d of AudioOutput.devices(devices)) {
          const o = document.createElement("option");
          o.value = d.deviceId;
          o.textContent = d.label;
          select.append(o);
        }
        const id = audioPreferences.deviceId;
        if (id && ![...select.options].some((o) => o.value === id)) {
          const o = document.createElement("option");
          o.value = id;
          o.textContent = "Zapamiętane urządzenie (niedostępne)";
          select.append(o);
        }
        select.value = id;
        if (lastResult) displayOutput(lastResult);
      }
      async function enumerate(reapply = false) {
        const seq = ++scan;
        try {
          const list = await navigator.mediaDevices.enumerateDevices();
          if (seq !== scan) return;
          devices = list;
          render();
          if (reapply) await pitch.output.apply();
        } catch (e) {
          if (seq !== scan) return;
          devices = [];
          render();
          message.textContent = "Nie można pobrać listy wyjść: " + e.message;
        }
      }
      async function persist() {
        const seq = ++save,
          p = { ...audioPreferences };
        saved.textContent = "Zapisywanie…";
        try {
          await window.kara.saveAudio(p);
          if (seq === save) saved.textContent = "Zapisano.";
        } catch (e) {
          if (seq === save)
            saved.textContent = "Nie zapisano ustawień: " + e.message;
        }
      }
      function setDelay() {
        audioPreferences = AudioOutput.normalize({
          ...audioPreferences,
          delayMs: +delay.value,
        });
        displayDelay();
      }
      delay.oninput = setDelay;
      delay.onchange = () => {
        setDelay();
        persist();
      };
      reset.onclick = () => {
        delay.value = "0";
        setDelay();
        persist();
      };
      select.onchange = () => {
        audioPreferences = AudioOutput.normalize({
          ...audioPreferences,
          deviceId: select.value,
        });
        pitch.output.select(audioPreferences.deviceId);
        globalThis.breakPlayer?.output(audioPreferences.deviceId);
        persist();
      };
      refresh.onclick = () => enumerate(true);
      navigator.mediaDevices?.addEventListener?.("devicechange", () => {
        if (ready) enumerate(true);
      });
      function displayOutput(r) {
        lastResult = r;
        const label =
          [...select.options].find((o) => o.value === r.deviceId)
            ?.textContent || "wybrane urządzenie";
        message.textContent =
          {
            pending:
              "Wyjście zostanie zastosowane przy rozpoczęciu odtwarzania.",
            active: "Aktywne wyjście: " + label,
            unsupported:
              "Wybór wyjścia nie jest obsługiwany. Używane jest urządzenie systemowe.",
            fallback:
              "Wybrane urządzenie niedostępne. Używane jest domyślne wyjście systemowe.",
            error: "Nie udało się przełączyć wyjścia audio: " + r.error,
          }[r.state] || "";
      }
      window.addEventListener("kara-audio-output", (e) =>
        displayOutput(e.detail),
      );
      function apply(value) {
        audioPreferences = AudioOutput.normalize(value);
        ready = true;
        hideNames.checked = audioPreferences.hideTrackNames;
        updateTrackLabels();
        hideNames.disabled =
          select.disabled =
          delay.disabled =
          reset.disabled =
          refresh.disabled =
            false;
        displayDelay();
        render();
        pitch.output.select(audioPreferences.deviceId);
        globalThis.breakPlayer?.output(audioPreferences.deviceId);
        enumerate();
      }
      return { apply };
    })();
