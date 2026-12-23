# IKAR1090 · 0.10.0 Community Beta RC1

**Domowa stacja obserwacji lotniczej** to lekki pulpit ruchu ADS-B z własnego odbiornika.
Radar Live, PlaneSpotter, kolekcja z rankingami, Replay, Heatmap, analiza
anteny i SkyView są dostępne w jednej aplikacji. Dane obserwacji są
zapisywane w lokalnej bazie SQLite.

- [Instalacja, konfiguracja, wymagania, diagnostyka i rollback](COMMUNITY-INSTALL.md)
- [Klasyfikacja państw i źródła danych o znakach rejestracyjnych](COUNTRY-DATA.md)
- [Audyt tras, dostawcy, warunki i ustawienia](FLIGHT-DATA-0951.md)
- [Opis konfiguracji i wcześniejszych wersji w punkcie przywracania 0.9.4](https://github.com/qbakas-cmd/adsb-home-radar/tree/backup/flight-center-0.9.4/app)

## Źródła i zachowanie widoków

Wydanie [0.9.6](INTERNET-RADAR.md) dodaje Internet Radar. Zmiany [0.9.5.2](IKAR-0952.md) pozostają dostępne.

Tryb LOCAL współpracuje z endpointem `aircraft.json` odbiornika readsb,
tar1090 lub dump1090. Tryb INTERNET korzysta z adsb.lol. HYBRID nie jest obsługiwany w RC1.

Radar Live sprawdza trasę względem aktualnej obserwacji i odcinków między
lotniskami. Wątpliwe wyniki pozostają w diagnostyce, a potwierdzenie wymaga
dopasowania konkretnego rejsu przez uprawnionego dostawcę.

Producent w oknie samolotu może pochodzić z lokalnej migawki
[Aircraft Type Designators](https://github.com/AviationShop/aircraft-type-designators)
na licencji CC0 1.0, według dokładnego kodu typu. Mapa korzysta z danych
[Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) i
opcjonalnego podkładu [OpenStreetMap](https://www.openstreetmap.org/copyright).
Panorama w SkyView jest ilustracją.


- [Tryb INTERNET i porównanie dostawców](INTERNET-RADAR.md)

- [Smooth Radar i Daylight](SMOOTH-RADAR.md)

- [Stability & Polish, MP3 i diagnostyka](STABILITY-0962.md)

- [Visual & International · instalacja i tłumaczenia](VISUAL-INTERNATIONAL.md)

## RC1

[Audio Manager i kopie nagrań](../docs/AUDIO-MANAGER.md) · [Instrukcja PL](../docs/USER-PL.md) · [English guide](../docs/USER-EN.md). Nie publikuj portu w internecie.
