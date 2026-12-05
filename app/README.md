# ADS-B Home Radar · Beta 0.9

## Koncepcja stanowiska operatorskiego

- **Radar Live** zajmuje główną część ekranu. Stała skala i kompas tworzą tło, niezależna animowana wiązka pokazuje ruch, a boczny panel zawiera listę i szczegóły wybranego samolotu. Kolor rozróżnia maszyny cywilne, wojskowe, ratunkowe, śmigłowce, cargo i stany alarmowe.
- **Dashboard** pokazuje bieżący stan odbiornika, statystyki i aktywność. **Rekordy** są osobnym widokiem z przejściem do zapisanej trajektorii.
- **PlaneSpotter** łączy wyszukiwalną kolekcję z panelem szczegółów. Obserwacje i ulubione są wspólne dla przeglądarek. Zdjęcie i trasę można pobrać na żądanie.
- **Flight Replay**, **Heatmap**, **Antenna Analytics** i **SkyView** używają całej przestrzeni roboczej. Widoki analityczne mają wspólną oprawę i osobne skale.
- Przełączanie widoków odbywa się z lewej szyny. Na telefonie szyna przechodzi w poziomą nawigację. Granat, turkus i metryczna typografia pozostają wspólne dla wszystkich ekranów. Motywy Beskidy oraz Nocny zmieniają paletę.

## Aktualizacja w /opt/adsb-app-v1

Wykonuj polecenia z katalogu, z którego działa obecne Compose. Zachowaj jego nazwę projektu, wolumen `/data`, prywatne zmienne i nakładki. Domyślna usługa nosi nazwę `radar-history`.

1. Zapisz bieżący commit i zachowaj działający obraz.

   ```sh
   git rev-parse HEAD
   cid=$(docker compose ps -q radar-history)
   docker inspect "$cid" --format '{{index .Config.Labels "com.docker.compose.project"}}'
   docker inspect "$cid" --format '{{range .Mounts}}{{println .Destination .Name}}{{end}}'
   docker image tag "$(docker inspect "$cid" --format '{{.Image}}')" adsb-radar:rollback
   ```

2. Zrób i zweryfikuj kopię historii. Poniższe polecenie działa także z kontenerem Alpha.

   ```sh
   umask 077
   backup_dir=$(mktemp -d)
   docker compose exec -T radar-history python -c "import sqlite3; src=sqlite3.connect('file:/data/history.sqlite?mode=ro', uri=True); dst=sqlite3.connect('/tmp/adsb-before-beta.sqlite'); src.backup(dst); assert dst.execute('PRAGMA quick_check').fetchone()[0] == 'ok'; dst.close(); src.close()"
   docker compose cp radar-history:/tmp/adsb-before-beta.sqlite "$backup_dir/history.sqlite"
   docker compose exec -T radar-history rm /tmp/adsb-before-beta.sqlite
   printf '%s\n' "$backup_dir"
   ```

3. Przejdź do wskazanego commita PR zgodnie z własnym procesem wdrożenia. Sprawdź obecność sieci `adsb_adsb-net`, dotychczasowy wolumen i uprawnienia do odczytu `/opt/adsb/audio` dla użytkownika kontenera (UID 10001). Compose montuje ten katalog jako `/audio:ro`. Jeżeli dźwięk jest opcjonalny na stanowisku testowym, ustaw `RADAR_AUDIO_HOST` na istniejący pusty katalog.

4. Zbuduj obraz i podmień wyłącznie usługę aplikacji.

   ```sh
   docker compose build radar-history
   docker compose up -d --no-deps radar-history
   curl -fsS http://127.0.0.1:8090/health
   curl -fsS http://127.0.0.1:8090/api/days
   curl -fsS http://127.0.0.1:8090/api/audio
   ```

