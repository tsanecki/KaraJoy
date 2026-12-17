# KaraJoy — poprawka importu i renderingu drugiego wokalu KFN

Baza: tsanecki/KaraJoy, gałąź master, commit
`0fabd9c0cfcdfbf3d600b67e221442aabae64e34`, wersja aplikacji 0.62.0.

## Instalacja (jedna z dwóch metod)

1. Rozpakuj ZIP do osobnego katalogu.
2. W swoim lokalnym repozytorium wykonaj kopię zapasową lokalnych zmian.
3. Skopiuj pliki z katalogów `src/`, `docs/` i `test/` z paczki do tych
   samych katalogów w repozytorium (nadpisz istniejące pliki).
   Alternatywnie użyj patcha w katalogu głównym repozytorium:

   ```bash
   git apply --check /sciezka/do/karajoy-kfn-separated-pairs.patch
   git apply /sciezka/do/karajoy-kfn-separated-pairs.patch
   ```

Nie stosuj obu metod jednocześnie. Nie zmieniałem repozytorium na GitHubie.

Uruchom aplikację ponownie. **Przekonwertuj KFN na nowo**: usuń lub przenieś
wcześniejszą, zapisaną obok źródła wersję .kj i zaimportuj źródłowy .kfn.
Klucz cache konwersji KFN został zmieniony, więc stary wewnętrzny cache
nie powinien być użyty. Nie nadpisuj swoich innych plików KJ. Można także
wykonać nową konwersję do nieistniejącego pliku:

```bash
npm run convert -- kfn "Paradise Lost - Faith Divides Us - Death Unites Us.kfn" "Paradise-Lost-fixed.kj"
```

## Diagnoza

W dostarczonym Song.ini warstwa Eff4 ma ID=2, LineCount=4, Fixed=0,
Preview=0, OffsetY=-230, Font=Verdana*22 i IsFill=1. Tak naprawdę składa
się z pięciu dwuwierszowych strof rozdzielonych pustymi wierszami.
Puste wiersze nie mają własnych znaczników SyncN.

W dotychczasowym importerze tylko LineCount=1/2 trafiało do skalibrowanego
profilu wokalu stacjonarnego. Eff4 trafiał do zwykłego układu stronicowania
i nie miał ograniczenia ostatniego segmentu na granicy przerwy.
Przykład: przy 66 s stary renderer wybierał cztery linie, na wysokościach
ok. 27, 96, 164 i 233 pikseli; w okresie 90–140 s wciąż trzymał
zakończoną strofę. Nominalny font 55 px, w rendererze domyślnie bold,
dodatkowo pogarszał zgodność.

## Co się zmienia

- Nowy wąski profil `voicePairSeparated`: tylko statyczny, dolny ID=2
  z różnymi kolorami active/inactive, wypełnianiem tekstu, wyłączonymi
  Fixed/Preview, LineCount > 2 i kompletnymi znacznikami dla powtarzanych
  dwuwierszowych strof rozdzielonych pustymi TextN.
- Wykorzystuje istniejący model czasowy voicePair: pokazuje całą strofę,
  1300 ms wyprzedzenia, do 1500 ms po ostatnim znaczniku, wygaszenie
  na granicach strof. Dłuższy postój nie wydłuża już ostatniej sylaby.
- Font 44 px (normal) zamiast 55 px bold; bez dodatkowej kompresji
  poziomej stosowanej w starszych profilach. Przy OffsetY=-230 środek
  636 px, środki linii 603 i 669 px na scenie 1280 × 720.
- Nowa cecha formatu KJ `kfn-separated-pairs-v1` chroni przed
  nieprawidłowym odtworzeniem w starszych wersjach programu.
  Stare pliki KJ nadal się otwierają; dla tej poprawki trzeba je
  wygenerować ponownie z KFN.
- Zmieniony klucz cache tylko dla KFN.
- Dotychczasowe voice, voicePair, scroll, caption, dynamiczna
  paginacja i natywne KJ nie są zmieniane.

Nie ma kodu zależnego od tytułu, wykonawcy czy konkretnego utworu.
Profil jest celowo ograniczony do potwierdzonego układu źródłowego.

## Punkty do ręcznego porównania

Czasy poniżej odnoszą się do utworu (nagranie zawiera około 1,5–2 s
opóźnienia względem początku odtwarzania). Początek pierwszego bloku
wynosi 65,54 s, a okno widoczności wynosi 64,24–73,34 s.

| Początek śpiewu | Drugi wokal widoczny (model) |
| --- | --- |
| 1:05,54 | 1:04,24–1:13,34 |
| 1:21,02 | 1:19,72–1:28,75 |
| 2:22,96 | 2:21,66–2:30,70 |
| 2:38,47 | 2:37,17–2:46,23 |
| 3:55,54 | 3:54,24–4:03,22 |

Po każdym bloku oba wiersze znikają. Przewijanie wstecz do tej samej
chwili musi dawać ten sam wynik, zarówno na podglądzie, jak i ekranie
publiczności.

## Weryfikacja

- Odczyt rzeczywistego KFNB z dostarczonego pliku i porównanie jego
  parametrów z klatkami nagrania (m.in. nagranie 64–75 s).
- Pełna konwersja KFN → KJ, z transkodowaniem AVI → WebM, i ponowne
  otwarcie KJ przez K.decode; pięć par i komplet 40 znaczników.
- Renderer uruchomiony na canvasie 1280×720 dla rzeczywistych danych
  drugiego wokalu: dwa wiersze malowane w oknie czasowym i brak
  jakiegokolwiek malowania po 73,34 s w pierwszej przerwie.
- 84 testy w wybranym zestawie przeszły, 5 opcjonalnych testów na
  plikach referencyjnych pominięto; 6 dodatkowych wybranych testów
  core przeszło. Osobno nowy opcjonalny test na dostarczonym KFN
  przeszedł wraz z transkodowaniem wideo.
- Sprawdzenie składni zmienionych JS/CJS i zastosowania patcha
  do plików bazowego commita.

Test syntetyczny bez oryginalnego utworu:

```bash
node --test test/kfn-separated-pairs.test.cjs
```

Test również na prawdziwym KFN (wymaga FFmpeg dla pełnego wideo):

```bash
KARAJOY_SEPARATED_PAIRS_KFN="/pelna/sciezka/do/pliku.kfn" node --test test/kfn-separated-pairs.test.cjs
```

Ograniczenia: nie uruchomiono kompletnej aplikacji Electron z wyjściem
audio i drugim ekranem ani wszystkich testów repozytorium; część
pozostałych testów wymaga binarnych fixtures, których tu nie pobrano.
Geometria, font, czasy i fade są empiryczną kalibracją nagrania, nie
pełną specyfikacją KaraFun. Font Verdana może być zastępowany systemowym,
co zmienia rasteryzację. W razie innych plików z odmiennym układem
paginacji profil nie będzie wymuszany.
