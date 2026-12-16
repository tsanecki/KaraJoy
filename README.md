# KaraJoy 0.32.0

Linux-first, offline, native Electron desktop karaoke player; **only KJ is played**. Library playback converts KFN/CDG/KAR in memory by default, with optional KJ export next to the source; explicit file conversion remains available via the CLI. No Python or HTTP server. Source prototype, not yet a distributable binary. Format KJ 1.5 draft: [specification](docs/KJ-1.0.md).

## Import KAR / MIDI i SoundFont

- Pliki `.kar` i `.mid` (SMF typ 0/1, PPQ) są wykrywane w bibliotece i oznaczane jako KAR, można je przeciągnąć do kolejki i odtworzyć po konwersji w pamięci. Opcja „Zapisuj przekonwertowane pliki KJ” zapisuje także KAR/MID obok źródła, bez nadpisywania istniejącego KJ.
- Import obsługuje tekst Soft Karaoke (meta FF 01), standardowe zdarzenia tekstu MIDI (FF 05), tagi `@T` i `@L`, ukośniki, nowe wiersze, running status i zmiany tempa ze wszystkich ścieżek. UTF-8 ma pierwszeństwo, a starsze kodowanie jest dobierane według języka (m.in. Windows-1250 dla POL). Onsety sylab pochodzą z MIDI, czasy końca i podział stron są przybliżone. Zwykłe pliki MIDI/KAR bez znaczników tekstu tworzą wyłącznie podkład; wielowierszowe informacje o autorze na początku ścieżki nie są traktowane jako napisy. Nietypowe warianty SysEx z tekstem, SMF 2, SMPTE i inne kontenery nie są obsługiwane. Limit 16 MiB i 20 minut.
- Dla ścieżek bez jawnych spacji, w których końcowy myślnik oznacza kontynuację sylaby, importer odtwarza odstępy między wyrazami i usuwa znaczniki podziału sylab. Zapisuje tryb w `karMetadata.lyricSpacing`; czasy rozpoczęcia pozostają bez zmian. Ścieżki z jawnymi odstępami lub bez rozpoznawalnej konwencji zachowują tekst źródłowy. Aby poprawić sklejone napisy w istniejącym KJ, przekonwertuj ponownie plik KAR/MID.
- Import KAR/MID nie zawiera tła z pliku. Zgodnie z ustawieniem Wizualizacje odtwarzacz wybiera wbudowaną animację, wybrany lub losowy preset MilkDrop/Butterchurn albo brak dodatkowej wizualizacji, także dla utworów bez tekstu. Dotyczy również wcześniej zapisanych KJ z KAR/MID; nie trzeba ich konwertować ponownie. Jeśli KJ edytowano i dodano prawdziwą warstwę tła, opcja Z zasobów pliku zachowuje ją. Błędy renderowania MilkDrop i wbudowanej animacji nie blokują już rysowania tekstu ani wysyłania aktualnego czasu odtwarzania na drugi ekran.
- **Ustawienia → MIDI / KAR → Wybierz SoundFont…**: wybór lokalnego SF2, SF3 lub DLS. Program zapamiętuje ścieżkę; nie kopiuje banku do KJ. „Użyj systemowego” przywraca tryb automatyczny. Program szuka znanych systemowych banków GM, w tym Windows `%WINDIR%\System32\drivers\gm.dls` oraz domyślnych SF2/SF3 w Linux/macOS, a następnie próbuje domyślnego banku FluidSynth. Brak syntezatora lub sprawnego banku zgłaszany jest jako błąd, nie jako udany import ciszy. Zmiana banku wpływa na następne konwersje, nie na już zapisane KJ.
- Synteza offline przez FluidSynth, 44,1 kHz stereo. Jeżeli FFmpeg jest dostępny, podkład jest kompresowany bezstratnie do FLAC; w przeciwnym razie WAV. Oryginał KAR zostaje w `source/original.kar`. Powstały KJ nie wymaga SoundFonta, FluidSynth ani dostępu do pliku źródłowego podczas odtwarzania. Nie jest to odtwarzanie przez systemowy port MIDI i jego brzmienie może się różnić.
- Windows x64: nowe buildy dołączają oficjalny FluidSynth 2.5.7 z obsługą DLS (weryfikacja SHA-256 przed rozpakowaniem). Przy pracy z kodem bez zbudowanego pakietu użyj `node scripts/prepare-fluidsynth.cjs` lub zainstaluj FluidSynth. Linux: zainstaluj aktualny pakiet `fluidsynth` oraz np. `fluid-soundfont-gm` (Debian/Ubuntu); macOS: np. `brew install fluid-synth`. Obsługa DLS zależy od wersji i konfiguracji silnika. W systemie bez banku wybierz SF2/SF3. Używaj aktualizowanego syntezatora.
- CLI: `node src/cli.cjs kar input.kar output.kj [--soundfont bank.sf2]`; `node src/cli.cjs inspect-kar input.kar` odczytuje metadane i czasy tekstu bez syntezy. Komenda `kar` oraz `inspect-kar` przyjmują również pliki `.mid`. Bez argumentu CLI używa trybu automatycznego (można dodatkowo wskazać bank przez `KARAJOY_SOUNDFONT`); ustawienia GUI nie są odczytywane przez CLI. `KARAJOY_FLUIDSYNTH` pozwala wskazać lokalny program FluidSynth.
- Testy: `npm test`; ustaw `KARAJOY_TEST_MIDI=1`, aby uruchomić również test rzeczywistej syntezy przy dostępnym FluidSynth i banku systemowym. `KARAJOY_TEST_SOUNDFONT` umożliwia test wybranego banku.


## 0.32 — urządzenie wyjściowe i synchronizacja

