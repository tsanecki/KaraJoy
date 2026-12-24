/* Playback settings for the operator and audience windows. */
(function (root) {
  "use strict";
  const guides = typeof module !== "undefined" ? require("./lyric-guides.js") : root.LyricGuides;
  function normalize(value) {
    const preferences = guides.normalize(value);
    if (value?.automaticParticles === true) preferences.automaticParticles = true;
    return preferences;
  }
  const api = { normalize };
  if (typeof module !== "undefined") module.exports = api;
  else root.LyricPreferences = api;
})(globalThis);
