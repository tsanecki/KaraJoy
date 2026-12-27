/* UI-only exact-message translation: song titles and lyrics are never translated. */
(() => {
  'use strict';
  const supported = ['pl', 'en-US', 'en-GB', 'de', 'uk', 'it'];
  const rows = `Ustawienia|Settings|Einstellungen|Налаштування|Impostazioni
Język|Language|Sprache|Мова|Lingua
Automatycznie (język systemu)|Automatic (system language)|Automatisch (Systemsprache)|Автоматично (мова системи)|Automatico (lingua del sistema)
NASTĘPNY WYSTĘP|NEXT PERFORMANCE|NÄCHSTER AUFTRITT|НАСТУПНИЙ ВИСТУП|PROSSIMA ESIBIZIONE
Wybierz utwór|Choose a song|Titel auswählen|Виберіть пісню|Scegli un brano
Wybierz utwór z biblioteki i dodaj go do kolejki|Choose a song from the library and add it to the queue|Wähle einen Titel aus der Bibliothek und füge ihn zur Warteschlange hinzu|Виберіть пісню з бібліотеки й додайте її до черги|Scegli un brano dalla libreria e aggiungilo alla coda
Ścieżki audio · miks|Audio tracks · mix|Audiospuren · Mix|Аудіодоріжки · мікс|Tracce audio · mix
▶ Odtwórz|▶ Play|▶ Abspielen|▶ Відтворити|▶ Riproduci
Odtwórz|Play|Abspielen|Відтворити|Riproduci
Pauza|Pause|Pause|Пауза|Pausa
⏭ Odłóż występ|⏭ Defer performance|⏭ Auftritt verschieben|⏭ Відкласти виступ|⏭ Rimanda esibizione
Tempo|Tempo|Tempo|Темп|Tempo
Tonacja|Key|Tonart|Тональність|Tonalità
Reset|Reset|Zurücksetzen|Скинути|Ripristina
Konwersja|Conversion|Konvertierung|Конвертація|Conversione
Muzyka w przerwach|Break music|Pausenmusik|Музика під час перерв|Musica nelle pause
Pusta playlista|Empty playlist|Leere Wiedergabeliste|Порожній список відтворення|Playlist vuota
＋ Dodaj pliki|＋ Add files|＋ Dateien hinzufügen|＋ Додати файли|＋ Aggiungi file
Przeciągnij MP3 lub OGG na listę|Drag MP3 or OGG files onto the list|MP3- oder OGG-Dateien auf die Liste ziehen|Перетягніть MP3 або OGG до списку|Trascina file MP3 o OGG nell'elenco
Kolejka|Queue|Warteschlange|Черга|Coda
Zapisz|Save|Speichern|Зберегти|Salva
Wczytaj|Load|Laden|Завантажити|Carica
Wyczyść|Clear|Leeren|Очистити|Svuota
Kolejka jest pusta.|The queue is empty.|Die Warteschlange ist leer.|Черга порожня.|La coda è vuota.
Dodaj film z YouTube|Add a YouTube video|YouTube-Video hinzufügen|Додати відео з YouTube|Aggiungi un video YouTube
Link do filmu|Video URL|Video-Link|Посилання на відео|Link al video
Śpiewa|Singer|Sänger|Виконавець|Cantante
Anuluj|Cancel|Abbrechen|Скасувати|Annulla
Dodaj do kolejki|Add to queue|Zur Warteschlange hinzufügen|Додати до черги|Aggiungi alla coda
▶ Uruchom kolejkę|▶ Start queue|▶ Warteschlange starten|▶ Запустити чергу|▶ Avvia coda
⏭ Pomiń|⏭ Skip|⏭ Überspringen|⏭ Пропустити|⏭ Salta
Anuluj pobieranie|Cancel download|Download abbrechen|Скасувати завантаження|Annulla download
Zatrzymaj kolejkę|Stop queue|Warteschlange stoppen|Зупинити чергу|Ferma coda
Biblioteka|Library|Bibliothek|Бібліотека|Libreria
Odśwież|Refresh|Aktualisieren|Оновити|Aggiorna
Wczytywanie biblioteki…|Loading library…|Bibliothek wird geladen…|Завантаження бібліотеки…|Caricamento libreria…
Pokaż więcej|Show more|Mehr anzeigen|Показати більше|Mostra altro
Zarządzaj katalogami|Manage folders|Ordner verwalten|Керування теками|Gestisci cartelle
Preferencje odtwarzania i lokalna biblioteka utworów.|Playback preferences and local song library.|Wiedergabeeinstellungen und lokale Titelbibliothek.|Налаштування відтворення та локальна бібліотека пісень.|Preferenze di riproduzione e libreria locale.
← Ekran DJ-a|← DJ screen|← DJ-Ansicht|← Екран діджея|← Schermata DJ
Odtwarzanie|Playback|Wiedergabe|Відтворення|Riproduzione
Wzbogacaj tekst efektami|Add effects to lyrics|Liedtext mit Effekten ergänzen|Додавати ефекти до тексту пісень|Aggiungi effetti al testo
Podświetlanie|Highlighting|Hervorhebung|Підсвічування|Evidenziazione
Według pliku|From file|Laut Datei|З файлу|Dal file
Płynne|Smooth|Fließend|Плавне|Graduale
Blokowe|Block|Blockweise|Блокове|A blocchi
Bez koloru|No color|Ohne Farbe|Без кольору|Senza colore
Wskazówki|Guides|Hilfen|Підказки|Guide
Wyłączone|Off|Aus|Вимкнено|Disattivato
Piłeczka|Bouncing ball|Springender Ball|Кулька|Pallina
Pasek startowy|Lead-in bar|Startbalken|Стартова смуга|Barra iniziale
Piłeczka i pasek|Ball and bar|Ball und Balken|Кулька та смуга|Pallina e barra
Położenie paska|Bar position|Position der Leiste|Положення смуги|Posizione della barra
Na dole|Bottom|Unten|Унизу|In basso
Na górze|Top|Oben|Угорі|In alto
Styl piłeczki|Ball style|Ballstil|Стиль кульки|Stile della pallina
Nutka|Music note|Musiknote|Нота|Nota musicale
Mikrofon|Microphone|Mikrofon|Мікрофон|Microfono
Banan|Banana|Banane|Банан|Banana
Papier toaletowy|Toilet paper|Toilettenpapier|Туалетний папір|Carta igienica
Skacząca żaba|Jumping frog|Springender Frosch|Жаба, що стрибає|Rana saltellante
Skacząca foka|Jumping seal|Springende Robbe|Тюлень, що стрибає|Foca saltellante
Biegnący kot|Running cat|Laufende Katze|Кіт, що біжить|Gatto che corre
Tryb szalonej imprezy|Crazy party mode|Verrückter Party-Modus|Режим шаленої вечірки|Modalità festa scatenata
Odbicie piłeczki|Ball bounce|Aufsetzpunkt des Balls|Відскок кульки|Rimbalzo della pallina
Na początku sylaby|At the start of the syllable|Am Silbenanfang|На початку складу|All'inizio della sillaba
W środku sylaby|In the middle of the syllable|In der Silbenmitte|У середині складу|A metà della sillaba
Na końcu sylaby|At the end of the syllable|Am Silbenende|У кінці складу|Alla fine della sillaba
Na początku wyrazu|At the start of the word|Am Wortanfang|На початку слова|All'inizio della parola
W środku wyrazu|In the middle of the word|In der Wortmitte|У середині слова|A metà della parola
Na końcu wyrazu|At the end of the word|Am Wortende|У кінці слова|Alla fine della parola
Przerwy instrumentalne|Instrumental breaks|Instrumentalpausen|Інструментальні перерви|Pause strumentali
Dotyczy tekstu KJ/KFN, nie grafiki CDG.|Applies to KJ/KFN lyrics, not CDG graphics.|Gilt für KJ/KFN-Texte, nicht für CDG-Grafiken.|Стосується текстів KJ/KFN, а не графіки CDG.|Si applica ai testi KJ/KFN, non alla grafica CDG.
Wizualizacje|Visualizations|Visualisierungen|Візуалізації|Visualizzazioni
Tło z pliku|Background from file|Hintergrund aus Datei|Тло з файлу|Sfondo dal file
Z zasobów pliku|From file resources|Aus Dateiressourcen|З ресурсів файлу|Dalle risorse del file
Brak|None|Keine|Немає|Nessuno
Wizualizacja przy braku tła z pliku|Visualization when no file background is available|Visualisierung ohne Dateihintergrund|Візуалізація за відсутності тла з файлу|Visualizzazione in assenza di sfondo nel file
Wbudowana animacja KaraJoy|Built-in KaraJoy animation|Integrierte KaraJoy-Animation|Вбудована анімація KaraJoy|Animazione KaraJoy integrata
Brak dodatkowego tła|No additional background|Kein zusätzlicher Hintergrund|Без додаткового тла|Nessuno sfondo aggiuntivo
Butterchurn • wybrany preset|Butterchurn • selected preset|Butterchurn • gewählte Vorgabe|Butterchurn • вибраний пресет|Butterchurn • preset selezionato
Butterchurn • losowy preset|Butterchurn • random preset|Butterchurn • zufällige Vorgabe|Butterchurn • випадковий пресет|Butterchurn • preset casuale
Dźwięk i synchronizacja|Audio and synchronization|Audio und Synchronisierung|Звук і синхронізація|Audio e sincronizzazione
Urządzenie wyjściowe|Output device|Ausgabegerät|Пристрій виведення|Dispositivo di uscita
Domyślne urządzenie systemowe|System default device|Standardgerät des Systems|Типовий системний пристрій|Dispositivo predefinito di sistema
Wczytywanie ustawień…|Loading settings…|Einstellungen werden geladen…|Завантаження налаштувань…|Caricamento impostazioni…
Korekta synchronizacji obrazu|Video synchronization offset|Bildsynchronisierung korrigieren|Корекція синхронізації зображення|Correzione sincronizzazione video
Wyzeruj|Reset|Zurücksetzen|Скинути|Azzera
Ukrywaj nazwy ścieżek w mikserze|Hide track names in the mixer|Spurnamen im Mixer ausblenden|Приховувати назви доріжок у мікшері|Nascondi i nomi delle tracce nel mixer
Wczytywanie ustawień MIDI…|Loading MIDI settings…|MIDI-Einstellungen werden geladen…|Завантаження налаштувань MIDI…|Caricamento impostazioni MIDI…
Wybierz SoundFont…|Choose SoundFont…|SoundFont auswählen…|Вибрати SoundFont…|Scegli SoundFont…
Użyj systemowego|Use system default|Systemstandard verwenden|Використати системний|Usa quello di sistema
Ścieżka do yt-dlp|Path to yt-dlp|Pfad zu yt-dlp|Шлях до yt-dlp|Percorso di yt-dlp
Wybierz plik…|Choose file…|Datei auswählen…|Вибрати файл…|Scegli file…
Wykryj automatycznie|Detect automatically|Automatisch erkennen|Визначити автоматично|Rileva automaticamente
Maksymalna jakość filmu|Maximum video quality|Maximale Videoqualität|Максимальна якість відео|Qualità video massima
Sprawdź konfigurację|Check configuration|Konfiguration prüfen|Перевірити конфігурацію|Verifica configurazione
Kolejka i zapowiedzi|Queue and announcements|Warteschlange und Ankündigungen|Черга та оголошення|Coda e annunci
Uruchom odtwarzanie po dodaniu pierwszego utworu do kolejki|Start playback when the first song is added to the queue|Wiedergabe starten, sobald der erste Titel zur Warteschlange hinzugefügt wird|Починати відтворення після додавання першої пісні до черги|Avvia la riproduzione quando il primo brano viene aggiunto alla coda
Pokazuj na pasku aktualny utwór i osobę śpiewającą|Show the current song and singer on the ticker|Aktuellen Titel und Sänger im Lauftext anzeigen|Показувати поточну пісню та виконавця в рухомому рядку|Mostra il brano e chi canta nella barra scorrevole
Częstotliwość zapowiedzi|Ticker frequency|Häufigkeit des Lauftexts|Частота оголошень|Frequenza degli annunci
Często|Often|Oft|Часто|Spesso
Średnio|Moderately often|Gelegentlich|Помірно|Ogni tanto
Rzadko|Rarely|Selten|Рідко|Raramente
Kolejne utwory na pasku|Upcoming songs on the ticker|Nächste Titel im Lauftext|Наступні пісні в рухомому рядку|Brani successivi nella barra scorrevole
Położenie paska|Ticker position|Position des Lauftexts|Положення рухомого рядка|Posizione della barra scorrevole
Aktualny utwór:|Now playing:|Aktueller Titel:|Поточна пісня:|Brano attuale:
śpiewa:|sung by:|es singt:|співає:|canta:
kolejne:|up next:|danach:|далі:|a seguire:
Kolejne:|Up next:|Danach:|Далі:|A seguire:
Podczas pauzy|When paused|Bei Pause|Під час паузи|Durante la pausa
Pokazuj logo KaraJoy|Show the KaraJoy logo|KaraJoy-Logo anzeigen|Показувати логотип KaraJoy|Mostra il logo di KaraJoy
Pokazuj zatrzymany utwór|Show the paused song|Pausierten Titel anzeigen|Показувати призупинену пісню|Mostra il brano in pausa
Rozpoczęcie występu|Performance start|Auftrittsbeginn|Початок виступу|Inizio esibizione
Automatycznie po przerwie|Automatically after the break|Automatisch nach der Pause|Автоматично після перерви|Automaticamente dopo la pausa
Na żądanie DJ-a (PLAY / spacja)|On DJ request (PLAY / space)|Auf DJ-Anforderung (PLAY / Leertaste)|За командою діджея (PLAY / пробіл)|Su richiesta del DJ (PLAY / spazio)
Przerwa przed występem (s)|Break before performance (s)|Pause vor dem Auftritt (s)|Перерва перед виступом (с)|Pausa prima dell'esibizione (s)
Konwertuj utwory w tle po dodaniu do kolejki|Convert songs in the background when queued|Titel nach dem Einreihen im Hintergrund konvertieren|Конвертувати пісні у фоні після додавання до черги|Converti i brani in background quando aggiunti alla coda
Priorytet konwertera w tle|Background converter priority|Priorität der Hintergrundkonvertierung|Пріоритет фонового конвертера|Priorità del convertitore in background
Wysoki|High|Hoch|Високий|Alta
Średni|Medium|Mittel|Середній|Media
Niski|Low|Niedrig|Низький|Bassa
Zapisuj pliki KJ po konwersji|Save KJ files after conversion|KJ-Dateien nach Konvertierung speichern|Зберігати файли KJ після конвертації|Salva i file KJ dopo la conversione
Katalogi biblioteki|Library folders|Bibliotheksordner|Теки бібліотеки|Cartelle della libreria
＋ Dodaj katalogi|＋ Add folders|＋ Ordner hinzufügen|＋ Додати теки|＋ Aggiungi cartelle
Głośność|Volume|Lautstärke|Гучність|Volume
Pozycja odtwarzania|Playback position|Wiedergabeposition|Позиція відтворення|Posizione di riproduzione
Drugi ekran|Second screen|Zweiter Bildschirm|Другий екран|Secondo schermo
Komunikaty konwertera|Converter messages|Konvertermeldungen|Повідомлення конвертера|Messaggi del convertitore`;
  const messages = new Map((rows + '\n' + (window.KaraI18nExtra || '')).split('\n').filter(Boolean).map(row => { const [pl,en,de,uk,it] = row.split('|'); return [pl, {pl,'en-US':en,'en-GB':en.replace(/color/g,'colour').replace(/zation/g,'sation'),de,uk,it}]; }));
  for (const n of [5,10,15,20,30]) messages.set(`Od ${n} s`, {pl:`Od ${n} s`,'en-US':`From ${n} s`,'en-GB':`From ${n} s`,de:`Ab ${n} s`,uk:`Від ${n} с`,it:`Da ${n} s`});
  function resolve(preference, languages = navigator.languages) {
    if (supported.includes(preference)) return preference;
    for (const value of languages || []) {
      const lang = value.toLowerCase();
      if (lang.startsWith('en')) return lang === 'en-gb' ? 'en-GB' : 'en-US';
      const base = lang.split('-')[0];
      if (supported.includes(base)) return base;
    }
    return 'en-US';
  }
  let locale = resolve('auto');
  const originals = new WeakMap();
  const attrs = ['title', 'aria-label', 'placeholder'];
  const observer = new MutationObserver(() => translate());
  function translate() {
    observer.disconnect();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement.id === 'artist' ||
          node.parentElement.closest('script,style,canvas,#title,#announcement,#library-list,#queue-list,[translate="no"]')) continue;
      const current = node.textContent;
      const previous = originals.get(node);
      const source = previous && previous.output === current ? previous.source : current;
      const normalized = source.replace(/\s+/g,' ').trim();
      const translated = message(normalized);
      const entry = translated !== normalized || messages.has(normalized) ? {[locale]: translated} : null;
      if (entry) {
        const output = source.replace(/\S[\s\S]*\S|\S/, entry[locale]);
        node.textContent = output;
        originals.set(node, {source, output});
      }
    }
    for (const node of document.querySelectorAll('[title],[aria-label],[placeholder]')) {
      let record = originals.get(node) || {};
      for (const attr of attrs) {
        const current = node.getAttribute(attr); if (!current) continue;
        const source = record[attr]?.output === current ? record[attr].source : current;
        const entry = messages.get(source);
        if (entry) {node.setAttribute(attr,entry[locale] || entry['en-US'] || source);record[attr]={source,output:entry[locale] || entry['en-US'] || source};}
      }
      originals.set(node,record);
    }
    document.documentElement.lang = locale;
    observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attrs});
  }
  const prefixes = [...messages.entries()].filter(([key]) => key.endsWith(': '));
  function message(source) {
    const exact = messages.get(source);
    if (exact) return exact[locale] || exact['en-US'] || source;
    const prefix = prefixes.find(([key]) => source.startsWith(key));
    return prefix ? (prefix[1][locale] || prefix[1]['en-US'] || prefix[0]) + source.slice(prefix[0].length) : source;
  }
  window.KaraI18n = { resolve, t: message };
  document.addEventListener('DOMContentLoaded', async () => {
    if (document.body.classList.contains('audience')) {
      locale = resolve(new URLSearchParams(location.search).get('language'));
      translate();
      return;
    }
    const select = document.getElementById('ui-language');
    try {const settings = await window.kara.settings();select.value = settings.language || 'auto';locale=resolve(select.value);} catch (e) {console.error(e);}
    translate();
    select.addEventListener('change',async () => {
      const previous = select.dataset.saved || 'auto';
      try { await window.kara.saveLanguage(select.value);select.dataset.saved=select.value;locale=resolve(select.value);translate(); }
      catch(e) {select.value=previous;console.error(e);}
    });
    select.dataset.saved = select.value;
  });
})();