- Ustawienia → Dźwięk i synchronizacja: wybór wyjścia udostępnionego przez system/Chromium, domyślne wyjście systemowe, odświeżanie listy także po zmianie urządzeń. Bez przechwytywania mikrofonu. Preferencje zapisywane w settings.json. Brak nazw lub dodatkowych wyjść może wynikać z ograniczeń platformy/uprawnień.
- Cały miks, również z procesorem tonacji, korzysta z `AudioContext.setSinkId`. Wybór przed odtwarzaniem jest stosowany przy inicjalizacji grafu; zmiana w trakcie odtwarzania może powodować krótką przerwę. Jeśli przełączenie nie powiedzie się, program próbuje wrócić na domyślne wyjście, a nie zmienia zapisanej preferencji. Nieobsługiwane API i błędy są sygnalizowane w ustawieniach.
- Korekta obrazu od −2000 do +2000 ms, krok 10 ms, domyślnie 0. Dodatnia wartość opóźnia obraz względem audio, ujemna przyspiesza. To milisekundy czasu rzeczywistego, przeliczane według tempa utworu. Korekta dotyczy wspólnego zegara renderowania DJ/publiczność (tekst, CDG, wideo i przerwy instrumentalne), nie zmienia audio, przewijania ani zapowiedzi. Nie mierzy automatycznie opóźnienia sprzętu.
- Testy: `npm test`, `python3 test/ui-audio-output-0.32.py`. Fizyczne przełączanie urządzeń w Electronie wymaga weryfikacji na docelowym komputerze.

## 0.31.1 — czyszczenie kolejki

- Przycisk **Wyczyść** usuwa wszystkie oczekujące występy po potwierdzeniu (domyślnie Anuluj). Bieżący występ, także w trakcie zapowiedzi lub pauzy, pozostaje bez zmian. Pusta kolejka wyłącza przycisk. Zmiana zapisuje się automatycznie; biblioteka i zapisane pliki KJQ pozostają nietknięte. Jeśli kolejka zmieni się podczas potwierdzania, operacja jest anulowana.

## 0.31 — trwała kolejka występów

- Kolejka automatycznie zapisywana przy każdej zmianie (także edycja imienia, tempa i tonacji) w `app.getPath('userData')/queue-session.json`. Zapis atomowy; odliczanie nie powoduje zapisów.
- Przy uruchomieniu przywracane są oczekujące pozycje oraz ewentualny niedokończony występ jako pierwsza pozycja. Nie jest przywracany czas odtwarzania ani odliczanie. Start wymaga decyzji DJ-a po przeskanowaniu biblioteki.
- Przyciski **Zapisz** i **Wczytaj** w nagłówku kolejki umożliwiają eksport i import `.kjq` (JSON, wersja 1). Wczytanie zastępuje kolejkę po potwierdzeniu i jest dostępne tylko poza aktywną kolejką. Błędny plik nie zmienia kolejki.
- Pliki kolejki zawierają identyfikatory biblioteki zależne od ścieżek oraz ścieżki plików dodanych spoza biblioteki; nie zawierają audio. Zewnętrzne pliki są ponownie walidowane przed odtworzeniem. Brakujący utwór nie znika automatycznie; można odświeżyć bibliotekę i ponowić próbę lub pominąć występ.
- Testy: `npm test`, `python3 test/ui-session-0.31.py` (symulowane IPC i audio).

## 0.30 — indywidualna głośność ścieżek

- Każda ścieżka audio ma checkbox, suwak 0–100% (krok 1%) i odczyt procentowy. Regulacja działa na żywo, także podczas zapowiedzi i pauzy. Odznaczenie ścieżki zachowuje jej poziom do ponownego zaznaczenia. Nowy utwór przywraca 100% dla każdej ścieżki oraz zaznaczenie pierwszej. Poziomy nie są zapisywane w KJ ani w kolejce.
- Wspólny miks zachowuje dotychczasowy zapas przed przesterowaniem: wzmocnienie każdej zaznaczonej ścieżki to jej poziom × głośność główna / liczba zaznaczonych ścieżek. Zmiana suwaka nie zmienia poziomu innych ścieżek ani transportu. Dotyczy Web Audio oraz awaryjnego miksu HTML audio. Zmiana liczby zaznaczonych ścieżek nadal zmienia wspólną normalizację.
- Testy: `npm test`, `python3 test/ui-mixer-0.30.py` (symulowane IPC/audio), `python3 test/audio-mixer-browser.py` (rzeczywisty miks Web Audio). Natywny Electron i instalatory wymagają weryfikacji.

## 0.29 — opcjonalny zapis konwersji KJ

- Ustawienia → Biblioteka → Zapisuj pliki KJ po konwersji (domyślnie wyłączone, również dla starszych ustawień). Działa przy odtwarzaniu bezpośrednim, przygotowaniu występu z kolejki oraz starszym mechanizmie otwierania pliku. Zmiana obowiązuje od następnego wczytania.
- Po włączeniu KFN/CDG są konwertowane i zapisywane jako plik o tej samej nazwie z rozszerzeniem `.kj`, w katalogu źródła. Nie ma okna zapisu; istniejący KJ nie jest nadpisywany, a błąd zapisu nie blokuje odtwarzania z pamięci. Pliki źródłowe pozostają bez zmian. Nowe KJ pojawiają się w bibliotece po jej odświeżeniu (obok źródeł, bez automatycznego usuwania duplikatów).
- Otwarcie istniejącego KJ nie powoduje ponownego zapisu. CLI z jawną ścieżką wyjściową działa bez zmian. Testy: `npm test` i `python3 test/ui-conversion-0.29.py` (Chromium, symulowane IPC).

## 0.28 — suwaki tempa

- Suwak tempa przy odtwarzaczu i w edycji występu: 75–125% co 1%, z bieżącym odczytem procentowym i obsługą klawiatury.
- Zmiana tempa podczas odtwarzania działa na żywo; mikser nadal synchronizuje dodatkowe ścieżki z zegarem głównym. Zapisane tempo występu jest stosowane podczas jego przygotowania i rozpoczęcia. Zmiana na żywo nie nadpisuje ustawień zapisanych w kolejce.
- Test interfejsu: `python3 test/ui-tempo-0.28.py` (Chromium, symulowane IPC i audio utworu).

## 0.27 — logo KaraJoy

- Oryginalne logo WebP na animowanym tle oczekiwania (podgląd DJ-a i publiczność). Podczas zapowiedzi logo znika, żeby nie zasłaniać informacji o występie; podczas karaoke cały ekran oczekiwania jest ukryty.
- Znak graficzny logo w nagłówku DJ-a oraz ikony okna i pakietów Linux/Windows (PNG i ICO). Pliki lokalne, bez nowych zależności. CSP zezwala na obrazy z lokalnych zasobów aplikacji.
- Testy: `npm test` i `python3 test/ui-logo-0.27.py` (Chromium, rzeczywiste obrazy i MP4, symulowane IPC i audio utworu). Natywny Electron i ikony gotowych instalatorów wymagają weryfikacji.

