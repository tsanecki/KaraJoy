(function (root) {
  function isIdle({ hasSong, announcement, inactive, pausedByUser, pauseDisplay }) {
    if (!hasSong || announcement) return true;
    return !!inactive && !(pausedByUser && pauseDisplay === "song");
  }
  function create(layer, video) {
    let wanted = false,
      failed = false,
      starting = false,
      attempted = false;
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    function sync() {
      if (
        !wanted ||
        failed ||
        video.readyState < 2 ||
        starting ||
        attempted ||
        !video.paused
      )
        return;
      starting = true;
      attempted = true;
      Promise.resolve()
        .then(() => (wanted && !failed ? video.play() : undefined))
        .catch(() => {
          video.hidden = true;
        })
        .finally(() => {
          starting = false;
          if (!wanted) video.pause();
          else if (!video.paused && !failed) video.hidden = false;
          else if (!attempted) sync();
        });
    }
    video.addEventListener("canplay", sync);
    video.addEventListener("playing", () => {
      if (wanted && !failed) video.hidden = false;
      else video.pause();
    });
    video.addEventListener("error", () => {
      failed = true;
      video.hidden = true;
    });
    function show(visible, enabled = true) {
      layer.hidden = !visible;
      const next = !!visible && !!enabled;
      if (wanted !== next) {
        wanted = next;
        attempted = false;
        if (!wanted) {
          video.pause();
          return;
        }
      }
      if (wanted) sync();
    }
    return { show };
  }
  const api = { isIdle, create };
  if (typeof module !== "undefined") module.exports = api;
  else root.IdleBackground = api;
})(globalThis);