5. Porównaj historię z kopią. Otwórz Ustawienia i zapisz rzeczywiste parametry odbiornika. Domyślny punkt radaru to publiczna lokalizacja demonstracyjna w Katowicach. Aplikacja domyślnie wiąże port wyłącznie z loopbackiem. Użyj uwierzytelnionego reverse proxy albo tunelu SSH dla dostępu z innego urządzenia. Dostęp do aplikacji obejmuje możliwość edycji wspólnych ustawień i danych. Instalacja PWA wymaga bezpiecznego kontekstu.

### SQLite i import z ramki

Migracja tworzy nowe tabele obok `daily` i `positions`. Jest powtarzalna. Kolektor zapisuje przyrostowo kolekcję, rekordy i maksima w 72 sektorach, w czterech przedziałach wysokości. Każda para współrzędnych ma własną historię pokrycia. Preferencje interfejsu i dźwięku pozostają w przeglądarce.

Na tym samym originie użyj **Ustawienia → Importuj dane z tej przeglądarki**. Z innego originu pobierz eksport LAB JSON lub eksport archiwum z ramki. Każdy z tych plików możesz wczytać osobno. Aby przesłać oba za jednym razem, zapisz JSON w formacie `{"lab": <eksport LAB>, "history": <dane localStorage z klucza adsbHistoryV2>}` i wczytaj plik w Ustawieniach. Import obsługuje kolekcję, ulubione, sektory i powiązane dane dzienne oraz wyniki. Powtórzenie importu nie zwiększa liczników. Import starszych danych łączy rekordy po dacie i ICAO, a zasięgi po lokalizacji i sektorze. Pliki zawierające lokalizację oraz archiwum trzymaj prywatnie. Starsze trasy z ramki są metadanymi. Replay korzysta z trajektorii zapisanych przez kolektor.

### Nagrania i MQTT

Obsługiwane pliki to `military.mp3`, `rare.mp3`, `rescue.mp3`, `emergency.mp3`, `favorite.mp3`, `startup.mp3`, `offline.mp3`, `online.mp3` i `test.mp3`. W ustawieniach są odsłuchy wszystkich nagrań, głośność, ręczne wyciszenie i godziny ciszy. Przycisk **Włącz dźwięk** odblokowuje automatyczne komunikaty na stanowisku. Do ich emisji aplikacja używa wyłącznie lokalnych MP3.

MQTT jest wyłączony bez `RADAR_MQTT_HOST`. Dodatkowe ustawienia to `RADAR_MQTT_PORT`, `RADAR_MQTT_ID`, `RADAR_MQTT_USER`, `RADAR_MQTT_PASSWORD` i `RADAR_MQTT_TLS`. Discovery udostępnia stan odbiornika i liczniki. Ustaw unikalny identyfikator dla instalacji i zachowaj dane dostępowe w konfiguracji lokalnej.

Limity i źródła zachowują ustawienia Bety. `RADAR_FEED` wskazuje domyślnie `http://tar1090/data/aircraft.json`, `RADAR_METADATA` na lokalną bazę ramki. `RADAR_MAX_DB_MB` domyślnie wynosi 512 i ogranicza zapisywanie pozycji. `RADAR_POSITION_DAYS=0` zachowuje wszystkie zapisane pozycje. Zapis dziennych obserwacji, zbioru samolotów i rekordów nadal może zwiększać bazę.

## Kopie i rollback

Kopia w trakcie pracy Bety:

```sh
umask 077
backup_dir=$(mktemp -d)
docker compose exec -T radar-history python maintenance.py /tmp/adsb-backup.sqlite
docker compose cp radar-history:/tmp/adsb-backup.sqlite "$backup_dir/history.sqlite"
docker compose exec -T radar-history rm /tmp/adsb-backup.sqlite
```

