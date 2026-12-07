# Flight Data Accuracy · 0.9.5.1

## Audyt 7 grudnia 2026 r.

Z testowej stacji odczytano 50 ostatnich różnych callsignów z zapisanych
obserwacji między 18:56 a 20:06 UTC. Dla każdej obserwacji zapisano czas
ostatniego odbioru, HEX i rejestrację, gdy była dostępna. Do kontroli
położenia dobierano zapisaną pozycję tego HEX do trzech minut przed
obserwacją lub do 30 sekund po niej. Próba dotyczy jednego odbiornika
i krótkiego okna czasowego.

| Wynik w próbie 50 obserwacji | ADSBdb | adsb.im |
|---|---:|---:|
| Trasa zgodna z kontrolą geograficzną | 31 (62%) | 39 (78%) |
| Trasa zgłoszona jako rozbieżna geograficznie | 9 (18%) | 2 (4%) |
| Brak trasy w odpowiedzi | 5 (10%) | 3 (6%) |
| Brak pozycji do testu | 5 (10%) | 6 (12%) |

Próg ADSBdb pochodzi z walidacji Flight Center. Kolumnę adsb.im obliczono
według flagi `plausible` dostawcy. Dla 8 z 9 odrzuconych propozycji ADSBdb
adsb.im podał propozycję oznaczoną jako geograficznie zgodna. To sprawdzenie
wiarygodności geograficznej i pokrycia. Na tej podstawie nie można oszacować
dokładności tras w populacji lotów.

Dla ADSBdb w próbie 50 przypadków niezależny zapis konkretnego rejsu
pozwolił potwierdzić 1 poprawną trasę (2%), 0 błędnych (0%). Pozostałe
44 (88%) były niejednoznaczne, a 5 (10%) niedostępnych. Zero potwierdzonych
błędów w tej próbie oznacza, że dla podejrzanych przypadków zabrakło
niezależnego zapisu spełniającego kryteria. Osobno potwierdzono błąd QTR17H
z porannej obserwacji, poza tym oknem. Publiczna wyszukiwarka zwykle
zwracała rozkład, wcześniejszy rejs albo rekord bez rejestracji.

