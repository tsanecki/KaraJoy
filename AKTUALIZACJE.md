# KaraJoy dla Windows x64

## Lokalna konfiguracja wydania

Przy nowym klonie skopiuj plik poleceniem
`cp -n .karajoy-release.example.json .karajoy-release.json`.
Uzupełnij `baseUrl` (HTTPS), `remoteDir` (pełny katalog na serwerze)
i `sshPort` (liczba). Obie ścieżki powinny wskazywać ten sam katalog
z manifestami. Git ignoruje lokalny plik. Nie zapisuj w nim haseł ani kluczy.
Adres HTTPS trafi do wydania aplikacji. Po zmianie adresu przebuduj wydanie.

Łatka dotyczy repozytorium tsanecki/KaraJoy z package.json 0.32.0.
Polecenia uruchom w katalogu projektu. Wymagania jak przy budowie
instalatora NSIS na Linuksie (Node 22+, Wine, FFmpeg). Do publikacji
potrzebujesz SSH, rsync z obu stron, sha256sum, curl oraz praw zapisu.

## Pierwsze wydanie

1. Wykonaj raz `node release.cjs init`. Zachowaj bezpieczną kopię
   `~/.config/karajoy/release.pem`. Nie wysyłaj go na serwer ani do Git.
   Inne położenie możesz wskazać przez KARAJOY_KEY. Przy zmianie komputera
   przenieś ten sam klucz. Utrata klucza wymaga ponownej instalacji ręcznej.
2. Ustaw kolejny wolny numer wersji, np. `npm version 0.33.0 --no-git-tag-version`.
3. Uruchom `bash build-windows.sh --release`. W dist/windows-release
   powstaną instalator NSIS, mapa bloków oraz latest.yml. Skrypt podpisuje
   wersję, nazwę pliku, rozmiar i SHA-512 kluczem Ed25519. Podpis aktualizacji
   jest niezależny od opcjonalnego certyfikatu Windows Authenticode.
4. Uruchom instalator na testowym Windows. Sprawdź widoczność sekcji
   Aktualizacje w ustawieniach DJ-a. Przed pierwszą publikacją serwer
   może zwracać 404. Instalator początkowy przekaż zaufanym kanałem.
5. Uruchom `bash publish-windows.sh ALIAS_SSH`. Podstaw alias z ~/.ssh/config
   albo użytkownik@host. Drugi argument opcjonalnie zmienia port SSH.
   Skrypt zapisuje pliki w katalogu z konfiguracji i podmienia latest.yml
   na końcu. Apache musi udostępniać pliki statyczne, w tym .blockmap,
   bez dodatkowej kompresji oraz obsługiwać HTTP Range (206).
   Wyłącz długotrwałe buforowanie latest.yml. Zachowaj poprzednie mapy.

## Kolejne wydania

Powtarzaj kroki 2–5 z rosnącą wersją. W razie przerwania publikacji ponów
krok 5 na tych samych plikach. Jeżeli pozostał katalog .publish-lock,
przed jego usunięciem upewnij się, że nie trwa publikacja. Przy zmianie
plików wybierz nową wersję. Błędne wydanie popraw wydając wyższy numer.

Sprawdź przejście między dwoma wydaniami na Windows. W Ustawieniach użyj
„Sprawdź teraz”. Zaznacz instalację przy zamknięciu, zamknij aplikację,
uruchom ponownie i sprawdź wersję, kolejkę oraz ustawienia. W logach Apache
poszukaj 206 dla instalatora. Brak bazowego pliku w pamięci podręcznej lub
mapy może spowodować pobranie pełnego instalatora. Pierwsze sprawdzenie
następuje po 12 sekundach, potem mniej więcej raz dziennie. Zgoda na
instalację dotyczy tylko bieżącej sesji. Zwykłe tryby --exe i --zip
oraz kompilacje linuksowe pozostają poza tym kanałem aktualizacji.
