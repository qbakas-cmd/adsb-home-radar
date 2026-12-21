# IKAR1090 • External sources / Zewnętrzne źródła

## Profil domyślny / Default policy

The combined program is GPL-2.0-or-later. Original author contributions remain available under LICENSE-MIT. The distribution includes source, Dockerfile, Compose, tests and build scripts. Preserve notices, dates and corresponding source with derivatives. No warranty. Third-party services and data are separate. No keys, recordings, receiver history or third-party API responses are supplied.

Wersja do samodzielnej instalacji w zaufanej sieci. Licencja programu nie przyznaje uprawnień do usług ani baz dostawców. Pliki historycznej ramki spoza app nie należą do pakietu instalacyjnego IKAR1090. Sprawdź ustawienia po aktualizacji. Dotychczasowe dane pozostają na wolumenie, nie udostępniaj ich publicznie.

| Source | Behavior and conditions |
| --- | --- |
| [tar1090](https://github.com/wiedehopf/tar1090/blob/master/LICENSE) | Receiver software is not bundled. The transformed ICAO address ranges are credited in aircraft_countries.py and static/TAR1090-LICENSE.txt. Combined work under GPL-2.0-or-later. |
| [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) | Browser map tiles may disclose the viewed region and IP. Keep visible attribution, normal caching and Referer. No bulk download, offline prefetch or public tile proxy. No guaranteed availability. |
| [adsb.lol](https://www.adsb.lol/docs/open-data/api) | Only when INTERNET is selected. Rounded location and radius sent. 200 s polling interval, nominal 432/day per instance. Anonymous allowance 500/day/IP is shared. Respect [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), credit and derivative database obligations when sharing. |
| [adsbdb](https://github.com/mrjackwills/adsbdb) | Disabled even with legacy switches unless RADAR_ADSBDB_PERMISSION=1. Enable RADAR_ADSBDB_ROUTES=1 only after explicit permission for database use from route rights holders. RADAR_PUBLIC_METADATA=1 also requires rights to aircraft data from PlaneBase. Do not copy or republish third-party databases without permission. |
| [Planespotters](https://www.planespotters.net/legal/termsofuse) | Disabled. RADAR_PLANESPOTTERS=1 only with permitted API use. Queries send aircraft identifiers. Link provider thumbnails to originals and keep photographer credit visible. No photo redistribution. |
| [Open-Meteo](https://open-meteo.com/en/terms) | Disabled. RADAR_OPEN_METEO=1 sends station coordinates from the browser. Free service only for eligible non-commercial use within limits. Retain attribution and CC BY 4.0 for adapted weather. |
| [adsb.im](https://adsb.im/api) | Off unless a contact is supplied. No blanket permission confirmed. Leave RADAR_ADSBIM_CONTACT empty. Existing HTTP integration transmits contact and aircraft information without TLS. |
| Private sources | Leave RADAR_METADATA, RADAR_ROUTE_PROVIDER_URL and key empty unless entitled to use and store results. Protect local feeds. |
| Airline marks | Three local SVGs for identification. Other operators use text. No external favicon lookup. See [notices](app/static/THIRD-PARTY.txt). |
| GitHub and flight links | Manual update check reads public release metadata. External links open provider pages under their own rules. |

Nie ustawiaj flag zgody bez uprawnienia. Same zmienne nie zastępują licencji. OSM działa również na mapie historii. Instalacja lokalna nie oznacza braku ruchu internetowego. Nie eksportuj publicznie połączonych zbiorów bez sprawdzenia ich pochodzenia.
