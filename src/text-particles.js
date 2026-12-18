/* Native, seekable text particles. No persistent simulation or executable presets. */
(function (root) {
  "use strict";
  const limits = {
    duration: [100, 5000],
    count: [1, 96],
    gravity: [-1200, 1200],
    colorVariation: [0, 100],
    speed: [0, 800],
    size: [1, 16],
    seed: [0, 4294967295],
  };
  function validateEffects(effects) {
    if (!Array.isArray(effects) || effects.length > 6)
      throw Error("Invalid text particles");
    const types = new Set();
    for (const e of effects) {
      if (
        !e ||
        ![
          "drip",
          "explode",
          "sparks",
          "glitter",
          "bubbles",
          "confetti",
        ].includes(e.type) ||
        types.has(e.type)
      )
        throw Error("Invalid particle type");
      types.add(e.type);
      if (e.shape !== undefined && (e.type !== "bubbles" ||
          !["bubble", "heart", "skull"].includes(e.shape)))
        throw Error("Invalid particle shape");
      if (
        Object.keys(e).some(
          (k) =>
            !["type", "trigger", "color", "shape", ...Object.keys(limits)].includes(k),
        )
      )
        throw Error("Unknown particle parameter");
      if (e.trigger !== undefined && !["start", "end"].includes(e.trigger))
        throw Error("Invalid particle trigger");
      if (
        (e.type === "drip" && e.color === undefined) ||
        (e.color !== undefined &&
          !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(e.color))
      )
        throw Error("Invalid particle color");
      for (const [k, [min, max]] of Object.entries(limits))
        if (
          e[k] !== undefined &&
          (!Number.isFinite(e[k]) ||
            e[k] < min ||
            e[k] > max ||
            (["seed", "count"].includes(k) && !Number.isInteger(e[k])))
        )
          throw Error("Invalid particle " + k);
    }
  }
  function validate(l) {
    let total = 0;
    for (const item of [
      l,
      ...(l.lines || []).flatMap((r) => [r, ...r.segments]),
    ])
      if (item.particles !== undefined) {
        validateEffects(item.particles);
        total += item.particles.length;
      }
    if (total > 4096) throw Error("Too many particle effects");
  }
  // Nearest declaration replaces the defaults, including an explicit empty array.
  const effects = (l, r, p) => p.particles ?? r.particles ?? l.particles ?? [];
  const keywords = new Map();
  for (const [effect, words] of [
    [{ type: "bubbles", shape: "heart", color: "#ff6192", size: 7 }, [
      "love loves loved loving heart hearts",
      "miłość miłości kocham kochasz kocha serce serca sercem serduszko",
      "liebe lieben geliebt herz herzen",
      "любов любові кохання кохаю люблю серце серця",
      "amore amori amo cuore cuori",
      "amour amours aime aiment cœur coeur cœurs coeurs",
      "amor amores corazón corazones amar coração corações",
      "любовь любви люблю сердце сердца", "愛 恋 愛情 爱 恋爱 心 爱心", "사랑 하트",
    ]],
    [{ type: "bubbles", shape: "heart", color: "#ff9cb0", size: 5, speed: 64, count: 4 }, [
      "kiss kisses kissed kissing pocałunek pocałunki całuję całować",
      "kuss küsse küssen küss", "поцілунок поцілунки цілую",
      "bacio baci baciare bisou bisous embrasser beso besos besar beijo beijos beijar",
      "поцелуй поцелуи целую キス 吻 입맞춤",
    ]],
    [{ type: "glitter", color: "#b9c9ff", gravity: -10, size: 3, count: 9 }, [
      "night nights midnight moon moonlight noc nocy noce północ księżyc księżyca",
      "nacht nächte mitternacht mond mondlicht ніч ночі опівночі місяць",
      "notte notti mezzanotte luna nuit nuits minuit lune noche noches medianoche",
      "noite noites luar ночь ночи полночь луна 月夜 夜 月亮 달빛",
    ]],
    [{ type: "sparks", color: "#ffca62", colorVariation: 4, speed: 78, gravity: -45, count: 8 }, [
      "sun sunshine sunlight sunrise daylight day days słońce słońca świt dzień dni",
      "sonne sonnenlicht sonnenaufgang tag tage сонце світанок день",
      "sole alba giorno giorni soleil aube jour jours sol amanecer día días dia dias",
      "солнце рассвет день дни 日出 朝日 阳光 햇살",
    ]],
    [{ type: "glitter", color: "#c5f7ff", gravity: -30, size: 4, duration: 950, count: 5 }, [
      "eyes oczy oczach augen auge очі очах occhi occhio yeux œil oeil",
      "ojos olhos глаза 目 眼睛 눈동자",
    ]],
    [{ type: "drip", color: "#eac885", gravity: 155, size: 1.5, count: 8 }, [
      "time hour hours minute minutes czas czasu godzina godziny",
      "zeit stunde stunden час часу година ore tempo",
      "temps heure heures tiempo hora horas время часы 時間 时间 시간",
    ]],
    [{ type: "bubbles", color: "#94dedf", speed: 28, gravity: -10, size: 6, count: 5 }, [
      "world worlds earth świat świata ziemia ziemi welt erde світ світу земля",
      "mondo terra monde terre mundo mundos tierra мир 世界 地球 세상",
    ]],
    [{ type: "glitter", color: "#9ce5a7", colorVariation: 8, gravity: -45, size: 4, count: 8 }, [
      "life lives alive hope żyć życie życia nadzieja nadzieję",
      "leben lebendig hoffnung життя живий надія надію vita speranza",
      "vie vivre espoir espérance vida esperanza esperança",
      "жизнь живой надежда 生命 希望 삶 희망",
    ]],
    [[
      { type: "bubbles", color: "#c8a9ff", speed: 26, gravity: -12, size: 5, count: 5 },
      { type: "glitter", color: "#ece4ff", gravity: -12, size: 3, count: 5 },
    ], [
      "dream dreams dreaming dreamed dreamt sen sny śnię śnić marzenie marzenia",
      "traum träume träumen мрія мрії мрію сон сни sogno sogni sognare",
      "rêve rêves rêver sueño sueños soñar sonho sonhos sonhar мечта мечты сны 夢 梦 꿈",
    ]],
    [{ type: "confetti", color: "#e578ff", colorVariation: 30, speed: 100, gravity: 70, count: 9 }, [
      "dance dancing danced tańczyć tańczę taniec tańcz",
      "tanz tanzen tanzt танець танцювати танцюю ballo ballare danza danzare",
      "danse danser baile bailar bailando dança dançar танец танцевать 踊る 跳舞 춤",
    ]],
    [{ type: "bubbles", shape: "skull", color: "#e5ddff", size: 7 }, [
      "death deaths dead dying skull skulls",
      "śmierć śmierci umieram umrzeć zgon czaszka czaszki",
      "tod tode tot sterben gestorben schädel",
      "смерть смерті вмираю померти череп",
      "morte morti morire teschio teschi",
      "mort morts morte mourir crâne",
      "muerte muertes morir muerto muertos calavera crânio",
      "смерть смерти умереть мёртвый череп", "死 死ぬ 死亡 骷髅 骸骨 ドクロ", "죽음 해골",
    ]],
    [{ type: "drip", color: "#ff6000", colorVariation: 8, gravity: -650, count: 40, size: 5 }, [
      "fire fires flame flames burn burns burned burnt burning", "ogień ognia płomień płomienie",
      "feuer flamme flammen", "вогонь полум’я полум'я", "fuoco fiamma fiamme",
      "feu feux flamme flammes fuego fuegos llama llamas fogo chama chamas fuochi",
      "огонь пламя 火 炎 火焰 불꽃",
    ]],
    [[
      { type: "sparks", color: "#ff5a22", colorVariation: 7, gravity: -230, speed: 100, count: 18 },
      { type: "bubbles", shape: "skull", color: "#ffe2c9", size: 7, count: 6 },
    ], [
      "hell inferno", "piekło piekła piekle", "hölle", "пекло пеклі",
      "inferno inferni enfer infierno infernos", "ад аду 地獄 地狱 지옥",
    ]],
    [{ type: "sparks", color: "#a7bdff", speed: 260, duration: 800, count: 16 }, [
      "lightning thunder thunderbolt thunderbolts", "błyskawica błyskawice piorun pioruny grzmot",
      "blitz blitze donner", "блискавка блискавки грім", "fulmine fulmini tuono",
      "éclair éclairs tonnerre rayo relámpago trueno relâmpago trovão",
      "молния молнии гром 雷 稲妻 闪电 번개",
    ]],
    [{ type: "glitter", color: "#d7f0ff", gravity: 90, size: 4, count: 16 }, [
      "snow snowflake snowflakes frost winter winters winter's winter’s",
      "śnieg śniegu śniegi szron zima zimy zimę zimą zimie",
      "schnee schneeflocke schneeflocken winter winters", "сніг сніжинки іній зима взимку",
      "neve fiocchi inverno inverni neige flocons hiver hivers nieve copos invierno inviernos",
      "снег снежинки иней зима зимой 雪 雪花 冬 冬天 冬季 눈송이 겨울",
    ]],
    [{ type: "drip", color: "#9cd6ff", gravity: 240, size: 1.6, count: 4 }, [
      "teardrop teardrops tearful tears cry cries cried crying",
      "łza łzy łez łzami płacz płakać płaczę płaczesz płacze płaczą płacząc",
      "träne tränen weinen weint weinte", "сльоза сльози сліз плакати плачу плаче",
      "lacrima lacrime piangere piango piange piangendo larme larmes pleurer pleure pleurant",
      "lágrima lágrimas llorar llorando lloro chorar chorando",
      "слеза слёзы слезы слёз плакать плачу плачет 涙 眼泪 眼淚 泣く 哭 눈물",
    ]],
    [{ type: "bubbles", color: "#83dfff", size: 5 }, [
      "water ocean oceans waves bubbles bubble foam",
      "woda wody ocean morze fale bąbelki bańki piana",
      "wasser meer wellen seifenblasen schaum", "вода море хвилі бульбашки піна",
      "acqua mare onde bolle schiuma", "eau mer vagues bulles mousse",
      "agua mar olas burbujas espuma água ondas bolhas",
      "вода море волны пузырьки пена 水 海 泡 거품 바다",
    ]],
    [{ type: "drip", color: "#66b6ff", colorVariation: 7, gravity: 420, size: 2, count: 18 }, [
      "rain raining raindrop raindrops drizzle downpour deszcz deszczu mżawka ulewa",
      "regen nieseln regentropfen дощ злива pioggia acquazzone pluie averse",
      "lluvia lloviendo aguacero chuva garoa дождь ливень 雨 雨滴 빗방울",
    ]],
    [[
      { type: "drip", color: "#8aafff", gravity: 460, size: 2, count: 15 },
      { type: "sparks", color: "#dcddff", speed: 245, duration: 760, count: 12 },
    ], [
      "storm storms thunderstorm thunderstorms burza burze gewitter",
      "буря гроза temporale tempesta orage orages tormenta tormentas tempestade грозы 雷雨 뇌우",
    ]],
    [{ type: "sparks", color: "#ffd08b", colorVariation: 6, speed: 155, gravity: -85, count: 11 }, [
      "spark sparks ember embers iskra iskry iskier żar",
      "funke funken glut іскра іскри жар scintilla scintille brace",
      "étincelle étincelles braise chispa chispas brasa faísca faíscas",
      "искра искры угли 火花 火星 불티",
    ]],
    [{ type: "glitter", color: "#eef9ff", colorVariation: 12, size: 5, count: 13 }, [
      "glitter glittering shimmer shimmering diamond diamonds brokat cekiny diament diamenty",
      "glitzer diamant diamanten блискітки діамант діаманти luccichio diamante diamanti",
      "paillettes diamant diamants purpurina diamantes lantejoulas",
      "блёстки алмаз алмазы 钻石 ダイヤモンド 다이아몬드",
    ]],
    [[
      { type: "glitter", color: "#d5a5ff", colorVariation: 15, gravity: -28, size: 5, count: 12 },
      { type: "bubbles", color: "#bfa9ff", speed: 25, size: 4, count: 4 },
    ], [
      "magic magical spellbound enchantment magia magii zaklęcie czary",
      "magie zauber verzaubert магія чари incantesimo incantato",
      "magique enchantement hechizo hechizos encanto feitiço",
      "магия волшебство 魔法 魔术 마법",
    ]],
    [{ type: "bubbles", color: "#ffe0a6", speed: 78, gravity: -15, size: 3, count: 18 }, [
      "champagne prosecco szampan szampana sekt шампанське spumante cava champán champaña",
      "champanhe шампанское シャンパン 香槟 샴페인",
    ]],
    [{ type: "bubbles", color: "#c5bdde", speed: 37, gravity: -33, size: 8, count: 7 }, [
      "ghost ghosts phantom phantoms apparition duch duchy zjawa zjawy",
      "geist geister gespenst gespenster привид привиди fantasma fantasmi fantôme fantômes fantasmas",
      "призрак призраки 幽霊 幽灵 유령",
    ]],
    [[
      { type: "confetti", color: "#ff476f", colorVariation: 100, speed: 70, gravity: 50, count: 17 },
      { type: "glitter", color: "#a8ddff", colorVariation: 32, size: 3, count: 7 },
    ], [
      "rainbow rainbows tęcza tęczy regenbogen веселка веселки",
      "arcobaleno arcobaleni arcoíris радуга 虹 彩虹 무지개",
    ]],
    [{ type: "glitter", color: "#fff1a8", size: 5 }, [
      "star stars shine shining sparkle", "gwiazda gwiazdy gwiazdami blask",
      "stern sterne sternen glanz", "зірка зірки зорі сяйво", "stella stelle brillare",
      "étoile étoiles briller estrella estrellas brilho estrela estrelas",
      "звезда звёзды звезды сияние 星 星空 星星 별빛",
    ]],
    [{ type: "confetti", color: "#ffcd65", speed: 90, gravity: 150 }, [
      "party parties celebrate celebration birthday",
      "impreza imprezę świętujemy urodziny", "feier feiern geburtstag",
      "свято святкуємо", "festa festeggiare compleanno",
      "fête fêter anniversaire fiesta celebrar cumpleaños aniversário",
      "праздник празднуем 誕生日 生日 파티 생일",
    ]],
    [{ type: "confetti", color: "#ff6094", colorVariation: 100, speed: 145, gravity: 120, size: 5, count: 26 }, [
      "confetti confettis konfetti confeti confetis confete confetes coriandoli конфеті конфетти",
      "streamer streamers serpentyna serpentyny serpentinen серпантин serpentins serpentinas",
      "carnival carnivals karnawał karneval карнавал carnevale carnevali carnaval carnavales",
    ]],
    [[
      { type: "sparks", color: "#ffda8a", speed: 210, gravity: 50, count: 16 },
      { type: "confetti", color: "#ff63b4", speed: 140, gravity: 150 },
    ], [
      "firework fireworks", "fajerwerk fajerwerki fajerwerków",
      "feuerwerk", "феєрверк феєрверки", "pétard pétards petardo petardos petardi",
      "фейерверк фейерверки 花火 烟花 煙花 불꽃놀이",
    ]],
  ]) {
    const preset = [effect].flat().map((entry) => ({
      trigger: "start", duration: 1500, count: 10, ...entry,
    }));
    for (const word of words.join(" ").split(" ")) keywords.set(word, preset);
  }

  const wordSegmenter = new Intl.Segmenter("und", { granularity: "word" });
  const automaticRows = new WeakMap();
  function automatic(row) {
    let matches = automaticRows.get(row);
    if (matches) return matches;
    matches = new Map();
    automaticRows.set(row, matches);
    // A word can span timed syllables, or share a single time interval with other words.
    const text = row.segments.map((p) => p.text).join("");
    let i = 0,
      offset = 0;
    for (const { index, segment, isWordLike } of wordSegmenter.segment(text)) {
      if (!isWordLike) continue;
      const preset = keywords.get(segment.toLowerCase().normalize("NFC"));
      if (!preset) continue;
      while (index >= offset + row.segments[i].text.length) {
        offset += row.segments[i].text.length;
        i++;
      }
      const p = row.segments[i];
      const from = index - offset;
      const to = Math.min(from + segment.length, p.text.length);
      const leading = p.text.length - p.text.trimStart().length;
      const fraction = (from - leading) / p.text.trim().length;
      const start = p.start + (p.end - p.start) * fraction;
      if (!matches.has(p)) matches.set(p, []);
      matches.get(p).push({ from, to, start, preset });
    }
    return matches;
  }
  function drawAutomatic(ctx, matches, p, t, height) {
    for (const { from, to, start, preset } of matches) {
      if (!preset.some((effect) => timing(effect, { start }, t).active)) continue;
      const x = ctx.measureText(p.text.slice(0, from)).width;
      const width = ctx.measureText(p.text.slice(0, to)).width - x;
      ctx.save();
      try {
        ctx.translate(x, 0);
        draw(ctx, preset, { start }, t, width, height, () => {});
      } finally {
        ctx.restore();
      }
    }
  }
  function random(seed, index) {
    let x = (seed ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
    x ^= x >>> 16;
    x = Math.imul(x, 0x21f0aaad);
    x ^= x >>> 15;
    x = Math.imul(x, 0x735a2d97);
    return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
  }
  // Rotate hue while preserving HSV saturation/value and optional alpha.
  function varyColor(color, variation, seed, index) {
    if (!variation) return color;
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255),
      max = Math.max(...rgb),
      min = Math.min(...rgb),
      d = max - min;
    let h =
      d === 0
        ? 0
        : max === rgb[0]
          ? ((rgb[1] - rgb[2]) / d + 6) % 6
          : max === rgb[1]
            ? (rgb[2] - rgb[0]) / d + 2
            : (rgb[0] - rgb[1]) / d + 4;
    h = (h / 6 + (random(seed, index) * variation) / 100) % 1;
    const c = d,
      x = c * (1 - Math.abs(((h * 6) % 2) - 1)),
      m = max - c;
    const parts =
      h < 1 / 6
        ? [c, x, 0]
        : h < 2 / 6
          ? [x, c, 0]
          : h < 3 / 6
            ? [0, c, x]
            : h < 4 / 6
              ? [0, x, c]
              : h < 5 / 6
                ? [x, 0, c]
                : [c, 0, x];
    return (
      "#" +
      parts
        .map((v) =>
          Math.round((v + m) * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("") +
      color.slice(7)
    );
  }
  function timing(e, p, t) {
    const start = p[e.trigger || "end"],
      duration = e.duration ?? 1600;
    return {
      age: t - start,
      duration,
      active: t >= start && t < start + duration,
    };
  }
  function state(e, p, t, width, height) {
    const q = timing(e, p, t);
    if (!q.active) return [];
    const seed = ((e.seed ?? 42) ^ Math.round(p.start)) >>> 0,
      count = e.count ?? (e.type === "drip" ? 24 : 48),
      out = [];
    for (let i = 0; i < count; i++) {
      const r = (n) => random(seed, i * 8 + n),
        birth = e.type !== "explode" ? r(0) * q.duration * 0.55 : 0,
        age = (q.age - birth) / 1000;
      if (age < 0) continue;
      const life = (q.duration - birth) / 1000,
        u = age / life,
        angle = r(1) * Math.PI * 2,
        speed = (e.speed ?? 180) * (0.4 + r(2));
      out.push({
        i,
        x: e.type === "drip" ? r(3) * width : Math.cos(angle) * speed * age,
        y:
          (e.type === "drip" ? height * 0.32 : 0) +
          (e.type === "drip" ? 30 : Math.sin(angle) * speed) * age +
          0.5 * (e.gravity ?? 320) * age * age,
        rotation: (r(4) - 0.5) * 8 * age,
        alpha: Math.max(0, 1 - u * u),
        size: (e.size ?? 4) * (0.5 + r(5)),
      });
    }
    if (e.type !== "drip" && e.type !== "explode")
      for (const a of out) {
        const r = (n) => random(seed, a.i * 8 + n),
          age = (q.age - r(0) * q.duration * 0.55) / 1000;
        a.x += width / 2;
        if (e.type === "bubbles") {
          a.x = r(3) * width + Math.sin(age * 3 + r(4) * 6) * 12;
          a.y =
            -height * 0.3 -
            (e.speed ?? 45) * age +
            0.5 * (e.gravity ?? -30) * age * age;
        }
        if (e.type === "glitter") {
          a.x = r(3) * width + Math.sin(age * 2 + r(4) * 6) * 8;
          a.y = -r(2) * height + (e.gravity ?? 15) * age * age * 0.5;
          a.alpha *= 0.25 + 0.75 * Math.sin(age * 12 + r(4) * 6) ** 2;
        }
      }
    return out;
  }
  function draw(ctx, es, p, t, width, height, paint) {
    const explosion = es.find((e) => e.type === "explode"),
      q = explosion && timing(explosion, p, t);
    if (!q || q.age < 0) paint();
    else if (q.active) {
      // Triangular cells clip the actual outlined/highlighted syllable, cutting
      // through glyph interiors rather than moving complete letters or syllables.
      const count = explosion.count ?? 48,
        cols = Math.min(
          Math.max(1, Math.floor(count / 2)),
          Math.max(
            1,
            Math.floor(Math.sqrt(((count / 2) * width) / Math.max(1, height))),
          ),
        ),
        rows = Math.max(1, Math.floor(count / (cols * 2)));
      const pad = Math.max(8, ctx.lineWidth * 2),
        left = -pad,
        top = -height * 0.8 - pad,
        cw = (width + pad * 2) / cols,
        ch = (height * 1.6 + pad * 2) / rows;
      for (const a of state(
        { ...explosion, count: cols * rows * 2 },
        p,
        t,
        width,
        height,
      )) {
        const cell = Math.floor(a.i / 2),
          x = left + (cell % cols) * cw,
          y = top + Math.floor(cell / cols) * ch,
          cx = x + cw / 2,
          cy = y + ch / 2;
        ctx.save();
        try {
          ctx.translate(cx + a.x, cy + a.y);
          ctx.rotate(a.rotation);
          ctx.translate(-cx, -cy);
          ctx.globalAlpha *= a.alpha;
          ctx.beginPath();
          ctx.moveTo(x, y);
          if (a.i % 2) {
            ctx.lineTo(x, y + ch);
            ctx.lineTo(x + cw, y + ch);
          } else {
            ctx.lineTo(x + cw, y);
            ctx.lineTo(x + cw, y + ch);
          }
          ctx.closePath();
          ctx.clip();
          paint();
        } finally {
          ctx.restore();
        }
      }
    }
    for (const e of es.filter((e) =>
      ["sparks", "glitter", "bubbles", "confetti"].includes(e.type),
    ))
      for (const a of state(e, p, t, width, height)) {
        ctx.save();
        try {
          ctx.translate(a.x, a.y);
          ctx.rotate(a.rotation);
          ctx.globalAlpha *= a.alpha;
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
          const color = varyColor(
            e.color ?? (e.type === "bubbles" ? "#80dfff" : "#ffce40"),
            e.colorVariation ?? (e.type === "confetti" ? 100 : 0),
            ((e.seed ?? 42) ^ Math.round(p.start)) >>> 0,
            a.i,
          );
          ctx.fillStyle = ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          if (e.type === "confetti") {
            ctx.scale(Math.cos(a.rotation * 2), 1);
            ctx.fillRect(-a.size, -a.size / 2, a.size * 2, a.size);
          } else if (e.type === "bubbles" && e.shape === "heart") {
            ctx.scale(a.size, a.size);
            ctx.beginPath();
            ctx.moveTo(0, 0.9);
            ctx.bezierCurveTo(-2, -0.3, -0.8, -1.6, 0, -0.6);
            ctx.bezierCurveTo(0.8, -1.6, 2, -0.3, 0, 0.9);
            ctx.closePath();
            ctx.fill();
          } else if (e.type === "bubbles" && e.shape === "skull") {
            ctx.scale(a.size, a.size);
            ctx.beginPath();
            ctx.moveTo(-0.65, 0.4);
            ctx.bezierCurveTo(-1.6, -1.6, 1.6, -1.6, 0.65, 0.4);
            ctx.lineTo(0.55, 1);
            ctx.lineTo(-0.55, 1);
            ctx.closePath();
            // Even-odd holes remain transparent over any song background.
            for (const x of [-0.38, 0.38]) {
              ctx.moveTo(x + 0.22, -0.12);
              ctx.ellipse(x, -0.12, 0.22, 0.26, 0, 0, Math.PI * 2);
              ctx.closePath();
            }
            ctx.moveTo(0, 0.18);
            ctx.lineTo(-0.14, 0.43);
            ctx.lineTo(0.14, 0.43);
            ctx.closePath();
            for (const x of [-0.25, 0.15]) ctx.rect(x, 0.68, 0.1, 0.32);
            ctx.fill("evenodd");
          } else if (e.type === "bubbles") {
            ctx.beginPath();
            ctx.ellipse(0, 0, a.size, a.size, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha *= 0.5;
            ctx.beginPath();
            ctx.ellipse(
              -a.size * 0.3,
              -a.size * 0.3,
              a.size * 0.2,
              a.size * 0.2,
              0,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          } else if (e.type === "sparks") {
            ctx.beginPath();
            ctx.moveTo(-a.size * 2, 0);
            ctx.lineTo(a.size * 2, 0);
            ctx.stroke();
          } else {
            ctx.beginPath();
            for (let j = 0; j < 8; j++) {
              const angle = (j * Math.PI) / 4,
                r = j % 2 ? a.size * 0.25 : a.size;
              const x = Math.cos(angle) * r,
                y = Math.sin(angle) * r;
              j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
            }
            ctx.closePath();
            ctx.fill();
          }
        } finally {
          ctx.restore();
        }
      }
    for (const e of es.filter((e) => e.type === "drip"))
      for (const a of state(e, p, t, width, height)) {
        ctx.save();
        try {
          ctx.globalAlpha *= a.alpha;
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
          ctx.fillStyle = varyColor(
            e.color,
            e.colorVariation ?? 0,
            ((e.seed ?? 42) ^ Math.round(p.start)) >>> 0,
            a.i,
          );
          ctx.beginPath();
          ctx.ellipse(
            a.x,
            a.y,
            a.size * 0.65,
            a.size * (1.2 + Math.min(1, (t - p[e.trigger || "end"]) / 1000)),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        } finally {
          ctx.restore();
        }
      }
  }
  const api = {
    validate,
    validateEffects,
    effects,
    automatic,
    drawAutomatic,
    state,
    timing,
    draw,
    varyColor,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.TextParticles = api;
})(globalThis);