## 0.26 — animowane tło oczekiwania

- Dołączony lokalny film `src/assets/plasma.mp4` (20 s, 1280 × 720) odtwarza się w pętli bez dźwięku na ekranie publiczności i podglądzie DJ-a, gdy nie trwa odtwarzanie: przed pierwszym utworem, po jego zakończeniu, podczas pauzy oraz zapowiedzi kolejnego występu (automatycznej i ręcznej).
- Zapowiedź artysty, tytułu i śpiewającego pozostaje nad filmem na przyciemnionej warstwie. Przy rozpoczęciu karaoke film zostaje wstrzymany i ukryty, a oryginalna scena utworu wraca. Przewijanie lub buforowanie bez pauzy nie przełącza tła. W razie błędu dekodowania filmu pozostaje statyczny gradient. Nie zmieniono formatu KJ ani zależności npm.
- Film jest dołączony do paczki aplikacji, z wyłączeniem z archiwum ASAR dla dostępu do pliku multimedialnego. Nie wymaga połączenia z internetem. Testy: `npm test` i `python3 test/ui-idle-0.26.py` (rzeczywisty film w Chromium, symulowane IPC i audio utworu). Natywny Electron i instalatory wymagają weryfikacji.

## 0.25 — miks wielu ścieżek audio

- Zamiast pojedynczej listy wyboru są checkboxy dla wszystkich ścieżek audio z manifestu. Domyślnie zaznaczona jest pierwsza; można dołączyć lub odłączyć pozostałe w trakcie zapowiedzi, odtwarzania i pauzy. Co najmniej jedna ścieżka pozostaje zaznaczona. Nowe wczytanie utworu (również ponowny odłożony występ) przywraca domyślną ścieżkę.
- Sygnały stereo są sumowane przez wspólną magistralę Web Audio z równym udziałem (głośność globalna / liczba zaznaczonych ścieżek) przed wspólnym procesorem tonacji i analizatorem MilkDrop. Przy braku Web Audio działa awaryjny miks elementów HTML audio, bez zmiany tonacji.
- Pierwsza ścieżka pozostaje zegarem utworu nawet po wyciszeniu. Dodatkowe ścieżki naśladują pozycję, pauzę i tempo pierwszej, a różnica położenia przekraczająca 100 ms jest korygowana przewinięciem. To synchronizacja elementów multimedialnych, nie gwarancja synchronizacji próbkowej. Krótsze ścieżki kończą się wcześniej, dłuższe nie przedłużają utworu. Błąd dodatkowej ścieżki jest zgłaszany i usuwa ją z miksu.
- Miksuje istniejące nagrania; nie izoluje wokalu. Niektóre alternatywne ścieżki KFN mogą być pełnymi miksami, więc połączenie ich może podwoić instrumenty. Nie zmieniono formatu KJ ani zależności npm.
- Testy: `npm test` (211), `python3 test/ui-mixer-0.25.py` i `python3 test/ui-smoke-0.24.py` (symulowane IPC/audio), `python3 test/audio-mixer-browser.py` (rzeczywiste Web Audio w Chromium na dwóch syntetycznych tonach). Procesor tonacji ma osobne testy DSP; pełne połączenie z AudioWorklet i protokołem Electron oraz instalatory nie zostały uruchomione. Poprawiono też wyświetlanie 100% tempa kolejki.

## 0.24 — działanie dwukliku w bibliotece

- Ustawienia → Biblioteka → Dwuklik utworu: domyślnie dodanie występu do kolejki, opcjonalnie bezpośrednie odtwarzanie. Preferencja jest zapisywana w settings.json; starsze ustawienia bez tej opcji używają nowej wartości domyślnej.
- Pojedyncze kliknięcie tytułu nie uruchamia żadnej operacji. Dwuklik w wiersz wykonuje wybraną akcję raz; Enter lub spacja na skupionym tytule wykonuje tę samą akcję. Przyciski ▶ i ＋ nadal wykonują swoje własne akcje jednym kliknięciem. Bezpośrednie odtwarzanie pozostaje zablokowane podczas aktywnej kolejki, dodawanie jest dostępne.
- Testy: `npm test` i `python3 test/ui-smoke-0.24.py` (Chromium, symulowane IPC/audio).

## 0.23 — uproszczenie biblioteki

- Przycisk `Zarządzaj katalogami` w bibliotece jest widoczny tylko przy braku skonfigurowanych katalogów. Po dodaniu pierwszego znika, a po usunięciu ostatniego wraca. Nie zależy od liczby znalezionych utworów. Zarządzanie katalogami pozostaje dostępne przez ikonę ustawień.
- Testy: `npm test` i `python3 test/ui-smoke-0.23.py` (Chromium, symulowane IPC/audio).

## 0.22 — wyszukiwanie fragmentami

