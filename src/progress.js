// Pure presentation model, shared by renderer and Node tests.
(function (root) {
  const labels = {
    read: "Odczyt pliku źródłowego",
    assets: "Import zasobów",
    video: "Konwersja wideo do WebM",
    videoSkipped: "Nie udało się przekonwertować filmu",
    lyrics: "Konwersja tekstu i animacji",
    cdg: "Import grafiki i ścieżki audio",
    midi: "Synteza podkładu MIDI",
    midiAudio: "Kompresja podkładu audio",
    pack: "Tworzenie pliku KJ",
    verify: "Sprawdzanie integralności KJ",
    save: "Zapisywanie pliku KJ",
    load: "Wczytywanie utworu",
    done: "Konwersja zakończona",
    error: "Konwersja nieudana",
  };
  const time = (s) => {
    const n = Math.max(0, Math.floor(s));
    return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
  };
  const formatPercent = (n) =>
    Number.isFinite(n) ? Number(n).toFixed(1).replace(".", ",") + "%" : "";
  function describe(d) {
    const value =
      typeof d.percent === "number" && Number.isFinite(d.percent)
        ? Math.max(
            0,
            Math.min(
              d.stage === "done" ? 100 : 99,
              Math.round(d.percent * 10) / 10,
            ),
          )
        : null;
    let detail = "Szacunkowy postęp całej konwersji.";
    if (d.stage === "midi")
      detail =
        "Renderowanie MIDI przy użyciu wybranego lub systemowego banku dźwięków.";
    if (d.stage === "midiAudio")
      detail = "Przygotowanie przenośnej ścieżki audio KJ.";
    if (d.stage === "assets" && d.total)
      detail = `Zasób ${d.index} z ${d.total}`;
    if (d.stage === "video" || d.stage === "videoSkipped") {
      detail = `Film ${d.index} z ${d.total}: ${d.name}`;
      if (d.stage === "video" && Number.isFinite(d.seconds)) {
        detail += " · " + time(d.seconds);
        if (Number.isFinite(d.duration) && d.duration > 0)
          detail +=
            " / " +
            time(d.duration) +
            " (" +
            formatPercent(Math.min(100, (d.seconds / d.duration) * 100)) +
            " filmu)";
        else detail += " przetworzonego materiału; nieznana długość filmu.";
      }
      if (d.stage === "videoSkipped")
        detail += " · Oryginał zachowany; sprawdź ostrzeżenia.";
    }
    if (d.stage === "done") {
      const o = d.output;
      detail =
        o?.state === "saved"
          ? "Plik KJ zapisany i wczytany: " + o.path
          : o?.state === "exists"
            ? "Utwór wczytany. Istniejący KJ pozostawiono bez zmian: " + o.path
            : o?.state === "cached"
              ? "Utwór wczytany. Plik KJ zapisany w pamięci podręcznej: " +
                o.path
              : o?.state === "error"
                ? "Utwór wczytany, ale nie udało się zapisać KJ: " + o.message
                : "Utwór wczytany w pamięci, bez zapisu KJ.";
      if (d.warnings) detail += " Sprawdź uwagi importu poniżej.";
    }
    if (d.stage === "error") detail = "Sprawdź komunikat błędu poniżej.";
    return {
      title: labels[d.stage] || "Konwersja",
      value,
      percent:
        value === null
          ? ""
          : d.stage === "done"
            ? formatPercent(100)
            : "~ " + formatPercent(value),
      detail,
    };
  }
  function timingSummary(manifest) {
    const issues = manifest.extensions?.timingIssues;
    if (!Array.isArray(issues) || !issues.length) return "";
    const details = issues.map((x) => {
      const missing = (x.unmapped || []).reduce(
        (a, r) => a + (Number(r.segmentCount) || 0),
        0,
      );
      return `${x.section}: ${x.segmentCount} segmentów tekstu, ${x.timestampCount} znaczników czasu; ${missing} segmentów bez przypisanego czasu.`;
    });
    return (
      "Uwaga: niepełna lub nierozpoznana synchronizacja. " +
      details.join(" ") +
      " Tekst źródłowy zachowano w KJ; fragmenty bez rozpoznanego czasu nie są wyświetlane."
    );
  }
  const api = { describe, timingSummary, formatPercent };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ImportProgress = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