Zatrzymaj usługę, wróć do poprzedniego commita Compose i wskaż zachowany obraz `adsb-radar:rollback` w prywatnej nakładce jako `services.radar-history.image`. Uruchom przez `docker compose -f compose.yaml -f rollback.yaml up -d --no-deps --no-build radar-history`. Zachowaj ten sam wolumen i sprawdź `/health` oraz `/api/days`. Alpha może przeprowadzić własne czyszczenie pozycji starszych niż 30 dni, dlatego przed takim powrotem zrób pełną kopię bieżącej bazy. Przywracaj dane wyłącznie na zatrzymanej usłudze, w osobnym wolumenie z uprawnieniami dla UID/GID 10001. Zachowaj oba wolumeny. Unikaj `docker compose down -v`. Przy powrocie do wcześniejszego interfejsu można wyrejestrować service worker dla tego originu.

## Ograniczenia

- Replay i Heatmap obejmują ostatnie 24 godziny. Podkład to lokalna siatka geograficzna z miejscowościami. Warstwy terenu, dróg i granic pozostają do dodania.
- SkyView przedstawia model geometryczny. Klasyfikacja specjalna zależy od danych źródłowych i rozpoznawania znaków lub typów. Historia alertów jest sesyjna.
- Katalog pokazuje do 1000 ostatnich lub ulubionych egzemplarzy. Zdjęcia i dane tras zależą od usług zewnętrznych. Nowa aplikacja pobiera je na żądanie. Historyczne zestawienia operatorów mogą pokazywać kody ICAO. Dane tras w archiwum pochodzą z importu.
- PWA przechowuje powłokę interfejsu. Bieżące i historyczne dane, MP3 oraz zdjęcia wymagają połączenia z odpowiednim źródłem.
- Lokalna weryfikacja nie obejmuje docelowego Proxmox LXC, budowania obrazu, rzeczywistego odbiornika, brokera MQTT, prywatnych MP3 ani instalacji PWA przez docelowy HTTPS.

## Wykonane testy

- `python -m unittest -v`: sześć testów przeszło, w tym schemat Alpha, zachowanie danych, limit zapisu, kopia SQLite, API, trwałe ulubione, izolacja zasięgu według lokalizacji oraz powtórny import.
- Chrome na symulowanym ruchu: wszystkie dziesięć widoków, wybór samolotu, zapis ulubionego, Replay z animacją i suwakiem, Heatmap, SkyView, import z pamięci przeglądarki, symulowany alert, przelot DEMO bez zapisu i wejście oraz wyjście z kiosku. Dashboard mieścił się przy 1366 × 768. Przy 390 × 844 radar i nawigacja nie powodowały poziomego przewijania.
- Chrome odtworzył wszystkie dziewięć plików MP3 z syntetycznym sygnałem ciszy i aktywował service worker na localhost. Test korzystał wyłącznie z danych symulowanych i plików testowych. Zrzuty przedstawiają publiczną lokalizację demonstracyjną.

## Checklista odbiornika

- [ ] Porównaj dni i pozycje przed i po aktualizacji. Sprawdź zachowanie po restarcie i kopię SQLite.
- [ ] Potwierdź zgodność ruchu z tar1090, zakres, obrót, ślady, zmianę dnia, utratę i powrót sygnału.
- [ ] Zaimportuj próbkę własnego eksportu. Sprawdź kolekcję i ulubione w drugiej przeglądarce oraz zasięg właściwej lokalizacji.
- [ ] Sprawdź metadane rzeczywistych samolotów, zdjęcia wraz z podpisami, mapę, skalę Replay i działanie SkyView.
- [ ] Potwierdź obecność dziewięciu MP3 w diagnostyce, odsłuchaj je, sprawdź głośność, ciszę, kategorie oraz komunikaty startup/offline/online.
- [ ] Sprawdź kiosk, wygaszacz, tryb nocny, panel mobilny i instalację PWA przez HTTPS.
- [ ] Zweryfikuj discovery, odłączenie MQTT i TLS na własnym brokerze.
- [ ] Obserwuj `docker stats` oraz rozmiary SQLite/WAL. Przećwicz rollback na kopii wolumenu.
