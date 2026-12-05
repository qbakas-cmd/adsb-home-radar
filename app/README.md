# ADS-B Home Radar · Beta 0.9

Aplikacja działa obok tar1090 i istniejącej ramki. Kolektor odczytuje feed co około 10 s i zapisuje pozycję nie częściej niż raz na 30 s dla danego ICAO. Dane dzienne i pozycje są zapisywane przy zamkniętej przeglądarce. Radar i widoki obserwacyjne pochodzą z ramki community preview.

## Aktualizacja w /opt/adsb-app-v1

Wykonuj polecenia w katalogu, z którego obecnie uruchamiasz Compose (zwykle `/opt/adsb-app-v1` albo jego podkatalog `app`). Zachowaj nazwę projektu Compose i istniejący wolumen `/data`. Poniższe polecenia przyjmują usługę `radar-history`.

1. Zapisz bieżący commit i oznacz działający obraz do rollbacku. Sprawdź nazwę wolumenu i projektu.

   ```sh
   git rev-parse HEAD
   cid=$(docker compose ps -q radar-history)
   docker inspect "$cid" --format '{{index .Config.Labels "com.docker.compose.project"}}'
   docker inspect "$cid" --format '{{range .Mounts}}{{println .Destination .Name}}{{end}}'
   docker image tag "$(docker inspect "$cid" --format '{{.Image}}')" adsb-radar-alpha:rollback
   ```

2. Zrób kopię historii przed aktualizacją. Polecenie działa także z kontenerem Alpha. Plik powstaje w katalogu prywatnym. Sprawdź, czy masz wolne miejsce na kopię.

   ```sh
   umask 077
   backup_dir=$(mktemp -d)
   docker compose exec -T radar-history python -c "import sqlite3; src=sqlite3.connect('file:/data/history.sqlite?mode=ro', uri=True); dst=sqlite3.connect('/tmp/adsb-before-beta.sqlite'); src.backup(dst); assert dst.execute('PRAGMA quick_check').fetchone()[0] == 'ok'; dst.close(); src.close()"
   docker compose cp radar-history:/tmp/adsb-before-beta.sqlite "$backup_dir/history.sqlite"
   docker compose exec -T radar-history rm /tmp/adsb-before-beta.sqlite
   printf '%s\n' "$backup_dir"
   ```

3. Przejdź do scalonego wydania lub wskazanego commita PR zgodnie z własnym procesem wdrożenia. Zachowaj prywatny plik `.env` oraz istniejące nakładki Compose. Upewnij się, że `docker compose config --volumes` nadal zawiera `radar-history`, projekt ma tę samą nazwę, a `docker network inspect adsb_adsb-net` działa. Jeżeli instalacja używa własnej ścieżki SQLite, uwzględnij ją w kopii i konfiguracji przed startem.

4. Zbuduj obraz i podmień wyłącznie usługę aplikacji.

   ```sh
   docker compose build radar-history
   docker compose up -d --no-deps radar-history
   curl -fsS http://127.0.0.1:8090/health
   curl -fsS http://127.0.0.1:8090/api/days
   ```

5. Porównaj historię z kopią i otwórz panel. Domyślne wiązanie to `127.0.0.1:8090`. Z innej maszyny użyj istniejącego uwierzytelnionego reverse proxy albo tunelu SSH. Instalacja PWA i offline shell wymagają HTTPS albo adresu loopback w przeglądarce.

### Konfiguracja

