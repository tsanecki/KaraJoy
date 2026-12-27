const $ = (id) => document.getElementById(id),
  audio = $("audio");
const audience =
  new URLSearchParams(location.search).get("view") === "audience";
let operatorSoftware = false,
  canvas = $("stage"),
  ctx = audience
    ? canvas.getContext("2d")
    : canvas.getContext("2d", {
        alpha: false,
        willReadFrequently: operatorSoftware,
      });
if (audience) document.body.classList.add("audience");
let song = null,
  media = new Map(),
  seq = 0,
  clock = 0,
  clockReceivedAt = 0,
  remotePlaying = false,
  remoteRate = 1,
  lastSent = 0;
let visualAudio = MilkDrop.silence(),
  visualEnabled = false,
  standaloneVideo = false;
let remoteStageIdle = true;
const idleBackground = IdleBackground.create(
  $("idle-background"),
  $("idle-video"),
);
let audioPreferences = AudioOutput.normalize();
let lyricPreferences = LyricPreferences.normalize(),
  breakTimeline = null,
  remoteDuration = null;
const status = (s) => {
  $("status").textContent = s;
  const badge = $("debug-badge");
  if (badge) badge.hidden = !String(s || "").trim();
};
const debugToggle = $("debug-toggle");
if (debugToggle) debugToggle.onclick = () => {
  const panel = $("status");
  panel.hidden = !panel.hidden;
  debugToggle.setAttribute("aria-expanded", String(!panel.hidden));
};
const songVisuals =
  typeof createSongVisuals === "function" ? createSongVisuals(status) : null;
let pitchFailed = false;
const mixer = audience
  ? null
  : KaraMixer.create(audio, {
      onError: status,
      onChange: (indices) => {
        for (const box of $("track").querySelectorAll("input[type=checkbox]")) {
          box.checked = indices.includes(+box.value);
          box.disabled = box.checked && indices.length === 1;
          const row = box.closest(".track-row");
          row.querySelector("input[type=range]").disabled = !box.checked;
          row.classList.toggle("track-muted", !box.checked);
        }
      },
    });
mixer?.setVolume(0.8);
const pitch = audience
  ? null
  : KaraPitch.create(
      audio,
      (e) => {
        pitchFailed = true;
        setPitch(0);
        status("Zmiana tonacji niedostępna: " + e.message);
      },
      mixer,
      (result) =>
        window.dispatchEvent(
          new CustomEvent("kara-audio-output", { detail: result }),
        ),
    );
function setPitch(n) {
  if (!pitch) return;
  const v = pitch.set(pitchFailed ? 0 : n);
  $("pitch-value").textContent = KaraPitch.format(v);
  $("pitch-down").disabled = pitchFailed || v <= -6;
  $("pitch-up").disabled = pitchFailed || v >= 6;
  $("pitch-reset").disabled = pitchFailed || v === 0;
}
setPitch(0);
const url = (id) => song.base + encodeURIComponent(id);
// The DJ canvas lives in a resizable grid and can be hidden by Settings.
// Recreate its presentation surface when loading/revealing it. Use the
// normal accelerated path by default; F8 can select software for diagnostics.
function resetStageSurface(
  width = canvas.width,
  height = canvas.height,
  software = operatorSoftware,
) {
  if (audience) {
    canvas.width = width;
    canvas.height = height;
    return true;
  }
  try {
    const fresh = canvas.cloneNode(false);
    fresh.width = width;
    fresh.height = height;
    const next = fresh.getContext("2d", {
      alpha: false,
      willReadFrequently: software,
    });
    if (!next) throw Error("Nie można utworzyć canvasu 2D.");
    canvas.replaceWith(fresh);
    canvas = fresh;
    ctx = next;
    operatorSoftware = software;
    if (typeof StageDiagnostics !== "undefined")
      StageDiagnostics.mark("surface", { operatorSoftware });
    return true;
  } catch (error) {
    if (typeof StageDiagnostics !== "undefined")
      StageDiagnostics.error("surface", error);
    status("Podgląd DJ-a: " + error.message);
    // Preserve the existing surface and dimensions if recreation fails.
    canvas.width = width;
    canvas.height = height;
    return false;
  }
}
function setOperatorPreviewSoftware(value) {
  if (audience) return false;
  return resetStageSurface(canvas.width, canvas.height, !!value);
}
let lyricMarkerDuration = 0;
function lyricMarkerIntervals(layers, durationMs) {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return [];
  const ranges = [];
  for (const layer of layers || []) {
    if (layer?.type !== "lyrics") continue;
    const lookAhead = Number.isFinite(layer.lookAhead)
        ? Math.max(0, layer.lookAhead)
        : 1000,
      hold = Number.isFinite(layer.hold) ? Math.max(0, layer.hold) : 200;
    for (const line of layer.lines || []) {
      if (!Number.isFinite(line?.start) || !Number.isFinite(line?.end))
        continue;
      const start = Math.max(0, line.start - lookAhead),
        end = Math.min(durationMs, line.end + hold);
      if (end > start) ranges.push({ start, end });
    }
  }
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range.start <= last.end)
      last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}
