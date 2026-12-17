// Native BrowserWindow fullscreen; never put the DJ window in fullscreen.
function toggleFullscreen(win) {
  if (!win || win.isDestroyed()) return false;
  win.setFullScreen(!win.isFullScreen());
  return true;
}
function bindFullscreenKeys(win) {
  win.webContents.on("before-input-event", (event, input) => {
    if (
      input.type !== "keyDown" ||
      input.control ||
      input.alt ||
      input.meta ||
      input.shift ||
      win.isDestroyed()
    )
      return;
    if (input.key === "F11") {
      event.preventDefault();
      if (!input.isAutoRepeat) toggleFullscreen(win);
    } else if (input.key === "Escape" && win.isFullScreen()) {
      event.preventDefault();
      win.setFullScreen(false);
    }
  });
}
module.exports = { toggleFullscreen, bindFullscreenKeys };
