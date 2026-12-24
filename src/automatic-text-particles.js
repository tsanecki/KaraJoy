/* Playback-only word effects. KJ authoring tools share text-particles.js. */
(function (root) {
  "use strict";
  const { draw, timing } = typeof module !== "undefined"
    ? require("./text-particles.js")
    : root.TextParticles;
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
    [{ type: "bubbles", shape: "star", color: "#fff1a8", size: 6 }, [
      "star stars starlight starry", "gwiazda gwiazdy gwiazd gwiazdę gwiazdą gwiazdami gwiazdka gwiazdki gwiazdek",
      "stern sterne sternen sternchen", "зірка зірки зірок зірочка зоря зорі зірками", "stella stelle stellina stelline",
      "étoile étoiles étoilé étoilée estrella estrellas estrellita estrela estrelas estrelinha",
      "звезды звёзды звёзд звёздочка", "ster sterren sterretje sterretjes",
      "stjärna stjärnor stjerne stjerner stjärnljus", "tähti tähdet tähtien",
      "hvězda hvězdy hvězdička hviezda hviezdy hviezdička", "zvijezda zvijezde zvezda zvezde звезде",
      "stea stele steluță steluțe csillag csillagok csillagocska", "звезда звезди αστέρι αστέρια άστρο άστρα",
      "yıldız yıldızlar yildiz yildizlar", "نجم نجوم نجمة نجمات",
      "כוכב כוכבים ستاره ستارگان ستارہ ستارے",
      "तारा तारे तारों सितारा सितारे सितारों তারকা নক্ষত্র",
      "星 星々 星空 星星 星辰 별 별들 별빛 ดาว ดวงดาว",
      "bintang bituin",
    ]],
    [{ type: "glitter", color: "#fff1a8", size: 5 }, [
      "shine shining sparkle blask glanz сяйво brillare briller brilho сияние",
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
  function matchRow(row) {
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
  function forRow(row) {
    const matches = matchRow(row);
    if (!matches.size) return;
    return (ctx, segment, time, height) => {
      const cues = matches.get(segment);
      if (cues) drawAutomatic(ctx, cues, segment, time, height);
    };
  }
  const api = { matchRow, forRow };
  if (typeof module !== "undefined") module.exports = api;
  else root.AutomaticTextParticles = api;
})(globalThis);