function renderLyricMarkers(durationMs) {
  const input = $("seek");
  if (!input) return;
  let wrap = input.closest(".seek-wrap");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "seek-wrap";
    input.replaceWith(wrap);
    wrap.append(input);
  }
  if (!wrap.querySelector("#seek-lyrics")) {
    const markers = document.createElement("div");
    markers.id = "seek-lyrics";
    markers.setAttribute("aria-hidden", "true");
    wrap.insertBefore(markers, input);
  }
  const markers = wrap.querySelector("#seek-lyrics");
  markers.replaceChildren();
  for (const range of lyricMarkerIntervals(song?.scene?.layers, durationMs)) {
    const marker = document.createElement("span");
    marker.className = "seek-lyric-marker";
    marker.style.left = `${(range.start / durationMs) * 100}%`;
    marker.style.width = `${((range.end - range.start) / durationMs) * 100}%`;
    markers.append(marker);
  }
}
function trackLabel(track, i) {
  const fallback = `Ścieżka ${i + 1}`;
  return audioPreferences.hideTrackNames
    ? fallback
    : track.name || track.role || fallback;
}
audio.addEventListener("loadedmetadata", () => {
  lyricMarkerDuration = audio.duration;
  renderLyricMarkers(audio.duration * 1000);
});
function updateTrackLabels() {
  if (!song || audience) return;
  $("track")
    .querySelectorAll(".track-row")
    .forEach((row, i) => {
      const name = row.querySelector("label span"),
        label = trackLabel(song.manifest.audio[i], i);
      name.textContent = name.title = label;
      const suffix = audioPreferences.hideTrackNames
        ? ""
        : ` (ścieżka ${i + 1})`;
      row
        .querySelector("input[type=range]")
        .setAttribute("aria-label", "Głośność: " + label + suffix);
    });
}
function renderTracks(d) {
  const list = $("track");
  list.replaceChildren();
  $("track").closest(".audio-tracks").hidden = standaloneVideo;
  if (audience) return;
  d.manifest.audio.forEach((a, i) => {
    const row = document.createElement("div"),
      label = document.createElement("label"),
      box = document.createElement("input"),
      name = document.createElement("span"),
      slider = document.createElement("input"),
      value = document.createElement("output");
    row.className = "track-row";
    box.type = "checkbox";
    box.value = i;
    box.onchange = () => {
      if (!mixer.select(i, box.checked)) box.checked = !box.checked;
    };
    label.append(box, name);
    slider.type = "range";
    slider.id = "track-volume-" + i;
    slider.min = 0;
    slider.max = 100;
    slider.step = 1;
    slider.value = 100;
    value.htmlFor = slider.id;
    value.textContent = "100%";
    slider.oninput = slider.onchange = () => {
      if (mixer.setTrackVolume(i, +slider.value / 100))
        value.textContent = slider.value + "%";
    };
    row.append(label, slider, value);
    list.append(row);
  });
  updateTrackLabels();
  mixer.load(
    d.manifest.audio.map((a, i) => ({
      url: url(a.asset),
      get name() {
        return audioPreferences.hideTrackNames
          ? String(i + 1)
          : trackLabel(a, i);
      },
    })),
  );
}

