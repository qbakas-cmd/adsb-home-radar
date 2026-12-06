# ADS-B Flight Center · Beta 0.9.4 Intelligence & Collection

Radar Live sprawdza trasę zgłoszoną przez ADSBdb względem bieżącej pozycji i krótszego odcinka wielkiego koła między lotniskami. Próg ostrzeżenia wynosi 22% długości odcinka, z ograniczeniem do 175–550 km. Kurs służy wyłącznie jako dodatkowa wskazówka. Kontrola nie uwzględnia rzeczywistego planu lotu, międzylądowań ani przekierowań. Nazwy państw są lokalizowane według kodu ISO lotniska.

Gdy brakuje producenta w metadanych samolotu, karta wyszukuje dokładny kod typu w lokalnej migawce [Aircraft Type Designators](https://github.com/AviationShop/aircraft-type-designators) na licencji CC0 1.0. Typy spoza wykazu pozostają bez wskazania producenta, jeśli baza stacji także go nie podaje.

Zobacz [instrukcję aktualizacji i powrotu do 0.9.3](UPGRADE-094.md).

## Porównanie projektu i aplikacji

Punktem odniesienia był załączony projekt „Centrum Dowodzenia ADS-B nad Beskidami”. Wersja działająca odtwarza panoramiczny masthead, lewą szynę nawigacji, pięć wskaźników po lewej, centralny radar ze skalą i wiązką, prawą kartę egzemplarza oraz wspólną dolną belkę. Układ jest zbudowany z HTML, CSS i SVG. Na ekranie radaru zmieniła się m.in. skala typografii, sposób rysowania śladu i hierarchia parametrów lotu.

Po porównaniu pierwszych zrzutów z projektem zmniejszono przerwy między wskaźnikami, wyrównano dolną belkę, dodano odtwarzanie świeżych śladów SQLite od otwarcia ekranu i ukryto niedostępne kafle. Karta i dolny pas są w całości widoczne na zweryfikowanych ekranach 1920 × 1080 i 1366 × 768. Dodatkowe funkcje znajdują się w menu stacji i pod kartą ruchu. Alternatywną pływającą kartę przełącza przycisk obok skali.

Wartości w pulpicie wynikają z feedu lub SQLite. Model odbiornika i nazwa stacji to jawnie edytowalne etykiety, ponieważ feed nie przekazuje niezawodnie tych informacji. Dolny wykres zlicza osobne samoloty w 48 przedziałach półgodzinnych. Początkowe ślady radaru pochodzą z maksymalnie dziewięciu minut zapisanych pozycji i są kontynuowane danymi z feedu.

Podkład pokazuje granice, rzeki i jeziora Natural Earth dla Europy Środkowej oraz opcjonalne kafle OpenStreetMap. Kafle ładują się w przeglądarce tylko dla potrzebnego wycinka i mają widoczną atrybucję. Jasność i szczegółowość mapy mogą się różnić od projektu zależnie od dostawcy i skali. [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) · [OpenStreetMap](https://www.openstreetmap.org/copyright)

PlaneSpotter zachowuje galerię i tabelę. Profil ma akcenty poziomu XP i podświetlane odznaki. Rankingi przewoźników, modeli i krajów pokazują proporcje wierszy oraz trzy osobne miary. W SkyView panorama jest ilustracją, a wskazania azymutu, elewacji i liczby samolotów pochodzą z geometrii pozycji z feedu.

### Zrzuty i weryfikacja

- Chrome na symulowanej stacji: Radar Live w obydwu wymaganych rozdzielczościach z widoczną kartą, dolnym pasem i bez przewijania. Sprawdzono nawigację pełnoekranową, pływającą kartę, wszystkie moduły i szerokość 390 px.
- 13 testów Pythona, w tym odczyt podsumowania i ostatnich śladów z bazy. Przeglądarka odtworzyła 9 syntetycznych MP3 i aktywowała powłokę PWA 0.9.3.
- Ruch, punkty i rekordy na zrzutach pochodzą z lokalnego symulowanego feedu i SQLite. Zewnętrzny odczyt kafli i zdjęć był odcięty podczas testu. Radar pokazał rzeczywisty podkład wektorowy Natural Earth. Zdjęcie w scenariuszu jest oznaczoną ilustracją testową. Produkcyjne zdjęcia są pobierane przez istniejącą integrację z Planespotters.net. Do sprawdzenia na instalacji pozostaje wydajność na LXC i dostęp do zewnętrznych usług.

### Grafiki

Produkcyjny baner jest w `app/static/beskidy-masthead.jpg` i został przygotowany w ImageGen w trybie wbudowanym. Prompt: „Panoramiczny fotograficzny baner Beskidów z ciemnogranatowymi warstwami lasów i wąskim pomarańczowym pasem zachodu. Kluczowy krajobraz skupiony w środkowej poziomej części kadru, bez interfejsu, napisów, znaków ani samolotu”. Druga grafika, boczny widok magentowo-fioletowego A321 na lotnisku, powstała w tym samym trybie jako oznaczona ilustracja do lokalnych zrzutów.

## Zmiany z 0.9.2
## Wydanie 0.9.2

- Pełny ekran zachowuje dostęp do modułów. Przycisk **Menu** rozwija szynę skrótów z pełnymi nazwami. Tryb **Kiosk** uruchamia uproszczony radar i ma osobne wyjście przyciskiem lub klawiszem Esc. Ustawienia wyglądu pozwalają wyłączyć automatyczny wybór ciekawych maszyn w kiosku.
- Radar pokazuje ruch w skali, rekordy dnia i stan odbiornika obok pola obserwacji. Panel parametrów, zdjęcia egzemplarzy oraz logo przewoźników zachowują obsługę z 0.9.1.
- Profil kolekcjonera pokazuje XP, poziomy co 250 XP, postęp i siedem odznak. Punkty to 10 za egzemplarz, 25 za typ ICAO, 30 za kod przewoźnika, 40 za śmigłowiec, 50 za wojskowy egzemplarz, 100 za rzadki typ i 50 za nowy rekord zasięgu. Osiągnięcie ma unikalny klucz. Zasięg otrzymuje punktację przy poprawie pełnego kilometra dla danej lokalizacji.
- Rzadkie modele są definiowane listą kodów ICAO w profilu. Próg odznaki **Daleki kontakt** jest konfigurowalny w kilometrach. **Nocny łowca** wykorzystuje godziny od 22:00 do 06:00 w strefie kolektora. Kolejka aktualizuje osiągnięcia po rozpoznaniu starszej maszyny. Zmiana reguł zachowuje już przyznane nagrody.
- Rankingi oddzielają unikalne egzemplarze, samoloto-dni i sesje. Sesja zaczyna się po co najmniej 30 minutach przerwy w odbiorze egzemplarza. Migracja wykorzystuje licznik sesji zachowany przez poprzednie wersje. Dla archiwum zawierającego wyłącznie dni obserwacji pozostawia liczbę sesji równą zero do zebrania nowych danych. Starsze rankingi grupują sesje według dostępnego kodu przewoźnika egzemplarza. Kraj wynika z dostępnego prefiksu rejestracji. Początek tygodnia przypada w poniedziałek.
- Osiągnięcia, odznaki, sesje i krótkotrwała migawka rankingów są zapisywane w tym samym SQLite. Wypełnienie profilu z dużej historii odbywa się partiami. Przelot DEMO pozostaje symulacją przeglądarkową i nie zasila kolekcji.

### Uprawnienia kontenera

Dockerfile normalizuje odczyt plików i możliwość przejścia przez katalogi pod `/app` przed przełączeniem na UID/GID 10001. Każda budowa próbuje zaimportować aplikację poleceniem wykonywanym po przełączeniu użytkownika.

Test `sh app/test_strict_docker.sh` tworzy kontekst z `umask 077`, wymusza pliki 0600 oraz katalogi 0700, buduje obraz i sprawdza start HTTP oraz UID. Uruchamia wyłącznie izolowany kontener testowy, bez wolumenu i sieci instalacji.

### Weryfikacja funkcjonalna 0.9.2

- 13 testów Pythona obejmuje zachowanie bazy, import, podwójne przeliczenie XP, późniejsze metadane, granicę sesji, wykluczenie DEMO, rekordy zasięgu i dane rankingowe.
- Chrome: nowy radar i karta, pełny ekran z menu, przejście do ustawień, niezależny kiosk, automatyczny wybór włączony i wyłączony, profil, rankingi, mobilny radar oraz profil. Odtworzenie 9 syntetycznych MP3 i aktywacja PWA na localhost.
- Zrzuty przedstawiają symulowany ruch i testową kolekcję. Zdjęcia w scenariuszu zastąpił podpisany obraz testowy. Prywatne nagrania i produkcyjny wolumen nie były używane.

## Zmiany wizualne z 0.9.1

- **Radar Live** pokazuje zdjęcie wybranego egzemplarza, dane identyfikacyjne i znak przewoźnika. Pływająca karta dobiera położenie względem znacznika, a panel parametrów pozostaje dostępny.
- **PlaneSpotter** ma galerię i tabelę, filtry oraz strony po 20 egzemplarzy. Wątek serwera uzupełnia lokalne metadane także przy zamkniętej przeglądarce. Ma jedno zadanie na raz i naprzemiennie obsługuje bieżący ruch oraz zaległą kolekcję.
- **Heatmap** ma okresy 1 h, 6 h, 24 h, 7 i 30 dni, rozróżnia próbki pozycji i unikalne maszyny w komórce oraz pokazuje zarejestrowane odcinki tras. Przesuwaj mapę myszą, dotykiem lub strzałkami. Przybliżaj przyciskami, klawiszami +/− albo kółkiem z Ctrl. Podkład można wyłączyć. Długie, gęste okresy podlegają oznaczonemu próbkowaniu. Widok zawsze informuje, od kiedy baza zawiera pozycje.
- **SkyView** przedstawia ilustracyjne Beskidy w dzień i w nocy. Sylwetki i etykiety wykorzystują obliczony azymut i kąt wzniesienia samolotu. **Rekordy** pokazują pięć kategorii, zdjęcia, TOP 5, rozwijane rankingi i szczegóły egzemplarza.
- Migracja dodaje tabelę metadanych i indeksy bez usuwania danych. Pierwszy start większej bazy może potrwać dłużej. Port, wolumen, konfiguracja Compose, format danych wejściowych i ustawienia przeglądarki pozostają kompatybilne.

### Testy 0.9.1

- 8 testów Python przeszło, w tym zgodność z Alpha, kopia SQLite, powtarzalność migracji i importu, filtry, paginacja, klasyfikacja wojskowa przy braku `dbFlags`, liczenie unikalnych samolotów i rozdzielenie tras po przerwach danych.
- Chrome na symulowanym feedzie sprawdził pięć dopracowanych modułów, kartę na desktopie i telefonie, zmianę okresu i przybliżanie mapy, link atrybucji, przejście dzień/noc, rankingi i wyświetlanie autora zdjęcia. Odtworzył 9 syntetycznych MP3 oraz aktywował nową powłokę PWA.
- Lokalne testy przeglądarkowe używały podpisanych ilustracji testowych i lokalnej siatki mapy. Produkcyjne usługi zdjęć, logo, kafle OSM i prywatne MP3 wymagają sprawdzenia na docelowej instalacji. Weryfikacja obciążenia na LXC również pozostaje do wykonania.

### Usługi zewnętrzne i wydajność

- Zdjęcia pobierane są po ICAO lub rejestracji z Planespotters.net. Każda miniatura ma autora i odsyła do oryginału. Przy znanej domenie przewoźnika aplikacja wyświetla ikonę z usługi Google Favicons. Brak zdjęcia lub ikony uruchamia czytelny wariant zastępczy. Działają maksymalnie dwa równoczesne pobrania informacji o zdjęciach w przeglądarce.
- Kafle OpenStreetMap są pobierane wyłącznie dla widocznego obszaru. Podkład przekazuje dostawcy indeksy kafli wyświetlanej okolicy. Podczas pracy offline działa siatka i miejscowości. [Warunki kafli OSM](https://operations.osmfoundation.org/policies/tiles/) · [Zasady miniatur Planespotters.net](https://www.planespotters.net/legal/termsofuse)
- Zapytania mapy wykorzystują klucz czasu SQLite, limit próbek i pamięć podręczną. Naraz działa jedno przeliczenie. Limity odpowiedzi to 120 tys. próbek dla gęstości, 14 tys. dla trajektorii i do 350 odcinków. Widok rekordów pobiera do 20 unikalnych egzemplarzy na kategorię.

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

- Replay obejmuje ostatnie 24 godziny. Heatmap przeszukuje do 30 dni zapisanej historii. Podkład OSM i miniatury są dostępne zależnie od łączności z dostawcami.
- SkyView przedstawia model geometryczny. Klasyfikacja specjalna zależy od danych źródłowych i rozpoznawania znaków lub typów. Historia alertów jest sesyjna.
- Zdjęcia, ikony przewoźników i dane tras zależą od usług zewnętrznych. Opisy modelu i oznaczenia wojskowe zależą od lokalnej bazy i feedu. Historyczne zestawienia operatorów mogą pokazywać kody ICAO. Dane tras w archiwum pochodzą z importu.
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
