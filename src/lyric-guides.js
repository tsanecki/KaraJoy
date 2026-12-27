(function (root) {
  "use strict";
  const fills = ["file", "wipe", "block", "none"],
    guides = ["off", "ball", "start", "both"];
  const breakThresholds = [0, 5, 10, 15, 20, 30];
  const defaultBallHit = "syllable-middle";
  const defaultBarPosition = "bottom";
  const ballHits = [
    "syllable-start", defaultBallHit, "syllable-end",
    "word-start", "word-middle", "word-end",
  ];
  const ballStyles = Object.freeze([
    "classic", "note", "microphone", "smiley", "pac",
    "banana", "toilet-paper", "frog", "seal", "cat",
  ]);
  const defaults = Object.freeze({ fill: "file", guide: "off", breakMin: 10 });
  function normalize(p) {
    return {
      fill: fills.includes(p?.fill) ? p.fill : defaults.fill,
      guide: guides.includes(p?.guide) ? p.guide : defaults.guide,
      ...(p?.ballStyle !== "classic" && ballStyles.includes(p?.ballStyle)
        ? { ballStyle: p.ballStyle }
        : {}),
      ...(p?.partyMode === true ? { partyMode: true } : {}),
      ...(p?.barPosition === "top" ? { barPosition: "top" } : {}),
      ...(p?.ballHit !== defaultBallHit && ballHits.includes(p?.ballHit)
        ? { ballHit: p.ballHit }
        : {}),
      breakMin: breakThresholds.includes(p?.breakMin)
        ? p.breakMin
        : defaults.breakMin,
    };
  }
  function mode(p, source) {
    const { fill } = normalize(p);
    return fill === "file" ? (source === "block" ? "block" : "wipe") : fill;
  }
  // Absolute song time and measured glyph width, no accumulated frame state.
  function ball(segment, t, width, size, position = "middle", nextX = null) {
    if (
      !segment ||
      !Number.isFinite(t) ||
      !isActive(segment, t) ||
      !Number.isFinite(width) ||
      width <= 0 ||
      !segment.text.trim()
    )
      return null;
    const p = (t - segment.start) / (segment.end - segment.start);
    // Contact is always at the onset. Position selects only the horizontal anchor.
    const x = anchor(width, position);
    const lift = nextX === null ? p * (2 - p) : 4 * p * (1 - p);
    return {
      x: nextX === null ? x : x + (nextX - x) * p,
      y: -size * (0.72 + 0.48 * lift),
      radius: Math.max(3, size * 0.105),
    };
  }
  function anchor(width, position) {
    return position === "start" ? 0 : position === "end" ? width : width / 2;
  }
  function isActive(segment, t, includeEnd = false) {
    return (
      segment.end > segment.start &&
      t >= segment.start &&
      (t < segment.end || (includeEnd && t === segment.end))
    );
  }
  function wordAt(row, t, measure) {
    let word = null;
    let x = 0;
    for (const segment of row.segments) {
      const { text, start, end } = segment;
      const trimmed = text.trim();
      const first = text.length - text.trimStart().length;
      let previousEnd = 0;
      for (const match of text.matchAll(/\S+/gu)) {
        const from = match.index;
        const to = from + match[0].length;
        if (from > previousEnd) {
          if (word && isActive(word, t)) return word;
          word = null;
        }
        // A segment can carry several words with only one timing interval.
        const timeAt = (index) =>
          start + (end - start) * (index - first) / trimmed.length;
        const fragmentEnd = timeAt(to);
        if (!word) {
          word = {
            text: match[0],
            segment,
            start: timeAt(from),
            end: fragmentEnd,
            x: x + measure(text.slice(0, from)),
          };
        }
        word.end = Math.max(word.end, fragmentEnd);
        word.width = x + measure(text.slice(0, to)) - word.x;
        previousEnd = to;
      }
      if (previousEnd < text.length) {
        if (word && isActive(word, t)) return word;
        word = null;
      }
      x += measure(text);
    }
    return word && isActive(word, t) ? word : null;
  }
  function syllableAt(row, t, measure) {
    const segment = activeSegment(row, t);
    if (!segment) return null;
    let x = 0;
    for (const part of row.segments) {
      if (part === segment) break;
      x += measure(part.text);
    }
    const { text } = segment;
    const leading = measure(text.slice(0, text.length - text.trimStart().length));
    return {
      segment, start: segment.start, end: segment.end, text,
      x: x + leading, width: measure(text.trimEnd()) - leading,
    };
  }
  function rowBall(row, t, size, measure, hit = defaultBallHit) {
    if (t < row.start || t > row.end) return null;
    const [unit, position] = hit.split("-");
    const at = unit === "word" ? wordAt : syllableAt;
    const current = at(row, t, measure);
    if (!current) return null;
    // Fly to the next measured anchor only when the two intervals touch.
    const next = at(row, current.end, measure);
    const nextX = next && next.start === current.end && next.width > 0
      ? next.x - current.x + anchor(next.width, position)
      : null;
    const marker = ball(current, t, current.width, size, position, nextX);
    if (marker && nextX === null && !row.segments.some(
      (part) => part.end > current.end && part.text.trim(),
    )) {
      // Continue the incoming horizontal motion after the last contact.
      // Use a measured stride for isolated units and limit travel on held notes.
      const duration = current.end - current.start;
      const progress = (t - current.start) / duration;
      const previous = at(row, current.start - 0.001, measure);
      let travel = Math.max(current.width, size * 0.75);
      if (previous && previous.end === current.start && previous.width > 0) {
        const from = previous.x + anchor(previous.width, position);
        const speed = (current.x + marker.x - from) / (previous.end - previous.start);
        if (speed > 0)
          travel = Math.max(size * 0.5, Math.min(speed * duration, Math.max(travel, 3 * size)));
      }
      marker.x += travel * progress;
      // Peak two thirds of the way through the final note, then fade on descent.
      const phase = 1.5 * progress;
      marker.y = -size * (0.72 + 0.48 * phase * (2 - phase));
      marker.opacity = Math.min(1, (1 - progress) * 4);
    }
    return marker && { ...marker, x: current.x + marker.x, segment: current.segment };
  }
  function activeSegment(row, t, includeEnd = false) {
    return row.segments.find(
      (p) => p.text.trim() && isActive(p, t, includeEnd),
    );
  }

  // The scene contains absolute song milliseconds, independent of the current
  // lyric page, row transforms and video background. Compile once per scene.
  const syllableTimelines = new WeakMap();
  function syllableTimes(scene) {
    if (!scene || typeof scene !== "object") return [];
    if (syllableTimelines.has(scene)) return syllableTimelines.get(scene);
    const times = new Set();
    for (const layer of scene.layers || []) {
      if (layer?.type !== "lyrics") continue;
      for (const row of layer.lines || []) {
        for (const part of row.segments || []) {
          if (typeof part?.text !== "string" || !part.text.trim() ||
              !Number.isFinite(part.start) || !Number.isFinite(part.end)) continue;
          const start = Math.max(0, layer.start ?? 0, part.start);
          const end = Math.min(layer.end ?? Infinity, part.end);
          if (end > start) times.add(start);
        }
      }
    }
    const result = [...times].sort((a, b) => a - b);
    syllableTimelines.set(scene, result);
    return result;
  }

  // Strike at the exact syllable onset, then rebound. Shorten both halves
  // for closely spaced syllables so each gets its own visible pulse.
  // Derive the whole motion from song time, never from frame count or wall time.
  function arrowDistance(dots) {
    const resting = 12;
    let distance = resting;
    for (let i = 0; i < dots.length; i++) {
      const { time, delta } = dots[i];
      const approaching = delta >= 0;
      const interval = approaching
        ? time - (dots[i - 1]?.time ?? -Infinity)
        : (dots[i + 1]?.time ?? Infinity) - time;
      const travel = Math.min(approaching ? 100 : 140, interval / 2);
      const elapsed = Math.abs(delta);
      if (elapsed >= travel) continue;
      // A tiny contact window makes the impact visible at normal frame rates.
      const hold = approaching ? 0 : Math.min(20, travel / 3);
      const p = Math.max(0, (elapsed - hold) / (travel - hold));
      distance = Math.min(distance, resting * (1 - (1 - p) ** 2));
    }
    return distance;
  }

  // The left quarter shows one second of history; three seconds of upcoming
  // lyrics travel towards the fixed playhead from the right.
  function syllableBarState(scene, t, width, height, position = defaultBarPosition) {
    const times = syllableTimes(scene);
    if (!times.length || !Number.isFinite(t) ||
        !Number.isFinite(width) || !Number.isFinite(height) ||
        width <= 0 || height <= 0) return null;
    const unit = Math.min(width / 1280, height / 720);
    const w = width * .88, h = 30 * unit;
    const x = (width - w) / 2;
    const y = position === "top" ? 29 * unit : height - 29 * unit - h;
    const playheadX = x + w / 4;
    const pixelsPerMs = w / 4000;
    const radius = 6.5 * unit;
    // Include dots whose centres are just outside the bar, so they scroll in
    // and out smoothly under its clipping mask.
    const extra = radius / pixelsPerMs;
    const from = t - 1000 - extra, to = t + 3000 + extra;
    let lo = 0, hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (times[mid] < from) lo = mid + 1;
      else hi = mid;
    }
    const dots = [];
    for (let i = lo; i < times.length && times[i] <= to; i++) {
      const delta = times[i] - t;
      dots.push({ time: times[i], x: playheadX + delta * pixelsPerMs, delta });
    }
    return { x, y, w, h, playheadX, unit, radius, dots, arrowGap: arrowDistance(dots) * unit };
  }

  function drawSyllableBar(ctx, scene, t, width, height, prefs) {
    const p = normalize(prefs);
    if (p.guide !== "start" && p.guide !== "both") return;
    const s = syllableBarState(scene, t, width, height, p.barPosition);
    if (!s) return;
    const { x, y, w, h, playheadX, radius, unit, dots, arrowGap } = s;
    ctx.save();
    try {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
      ctx.lineWidth = 1.5 * unit;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, h / 2);
      ctx.fillStyle = "#10162480"; // translucent background, even over video
      ctx.fill();
      ctx.strokeStyle = "#ffffff65";
      ctx.stroke();
      ctx.save();
      try {
        ctx.clip();
        // Keep the playhead visible even when the next syllable is far away.
        ctx.fillStyle = "#ffdf5560";
        ctx.fillRect(playheadX - unit, y, 2 * unit, h);
        for (const dot of dots) {
          const current = Math.abs(dot.delta) <= 45;
          ctx.beginPath();
          ctx.arc(dot.x, y + h / 2, radius, 0, Math.PI * 2);
          ctx.fillStyle = current ? "#ffdf55" : dot.delta < 0 ? "#ffffff65" : "#f6f7ff";
          ctx.strokeStyle = "#101624";
          ctx.fill();
          ctx.stroke();
        }
      } finally {
        ctx.restore();
      }
      // Keep X fixed while the arrows strike the bar vertically on each syllable.
      ctx.fillStyle = "#ffdf55";
      ctx.strokeStyle = "#101624";
      for (const direction of [1, -1]) {
        const tip = direction === 1 ? y - arrowGap : y + h + arrowGap;
        const base = tip - direction * 11 * unit;
        ctx.beginPath();
        ctx.moveTo(playheadX, tip);
        ctx.lineTo(playheadX - 8 * unit, base);
        ctx.lineTo(playheadX + 8 * unit, base);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } finally {
      ctx.restore();
    }
  }

  // A seeded schedule is built once per lyrics layer. Both windows receive
  // the same song token, so seeking, pausing and rendering frames at different
  // rates cannot re-roll the style or cause the audience display to disagree.
  const partySchedules = new WeakMap();
  function partyBallStyle(lines, row, songSeed = "") {
    if (!Array.isArray(lines) || !Number.isFinite(row?.start)) return "classic";
    let schedule = partySchedules.get(lines);
    if (!schedule || schedule.seed !== songSeed) {
      let state = 2166136261;
      for (const char of String(songSeed)) {
        state = Math.imul(state ^ char.charCodeAt(0), 16777619) >>> 0;
      }
      const starts = [...new Set(lines
        .filter((line) => Number.isFinite(line?.start) &&
          line.segments?.some((part) => part.text?.trim()))
        .map((line) => line.start))].sort((a, b) => a - b);
      const random = (n) => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return Math.floor(state / 4294967296 * n);
      };
      const styles = new Map();
      let previous = -1;
      for (let i = 0; i < starts.length;) {
        const choices = ballStyles.filter((_, n) => n !== previous);
        const style = choices[random(choices.length)];
        previous = ballStyles.indexOf(style);
        const count = 2 + random(3);
        for (let j = 0; j < count && i < starts.length; j++, i++)
          styles.set(starts[i], style);
      }
      schedule = { seed: songSeed, styles };
      partySchedules.set(lines, schedule);
    }
    return schedule.styles.get(row.start) || "classic";
  }

  // Draw in normalized marker coordinates; animation uses song time rather
  // than wall time, so it freezes on pause and follows playback speed.
  function drawPartyCharacter(ctx, style, radius, time) {
    ctx.scale(radius, radius);
    ctx.lineWidth = 0.075;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const phase = (Number.isFinite(time) ? time : 0) * Math.PI * 2 / 420;
    const wave = Math.sin(phase);
    const outline = "#101624";
    const ellipse = (x, y, rx, ry, color, angle = 0, stroke = true) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      if (stroke) { ctx.strokeStyle = outline; ctx.stroke(); }
    };
    const shape = (color, trace) => {
      ctx.beginPath(); trace(); ctx.closePath();
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = outline; ctx.stroke();
    };
    const line = (color, width, trace) => {
      ctx.beginPath(); trace();
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
      ctx.lineWidth = 0.075;
    };
    const eye = (x, y) => ellipse(x, y, .075, .09, outline, 0, false);
    if (style === "banana") {
      ctx.rotate(.17 * wave - .18);
      shape("#ffdb38", () => {
        ctx.moveTo(-.92, -.55);
        ctx.bezierCurveTo(-.62, .02, .12, .13, .78, -.67);
        ctx.bezierCurveTo(.98, -.78, 1.05, -.49, .85, -.16);
        ctx.bezierCurveTo(.43, .87, -.69, .93, -.95, -.25);
        ctx.lineTo(-.92, -.55);
      });
      line("#fff49d", .10, () => {
        ctx.moveTo(-.72, .03);
        ctx.quadraticCurveTo(-.07, .81, .70, -.22);
      });
      line("#8b6326", .14, () => {
        ctx.moveTo(.79, -.62); ctx.lineTo(.98, -.87);
      });
      ellipse(-.89, -.46, .10, .12, "#80632b", -.25);
    } else if (style === "toilet-paper") {
      ctx.rotate(.14 * wave);
      const tail = .40 + .16 * wave;
      shape("#f7f8ff", () => {
        ctx.moveTo(.18, -.03); ctx.lineTo(.9, .12);
        ctx.quadraticCurveTo(.65, .42, .94, tail);
        ctx.lineTo(.02, .83); ctx.quadraticCurveTo(-.13, .64, .18, -.03);
      });
      line("#a7b3ca", .045, () => {
        ctx.moveTo(.18, .39); ctx.lineTo(.74, .49);
      });
      shape("#f8faff", () => {
        ctx.moveTo(-.72, -.51); ctx.lineTo(.31, -.51);
        ctx.bezierCurveTo(.75, -.51, .75, .53, .31, .53);
        ctx.lineTo(-.72, .53); ctx.closePath();
      });
      ellipse(-.71, .01, .31, .52, "#dce6f1");
      ellipse(-.71, .01, .13, .25, "#967455");
      line("#fff", .065, () => {
        ctx.moveTo(-.36, -.35); ctx.lineTo(.33, -.35);
      });
    } else if (style === "frog") {
      const leap = .5 + .5 * wave;
      ctx.translate(0, -.12 * leap);
      for (const side of [-1, 1]) {
        ellipse(side * .56, .34, .46, .23, "#60b94e", side * (.55 - leap));
        ellipse(side * (.73 + .12 * leap), .60 - .18 * leap, .32, .12, "#8de35d");
      }
      ellipse(0, .13, .65, .55, "#70d550");
      ellipse(0, .35, .39, .25, "#c8ed9a", 0, false);
      for (const side of [-1, 1]) {
        ellipse(side * .34, -.4, .27, .29, "#8ce66b");
        ellipse(side * .34, -.44, .17, .18, "#fff");
        eye(side * .34 + .025, -.43);
      }
      line(outline, .055, () => {
        ctx.moveTo(-.30, .02); ctx.quadraticCurveTo(0, .24, .30, .02);
      });
    } else if (style === "seal") {
      const leap = .5 + .5 * wave;
      ctx.translate(0, -.13 * leap);
      ctx.rotate(-.16 - .18 * wave);
      ellipse(-.73, .33, .39, .14, "#829dac", -.62 + .35 * wave);
      ellipse(-.76, .10, .37, .13, "#a9bfcc", .38 - .35 * wave);
      ellipse(-.12, .13, .77, .40, "#9cb6c5", -.18);
      ellipse(.06, .30, .46, .20, "#d5e5e9", -.18, false);
      ellipse(.12, .44, .35, .13, "#718d9e", .6 + .5 * wave);
      ellipse(.55, -.25, .46, .47, "#b8ced9", -.2);
      ellipse(.78, -.07, .29, .20, "#ebf2f4");
      eye(.62, -.37);
      ellipse(.98, -.14, .10, .075, outline, 0, false);
      line(outline, .04, () => {
        ctx.moveTo(.82, -.02); ctx.lineTo(1.05, .06);
        ctx.moveTo(.81, .04); ctx.lineTo(1.00, .18);
      });
    } else if (style === "cat") {
      const leg = (x, stride, color) => line(color, .16, () => {
        ctx.moveTo(x, .18);
        ctx.lineTo(x + .22 * stride, .47);
        ctx.lineTo(x + .40 * stride, .65);
      });
      leg(-.38, -wave, "#b86b2e"); leg(.36, wave, "#b86b2e");
      line(outline, .20, () => {
        ctx.moveTo(-.58, .02); ctx.quadraticCurveTo(-1.12, -.16, -.93, -.73 + .13 * wave);
      });
      line("#ec9a48", .12, () => {
        ctx.moveTo(-.58, .02); ctx.quadraticCurveTo(-1.12, -.16, -.93, -.73 + .13 * wave);
      });
      ellipse(-.14, -.03, .68, .34, "#ed9e4d");
      leg(-.43, wave, "#e29a51"); leg(.39, -wave, "#e29a51");
      shape("#ed9e4d", () => {
        ctx.moveTo(.26, -.28); ctx.lineTo(.29, -.83);
        ctx.lineTo(.60, -.62); ctx.lineTo(.84, -.83); ctx.lineTo(.95, -.31);
      });
      ellipse(.62, -.39, .43, .38, "#ed9e4d");
      ellipse(.83, -.24, .22, .16, "#ffe4c3", 0, false);
      eye(.73, -.44);
      ellipse(1.01, -.29, .065, .065, "#924d49", 0, false);
      line("#bd7434", .07, () => {
        ctx.moveTo(-.4, -.31); ctx.lineTo(-.31, -.12);
        ctx.moveTo(-.12, -.35); ctx.lineTo(-.04, -.15);
        ctx.moveTo(.14, -.30); ctx.lineTo(.19, -.13);
      });
    }
  }

  function drawBall(ctx, b) {
    if (b.style && b.style !== "classic") {
      ctx.save();
      try {
        ctx.translate(b.x,b.y);const r=b.radius*3.3;
        ctx.fillStyle="#ffdf55";ctx.strokeStyle="#101624";ctx.lineWidth=Math.max(1,r*.14);
        if (ballStyles.indexOf(b.style) >= 5) {
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
          drawPartyCharacter(ctx, b.style, r * .86, b.time);
        } else if(b.style==="pac") {
          const mouth=.08+.65*(.5+.5*Math.sin((b.time||0)*.018));
          ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,mouth,Math.PI*2-mouth);ctx.closePath();ctx.fill();ctx.stroke();
          ctx.beginPath();ctx.arc(r*.05,-r*.55,r*.12,0,Math.PI*2);ctx.fillStyle="#101624";ctx.fill();
        } else if(b.style==="smiley") {
          ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();
          ctx.fillStyle="#101624";
          for(const x of [-.35,.35]){ctx.beginPath();ctx.arc(x*r,-r*.28,r*.12,0,Math.PI*2);ctx.fill();}
          ctx.beginPath();ctx.arc(0,0,r*.58,.15,Math.PI-.15);ctx.stroke();
        } else if(b.style==="note") {
          ctx.beginPath();ctx.ellipse(-r*.25,r*.55,r*.6,r*.4,-.3,0,Math.PI*2);ctx.fill();ctx.stroke();
          ctx.strokeStyle="#ffdf55";ctx.lineWidth=r*.23;ctx.beginPath();ctx.moveTo(r*.26,r*.5);ctx.lineTo(r*.26,-r);ctx.lineTo(r*.9,-r*.65);ctx.stroke();
        } else if(b.style==="microphone") {
          ctx.rotate(.55);ctx.fillStyle="#cdddeb";
          ctx.fillRect(-r*.24,-r*.1,r*.48,r*1.25);ctx.strokeRect(-r*.24,-r*.1,r*.48,r*1.25);
          ctx.beginPath();ctx.arc(0,-r*.45,r*.65,0,Math.PI*2);ctx.fill();ctx.stroke();
          ctx.beginPath();for(const y of [-.65,-.4]){ctx.moveTo(-r*.45,y*r);ctx.lineTo(r*.45,y*r);}ctx.stroke();
        }
      } finally {ctx.restore();}
      return;
    }
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#ffdf55";
    ctx.fill();
    ctx.strokeStyle = "#101624";
    ctx.lineWidth = Math.max(1, b.radius * 0.2);
    ctx.stroke();
    ctx.restore();
  }
  const api = {
    defaults,
    defaultBallHit,
    defaultBarPosition,
    ballStyles,
    partyBallStyle,
    normalize,
    mode,
    ball,
    rowBall,
    activeSegment,
    syllableTimes,
    syllableBarState,
    drawSyllableBar,
    drawBall,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.LyricGuides = api;
})(globalThis);