function updateTempoDisplay() {
  const rate = $("rate");
  rate.value = String(audio.playbackRate);
  const text = `${Math.round(audio.playbackRate * 100)}%`;
  $("rate-value").textContent = text;
  rate.setAttribute("aria-valuetext", text);
}
function setTempo(rate) {
  audio.preservesPitch = true;
  audio.playbackRate = rate;
  updateTempoDisplay();
}
audio.addEventListener("ratechange", updateTempoDisplay);
async function load(d) {
  if (!d) return;
  if (typeof StageDiagnostics !== "undefined") StageDiagnostics.loaded();
  const generation = ++seq;
  standaloneVideo = d.manifest.extensions?.source?.format === "VIDEO";
  document.body.classList.toggle("standalone-video", standaloneVideo);
  $("rate").disabled = false;
  pauseKaraoke();
  setPitch(0);
  pitch?.reset();
  for (const m of media.values())
    if (m instanceof HTMLVideoElement) {
      m.pause();
      m.removeAttribute("src");
      m.load();
    }
  media = new Map();
  tintCache = null;
  song = d;
  songVisuals?.load(d);
  visualEnabled = d.scene.layers.some((l) => l.type === "visualization");
  visualAudio = MilkDrop.silence();
  breakTimeline = InstrumentalBreaks.compile(d.scene, d.manifest);
  remoteDuration = null;
  resetStageSurface(d.scene.width, d.scene.height);
  clock = 0;
  remotePlaying = false;
  remoteStageIdle = true;
  $("title").textContent = d.manifest.title;
  $("artist").textContent = d.manifest.artist || "KaraJoy";
  status((d.manifest.extensions?.source?.warnings || []).join("\n"));
  const report = ImportProgress.timingSummary(d.manifest);
  $("timing-warning").textContent = report;
  $("timing-warning").hidden = !report;
  renderTracks(d);
  for (const l of d.scene.layers) {
    try {
      if (l.fontAsset) {
        const f = new FontFace("kj-" + l.fontAsset, `url(${url(l.fontAsset)})`);
        await f.load();
        if (generation !== seq) return;
        document.fonts.add(f);
      }
      if (l.type === "image" && l.mediaEffects) {
        for (const id of MediaEffects.imageIds(l)) {
          if (!media.has("asset:" + id)) {
            const img = new Image();
            img.src = url(id);
            media.set("asset:" + id, img);
          }
        }
      } else if (l.type === "image" || l.type === "sprite") {
        const img = new Image();
        if (l.type === "sprite" && l.colorKey) {
          img.onload = () => {
            if (generation !== seq) return;
            try {
              if (img.naturalWidth * img.naturalHeight > 16777216)
                throw Error("Sprite too large for color key");
              const c = document.createElement("canvas");
              c.width = img.naturalWidth;
              c.height = img.naturalHeight;
              const g = c.getContext("2d");
              g.drawImage(img, 0, 0);
              const data = g.getImageData(0, 0, c.width, c.height);
              Sprite.applyColorKey(data.data, l.colorKey);
              g.putImageData(data, 0, 0);
              media.set(l.id, c);
            } catch (e) {
              status("Sprite: " + e.message);
            }
          };
        }
        img.src = url(l.asset);
        media.set(l.id, img);
      }
      if (l.type === "video") {
        const v = document.createElement("video");
        v.muted = true;
        v.defaultMuted = true;
        v.playsInline = true;
        v.preload = "auto";
        v.addEventListener("error", () => {
          if (generation === seq)
            status("Nie można odtworzyć wideo: " + (v.error?.message || l.id));
        });
        v.src = url(l.asset);
        media.set(l.id, v);
      }
      if (l.type === "visualization") {
        const presets = new Map();
        for (const id of new Set(
          [
            l.visualization.presetAsset,
            ...l.visualization.events
              .filter((e) => e.property === "preset")
              .map((e) => e.value),
          ].filter(Boolean),
        )) {
          try {
            const a = d.manifest.assets.find((a) => a.id === id);
            if (a.size > 262144) throw Error("MilkDrop preset too large");
            const r = await fetch(url(id));
            if (!r.ok) throw Error("MilkDrop preset unavailable");
            const b = await r.arrayBuffer();
            if (generation !== seq) return;
            const parsed = MilkDrop.parsePreset(new TextDecoder().decode(b), {
              butterchurn: !!songVisuals,
            });
            presets.set(id, parsed);
          } catch (e) {
            status("MilkDrop: " + e.message);
          }
        }
        if (generation !== seq) return;
        media.set(l.id, MilkDropRender.create(presets));
      }
      if (l.type === "cdg") {
        const b = await fetch(url(l.asset)).then((r) => r.arrayBuffer());
        if (generation !== seq) return;
        const c = document.createElement("canvas");
        c.width = 288;
        c.height = 192;
        media.set(l.id, { decoder: new CDG(new Uint8Array(b)), canvas: c });
      }
    } catch (e) {
      if (generation === seq) status(e.message);
    }
  }
}
function text(layer, t, decorateRow) {
  const l = TextEffects.style(layer, t),
    nominal = l.fontSize || 56;
  const fallback =
    /^(times new roman|times|georgia|cambria|palatino|garamond)$/i.test(
      l.fontFamily || "",
    )
      ? "serif"
      : "sans-serif";
  const font = (size) =>
    `${l.fontStyle || "normal"} ${l.fontWeight || "bold"} ${size}px ${l.fontAsset ? "kj-" + l.fontAsset + ", " + fallback : l.fontFamily ? '"' + l.fontFamily + '", ' + fallback : fallback}`;
  ctx.font = font(nominal);
  ctx.textBaseline = "middle";
  ctx.textAlign = "start";
  ctx.lineJoin = "round";
  ctx.lineWidth = l.frame === "none" ? 0 : (l.outlineWidth ?? 4);
  const imported = song.manifest.extensions?.source?.format === "KFN";
  const layout =
    imported &&
    ["scroll", "voice", "voicePair", "voicePairSeparated", "caption", "diagonal", "perspective",
      "fall", "perspectiveTravel"].includes(
      l.kfnLayout,
    )
      ? l.kfnLayout
      : null;
  const active = layout ? TextEffects.kfnRows(l, t) : Pagination.layout(l, t);
  if (!active.length) return false;
  let visible = false;
  const movingOffsets =
    !layout && l.trajectory && !l.pagination
      ? TextEffects.movingRowOffsets(active, l, t)
      : null;
  const prefs = LyricGuides.normalize(lyricPreferences),
    mode = LyricGuides.mode(prefs, l.highlightMode),
    showBall = prefs.guide === "ball" || prefs.guide === "both";
  let ballDrawn = false;
  const studioTravel = layout === "fall" || layout === "perspectiveTravel";
  const diagonalZoom = layout === "diagonal" && TextEffects.diagonalZoom(l);
  // Studio stores the glyph aspect as height/width for the measured
  // travel presets; native KJ continues to use its horizontal multiplier.
  const aspect = studioTravel
      ? 1 / (l.aspectRatio ?? 1)
      : (l.aspectRatio ?? 1) *
        (!layout || layout === "voicePairSeparated" ? 1 :
          diagonalZoom ? 4 / 3 : layout === "diagonal" ? 0.65 :
          layout === "scroll" ? 0.9 : 0.7),
    depth = TextEffects.project(l.depth ?? 0);
  ctx.translate(l.offsetX ?? 0, l.offsetY ?? 0);
  for (let n = 0; n < active.length; n++) {
    const { row: r, slot, slots, preview } = active[n];
    const decorateSyllable =
      !preview && l.particles == null && r.particles == null
        ? decorateRow?.(r)
        : null;
    ctx.font = font(nominal);
    const natural = r.segments.reduce(
      (a, p) => a + ctx.measureText(p.text).width,
      0,
    );
    const size =
      nominal *
      (imported && layout !== "perspectiveTravel"
        ? Timeline.fitRowScale(
            natural * aspect * depth,
            canvas.width,
            Timeline.state(l, t).x + (l.offsetX ?? 0),
            l.alignment,
            l.outlineWidth ?? 4,
          )
        : 1);
    ctx.font = font(size);
    const w = r.segments.reduce((a, p) => a + ctx.measureText(p.text).width, 0),
      appearance = layout
        ? active[n]
        : preview
          ? { opacity: 1, y: 0 }
          : Timeline.appearance(l, r, t),
      m =
        layout || preview
          ? { x: 0, y: 0, rotation: 0, scale: appearance.scale ?? 1 }
          : TextEffects.rowTransform(l.trajectory, r, t, l.lookAhead, l.hold);
    const rowX =
      (l.alignment === "left"
        ? -canvas.width * 0.42
        : l.alignment === "right"
          ? canvas.width * 0.42
          : 0) + (layout === "diagonal" ? appearance.x : 0);
    let x = l.alignment === "left" ? 0 : l.alignment === "right" ? -w : -w / 2;
    const rowStartX = x;
    const y = layout
      ? appearance.y
      : (movingOffsets ? movingOffsets[n] : slot - (slots - 1) / 2) *
          nominal *
          1.25 +
        (l.trajectory ? 0 : appearance.y);
    ctx.save();
    try {
      ctx.translate(rowX + m.x, y + m.y);
      ctx.rotate((m.rotation * Math.PI) / 180);
      ctx.scale(aspect * depth * m.scale, depth * m.scale);
      ctx.globalAlpha *= appearance.opacity;
      for (const p of r.segments) {
        const width = ctx.measureText(p.text).width,
          ratio =
            mode === "none"
              ? 0
              : layout && mode === "wipe" && prefs.fill === "file"
                ? TextEffects.kfnHighlight(layout, p, r, t)
                : TextEffects.highlight(mode, p, t),
          a = Timeline.state(p, t),
          e = TextEffects.lyricTransform(l, r, p, t);
        // Escape zoom uses the stage centre as its projection origin.
        // Convert the screen-space displacement back into the row's local axes;
        // the guide below remains outside this syllable-only transformation.
        if ((diagonalZoom && e.scale !== 1) ||
            (l.activeEffect?.hideAfter && e.scale > 1) ||
            (layout === "perspectiveTravel" && e.scale !== 1)) {
          const theta = (m.rotation * Math.PI) / 180,
            layerPos = Timeline.state(layer, t),
            layerY = layerPos.y;
          const stageY =
            layerY +
            (l.offsetY ?? 0) +
            y +
            m.y +
            Math.sin(theta) * (x + a.x + width / 2) * aspect * depth * m.scale +
            Math.cos(theta) * a.y * depth * m.scale;
          const shift = (stageY - (canvas.height ?? 720) / 2) * (e.scale - 1);
          // Calibrated diagonal escape projects away from both axes of the
          // scene centre. Preserve the old Y-only projection for other profiles.
          const stageX =
            layerPos.x +
            (l.offsetX ?? 0) +
            rowX +
            m.x +
            Math.cos(theta) * (x + a.x + width / 2) * aspect * depth * m.scale -
            Math.sin(theta) * a.y * depth * m.scale;
          const shiftX =
            layout === "diagonal"
              ? (stageX - canvas.width / 2) * (e.scale - 1)
              : 0;
          e.x +=
            (Math.cos(theta) * shiftX + Math.sin(theta) * shift) /
            (aspect * depth * m.scale);
          e.y +=
            (-Math.sin(theta) * shiftX + Math.cos(theta) * shift) /
            (depth * m.scale);
        }
        ctx.save();
        try {
          ctx.translate(x + a.x + e.x + width / 2, a.y + e.y);
          ctx.rotate(((a.rotation + e.rotation) * Math.PI) / 180);
          ctx.scale(a.scaleX * e.scale, a.scaleY * e.scale);
          ctx.translate(-width / 2, 0);
          ctx.globalAlpha *= Math.max(
            0,
            Math.min(1, a.opacity * (e.opacity ?? 1)),
          );
          if (ctx.globalAlpha > 0 && p.text.trim()) visible = true;
          if (l.frame === "shadow" || l.frame === "glow") {
            ctx.shadowColor = l.outline || "#000";
            ctx.shadowBlur =
              l.frame === "glow"
                ? Math.max(4, size * 0.2)
                : Math.max(2, size * 0.06);
            ctx.shadowOffsetX = l.frame === "shadow" ? size * 0.06 : 0;
            ctx.shadowOffsetY = ctx.shadowOffsetX;
          }
          // KFN active-colour changes belong to syllables starting after the cue.
          // Sampling the current layer colour would retroactively recolour the rest
          // of an already highlighted line.
          const syllableHighlight =
            p.highlight || TextEffects.style(layer, p.start).highlight;
          const paintSyllable = () => {
            const direct = ["diagonal", "fall", "perspectiveTravel"].includes(layout) && ratio === 1;
            ctx.strokeStyle =
              (direct ? l.activeOutline : l.outline) || l.outline || "#000";
            if (
              ctx.lineWidth > 0 &&
              l.frame !== "none" &&
              l.frame !== "shadow" &&
              (l.frame !== "glow" || studioTravel)
            )
              ctx.strokeText(p.text, 0, 0);
            ctx.fillStyle = direct
              ? syllableHighlight || "#ffe25a"
              : p.fill || l.fill || "#fff";
            ctx.fillText(p.text, 0, 0);
            if (ratio > 0 && !direct) {
              ctx.save();
              try {
                ctx.beginPath();
                ctx.rect(
                  -ctx.lineWidth,
                  -size * 1.5,
                  width * ratio +
                    ctx.lineWidth +
                    (ratio === 1 ? ctx.lineWidth : 0),
                  size * 3,
                );
                ctx.clip();
                if (
                  l.activeOutline &&
                  ctx.lineWidth > 0 &&
                  l.frame !== "none" &&
                  l.frame !== "shadow" &&
                  (l.frame !== "glow" || studioTravel)
                ) {
                  ctx.strokeStyle = l.activeOutline;
                  ctx.strokeText(p.text, 0, 0);
                }
                ctx.fillStyle = syllableHighlight || "#ffe25a";
                ctx.fillText(p.text, 0, 0);
              } finally {
                ctx.restore();
              }
            }
          };
          const particles = p.particles ?? r.particles ?? l.particles;
          if (particles?.length)
            TextParticles.draw(
              ctx,
              particles,
              p,
              t,
              width,
              size,
              paintSyllable,
            );
          else {
            paintSyllable();
            if (particles == null) decorateSyllable?.(ctx, p, t, size);
          }
        } finally {
          ctx.restore();
        }
        x += width;
      }
      if (showBall && !ballDrawn) {
        const ball = LyricGuides.rowBall(
          r, t, size, (s) => ctx.measureText(s).width, prefs.ballHit,
        );
        if (ball) {
          const a = Timeline.state(ball.segment, t);
          ctx.globalAlpha *= ball.opacity ?? 1;
          LyricGuides.drawBall(ctx, {
            ...ball,
            style: prefs.partyMode
              ? LyricGuides.partyBallStyle(layer.lines, r, song.base)
              : prefs.ballStyle || "classic",
            time: t,
            x: rowStartX + a.x + ball.x,
            y: a.y + ball.y,
          });
          ballDrawn = true;
        }
      }
    } finally {
      ctx.restore();
    }
  }
  return visible;
}
function videoFrame(l, m, t, w, h, playing, rate) {
  if (!m || m.readyState < 1) return;
  const duration = m.duration;
  let target = Math.max(0, (t - (l.start || 0)) / 1000 + (l.sourceOffset || 0));
  if (Number.isFinite(duration) && duration > 0 && target >= duration) {
    if (l.loop) target %= duration;
    else {
      m.pause();
      if (!l.holdLastFrame) return;
      target = Math.max(0, duration - 0.04);
      playing = false;
    }
  }
  if (m.playbackRate !== rate) m.playbackRate = rate;
  if (!m.seeking && Math.abs(m.currentTime - target) > (playing ? 0.25 : 0.035))
    m.currentTime = target;
  if (playing && m.paused && !m._starting) {
    m._starting = true;
    m.play()
      .catch((e) => status("Wideo: " + e.message))
      .finally(() => (m._starting = false));
  } else if (!playing && !m.paused) m.pause();
  if (m.readyState < 2) return;
  if (l.fit === "contain" && m.videoWidth && m.videoHeight) {
    const ratio = Math.min(w / m.videoWidth, h / m.videoHeight);
    w = m.videoWidth * ratio;
    h = m.videoHeight * ratio;
  }
  if (l.mediaEffects)
    drawTinted(m, -w / 2, -h / 2, w, h, MediaEffects.state(l, t).tint);
  else ctx.drawImage(m, -w / 2, -h / 2, w, h);
}
// One reusable bounded scratch canvas. For static images reuse the last tinted frame.
let tintSurface = null,
  tintCache = null,
  blendSurface = null,
  tintErrors = new WeakSet();
