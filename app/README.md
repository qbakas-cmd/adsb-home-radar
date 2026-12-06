# ADS-B Flight Center · Beta 0.9.5 Community Installer

ADS-B Flight Center to lekki pulpit obserwacji ruchu z własnego odbiornika.
Radar Live, PlaneSpotter, kolekcja z rankingami, Replay, Heatmap, analiza
anteny i SkyView są dostępne w jednej aplikacji. Dane obserwacji są
zapisywane w lokalnej bazie SQLite.

- [Instalacja, konfiguracja, wymagania, diagnostyka i rollback](COMMUNITY-INSTALL.md)
- [Klasyfikacja państw i źródła danych o znakach rejestracyjnych](COUNTRY-DATA.md)
- [Opis konfiguracji i wcześniejszych wersji w punkcie przywracania 0.9.4](https://github.com/qbakas-cmd/adsb-home-radar/tree/backup/flight-center-0.9.4/app)

## Źródła i zachowanie widoków

Tryb LOCAL współpracuje z endpointem `aircraft.json` odbiornika readsb,
tar1090 lub dump1090. Rozszerzenia INTERNET i HYBRID są planowane.

Radar Live porównuje trasę z ADSBdb z położeniem samolotu względem krótszego
odcinka wielkiego koła między lotniskami. Próg ostrzeżenia wynosi 22% długości
odcinka, ograniczone do 175–550 km. Kurs służy wyłącznie jako dodatkowa
wskazówka. Potwierdzenie planu lotu, międzylądowania lub przekierowania
wymaga osobnych danych.

Producent w oknie samolotu może pochodzić z lokalnej migawki
[Aircraft Type Designators](https://github.com/AviationShop/aircraft-type-designators)
na licencji CC0 1.0, według dokładnego kodu typu. Mapa korzysta z danych
[Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) i
opcjonalnego podkładu [OpenStreetMap](https://www.openstreetmap.org/copyright).
Panorama w SkyView jest ilustracją.