- **QTR17H / QR175, 06A0B8, A7-BCT**, 7.12.2026 o 10:51 UTC. Stacja miała
  pozycję w tej minucie. Niezależny zapis pokazuje Doha → Oslo tego samego
  dnia od 05:37 UTC do 12:33 UTC. adsb.im zwrócił DOH–OSL z `plausible=true`.
  Podana przez użytkownika propozycja Colombo → Doha była błędna.
  [AirNav Radar](https://www.airnavradar.com/data/flights/QTR17H)
- **THY3GQ, 4BAA79, TC-JSY**, 7.12.2026 o 20:06 UTC. ADSBdb zwrócił
  Trabzon → Stambuł-Sabiha Gökçen, poza korytarzem obserwacji. adsb.im zwrócił
  Istanbul → Berlin z flagą zgodności. Nie znaleziono niezależnego wpisu
  przypisanego do tego egzemplarza i tej godziny.
- **RYR6376**. Publiczny zapis FR6376 z 6 grudnia wskazuje Catania →
  Katowice. Brakuje HEX oraz dokładnego czasu zgłoszonej obserwacji, więc
  wpisu nie zaliczono jako rozstrzygnięcia konkretnego rejsu.
  [FR24](https://data-live.flightradar24.com/data/flights/fr6376)
- **BTI83U / BT274, 502CE5, YL-CSK**, 7.12.2026 o 19:56 UTC. Zgodność
  rejestracji i datowanego rejsu Wiedeń → Ryga potwierdza wpis ADSBdb
  w próbie. [Rejs Plane Finder](https://planefinder.net/data/flight/BT274/history/5-76020674/page/1)
  · [HEX i rejestracja FR24](https://www.flightradar24.com/data/aircraft/yl-csk/)

## Jak działa tar1090

[Ustawienia upstream](https://github.com/wiedehopf/tar1090/blob/master/html/defaults.js#L379-L389)
domyślnie wskazują adsb.im, a sam przełącznik tras zaczyna jako wyłączony.
Zakomentowane wpisy w `config.js` pozostawiają te wartości. Włączenie
*Lookup route* w ustawieniach przeglądarki może aktywować trasę bez żadnego
wpisu w Compose. Obrazy integratorów mogą nadpisywać adres, np. dystrybucja
adsb.lol stosuje inny adres routeset. Na stronie HTTP upstream zmienia
adres adsb.im na HTTP. Na konkretnej stacji można sprawdzić faktyczny
adres w Chrome DevTools → Network, filtr `routeset`.

tar1090 zbiera maksymalnie 100 wpisów, przy małej kolejce odczekuje około
3,5 s według obecnego kodu upstream i wysyła `POST` z callsignami i
pozycjami. Wynik może zawierać wiele lotnisk. Flaga `plausible=false`
poprzedza trasę znakiem zapytania. Pamięć wyniku jest według callsignu
z aktualizacją po 6 godzinach. Flight Center wykorzystuje współrzędne i
flagę zgodności, a klucz wiąże z sesją odbioru i HEX.
[Pobieranie w tar1090](https://github.com/wiedehopf/tar1090/blob/master/html/planeObject.js#L2995-L3150)
· [Przełącznik](https://github.com/wiedehopf/tar1090/blob/master/html/script.js#L1761-L1783)

W 0.9.5 moduł Flight Center pobierał opis po callsignie i utrzymywał go przez
godzinę dla całej przeglądarki. ADSBdb przechowuje przypisania callsignów,
które mogą się zmieniać. Frontend mógł ponownie zastosować stare
przypisanie przy innym HEX lub powrocie callsignu. Istniejące sprawdzenie
geometrii oznaczało rozbieżność, ale pozostawiało lotniska na głównej karcie.
Zmiana widoku miała obsługę sygnału anulowania. Audyt nie wykazał, że
wyścig odpowiedzi był przyczyną zgłoszonych przykładów.

## Dostawcy i konfiguracja

| Dostawca | Dane, koszt i ograniczenia |
|---|---|
| [adsb.im](https://adsb.im/api) | Pozycja, callsign, lotniska pośrednie i flaga wiarygodności. W teście HTTP zwrócił wyniki. HTTPS zwrócił 403 z warunkami użycia: niekomercyjnie, unikalny User-Agent z kontaktem, HTTP i grupowanie co najmniej 30 s. |
| [adsb.lol](https://www.adsb.lol/docs/open-data/api) | Otwarte pozycje i archiwum ODbL z limitem 500 żądań dziennie bez klucza. Dawny routeset zwrócił HTTP 201 bez treści, więc 0.9.5.1 go nie używa do tras. |
| [ADSBdb](https://www.adsbdb.com/) | Oficjalne publiczne API bez klucza. Trasy przypisane do callsignu. Dostawca deklaruje ograniczenia publikowania danych tras i włączania ich do innych baz. Flight Center nie tworzy trwałej bazy tras i ma ustawienie do wyłączenia źródła. |
| [FR24 API](https://fr24api.flightradar24.com/docs/endpoints/flight-summary) | Identyfikator rejsu, przedziały czasu, historia i ślady. [Plany](https://fr24api.flightradar24.com/subscriptions-and-credits) są kredytowe, Explorer od 9 USD/mies. [Regulamin FR24](https://www.flightradar24.com/terms-of-service) ogranicza redystrybucję i uzupełnianie danych innych dostawców. Aplikacja używa zwykłego linku do strony. |
| [FlightAware AeroAPI](https://www.flightaware.com/commercial/aeroapi/) | Identyfikatory konkretnych lotów, faktyczne czasy oraz ślady. Opłaty zależą od endpointu i planu. Zakres publikacji i przechowywania wynika z licencji operatora. Brak obowiązkowej integracji. |
| [OpenSky](https://openskynetwork.github.io/opensky-api/rest.html#flights-by-aircraft) | Pozycje i historyczne przypuszczalne porty według HEX i czasu. Zestawienia rejsów odświeżane nocą, bez bieżącego planu lotu. Obowiązują warunki OpenSky. |

W prywatnej instalacji niekomercyjnej, jeśli możesz spełnić warunki adsb.im,
ustaw `RADAR_ADSBIM_CONTACT` na swój działający adres e-mail albo stronę
kontaktową HTTPS. Do adsb.im wychodzi grupowane co 30 s zapytanie HTTP
z callsignem i pozycją samolotu, bez lokalizacji anteny, klucza i HEX.
Przy braku wyniku sprawdzany jest ADSBdb, o ile działa i jest włączony.
Bez wpisania kontaktu adsb.im jest nieaktywny. W publicznej instalacji
zweryfikuj prawo do użycia danych i w razie potrzeby ustaw
`RADAR_ADSBDB_ROUTES=0` oraz `RADAR_PUBLIC_METADATA=0`.

Dodatkowego **uprawnionego** dostawcę można podłączyć przez
`RADAR_ROUTE_PROVIDER_URL` (HTTPS) i `RADAR_ROUTE_PROVIDER_KEY`.
To kontrakt dla własnej usługi, nie adres FR24 ani FlightAware. Backend
wysyła `hex`, `callsign`, `registration` (jeśli znana) i `at` (Unix UTC)
oraz klucz Bearer. Odpowiedź JSON zawiera `flight_id`, `hex`, `callsign`,
`registration` (jeśli znana), `observed_at`, `position:{lat,lon}`,
`origin`, `destination`, opcjonalne `stops` i faktyczne `diverted_to`.
Lotnisko ma `iata` lub `icao`, opcjonalnie `city`, `country_code`,
`lat`, `lon`. `route_basis:"actual"` jest dozwolone wyłącznie dla
zaobserwowanego rejsu. Dopuszczalna rozbieżność dowodu wynosi 5 min i
150 km, a znane rejestracje muszą być zgodne. Sam wynik routeset lub
zgodność geograficzna umożliwiają status „prawdopodobna”.

SQLite i konfiguracja stacji zachowują zgodność. Kopię i aktualizację
wykonuje się zgodnie z [procedurą Community Installer](COMMUNITY-INSTALL.md).