function drawTinted(m, x, y, w, h, tint, target = ctx) {
  if (
    !tint ||
    tint.slice(0, 7).toUpperCase() === "#FFFFFF" ||
    tintErrors.has(m)
  ) {
    target.drawImage(m, x, y, w, h);
    return;
  }
  const ratio = Math.min(1, 1024 / Math.max(w, h)),
    sw = Math.max(1, Math.round(w * ratio)),
    sh = Math.max(1, Math.round(h * ratio));
  try {
    if (!tintSurface) tintSurface = document.createElement("canvas");
    const cacheable = !!m.naturalWidth;
    if (
      !cacheable ||
      !tintCache ||
      tintCache.m !== m ||
      tintCache.tint !== tint ||
      tintSurface.width !== sw ||
      tintSurface.height !== sh
    ) {
      tintSurface.width = sw;
      tintSurface.height = sh;
      const c = tintSurface.getContext("2d", { willReadFrequently: true });
      c.drawImage(m, 0, 0, sw, sh);
      const data = c.getImageData(0, 0, sw, sh);
      MediaEffects.tintPixels(data.data, tint);
      c.putImageData(data, 0, 0);
      tintCache = cacheable ? { m, tint } : null;
    }
    target.drawImage(tintSurface, x, y, w, h);
  } catch (e) {
    tintCache = null;
    tintErrors.add(m);
    status("Nie można zabarwić multimediów: " + e.message);
    target.drawImage(m, x, y, w, h);
  }
}
function drawMediaImages(l, t, w, h, profile) {
  ctx.beginPath();
  ctx.rect(-w / 2, -h / 2, w, h);
  ctx.clip();
  const draw = (f, target) => {
    const m = media.get("asset:" + f.asset);
    if (!m?.complete || !m.naturalWidth) return;
    const q =
        l.fit === "contain"
          ? Math.min(w / m.naturalWidth, h / m.naturalHeight)
          : 1,
      scale = f.scale ?? 1,
      iw = (l.fit === "contain" ? m.naturalWidth * q : w) * scale,
      ih = (l.fit === "contain" ? m.naturalHeight * q : h) * scale;
    target.save();
    target.globalAlpha *= f.opacity;
    drawTinted(
      m,
      -iw / 2 + f.x * w,
      -ih / 2 + f.y * h,
      iw,
      ih,
      profile.tint,
      target,
    );
    target.restore();
  };
  if (
    profile.frames.length === 2 &&
    profile.frames.every((f) => !f.x && !f.y)
  ) {
    // Crossfade weighted premultiplied images in isolation, then composite the layer once.
    const ratio = Math.min(1, 2048 / Math.max(w, h)),
      bw = Math.max(1, Math.round(w * ratio)),
      bh = Math.max(1, Math.round(h * ratio));
    if (!blendSurface) blendSurface = document.createElement("canvas");
    if (blendSurface.width !== bw) blendSurface.width = bw;
    if (blendSurface.height !== bh) blendSurface.height = bh;
    const c = blendSurface.getContext("2d");
    c.save();
    c.clearRect(0, 0, bw, bh);
    c.translate(bw / 2, bh / 2);
    c.scale(bw / w, bh / h);
    c.globalCompositeOperation = "lighter";
    for (const f of profile.frames) draw(f, c);
    c.restore();
    ctx.drawImage(blendSurface, -w / 2, -h / 2, w, h);
  } else for (const f of profile.frames) draw(f, ctx);
}
function render(t, playing, rate, decorateRow) {
  ctx.resetTransform?.();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  const s = song?.scene,
    visuals = typeof songVisuals === "undefined" ? null : songVisuals;
  ctx.fillStyle = visuals?.ignoresFileBackground?.()
    ? "#000000"
    : s?.background || "#10182c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!s) {
    ctx.fillStyle = "#55dfc1";
    ctx.font = "bold 80px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("KaraJoy", canvas.width / 2, canvas.height / 2);
    ctx.textAlign = "start";
    return false;
  }
  if (visuals) {
    ctx.save();
    try {
      visuals.draw?.(ctx, t, playing);
    } catch (error) {
      if (typeof StageDiagnostics !== "undefined")
        StageDiagnostics.error("background", error);
      if (typeof status === "function")
        status("Wizualizacja: " + error.message);
    } finally {
      ctx.restore();
    }
  }
  let visibleLyrics = false;
  for (const l of s.layers) {
    if (visuals?.hideLayer?.(l)) {
      if (l.type === "video") media.get(l.id)?.pause();
      continue;
    }
    if (t < (l.start ?? 0) || t > (l.end ?? Infinity)) {
      if (l.type === "video") media.get(l.id)?.pause();
      continue;
    }
    const p = Timeline.state(l, t);
    ctx.save();
    try {
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.scale(p.scaleX, p.scaleY);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.opacity));
      const w = l.width || s.width,
        h = l.height || s.height,
        m = media.get(l.id),
        profile = l.mediaEffects ? MediaEffects.state(l, t) : null;
      if (profile) {
        ctx.globalCompositeOperation = profile.blend;
        ctx.translate(profile.offsetX, profile.offsetY);
      }
      if (l.type === "lyrics") {
        if (text(l, t, decorateRow)) visibleLyrics = true;
      } else if (l.type === "solid") {
        ctx.fillStyle = profile?.fill || l.fill || "#000";
        ctx.fillRect(-w / 2, -h / 2, w, h);
      } else if (l.type === "text") {
        ctx.font = `bold ${l.fontSize || 56}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = l.fill || "#fff";
        ctx.fillText(l.text || "", 0, 0);
      } else if (l.type === "image" && profile)
        drawMediaImages(l, t, w, h, profile);
      else if (l.type === "image" && m?.complete && m.naturalWidth) {
        const q =
            l.fit === "contain"
              ? Math.min(w / m.naturalWidth, h / m.naturalHeight)
              : 1,
          iw = l.fit === "contain" ? m.naturalWidth * q : w,
          ih = l.fit === "contain" ? m.naturalHeight * q : h;
        ctx.drawImage(m, -iw / 2, -ih / 2, iw, ih);
      } else if (l.type === "sprite" && m) {
        const a = Sprite.state(l, t),
          iw = m.naturalWidth || m.width,
          ih = m.naturalHeight || m.height;
        if (a.visible && iw && ih && (m.complete === undefined || m.complete)) {
          ctx.translate(a.x, a.y);
          ctx.rotate((a.rotation * Math.PI) / 180);
          ctx.scale(a.scaleX, a.scaleY);
          ctx.globalAlpha *= a.opacity;
          const sw = l.width ?? iw,
            sh = l.height ?? ih;
          ctx.drawImage(m, -sw / 2, -sh / 2, sw, sh);
        }
      } else if (l.type === "visualization")
        MilkDropRender.draw(ctx, l, t, w, h, m, visualAudio, playing);
      else if (l.type === "video") videoFrame(l, m, t, w, h, playing, rate);
      else if (l.type === "cdg" && m) {
        m.decoder.advance(t - (l.start || 0));
        m.canvas
          .getContext("2d")
          .putImageData(new ImageData(m.decoder.rgba(), 288, 192), 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(m.canvas, -w / 2, -h / 2, w, h);
      }
    } catch (error) {
      if (typeof StageDiagnostics !== "undefined")
        StageDiagnostics.error("layer:" + l.type, error);
      if (typeof status === "function")
        status("Renderowanie warstwy " + l.id + ": " + error.message);
    } finally {
      ctx.restore();
    }
  }
  // Draw one screen-space guide after all scene layers, not one per lyric row.
  // Standalone scene rendering also works without playback guide dependencies.
  if (typeof LyricGuides !== "undefined" && typeof lyricPreferences !== "undefined")
    LyricGuides.drawSyllableBar(ctx, s, t, canvas.width, canvas.height, lyricPreferences);
  return visibleLyrics;
}
// Hold the real stage renderer in a lexical binding; settings scripts
// must never be able to redirect the playback loop by declaring render().
const renderStage = render;
function fmt(t) {
  return (
    Math.floor(t / 60)
      .toString()
      .padStart(2, "0") +
    ":" +
    Math.floor(t % 60)
      .toString()
      .padStart(2, "0")
  );
}
function loop(now) {
  const diagnostics =
    typeof StageDiagnostics === "undefined" ? null : StageDiagnostics;
  diagnostics?.tick(now);
  try {
    if (!audience) mixer.sync();
    // Bridge gaps in DJ frames, but freeze after 1.5 s without a packet.
    // A packet can arrive just after the animation frame timestamp.
    const limit = 1500;
    const elapsed = audience && remotePlaying ? Math.max(0, now - clockReceivedAt) : 0;
    const t = audience
      ? Math.min(clock + Math.min(elapsed, limit) * remoteRate, remoteDuration ?? Infinity)
      : AudioOutput.visualTime(
          pitch.time() * 1000,
          audioPreferences.delayMs,
          audio.playbackRate,
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration * 1000
            : Infinity,
        );
    if (typeof visualEnabled !== "undefined" && visualEnabled && !audience)
      try {
        visualAudio =
          audio.paused || audio.seeking || audio.ended
            ? MilkDrop.silence()
            : MilkDrop.readAnalyser(pitch.analyser);
      } catch (error) {
        visualAudio = MilkDrop.silence();
        status("Wizualizacja audio: " + error.message);
      }
    const inactive = audience ? remoteStageIdle : audio.paused || audio.ended,
      stageIdle = IdleBackground.isIdle({
        hasSong: !!song,
        announcement: (audience || inactive) && !$("announcement").hidden,
        inactive,
        pausedByUser: !audience && pausedByUser && audio.paused && !audio.ended,
        pauseDisplay: queueTransport?.pauseDisplay?.(),
      });
    if (!audience)
      canvas.parentElement?.classList?.toggle("kara-playing", !stageIdle);
    diagnostics?.mark("stage", {
      t,
      idle: stageIdle,
      announcement: !$("announcement").hidden,
    });
    try {
      idleBackground.show(stageIdle, audience || $("settings-page").hidden);
    } catch (error) {
      diagnostics?.error("idle", error);
      status("Tło przerwy: " + error.message);
    }
    let visibleLyrics = false;
    const visuals = typeof songVisuals === "undefined" ? null : songVisuals;
    if (!stageIdle && !audience)
      try {
        visuals?.capture(audio.seeking ? null : pitch.analyser);
      } catch (error) {
        diagnostics?.error("capture", error);
        status("Wizualizacja audio: " + error.message);
      }
    if (stageIdle) {
      visuals?.stop();
      for (const m of media.values())
        if (m instanceof HTMLVideoElement && !m.paused) m.pause();
    } else
      try {
        diagnostics?.mark("render");
        visibleLyrics = renderStage(
          t,
          audience
            ? remotePlaying && elapsed < limit
            : !audio.paused &&
                !audio.ended &&
                !audio.seeking &&
                audio.readyState >= 2,
          audience ? remoteRate : audio.playbackRate,
          lyricPreferences.automaticParticles ? AutomaticTextParticles.forRow : undefined,
        );
        diagnostics?.rendered(visibleLyrics);
      } catch (error) {
        diagnostics?.error("render", error);
        status("Renderowanie: " + error.message);
      }
    const durationMs = audience
      ? remoteDuration
      : audio.readyState >= 1 &&
          Number.isFinite(audio.duration) &&
          audio.duration > 0
        ? audio.duration * 1000
        : null;
    const gap =
      !stageIdle &&
      InstrumentalBreaks.state(breakTimeline, t, {
        minSeconds: lyricPreferences.breakMin,
        durationMs,
        rate: audience ? remoteRate : audio.playbackRate,
        visibleLyrics,
      });
    if (gap) InstrumentalBreaks.draw(ctx, canvas.width, canvas.height, gap);
    if (!audience && now - lastSent > 32) {
      lastSent = now;
      window.kara.clock({
        ...visuals?.packet(stageIdle),
        t,
        stageIdle,
        playing:
          !audio.paused &&
          !audio.ended &&
          !audio.seeking &&
          audio.readyState >= 2,
        rate: audio.playbackRate,
        lyricPreferences,
        durationMs,
        songBase: song?.base,
        ...(typeof visualEnabled !== "undefined" && visualEnabled
          ? { visualAudio }
          : {}),
      });
      diagnostics?.sent();
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      $("seek").value = dur ? (audio.currentTime / dur) * 1000 : 0;
      $("time").textContent = fmt(audio.currentTime) + " / " + fmt(dur);
      $("play").textContent =
        queueTransport?.label() || (audio.paused ? "▶ Odtwórz" : "❚❚ Pauza");
    }
    diagnostics?.mark("frame-complete");
  } catch (e) {
    diagnostics?.error("loop", e);
    status(e.message);
  }
  requestAnimationFrame(loop);
}
function unloadYoutube() {
  if (!song?.manifest.extensions?.source?.youtube) return;
  ++seq;
  if (!audience) {
    pauseKaraoke();
    mixer.load([]);
    pitch.reset();
    setPitch(0);
    setTempo(1);
  }
  for (const v of media.values())
    if (v instanceof HTMLVideoElement) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
  media.clear();
  song = null;
  standaloneVideo = false;
  remoteStageIdle = true;
  document.body.classList.remove("standalone-video");
  $("title").textContent = "KaraJoy";
  $("artist").textContent = "";
}
window.kara.onSong((d) => (d ? load(d) : unloadYoutube()));
window.kara.onClock((d) => {
  if (audience && song?.base !== d.songBase) return;
  if (typeof StageDiagnostics !== "undefined") StageDiagnostics.received();
  clock = d.t;
  clockReceivedAt = performance.now();
  remotePlaying = d.playing;
  remoteStageIdle = typeof d.stageIdle === "boolean" ? d.stageIdle : !d.playing;
  remoteRate = d.rate;
  if (audience && song?.base === d.songBase) {
    lyricPreferences = LyricPreferences.normalize(d.lyricPreferences);
    songVisuals?.receive(d);
    remoteDuration = d.durationMs;
    if (visualEnabled) visualAudio = MilkDrop.audioFrame(d.visualAudio);
  }
});
const importPanel = $("import-panel");
let importActive = false;
function displayImport(d) {
  const v = ImportProgress.describe(d);
  importPanel.hidden = false;
  importPanel.classList.toggle("failed", d.stage === "error");
  $("import-stage").textContent = v.title;
  $("import-percent").textContent = v.percent;
  $("import-detail").textContent = v.detail;
  const bar = $("import-progress");
  if (v.value === null) bar.removeAttribute("value");
  else bar.value = v.value;
  bar.hidden = d.stage === "error";
}
window.kara.onImportProgress((d) => {
  if (importActive) displayImport(d);
});
let operatorBusy = false;
let queueTransport = null;
let pausedByUser = false;
// Loading, stopping and advancing the queue also pause the audio element.
function pauseKaraoke(byUser = false) {
  pausedByUser = byUser;
  audio.pause();
}
function applyLyrics(p) {
  lyricPreferences = LyricPreferences.normalize(p);
}
async function playKaraoke() {
  const generation = seq;
  try {
    if (globalThis.breakPlayer) await globalThis.breakPlayer.beforeKaraoke();
    if (generation !== seq) return;
    await audio.play();
    if (generation === seq && !audio.paused) pausedByUser = false;
  } catch (error) {
    if (generation === seq) globalThis.breakPlayer?.waiting();
    throw error;
  }
}
async function openOperator(
  action,
  importing,
  autoplay = false,
  queued = false,
) {
  if (operatorBusy || (!queued && queueTransport?.active())) return false;
  operatorBusy = true;
  importActive = importing;
  importPanel.hidden = true;
  window.dispatchEvent(new Event("kara-busy"));
  try {
    const d = await action();
    if (queued && d?.missing === true) {
      importPanel.hidden = true;
      return d;
    }
    if (!d) {
      importPanel.hidden = true;
      return false;
    }
    await load(d);
    if (!autoplay && !queued) globalThis.breakPlayer?.waiting();
    window.dispatchEvent(
      new CustomEvent("kara-loaded", {
        detail: { fromLibrary: autoplay || queued },
      }),
    );
    if (autoplay) {
      const generation = seq;
      try {
        await pitch.prepare();
        if (generation === seq) await playKaraoke();
      } catch (e) {
        status("Nie można uruchomić odtwarzania: " + e.message);
      }
    }
    return true;
  } catch (e) {
    if (importing) displayImport({ stage: "error", percent: null });
    status(e.message);
    return false;
  } finally {
    importActive = false;
    operatorBusy = false;
    window.dispatchEvent(new Event("kara-busy"));
  }
}
$("audience").onclick = () =>
  window.kara.audience().catch((e) => status(e.message));
$("play").onclick = async () => {
  if (queueTransport?.handlePlay()) return;
  if (operatorBusy || !song || audience) return;
  if (audio.paused) {
    const generation = seq;
    try {
      await pitch.prepare();
      if (generation === seq && !operatorBusy && !queueTransport?.locked())
        await playKaraoke();
    } catch (e) {
      status(e.message);
    }
  } else pauseKaraoke(true);
};
$("pitch-down").onclick = () => setPitch(pitch.key - 1);
$("pitch-up").onclick = () => setPitch(pitch.key + 1);
$("pitch-reset").onclick = () => setPitch(0);
if (!audience)
  window.addEventListener("keydown", (e) => {
    if (
      e.ctrlKey &&
      !e.shiftKey &&
      !e.altKey &&
      !e.metaKey &&
      ["ArrowUp", "ArrowDown"].includes(e.key)
    ) {
      e.preventDefault();
      if (!queueTransport?.locked())
        setPitch(pitch.key + (e.key === "ArrowUp" ? 1 : -1));
    }
  });
$("seek").oninput = (e) => {
  if (Number.isFinite(audio.duration))
    audio.currentTime = (audio.duration * e.target.value) / 1000;
};
$("rate").oninput = (e) => setTempo(+e.target.value);
$("rate").onchange = (e) => setTempo(+e.target.value);
$("volume").oninput = (e) => mixer?.setVolume(+e.target.value);
audio.onerror = () => {
  pausedByUser = false;
  if (audio.getAttribute("src")) {
    const message =
      "Nie można odtworzyć ścieżki audio: " + audio.error?.message;
    status(message);
    queueTransport?.audioError(message);
  }
};
requestAnimationFrame(loop);
if (window.kara.version)
  window.kara
    .version()
    .then((version) => {
      const label = document.getElementById("app-version");
      if (label) label.textContent = "/ " + version;
    })
    .catch(() => {});
