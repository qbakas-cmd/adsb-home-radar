# IKAR1090 0.10.0 Community Beta RC1 · Community Installer

## Instalacja

Przygotuj Debian, Ubuntu lub Raspberry Pi OS 64-bit na AMD64 lub ARM64.
Punktem wyjścia dla małej stacji jest 2 vCPU i 1 GB RAM. Compose ogranicza
usługę do 1 CPU i 256 MB RAM. Na dysku zarezerwuj miejsce na obraz oraz bazę
i osobne kopie. System plików kontenera jest tylko do odczytu. Podczas
tworzenia kopii SQLite instalator zapisuje plik tymczasowy w /data.
Zachowaj w wolumenie wolne miejsce co najmniej na największą bazę
i osobno miejsce na docelową kopię. Przy przerwanej operacji sprawdź
pozostałości przed ponowną próbą. Domyślny limit przyrostu zapisu pozycji wynosi 512 MiB.

Zainstaluj [Docker Engine i plugin Docker Compose](https://docs.docker.com/engine/install/).
Na Raspberry Pi użyj 64-bitowego systemu i odpowiedniego pakietu Debiana.
Instalator wymaga również `git` do pobrania kodu oraz `iproute2` do sprawdzenia portu.

```sh
git clone --branch release/community-beta-rc1 --single-branch https://github.com/qbakas-cmd/adsb-home-radar.git flight-center
cd flight-center
sudo sh app/install.sh install
```

W razie zajęcia portu wybierz inny poleceniem
`sudo env FLIGHT_CENTER_PORT=8091 sh app/install.sh install`.
Możesz też ustawić `FLIGHT_CENTER_HOME` i `FLIGHT_CENTER_PROJECT`. Używaj
tych samych wartości w kolejnych poleceniach. Instalator służy wyłącznie
do obsługi własnego projektu `adsb-flight-center`.

Otwórz adres wypisany przez instalator. Z innego komputera możesz użyć
tunelu SSH, np. `ssh -L 8093:127.0.0.1:8093 użytkownik@serwer`. Port jest
domyślnie dostępny tylko lokalnie. Instalator podaje polecenie odczytania
klucza kreatora. Zachowaj go prywatnie. Dostęp z LAN można skonfigurować
przez `RADAR_BIND` w prywatnym pliku `.env`. Interfejs jest przeznaczony
do zaufanej sieci administracyjnej.

Kreator próbuje typowych ścieżek HTTP na hoście Dockera. Można wskazać
pełny adres `http://odbiornik.local/data/aircraft.json`, także na innym
hoście. Adres musi być osiągalny **z kontenera**, a nie tylko z przeglądarki.
Adres `127.0.0.1` wewnątrz kontenera oznacza sam kontener. Gdy odbiornik
udostępnia feed wyłącznie na sieci Docker, dodaj tę sieć do samej aplikacji
w `compose.override.yaml`:

```yaml
services:
  radar-history:
    networks:
      - default
      - receiver
networks:
  receiver:
    external: true
    name: TWOJA_ISTNIEJACA_SIEC
```

Uruchom ponownie aplikację poleceniem `sudo sh app/install.sh start`.
Podaj w kreatorze adres feedu widoczny na tej sieci. Opcjonalne
`RADAR_DISCOVERY_URLS` to najwyżej dwa jawne adresy do sprawdzenia w pierwszej
kolejności. Pusta lista samolotów może oznaczać poprawne połączenie.

Do własnych plików użyj katalogów `audio/` i `branding/` w katalogu
instalacji. Panorama to `branding/panorama.jpg` do 4 MiB. Nagrania to
`military.mp3`, `rare.mp3`, `rescue.mp3`, `emergency.mp3`, `favorite.mp3`,
`startup.mp3`, `offline.mp3`, `online.mp3` i `test.mp3`. Pliki muszą być
czytelne dla UID 10001. Aplikacja montuje katalogi tylko do odczytu.
Po dodaniu panoramy odśwież stronę. Dla nowych stacji domyślny jest neutralny
masthead i wygaszacz. SkyView nadal pokazuje ilustrację Beskidów.

## Aktualizacja i powrót

Dla instalacji zarządzanej przez instalator przejdź w lokalnym
checkoutcie na wybrany commit wydania, po czym wykonaj:

```sh
sudo sh app/install.sh backup
sudo sh app/install.sh update
```

`update` wykonuje własną świeżą kopię aktywnego SQLite, plików Compose
i `.env`, zabezpiecza poprzedni obraz lokalnym tagiem, buduje nowy i
sprawdza `/health`. Jeśli kontener nie wystartuje, podejmuje próbę powrotu
do poprzedniego obrazu. Kopie mogą zawierać dane dostępowe. Przechowuj je
w prywatnej lokalizacji.

```sh
sudo sh app/install.sh rollback /opt/adsb-flight-center/backups/KATALOG_KOPII
```

Rollback zostawia bieżący wolumen. Przy uszkodzeniu SQLite odtwórz
zweryfikowaną kopię do osobnego wolumenu i zweryfikuj go z zatrzymaną
usługą. Nie podmieniaj pliku aktywnej bazy. Polecenie
`sudo sh app/install.sh uninstall` usuwa wyłącznie kontener aplikacji.
Wolumen, pliki konfiguracyjne i kopie pozostają na dysku.

### Istniejąca instalacja 0.9.4

Punkt przywracania to gałąź `backup/flight-center-0.9.4`, commit
`608b23fa9191e999805ca328b962cfbcda00a49f`. Nie uruchamiaj polecenia
`install` w katalogu obecnej stacji. Zachowaj jej Compose, `.env`,
nazwę projektu, port, mounty, stare zmienne i wolumen. Wykonaj kopię
oraz zachowaj poprzedni obraz zgodnie z [procedurą kopii](UPGRADE-094.md),
używając rzeczywistej nazwy projektu swojej stacji.

Zbuduj obraz z katalogu `app/` osobnego checkoutu 0.9.5. W nakładce
Compose ustaw wyłącznie `services.radar-history.image` na zbudowany obraz,
a potem uruchom `docker compose up -d --no-deps --no-build --pull never radar-history`
z dotychczasowym projektem i wszystkimi jego plikami. Zachowana zmienna
`RADAR_FEED` omija kreator. Jeśli wcześniejsza stacja korzystała z domyślnych
współrzędnych bez zapisania ich w SQLite, ustaw jej rzeczywiste współrzędne
w ustawieniach przed przejściem na 0.9.5. `RADAR_METADATA` pozostaje opcjonalnym
adresem zgodnego serwera metadanych. Istniejące prywatne pliki audio mogą
mieć nadal swój dotychczasowy mount. Aby wrócić, ustaw zachowany obraz 0.9.4
i uruchom tylko `radar-history` z tym samym wolumenem.

## Architektura i diagnostyka

- Adapter LOCAL czyta udokumentowany JSON odbiornika, ogranicza odpowiedź
  do 8 MiB, odrzuca zbyt stary znacznik czasu i deduplikuje ICAO w migawce.
  Świeże detekcje mają etykietę `observation_source=local`. `/health`
  zawiera osobne pola źródeł. Tryb INTERNET korzysta z osobnej bazy. HYBRID nie jest obsługiwany w RC1.
- Statystyki historyczne pozostają w obecnych tabelach SQLite. W 0.9.5
  historia pochodzi wyłącznie z odbioru lokalnego. Adaptery internetowe
  będą wymagać osobnego zapisu pochodzenia detekcji i reguły scalania źródeł.
- Wybór jednostek obejmuje wysokość, prędkość i odległość w karcie Radar
  Live oraz w oknie telemetrycznym. Mapy, archiwum i wskazanie prędkości
  pionowej zachowują jednostki dotychczasowych widoków.
- Lokalny odbiór działa bez internetu po pobraniu obrazu. Zdjęcia, logo,
  pogoda, trasy i zewnętrzne mapy zależą od dostępności ich dostawców.
  Kafle można wyłączyć w ustawieniach. Aktualizacje sprawdza się ręcznie
  w zakładce ustawień. Przycisk sprawdza opublikowane stabilne wydania
  GitHub i otwiera ich opis.
- Eksport konfiguracji obejmuje adres feedu i współrzędne. Klucz kreatora
  oraz hasła integracji pozostają w pliku `.env`. Import ponownie testuje
  odbiornik przed zapisaniem zmian.
- `docker compose -p adsb-flight-center logs --tail=80 radar-history`
  w katalogu instalacji pokazuje logi stacji. `/health` rozróżnia uruchomioną
  usługę i stan odbiornika. Rozbieżność zegara hosta i odbiornika może
  powodować odrzucanie nieaktualnych danych.
- Słownik `static/setup-copy.js` definiuje klucze PL/EN pierwszej części
  kreatora. Obecny interfejs uruchamia się po polsku.

### Zarządzany Compose od wersji 0.9.5.2

Polecenie update wykonuje kopię SQLite, poprzedniego obrazu i plików
konfiguracji. Aktualizuje oryginalny szablon 0.9.5.1 albo szablon zgodny
z odciskiem zapisanym podczas instalacji lub poprzedniej aktualizacji.
Pliki .env i compose.override.yaml pozostają na miejscu. Port i wolumen
są nadal określane przez ten sam projekt i istniejące ustawienia.
Bezpośrednio edytowany compose.yaml zostaje zachowany. Aby zacząć
korzystać z nowego szablonu w takiej instalacji, porównaj go z własną
konfiguracją i przenieś lokalne zmiany do pliku override albo .env.
Rollback przywraca poprzedni obraz oraz zachowany szablon zarządzany.


W kreatorze 0.9.6 można wybrać [INTERNET](INTERNET-RADAR.md) bez odbiornika. Po aktualizacji dotychczasowa instalacja pozostaje w LOCAL. Instalator wykonuje kopie obu baz, o ile istnieją.

## RC1

[Audio Manager i kopie nagrań](../docs/AUDIO-MANAGER.md) · [Instrukcja PL](../docs/USER-PL.md) · [English guide](../docs/USER-EN.md). Nie publikuj portu w internecie.
