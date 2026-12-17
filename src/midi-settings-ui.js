"use strict";
// Operator-only MIDI preferences. The main process chooses/validates the file;
// the renderer never submits an arbitrary filesystem path.
(() => {
  if (audience) return;
  const bank = $("midi-bank"),
    statusEl = $("midi-status"),
    pick = $("midi-pick"),
    reset = $("midi-reset"),
    refresh = $("midi-refresh");
  let current = null,
    busy = false;
  function buttons() {
    pick.disabled = busy;
    reset.disabled = busy || !current?.soundfont;
    refresh.disabled = busy;
  }
  function renderMidiStatus(v) {
    current = v;
    bank.textContent = v.soundfont
      ? "Własny SoundFont: " + v.soundfont
      : v.bank
        ? "Automatycznie: " + v.bank
        : "Automatycznie: domyślny bank FluidSynth (jeśli dostępny).";
    statusEl.textContent =
      v.problem ||
      (!v.engine
        ? "Nie znaleziono FluidSynth. Konwersja KAR wymaga syntezatora."
        : !v.bank
          ? "Nie wykryto znanego banku; przy imporcie zostanie sprawdzony domyślny bank FluidSynth."
          : "Znaleziono syntezator i plik banku; bank zostanie sprawdzony podczas konwersji.");
  }
  async function run(action) {
    if (busy) return;
    busy = true;
    buttons();
    try {
      const next = await action();
      if (next) renderMidiStatus(next);
    } catch (e) {
      statusEl.textContent = "MIDI: " + e.message;
    } finally {
      busy = false;
      buttons();
    }
  }
  pick.onclick = () => run(() => window.kara.midiPick());
  reset.onclick = () => run(() => window.kara.midiReset());
  refresh.onclick = () => run(() => window.kara.midiStatus());
  run(() => window.kara.midiStatus());
})();