- Każdy fragment oddzielony spacją musi wystąpić w artyście, tytule lub formacie, niezależnie od kolejności i bez rozróżniania wielkości liter oraz polskich znaków. Np. `mo lo`, `lo mo` i `spell crim` znajdują Moonspell – Love Crimes.
- Zwykłe fragmenty nie są dopasowywane do nazw katalogów. Jawne fragmenty ścieżki (z `/` lub `\`) nadal działają. Lista pozostaje pogrupowana alfabetycznie, wyniki aktualizują się podczas pisania.
- Testy: `npm test` i `python3 test/ui-smoke-0.22.py` (Chromium, symulowane IPC/audio).

## 0.21 — pełny ekran publiczności

- W oknie publiczności F11 lub dwuklik na obrazie przełącza pełny ekran. Esc wychodzi z pełnego ekranu bez zamykania okna. Skróty działają tylko w oknie publiczności; ekran DJ-a pozostaje niezależny.
- Nowa ikona pełnego ekranu w nagłówku DJ-a przełącza tryb drugiego okna, także podczas odtwarzania i zapowiedzi. Jeśli okno jest zamknięte, otwiera je od razu na pełnym ekranie. Dotychczasowa ikona monitora nadal otwiera lub aktywuje okno; przy drugim monitorze domyślnie pełnoekranowo.
- Używa natywnego BrowserWindow.setFullScreen, bez ponownego wczytywania utworu ani dodatkowych elementów na obrazie publiczności. Nie zapisuje trybu między sesjami.
- Testy: `npm test`, `python3 test/ui-smoke-0.21.py` (Chromium, symulowane IPC/audio; natywny tryb pełnoekranowy wymaga sprawdzenia w Electronie).

## 0.20 — odłożenie występu także podczas odtwarzania

- Przycisk `Odłóż występ` przeniesiono obok PLAY. Działa podczas zapowiedzi, odtwarzania oraz pauzy aktywnego występu z kolejki. Nie ma już duplikatu na planszy ani w panelu kolejki.
- Odłożenie zatrzymuje bieżący utwór, zamienia go z pierwszym oczekującym (A, B, C → B, A, C) i przygotowuje nową zapowiedź z pełnym odliczaniem lub ręcznym startem. Odłożony występ zachowuje zapisane ustawienia kolejki (imię, tempo, tonację) i przy powrocie rozpoczyna się od początku, nie od zapamiętanej pozycji audio.
- Przycisk jest nieaktywny bez kolejnego występu, podczas wczytywania/startu, błędu i poza aktywną kolejką. Osobne `Pomiń` nadal kończy bieżący występ bez odkładania. Sterowanie pozostaje niewidoczne dla publiczności.
- Testy: `npm test` i `python3 test/ui-smoke-0.20.py` (Chromium, symulowane IPC i audio).

## 0.19 — kompaktowa kolejka i panel edycji

- Każdy oczekujący występ to jeden wiersz (numer, artysta, tytuł i uchwyt przeciągania). Kliknięcie utworu otwiera obok listy panel imienia, tempa i tonacji. Dodanie utworu nie otwiera panelu automatycznie. Zmiany zapisują się od razu w sesyjnej kolejce; zamknięcie panelu nie usuwa występu.
- Panel dotyczy jednej pozycji i pozostaje powiązany z jej identyfikatorem podczas przeciągania, także przy powtarzających się utworach. Strzałki i usuwanie są dostępne w panelu. Jeśli wybrany występ zostanie przygotowany do odtwarzania lub usunięty, panel zamyka się. Mechanizm zapowiedzi i odłożenia nie zmienia się.
- Testy: `npm test` i `python3 test/ui-smoke-0.19.py` (Chromium, symulowane IPC i audio). Starsze skrypty UI dokumentują układ z odpowiedniej wersji.

## 0.18 — uproszczony pasek DJ-a

- Usunięto z nagłówka przyciski Otwórz KJ, Import KFN i Import CDG. Wybór utworów odbywa się w bibliotece i kolejce. Konwersja KFN/CDG w pamięci, CLI i dotychczasowe mechanizmy importu pozostają dostępne w kodzie.
- Drugi ekran (monitor) i Ustawienia (koło zębate) są przyciskami ikonowymi SVG, z polskimi podpowiedziami i nazwami dostępnymi dla czytników ekranu. Ikona ustawień sygnalizuje aktywny ekran. Sterowanie klawiaturą pozostaje dostępne.
- Bez nowych zależności npm i zmian KJ. Testy: `npm test` i `python3 test/ui-smoke-0.18.py` (Chromium, symulowane IPC i audio).

## 0.17 — drag and drop i odłożenie występu

- Oczekujące występy można przeciągać uchwytem `⠿` po lewej stronie tytułu. Upuszczenie w górnej lub dolnej połowie pozycji wstawia występ odpowiednio przed nią lub po niej. Linia wskazuje miejsce wstawienia. Pola imienia, tempa i tonacji pozostają edytowalne; strzałki są nadal dostępne jako alternatywa dla myszy. Aktualnie przygotowywany lub odtwarzany występ nie jest przeciągany.
- Podczas zapowiedzi przycisk `Odłóż występ` jest dostępny na podglądzie DJ-a oraz w panelu kolejki. Zamienia aktualny występ z pierwszym oczekującym: A, B, C → B, A, C. Zachowuje identyfikator występu, imię, tempo i tonację; wczytuje nowy utwór, rozpoczyna pełne odliczanie lub oczekiwanie na PLAY zgodnie z ustawieniami. Publiczność nie widzi przycisku. Jeśli brak kolejnego utworu, przycisk jest nieaktywny. Operacja jest zablokowana podczas wczytywania i startu audio.
- Podczas trwającego odtwarzania lub błędu nadal działa osobne `Pomiń` (kończy bieżący występ); odłożenie dotyczy zapowiedzi. Kolejka nadal jest sesyjna.
- Testy: `npm test` (197/197), `python3 test/ui-smoke-0.17.py` (Chromium, symulowane IPC i audio). Brak nowych zależności npm i zmian formatu KJ. Rzeczywiste odtwarzanie w Electronie i instalatory pozostają niezweryfikowane.

## 0.16 — kolejka występów i zapowiedzi (historycznie)

- Na ekranie DJ-a przy każdym utworze w bibliotece znajduje się przycisk `+`. Każde dodanie tworzy osobny występ, także gdy ten sam utwór śpiewa kilka osób. W kolejce wpisz imię, tempo (75–125% co 1%) i tonację (od −6 do +6 półtonów). Strzałki zmieniają kolejność, `×` usuwa oczekujący występ.
- `Uruchom kolejkę` przygotowuje pierwszy utwór. Zapowiedź pokazuje artystę, tytuł, imię i stan odliczania zarówno na podglądzie DJ-a, jak i drugim ekranie. Po wczytaniu utworu domyślnie odlicza 20 sekund; po zakończeniu utworu automatycznie przygotowuje kolejny.
- Ustawienia → Kolejka i zapowiedzi: czas 0–120 s lub ręczne rozpoczęcie. PLAY lub spacja (poza edycją pól, przyciskami innymi niż PLAY i ekranem ustawień) uruchamia oczekujący występ także przed końcem odliczania. Podczas śpiewania PLAY/spacja przełącza pauzę. Ustawienia obowiązują od następnej zapowiedzi i są zapisywane w settings.json.
- Pomiń przechodzi do następnego utworu; Zatrzymaj kolejkę zatrzymuje automatyczne przejścia i pauzuje audio. Jeśli zatrzymano podczas zapowiedzi lub błędu, bieżąca pozycja wraca na początek kolejki. Trwający występ nie wraca automatycznie. W przypadku błędu importu lub odtwarzania DJ może ponowić próbę lub pominąć pozycję; kolejne utwory nie startują samoczynnie. Otwieranie utworów poza kolejką jest dostępne, gdy kolejka nie jest aktywna.
- Kolejka jest sesyjna (nie jest zapisywana po zamknięciu programu). Po odświeżeniu biblioteki pozycje odwołują się do stabilnych identyfikatorów plików; usunięty lub przeniesiony plik może wymagać pominięcia i ponownego dodania. Format KJ pozostaje 1.5, bez nowych zależności npm.
- Testy: `npm test` (193/193), opcjonalnie `python3 test/ui-smoke-0.16.py` z Playwright i Chromium. Test przeglądarkowy symuluje Electron IPC i audio, nie zastępuje testu rzeczywistego odtwarzania. Instalatorów nie zbudowano w środowisku testowym.

## 0.15 — DJ library and settings

- Settings screen: global lyric highlight, bouncing ball/start bar, minimum instrumental break duration. Changes are applied immediately, synchronized to the audience via the existing clock IPC, and saved in `settings.json` under Electron's `app.getPath('userData')`. Defaults are unchanged (file highlight, guides off, 10 s breaks).
- Add/remove multiple local library folders in Settings; scan recursively at startup, after folder changes and via Refresh. The validated index is saved atomically in `app.getPath('userData')/library-index.json` and reused until a scanned directory or relevant file changes; Refresh still validates the cache and rescans when needed. Removing a folder never deletes source files. Scans run in a separate worker; unreadable/corrupt entries are reported. Symbolic links inside folders are skipped, overlapping real directories deduplicated. Limits: 128 roots, 20,000 directories, 50,000 songs, 256 MiB per song. KJ reads only its ZIP manifest, KFN reads the container and extracts Song.ini without transcoding.
- DJ screen groups songs alphabetically by artist and sorts by title. Search matches every typed fragment independently (artist/title/format, case- and Polish-accent-insensitive); path fragments containing a slash or backslash match the path. First 300 matches rendered, with Show more. Missing metadata uses `Artist - Title` filename where possible, otherwise Unknown artist. Separate versions of a song (e.g. KFN and KJ) remain separate entries; hover over title to see path. CDG requires same basename audio in the same folder (case-insensitive). Library directories are watched and only the changed subtree is rescanned after a short debounce; Refresh remains available as a manual fallback.
- Click title or play button to open and start the song. KJ is validated using existing decoder; KFN and CDG convert in memory using existing import worker, no output file/dialog; MP4, MOV, MKV, AVI, WebM and WMV are played directly without conversion and use the audio from the video file. For standalone video, audio-track selection, tempo and pitch controls are disabled. Manual import still saves KJ. Loading a new track replaces the current one. Audience window contains only the stage.
- Includes improved Linux-to-Windows build script (`./build-windows.sh`, or `--zip` to avoid Wine). Uses existing `WINEPREFIX` when set. No KJ format change or new npm dependency. Node regression tests and mocked Chromium UI test passed; actual Electron playback, directory dialogs, IPC and packaging need real-host testing. The UI test is optional (`python3 test/ui-smoke-0.15.py`, with Playwright and Chromium installed).

## 0.2: mixed-encoding KFN and video import

KFN Song.ini is decoded line by line (strict UTF-8, Windows-1250 fallback; UTF-16 BOM also supported). The original INI is preserved. VideoFile effects are mapped to KJ background video layers. Non-WebM sources are converted to silent VP8/WebM using local FFmpeg; the original resource is preserved. Video follows audio playback, pause, seek and rate, including in the audience window. FFmpeg is only required when importing non-WebM video, not for playing an already converted KJ. If conversion fails, the importer warns and preserves the source asset; the video layer is omitted. Video zoom/offset and source timing are approximate mappings; RGB filters are not mapped; see 0.4 for opacity animations. Import existing KFN files again to repair KJ files created with 0.1.

Install FFmpeg with libvpx support on Debian/Ubuntu: `sudo apt install ffmpeg`. On other platforms put FFmpeg on PATH, or set `KARAJOY_FFMPEG` to its executable path. The default build does not bundle FFmpeg. Use an up-to-date trusted FFmpeg build.

## Linux

Requires Node.js 22+ and npm for development/build, desktop Linux and internet for initial dependency installation. Electron 45.7.0 pinned (stable 2026-12-09); builder 26.x. No lockfile: npm registry unavailable in the creation environment; generate and commit one on the first successful install. On your computer:

```sh
npm install
npm test
npm start
npm run build   # AppImage, Linux by default
```

`npm run build:deb` additionally requires setting actual package maintainer/author metadata before packaging; `npm run build:win` and `npm run build:mac` are configured but untested and may require native hosts/toolchains/signing. No runtime network access is required. Do not disable Chromium sandbox to run this app. If AppImage FUSE or system sandbox issues occur, diagnose for the target distro. Build requires network access to download Electron and build tools.

## CLI (no dependencies, Node 22+)

```sh
node src/cli.cjs kfn input.kfn output.kj
node src/cli.cjs cdg input.cdg input.mp3 output.kj
node src/cli.cjs inspect output.kj
```

CLI won't overwrite existing outputs. GUI asks for destination. Open `examples/animation.kj` to see native text animation, `examples/cdg-demo.kj` for synthetic CDG graphics, and `examples/kfn-demo.kj` for synthetic KFN import. The sound is generated test tone, not a commercial song.

## Implemented and caveats

ZIP store/deflate reader with bounds, CRC and asset SHA-256; KFN KFNB/ZIP, local embedded AES key, all resources preserved, approximate syllable/line times, first image or declared video background; CDG+audio conversion and packet rendering; native KJ Canvas renderer, multiple lyric layers, keyframes for layer/segment transform and opacity, image/video layers, embedded fonts, track selection, playback speed, seek, volume and separate audience window. Video rendering is experimental; WebM VP8 is the import compatibility target. GUI playback has not yet been verified in Electron. Partial KFN animation import (media opacity and text effects; see 0.9); no verified exact fidelity. No audio mix, no editor, no KFN3. No claim of full KaraFun parity. No license selected for the project by its owner yet. No dependency bundle or AppImage included. Original source code is JavaScript to avoid an extra transpiler/dependency in this first iteration; TS/React can be added later without changing KJ. Tests are Node core tests only, not Electron runtime tests. KFN conversion now runs in a worker thread; the 256 MiB archive limit remains. Other parsing and integrity checks still run in the main process. Context isolation, sandbox, CSP, scoped media protocol and narrow IPC are configured but not audited. Never use untrusted files in production until hardening and real corpus testing.

## 0.3 - duet and visual style

Reimport KFN files to use KJ 1.1 visual-style-v1: source colors, system fonts (fallback if unavailable), approximate row fade/trajectory, outline, image opacity and aspect ratio. Existing KJ 1.0 remains readable. Mismatched synchronization is reported and unmatched lyrics are retained in extensions.timingIssues, not assigned fabricated timestamps. No exact KaraFun visual parity is claimed. GUI remains untested in this environment.

## 0.4 - animated media layers

Reimport KFN files to map white RGB `ChgColFilter` and `ChgColImageColor` alpha changes into existing KJ `opacity` keyframes. Initial video Filter alpha is also applied. Layers are ordered by source section order (bottom to top, provisional); previously still images were placed underneath all video layers. Event positions are interpreted as centiseconds and FadeTime is provisionally interpreted as seconds, with linear ramps. A later event interrupts an unfinished ramp from its evaluated current value; zero fade is a step at the event time (integer ms). Non-white RGB tint and unsupported animation commands remain diagnostic warnings. No change to KJ schema: KJ 1.1 and timeline-v1 are sufficient. Existing KJ files still open but must be reimported to recover newly mapped effects. Original source INI/assets are retained. The source effect timings and stacking need comparison with KaraFun 2 reference playback. No Electron GUI or AppImage tested in this environment.

## 0.5 - independent vocal line endings

KFN `ID=1` moving lyric layers no longer extend a final syllable across long gaps to the next line. For a gap of at least 6 s (3 s if an empty source row separates the lines), infer a 1.5 s final syllable, followed by the existing 200 ms hold/fade. No onset timestamps change. Static `Still` title layers, credits (`ID=2`), intra-line timings, ordinary gaps, and native KJ are unchanged. This is a conservative import heuristic, not verified KaraFun note-off semantics. Genuine long sustained last notes may need manual correction. Original durations and inferred endpoints are recorded in `extensions.inferredLineEnds`, and the original INI is retained. Reimport older KFN-derived KJ files; the player does not override explicit native KJ durations. No schema change.

## 0.6 - conversion progress

The operator window displays an import progress panel for KFN and CDG, after selecting the source and KJ destination. Both imports run in a worker. Source reading, asset processing, lyric/animation conversion, KJ packaging, verification, writing and loading report phases. The overall percentage is an approximate phase-weighted estimate, not an elapsed-time or ETA calculation. For video, FFmpeg sends real output timestamps through `-progress pipe:1`; ffprobe supplies the input video duration when available. Multiple videos divide the video phase equally. If ffprobe is unavailable or duration is unknown, the progress bar is indeterminate and displays processed media time when available. Set `KARAJOY_FFPROBE` to a custom ffprobe executable if necessary. A failed video conversion is shown as a skipped stage, with the original retained and warning in the output as before. 100% is emitted only after successful writing and loading; errors show failure instead. The completion panel stays visible until opening another file. No KJ schema change or reimport of existing songs is needed. The CLI remains synchronous and unchanged. Node tests cover progress records, real FFmpeg, worker messages, and error states; Electron GUI and AppImage have not been tested here.

## 0.7 - imported text fitting and timing diagnostics

KFN-derived lyric rows wider than the safe canvas area are reduced uniformly in font size, using measured Canvas text width and the layer anchor. This is a playback safeguard, not exact KaraFun layout; native KJ rows are unchanged. Existing imported KJ files benefit without reimport. A separate Polish warning reports unmatched segments and marker counts and remains visible if playback status changes. No missing timestamps are fabricated. New imports preserve available album/year/track and related metadata in `extensions.kfnMetadata`. No schema change. Electron GUI not tested here.

## 0.8 - live key adjustment

The operator can transpose the playing audio from -6 to +6 semitones, one semitone per step, with the Tonacja buttons or Ctrl+Up / Ctrl+Down. Reset restores the original key; opening a new song resets the key, switching audio tracks keeps it. The selected playback rate is independent (HTML media preservesPitch). No KJ schema changes, no song reimport, no FFmpeg required for pitch. Changes are playback-only and are not persisted to a song or playlist.

The operator uses a local Web Audio AudioWorklet with an original stereo-linked overlap-add granular DSP. A fixed nominal 65 ms buffering delay is compensated in the operator and audience lyric/video clock during active playback; device latency, grain offsets and pause/seek transitions are not sample-accurately compensated. Unity pitch is a delayed pass-through; the pitch shifter retains the input sample count. It resets its history on seek, pause and track change. Non-unity shifts may cause audible artifacts on complex music, sustained voices or percussion; no equivalence to the proprietary KaraFun algorithm is claimed. If worklet initialization fails, direct playback is retained where possible and the pitch controls are disabled with a diagnostic. The fixed module route is local and the renderer retains context isolation, sandboxing and CSP.

Tests measure synthetic pitch, sample count, stereo coherence, unity passthrough, reset and key changes in the actual DSP class at 44.1/48 kHz. Electron custom-protocol AudioWorklet loading, interactive GUI, real music listening quality and AppImage have not been tested in the creation environment.

## 0.9 - native text effects / KJ 1.2

Reimport original KFN to get the new text effects. Older KJ files continue to play with their original data. In 0.9 new KJ conversions used 1.2. The new text-effects-v1 profile stores sampled curves, not source expressions, plus typed style events. All 12 Studio text trajectory IDs and 17 active effect IDs map to native curves. Supports depth-based 2D perspective, aspect ratio, wipe/block highlighting, shadow/glow, color transitions and dynamic preset switching for recognized event syntax. Source units, projection, trajectory parameter meanings, transition duration and visual fidelity are approximate; At 0.9 Preview/Fixed pagination, sprite effects and real 3D were unimplemented. See 0.10 below for the first two. See the KJ spec for limits.

`test/effect-fixtures/` contains 29 synthetic KFN files from the supplied Effect Lab (test tone and invented text, not Studio-generated files). The generator is in `test/effect-lab/generate.cjs`; its missing eighth marker was corrected for this release. `npm test` includes all 29 conversions, deterministic arbitrary-time sampling, validation, style event and mock-canvas renderer checks. `examples/advanced-text.kj` is an example of a converted native curve. No full Electron or reference KaraFun playback tested; no AppImage included.


## 0.10 - Sprites & Text Pagination / KJ 1.3

New files use KJ 1.3; KJ 1.0/1.1/1.2 are still readable. Reimport original KFN for the new features. No new runtime dependency.

- `sprites-v1`: native image layers with start/end, independent entry/motion/exit sampled curves, opacity fades, color key, loop and overlap controls. All seven entry/exit and fourteen motion IDs found in supplied KaraFun Studio 1.20 map to numerical data. No external preset files or code evaluation during playback. RandomShake uses seeded, sampled noise; repeated loops intentionally repeat the same noise pattern. `MoveSprite` uses actual field names observed in the installer demo and English language definitions. Multiple actions at one timestamp are supported. Missing images and unknown presets produce warnings. The original source is preserved.
- `pagination-v1`: per-layer LineCount, Fixed (reserved slots), Preview (two alternating blocks within the configured total row budget), and timed changes. The layout is a pure function of song time; completed rows are removed after their own hold, and empty gaps do not keep text visible. Upcoming rows are shown unhighlighted on the current/preview page. The selected page is anchored to a singing row or the earliest visible upcoming row. Older layers without pagination retain the rolling layout.
- `examples/sprites-pagination.kj` is an 18-second synthetic native KJ demo with no commercial music. Open it directly or run `node examples/generate-sprites.cjs` to regenerate it. The layout changes from Fixed to Preview at 8 seconds.

The format is independent of KFN. The KFN importer's sprite coordinate mapping (assumed 640x480 reference scaled to 1280x720), time conversion (seconds for durations; centiseconds for event timestamps), four preset multipliers, motion/exit combination and pagination rules are provisional. Exact original visual behavior has not been verified. AntiAliasColor, arbitrary original image transitions, MilkDrop and true 3D are not implemented. Original installer sample was inspected and imported locally, not redistributed in this package. The 7 earlier real KJ files loaded; pagination settings extracted from all 5 uploaded KFN, 3 audio/image-only files fully reimported, and the installer sample roundtripped. Full video transcodes for the other 2 real songs were not repeated this release (FFmpeg synthetic regressions pass). See `test/real-compat-0.10.txt` and `test/results.txt`. No Electron GUI or AppImage tested here.

## 0.11 — Lyric following / synchronization guides

Two independent playback controls, also mirrored to the audience window:

- **Podświetlanie**: Według pliku (default, including KJ style events), Płynne (wipe), Blokowe (whole timed segment), Bez koloru (inactive style only).
- **Wskazówki**: Wyłączone (default), Piłeczka (bouncing ball), Pasek startowy (short countdown above next visible row), Piłeczka i pasek.

The settings apply immediately, remain selected across songs in this session and do not modify any KJ file. The ball follows the active segment's measured width and transforms; it disappears at the segment end, including gaps and inactive duet voices. Each vocal layer can have its own ball. The countdown is computed from the next visible row's start, capped at three seconds. The guides are based on song time, so seeking and tempo changes do not accumulate drift. CDG graphics are not modified; this feature requires timed KJ lyric layers.

Evidence: extracted English language resource of the supplied KaraFun Studio 1.20 installer (`FillTxtBtn_Hint`, `DisplaySyncGuidesChkBx`, `ShowStartingBar`, `IsFill_Hint`). This confirms per-block/progressive/from-file highlighting, synchronization guides (starting bar, bouncing ball), and the starting bar switch. The exact original ball trajectory, appearance, starting bar geometry, and any additional guides have not been verified. KaraJoy implements its own deterministic visual approximation. No KJ schema change: still 1.3. No new dependencies. GUI/audio integration has not been tested in Electron in this environment.


## 0.12 — Instrumental break progress

The operator can select **Przerwy instrumentalne** (Off, 5, 10, 15, 20 or 30 seconds; default 10). The selected threshold is the total duration of a gap in song time, not the remaining time. It is independent of the lyric highlighting and synchronization guides; settings are retained across songs in the current session and shared with the audience screen. No KJ schema change or reimport is required.

The player compiles and merges the intervals of every non-blank timed lyric segment across all vocal layers, clipped to layer boundaries. Gaps before the first interval, between intervals and (if actual audio duration is known) after the final interval are candidates. A single overlay appears in the lower part of the karaoke canvas only when the gap qualifies and the renderer is not displaying lyrics. It uses absolute compensated audio time (same as the lyric renderer), so seeking does not accumulate error. Progress is elapsed fraction of the full gap. The text countdown is estimated seconds until the next known lyric or audio end, at the selected playback rate. It disappears when upcoming lyrics become visible, allowing the existing short starting-bar guide to take over if enabled. No false break appears between simultaneously or alternately singing voices if their timed intervals overlap or the gap is shorter than the threshold. CDG and songs with no recognized timed lyrics do not get an automatic break overlay. When the importer reports incomplete lyric timing, the outro indicator is disabled; internal gaps still depend on the imported times. No audio-based vocal detection is performed.

Evidence: the supplied Studio 1.20 English language resource contains `ShowStartingBar` and `Effects_100_Countdown` (`Step`) and the executable contains the description `Signal a countdown`. The 2014 KaraFun blog (https://www.karafun.com/blog/207-karafun-player-gets-exclusive-new-features.html) confirms a lyric-position indicator on the player's progress bar, not the exact on-stage long-break algorithm. The original long-break threshold, graphic and handling of explicit `Countdown` events are not established. This release intentionally implements an independent automatic overlay, not a decoder for original explicit countdown events.

Synthetic demo: `examples/instrumental-breaks.kj` (50 seconds; 12-second intro, overlapping voices, 14-second internal break, 12-second outro). Regenerate with `node examples/generate-breaks.cjs`. Unit and mocked renderer/clock tests cover all these cases. No new dependencies; GUI playback in Electron still needs a desktop test.

## 0.13 — Enhanced KFN compatibility / optional KJ 1.4 profile

The importer is independently implemented in JavaScript. Review sources: [bartop/kfn-rs at 36cd5d9](https://github.com/bartop/kfn-rs/tree/36cd5d9d0a03062b9d20847fd67cd4d0494131b7), especially `src/kfn_header.rs`, `src/kfn_ini.rs`, `src/kfn_ini/eff.rs` and `src/lib.rs`; and the sample KFN extracted from the user-supplied KaraFun Studio 1.20 installer. No Rust/GPL library code was incorporated. No new runtime or build dependencies.

- KFNB header records now retain typed values, original string bytes (base64), including unrecognized tags; embedded AES key is **not exported** into metadata. All-zero FLID is treated as absent; header allocation bounded. ZIP KFN has no binary header. Nonblank INI fields have precedence, header fallback is recorded per field; metadata includes album, title, artist, composer, year, track, genre, language, difficulties and other fields. Original Song.ini and resources stay in KJ.
- `MP3Music.TrackN` entries retain their original value, ordered index, raw flags and resolved asset ID. Audio selection uses a matching embedded General.Source, then matching header SORC, then first supported audio. Names containing commas and case-insensitive exact paths are handled; unique basename fallback only. Both I and R source forms resolve only to assets in the package, never external paths. The original meanings of MP3Music flags and whether the audio is isolated vocals or full mix are **not established**; the UI still offers independent selectable tracks, no automatic mixing or replacement.
- Embedded fonts are associated through `fontAsset` for recognized font files, with exact path priority and unambiguous basename fallback. No fonts bundled with this release. Missing fonts are diagnostic; loading uses the existing FontFace mechanism and generic fallback. A real valid font has not been tested in Electron.
- Native media effects: `ChgBgImg` (cut, crossfade, four slide directions), initial and animated RGB tint of image/video, dynamic background fill, media X/Y offset, normal/additive blending. Multiple same-time events retain source order. Alpha still uses native opacity keyframes. Reference Studio sample confirms actual `LibImage`, `Effect`, `TransitionTime`, `TransType`, `FadeTime` and same-time action syntax. Color arithmetic, slide direction convention, time conversion, and normal/additive blend mapping are approximations; negative blending, depth aliases, other unknown effects and MilkDrop remain unmapped. KJ 1.4 / `media-effects-v1` is used only when the new rendering fields are needed; otherwise KJ 1.3 is emitted with optional metadata. Older files remain readable; older players reject the new required profile. Reimport KFN to benefit.
- The CLI can inspect a KFN without conversion (or FFmpeg): `node src/cli.cjs inspect-kfn input.kfn` (JSON output: header, metadata, assets, audio descriptors and raw commands). Use `node src/cli.cjs kfn input.kfn output.kj` to convert and `node src/cli.cjs inspect output.kj` to examine a converted file.

Synthetic 20-second demo: `examples/media-transitions.kfn` (ZIP KFN with original generated graphics/audio), `examples/media-transitions.kj`; regenerate both with `node examples/generate-media.cjs`. Tests are in `test/kfn-enhanced.test.cjs` and `test/results-0.13.txt`. FFmpeg and Electron packaging behavior from the previous Linux/Windows build kit is retained. The renderer is tested with mocks and native state tests, not actual Electron desktop playback. Video tint uses bounded CPU readback (up to 1024 px), so performance at high resolution still requires measurement; on error it falls back to original color and reports a warning. Crossfades compose into a bounded offscreen buffer (up to 2048 px). This is not a pixel-perfect KaraFun clone.

## 0.14 — Experimental MilkDrop 1 subset / KJ 1.5

- KFN `ID=53` layers are imported in source layer order, with raw `.milk` assets preserved byte for byte. `ChgMDPreset` selects the named embedded asset (cut only). Numeric wave modes map to two approximate waveform families; `Random` and other unverified modes are retained in `source/Song.ini` and diagnosed. Zoom, aspect, X/Y offsets, tint, opacity, grayscale and normal/additive blending are mapped to native timeline fields. Timing and KFN filter alpha convention are provisional. No guessed audio mixing or changes to the prior Rust-derived hypotheses were introduced.
- The independent, experimental renderer uses offscreen 480x270 Canvas 2D with feedback decay, global affine transformations, basic waveform and up to four custom waves per preset. `per_frame_init`, `per_frame`, `wave_N_per_frame_init`, `wave_N_per_frame` and `wave_N_per_point` numeric assignments are interpreted via bounded tokenization/stack operations. No `eval`, `Function`, arbitrary shaders, network access, or native addon. Unsupported blocks produce diagnostic warnings. It does NOT implement a complete MilkDrop engine. Per-pixel mesh warps, custom shapes, echo/postprocessing, faithful built-in waveform modes, stereo/spectral normalization, and exact preset transitions are not implemented. The original source is retained for later migration.
- The existing operator Web Audio graph taps the post-pitch signal via an AnalyserNode. Approximate band levels and 128 waveform/spectrum samples are sent with the existing clock IPC to the audience renderer (sanitized, no extra audio playback). If no audio graph is available, visualization receives silence. Feedback uses actual rendered history; rewinds and jumps over 500 ms reset it; independent windows and small forward seeks need not produce pixel-identical frames. The renderer is limited to approximately 30 fps at normal speed (song-time throttling), 96 points per wave with an instruction-derived lower cap, four visualization layers. Quality selection and optional backgrounds for arbitrary songs are deferred.
- No new dependencies. Butterchurn was investigated but npm access failed (EAI_AGAIN); not included or tested. No CSP relaxation. Not a complete or GPU-accelerated MilkDrop implementation.
- Demo: `examples/milkdrop-demo.kj`, `examples/milkdrop-demo.kfn` (synthetic ZIP fixture with two original presets and generated 24-second audio), regenerate with `node examples/generate-milkdrop.cjs`. This KFN fixture targets KaraJoy, not guaranteed compatible with original Studio. The Studio preset was tested locally from the user-supplied installer and is not included in the release archive. See `test/results-0.14.txt` and `test/milkdrop-real-0.14.txt`. Electron GUI, audio tap on actual devices, audience window visual synchronization and performance still need real playback tests; the actual Windows build is not included. Earlier KJ files decode unchanged; reimport original MilkDrop KFN to use new rendering.
