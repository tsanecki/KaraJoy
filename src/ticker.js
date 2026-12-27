(function (root) {
  function text(current, pending, prefs, t = (key) => key, singerFor = (p) => p.singer) {
    const parts = [];
    if (prefs.tickerCurrent && current?.title) {
      let line = t("Aktualny utwór:") + " " + current.title;
      const singer = singerFor(current);
      if (singer) line += " " + t("śpiewa:") + " " + singer;
      parts.push(line);
    }
    const next = pending.slice(0, prefs.tickerNext)
      .map((p) => {
        const singer = singerFor(p);
        return singer ? p.title + " - " + singer : p.title;
      });
    if (next.length)
      parts.push(t(parts.length ? "kolejne:" : "Kolejne:") + " " + next.join(", "));
    return parts.join(", ");
  }

  function create(bar) {
    const track = bar.firstElementChild;
    const [first, copy] = track.children;
    let period = 0, startedAt = 0, animations = [];
    function layout() {
      for (const animation of animations) animation.cancel();
      animations = [];
      if (bar.hidden || !first.offsetWidth) return;
      const speed = 3.4 * parseFloat(getComputedStyle(first).fontSize);
      if (!period) {
        track.style.animationDuration = first.offsetWidth / speed + "s";
        return;
      }

      // One full pass, leaving a gap even for a long list of songs.
      const distance = bar.clientWidth + first.offsetWidth;
      const end = Math.min(0.9, distance / speed * 1000 / period);
      const timing = { duration: period, iterations: Infinity };
      animations = [
        track.animate([
          { transform: "translateX(" + bar.clientWidth + "px)" },
          { transform: "translateX(-100%)", offset: end },
          { transform: "translateX(-100%)" },
        ], timing),
        bar.animate([
          { opacity: 1, easing: "steps(1, end)" },
          { opacity: 0, offset: end },
          { opacity: 0 },
        ], timing),
      ];
      const elapsed = Math.max(0, Date.now() - startedAt) % period;
      for (const animation of animations) animation.currentTime = elapsed;
    }
    const observer = new ResizeObserver(layout);
    observer.observe(first);
    observer.observe(bar);
    return ({ text, position, frequency, startedAt: start }) => {
      const next = frequency === "rare" ? 60000 : frequency === "medium" ? 30000 : 0;
      const changed = period !== next || first.textContent !== text ||
        (next && startedAt !== start);
      bar.hidden = !text;
      bar.dataset.position = position;
      if (!changed) return;
      period = next;
      startedAt = start ?? Date.now();
      bar.classList.toggle("periodic", !!period);
      first.textContent = copy.textContent = text;
      layout();
      if (!period)
        for (const animation of track.getAnimations()) animation.currentTime = 0;
    };
  }
  if (typeof module !== "undefined") module.exports = { text, create };
  else root.KaraTicker = { text, create };
})(globalThis);