| Zmienna | Domyślnie / znaczenie |
|---|---|
| `RADAR_NETWORK` | `adsb_adsb-net` |
| `RADAR_FEED` | `http://tar1090/data/aircraft.json` |
| `RADAR_METADATA` | `http://frame/aircraft-db/aircraft` |
| `TZ` | `Europe/Warsaw`, do granic dnia w SQLite |
| `RADAR_MAX_DB_MB` | 512 MiB zajętych stron bazy. Limit dotyczy zapisu pozycji. Dane dzienne nadal rosną, pliki WAL mają osobny rozmiar. |
| `RADAR_POSITION_DAYS` | 0, bez usuwania. Wartość dodatnia włącza świadome czyszczenie starych pozycji małymi porcjami. |
| `RADAR_MQTT_HOST`, `RADAR_MQTT_PORT` | MQTT jest domyślnie wyłączony. Port 1883 lub 8883 przy TLS. |
| `RADAR_MQTT_ID`, `RADAR_MQTT_USER`, `RADAR_MQTT_PASSWORD`, `RADAR_MQTT_TLS` | Prywatna konfiguracja brokera. Ustaw unikalny identyfikator i `RADAR_MQTT_TLS=1` dla TLS z zaufanym certyfikatem. |

MQTT publikuje stan odbiornika i liczniki, a konfiguracje discovery trafiają do `homeassistant/`. Broker musi być osiągalny z kontenera. Zapisz hasło wyłącznie w lokalnym pliku konfiguracyjnym. Współrzędne odbiornika i ustawienia obrazu ustaw w interfejsie przeglądarki. Domyślny punkt radaru to publiczna lokalizacja demonstracyjna w Katowicach. Opcjonalne zdjęcia i opisy korzystają z usług zewnętrznych. Te zapytania obejmują identyfikatory lub modele samolotów.

Lokalne pliki dźwiękowe zamontuj przez prywatną nakładkę Compose jako katalog pod `/audio:ro`. Obsługiwane nazwy to `military.mp3`, `rare.mp3`, `rescue.mp3`, `emergency.mp3`, `favorite.mp3`, `startup.mp3`, `offline.mp3`, `online.mp3`, `test.mp3`. Limit to 4 MiB na plik. Test dźwięku uruchom przyciskiem w ustawieniach, aby przeglądarka zezwoliła na odtwarzanie. Godziny ciszy korzystają z czasu przeglądarki.

## Kopie i rollback

Kopia w trakcie pracy Bety:

```sh
umask 077
backup_dir=$(mktemp -d)
docker compose exec -T radar-history python maintenance.py /tmp/adsb-backup.sqlite
docker compose cp radar-history:/tmp/adsb-backup.sqlite "$backup_dir/history.sqlite"
docker compose exec -T radar-history rm /tmp/adsb-backup.sqlite
```

Rollback aplikacji: zatrzymaj usługę, wróć do poprzedniego commita Compose i uruchom zachowany obraz `adsb-radar-alpha:rollback` z dotychczasowym wolumenem, używając nakładki Compose ustawiającej `services.radar-history.image`. Uruchom przez `docker compose -f compose.yaml -f rollback.yaml up -d --no-deps --no-build radar-history`. Alpha i Beta używają tych samych tabel. Alpha usuwa pozycje starsze niż 30 dni przy starcie kolektora, więc przed powrotem zrób pełną kopię bieżącej bazy. Po rollbacku sprawdź `/health` i `/api/days`. Jeśli przeglądarka pracuje offline i wyświetla Betę, wyrejestruj service worker dla tego originu i usuń cache aplikacji.

Odtwarzanie bazy wykonuj wyłącznie po zatrzymaniu usługi, gdy bieżący plik jest uszkodzony lub gdy celowo chcesz wrócić do wcześniejszego stanu. Najpierw zabezpiecz cały bieżący wolumen. Przygotuj zweryfikowaną kopię w osobnym wolumenie, ustaw właściciela pliku na UID/GID 10001 i wskaż ten wolumen w prywatnej nakładce Compose jako `/data`. Nie mieszaj starego pliku SQLite z plikami WAL/SHM z innej kopii. Zachowaj oba wolumeny do zakończenia weryfikacji. Unikaj `docker compose down -v`.

## Ograniczenia Bety

