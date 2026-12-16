# Aktualizacje KaraJoy dla Linux x86_64

## Lokalna konfiguracja wydania

Przy nowym klonie skopiuj plik poleceniem
`cp -n .karajoy-release.example.json .karajoy-release.json`.
Uzupełnij `baseUrl` (HTTPS), `remoteDir` (pełny katalog na serwerze)
i `sshPort` (liczba). Obie ścieżki powinny wskazywać ten sam katalog
z manifestami. Git ignoruje lokalny plik. Nie zapisuj w nim haseł ani kluczy.
Adres HTTPS trafi do wydania aplikacji. Po zmianie adresu przebuduj wydanie.

Ta wersja obejmuje AppImage i Windows NSIS. Zastosuj KaraJoy-master-b17a804.patch
na gałęzi master z rewizji b17a804 bez wcześniejszych łatek aktualizatora.

## Budowa na Linuksie

W katalogu projektu z Node.js 22+, npm, FFmpeg i ffprobe wykonaj
`node release.cjs init` tylko wtedy, gdy jeszcze nie masz klucza wydawniczego.
Dla obu platform używaj tego samego ~/.config/karajoy/release.pem lub ścieżki
KARAJOY_KEY. Kopię zapasową trzymaj poza repozytorium i serwerem Apache.

Ustaw wersję tylko raz dla obu platform, np. `npm version 0.33.0 --no-git-tag-version`.
Jeśli numer jest już ustawiony, pomiń ten krok. Uruchom
`bash build-appimage.sh`. Wynikiem jest dist/appimage-release/KaraJoy-0.33.0-x86_64.AppImage
i latest-linux.yml. Numer w nazwie zależy od package.json. Zwykłe npm run build
nie włącza obsługi tego kanału. Skrypt nie wymaga Wine.

## Publikacja i test

Po sprawdzeniu pliku uruchom `bash publish-appimage.sh ALIAS_SSH`.
Wymagania serwera i klienta opisano w AKTUALIZACJE.md. Oba systemy używają
wspólnego adresu z pliku lokalnego i oddzielnych manifestów. Skrypt
sprawdza sumy kontrolne i odpowiedź HTTP 206 przed wysłaniem latest-linux.yml.
Nie zmieniaj zawartości wydania pod tym samym numerem. Mapa bloków znajduje się
wewnątrz AppImage. Jeżeli nie uda się pobrać różnic, klient spróbuje pobrać całość.

Pierwsze wydanie przekaż zaufanym kanałem. Zapisz je jako ~/Applications/KaraJoy.AppImage
we własnym katalogu z prawem zapisu i nadaj uprawnienia przez
`chmod +x ~/Applications/KaraJoy.AppImage`. Uruchom bez sudo. Aktualizator
zachowuje ścieżkę, nawet jeśli nazwa zawiera numer starej wersji.

Wydaj nowszą wersję i w panelu DJ-a wybierz Ustawienia → Aktualizacje → Sprawdź teraz.
Automatyczne sprawdzanie odbywa się raz dziennie. Po pobraniu zaznacz instalację
przy zamknięciu i zamknij program. Przygotowanie zweryfikowanej kopii obok
działającego pliku wymaga dodatkowego miejsca na pełny obraz. Dopiero po
weryfikacji SHA-512 następuje podmiana. Uruchom ponownie i sprawdź wersję,
ustawienia, odtwarzanie i kolejkę. W logach Apache sprawdź transfer i odpowiedzi 206.

## KAR / MIDI

Konwersja KAR wymaga lokalnego FluidSynth i banku GM. Na Debianie/Ubuntu: `sudo apt install fluidsynth fluid-soundfont-gm`. AppImage wykrywa zainstalowany silnik i banki systemowe, pozwala też wskazać własny SF2/SF3. Zainstalowany FFmpeg umożliwia bezstratną kompresję FLAC; inaczej powstaje WAV. Do odtwarzania przekonwertowanych KJ nie są potrzebne te narzędzia.
