if (!audience && window.kara.youtubeInspect) {
  const api = window.kara,
    field = $("yt-path"),
    quality = $("yt-quality"),
    message = $("yt-config-status");
  const controls = ["yt-browse", "yt-detect", "yt-quality", "yt-check"].map(
    (id) => $(id),
  );
  const names = {
    yt: "yt-dlp",
    deno: "Deno",
    ffmpeg: "FFmpeg",
    ffprobe: "FFprobe",
  };
  let prefs = null,
    busy = false;
  function report(text, failed = false) {
    message.textContent = text;
    message.classList.toggle("failed", failed);
  }
  async function action(fn) {
    if (busy) return;
    busy = true;
    controls.forEach((c) => (c.disabled = true));
    try {
      await fn();
    } catch (error) {
      if (prefs) quality.value = String(prefs.quality);
      report(error.message, true);
    } finally {
      busy = false;
      controls.forEach((c) => (c.disabled = false));
      if (!prefs) quality.disabled = true;
    }
  }
  async function refresh(full = false, saved = false) {
    report(full ? "Sprawdzanie narzędzi…" : "Wykrywanie wersji…");
    const data = await api.youtubeInspect(prefs, full);
    prefs = data.prefs;
    field.value = prefs.path || data.detected || "";
    field.title = field.value;
    $("yt-path-mode").textContent = prefs.path
      ? "Wybór ręczny"
      : "Wykrywanie automatyczne";
    quality.value = String(prefs.quality);
    for (const row of data.rows) {
      const out = $("yt-version-" + row.name);
      out.textContent = row.version
        .replace(/^(deno|ffmpeg version|ffprobe version) /i, "")
        .split(" Copyright")[0];
      out.title = row.file;
      out.classList.toggle("failed", !row.ok);
    }
    const failed = data.rows
      .filter((row) => !row.ok)
      .map((row) => names[row.name]);
    report(
      (saved ? "Zapisano. " : "") +
        (data.ok
          ? full
            ? "Test lokalny zakończony pomyślnie. yt-dlp obsługuje YouTube."
            : "Wykryto wszystkie narzędzia."
          : "Sprawdź: " + failed.join(", ") + "."),
      !data.ok,
    );
  }
  async function save(change) {
    prefs = await api.youtubeSave({ ...prefs, ...change });
  }
  for (const id of ["settings-open", "library-settings"]) {
    $(id).addEventListener("click", () => {
      if (!$("settings-page").hidden) action(() => refresh());
    });
  }
  $("yt-browse").onclick = () =>
    action(async () => {
      const file = await api.youtubePick();
      if (file) {
        await save({ path: file });
        await refresh(false, true);
      }
    });
  $("yt-detect").onclick = () =>
    action(async () => {
      await save({ path: "" });
      await refresh(false, true);
    });
  quality.onchange = () =>
    action(async () => {
      await save({ quality: Number(quality.value) });
      report("Zapisano jakość. Bieżący występ pozostaje bez zmian.");
    });
  $("yt-check").onclick = () => action(() => refresh(true));
}