- Replay i Heatmap pokazują 24 godziny. Podkład jest lokalną siatką geograficzną z miejscowościami z ramki, głównie dla Polski południowej i sąsiednich obszarów. Brakuje warstw dróg i granic.
- Dane dzienne Dashboardu i Replay pochodzą z SQLite. Rozszerzone archiwum ramki, kolekcja PlaneSpotter, ulubione, ustawienia i sektory antenowe pozostają w tej przeglądarce. Brakuje synchronizacji i importu kolekcji z archiwum SQLite.
- Wykrycia wojskowe zależą od flag dostarczonych w feedzie i metadanych. Klasyfikacja ratunkowa i rzadka ma charakter heurystyczny. SkyView przedstawia geometrię, bez modelu przeszkód.
- PWA zapisuje interfejs. Po utracie sieci pozycje i historia z serwera stają się niedostępne. Instalowalność zależy od przeglądarki i konfiguracji HTTPS.
- Pierwsze budowanie obrazu wymaga dostępu do obrazu bazowego i PyPI. Testy brokera, plików MP3, LXC i odbiornika wykonuje operator.

## Testy automatyczne

W katalogu `app` uruchom `python -m unittest -v`. Testy korzystają z tymczasowych baz oraz symulowanego HTTP i nie łączą się z prawdziwym odbiornikiem.

### Wyniki weryfikacji Bety

- 5 testów Python na Windows z SQLite: zachowanie danych Alpha, ponowna inicjalizacja, limit zapisu pozycji, kopia SQLite i blokada nadpisania pliku, API z symulowanym ruchem, proxy metadanych i reakcja na nieaktualny feed.
- 9 plików JavaScript sprawdzono parserem Node.js.
- Chrome z symulowanymi danymi: radar z oznaczeniem samolotu, Dashboard bez przewijania przy 1366 × 768, suwak i animacja Replay, punkty Heatmap, odnośnik do eksportu, otwarcie PlaneSpotter, SkyView, zasięgów i ustawień. Przy 390 × 844 sprawdzono szerokość radaru i dostęp do przycisku Dashboard.
- Nie wykonano testów na Debianie LXC, budowania obrazu Compose, integracji z realnym tar1090, brokerem MQTT ani prywatnymi MP3. Nie sprawdzono też zdjęć z zewnętrznych usług ani instalacji PWA przez docelowy HTTPS.

## Checklista na rzeczywistym odbiorniku

- [ ] Zrób i zweryfikuj kopię przed aktualizacją. Po starcie porównaj historyczne dni i pozycje oraz sprawdź uprawnienia pliku.
- [ ] Potwierdź dostępność feedu w sieci Docker i poprawną strefę czasową. Przetestuj zmianę dnia w Warszawie, restart kontenera, krótką utratę feedu i powrót.
- [ ] Sprawdź zgodność pozycji, kursów, wysokości i prędkości z tar1090. Sprawdź miasta, skalę, ślady, zmianę orientacji i wybór samolotu.
- [ ] Otwórz Dashboard na ekranie desktopowym i radar na telefonie. Sprawdź obsługę klawiaturą, powiększenie, tryb nocny, Beskidy i wygaszacz.
- [ ] Obejrzyj trajektorię, suwak, animację i przerwy w danych. Sprawdź Heatmap, SkyView i realistyczne sektory anteny dla kilku wysokości.
- [ ] Zweryfikuj różne modele w lokalnej bazie, autora zdjęcia, ulubione i brakujące odpowiedzi z usług zewnętrznych.
- [ ] Przetestuj wszystkie alerty w DEMO, następnie lokalne MP3, głośność i godziny ciszy.
- [ ] Sprawdź MQTT Discovery w Home Assistant, sensory, TLS i reakcję na rozłączenie. Sprawdź PWA w docelowej przeglądarce i HTTPS.
- [ ] Obserwuj `docker stats`, rozmiary SQLite/WAL i diagnostykę przy dużym ruchu. Przećwicz odtworzenie i rollback na kopii wolumenu.
