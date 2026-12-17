// Fullscreen affects only the native audience window; playback and IPC stay intact.
if (audience) {
  document
    .querySelector(".stage")
    .addEventListener("dblclick", () =>
      window.kara.audienceFullscreen().catch((e) => console.error(e)),
    );
} else {
  $("audience-fullscreen").onclick = () =>
    window.kara.audienceFullscreen().catch((e) => status(e.message));
}
