# IKAR1090 Beta 0.9.6 · Internet Radar

## Uruchomienie

Zainstaluj aplikację według [Community Installer](COMMUNITY-INSTALL.md)
i wybierz **INTERNET** w kreatorze. Wskaż nazwę i współrzędne punktu,
promień, strefę czasową oraz dostawcę. Dostępne promienie to 25, 50, 100,
150, 200, 300 i 400 km. Punkt obserwacji jest przesyłany do dostawcy
z zaokrągleniem do trzech miejsc po przecinku. Własny odbiornik jest
potrzebny wyłącznie w trybie LOCAL. HYBRID jest planowany na 0.9.7.

W działającej aplikacji wybierz **Ustawienia → Wersja i konfiguracja
instalacji → Zmień tryb pracy lub źródło** i podaj dotychczasowy klucz
konfiguracji. Zapisany wcześniej profil wybranego trybu jest wczytywany
po autoryzacji.

## Porównanie dostawców · 8 grudnia 2026

| Dostawca | Dostęp i limity | Historia i dystrybucja | Decyzja |
|---|---|---|---|
| [adsb.lol API](https://www.adsb.lol/docs/open-data/api) | 500 zapytań/dobę na IP bez klucza. Bezpłatny klucz adhoc 1 000/dobę. Konto nadającego 7 200/dobę plus limit transferu. Backend używa 200 s także z opcjonalnym kluczem. | API i [archiwum](https://www.adsb.lol/docs/open-data/historical) na [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Atrybucja i zachowanie licencji przy publicznym wykorzystaniu baz pochodnych. | Dostawca podstawowy. Potwierdzono anonimowy odczyt punktowy i schemat odpowiedzi. |
| [adsb.fi](https://github.com/adsbfi/opendata) | Publiczny endpoint bez klucza, 1 żądanie/s, do 250 NM. Osobny snapshot dla nadających, 1 żądanie/30 s. | Zasady osobistego, niekomercyjnego użytku i atrybucja. Brak wyraźnej otwartej licencji do publicznego wydania archiwum pochodnego. | Bez wbudowanego adaptera. |
| [Airplanes.live](https://airplanes.live/api-docs/) | Aktualny schemat dokumentuje klucz X-API-Key. [Plany](https://airplanes.live/api-plans/) od 25 USD miesięcznie za 250 tys. zapytań, komercyjny od 125 USD. Dawne 1 żądanie/s pochodzi z archiwalnego API. | Licencja specyfikacji API nie rozstrzyga warunków archiwizacji ani redystrybucji samych pozycji. | Bez wbudowanego adaptera. |
| [OpenSky Network](https://openskynetwork.github.io/opensky-api/rest.html) | Dostęp publiczny i OAuth2, rozliczenie kredytów zależne od uwierzytelnienia i rozmiaru obszaru. [Regulamin](https://opensky-network.org/about/terms-of-use) wymaga licencji pisemnej dla użycia operacyjnego, również przez podmioty niekomercyjne. | Historyczny Trino z ograniczonym dostępem, odrębne warunki wykorzystania. | Bez wbudowanego adaptera. |
| [ADS-B Exchange](https://www.adsbexchange.com/data-products/) | Klucze, limity zależne od produktu. Program osobisty/niekomercyjny i osobna umowa dla zastosowań komercyjnych. | [Polityka danych](https://support.adsbexchange.com/hc/en-us/articles/37364077703693-What-is-ADS-B-Exchange-s-data-use-policy) wymaga zgody na udostępnianie lub tworzenie pochodnych; archiwum produkcyjne jest produktem subskrypcyjnym. | Bez wbudowanego adaptera. |

## Zapis, limity i kopie

Wszystkie przeglądarki korzystają z tej samej migawki backendu.
200 sekund między zapytaniami oznacza najwyżej około 432 próby na dobę
dla pojedynczej instalacji. Ostatni termin jest zapisany w SQLite,
więc restart go nie zeruje. Przy błędach kolejne próby są odsuwane,
a przy HTTP 429 uwzględniany jest nagłówek Retry-After. Adres źródła
jest stałą adaptera HTTPS. Opcjonalny RADAR_ADSB_LOL_KEY jest używany
wyłącznie w backendzie. Pamiętaj, że bez klucza limit jest wspólny dla
instalacji korzystających z tego samego publicznego adresu IP.

Tryb INTERNET pokazuje migawki. Krótkie przeloty mogą wypaść między
odczytami. W połączeniu z lukami zasięgu odległych
odbiorników może to dać niepełną historię. Czas odświeżenia jest
widoczny na radarze. Ślad korzysta z maksymalnie pięciu ostatnich
punktów i można go wyłączyć.

Dotychczasowy plik history.sqlite należy w całości do LOCAL. Dla
INTERNET w tym samym wolumenie tworzony jest history-internet.sqlite,
z własnymi pozycjami, dziennikami, rekordami, odznakami, XP i kolekcją.
Baza nie miesza statystyk odbioru radiowego z ruchem z internetu.
Pozycje INTERNET mają retencję maksymalnie 30 dni. Dzienniki i kolekcja
pozostają dostępne dłużej. Ograniczenie przestrzeni nadal chroni zapisy
pozycji w poszczególnych bazach.

Źródło danych pozycyjnych INTERNET to adsb.lol, ODbL 1.0. Zachowano
atrybucję w interfejsie, bazie i eksporcie JSON. Przy publicznym użyciu
pochodnej bazy udostępnij odpowiednią bazę lub jej zmiany zgodnie z ODbL.
Oddziel od publikowanych obserwacji prywatną konfigurację, ulubione i
metadane z innych źródeł. Instalator kopiuje obie bazy bez ich podmieniania.
Rollback obrazu do 0.9.5.2 czyta lokalne dane z dawnego pliku.
