# IKAR1090 0.10.0-beta.1 • Release review

## Zakres i decyzja

Jeden IKAR1090 na porcie 8093. Wersja do kontrolowanych prób lokalnych.
Wydanie publiczne wstrzymane. Niniejszy raport nie stanowi zgody na
publikację ani licencji na dane zewnętrzne.

## Image and dependency review

Linux amd64, local archive scan with Trivy 0.77.0, vulnerability database
updated 2026-12-21 13:07 UTC. Counts are package findings, not distinct
flaws or evidence of exploitability. No severity filters or ignore list.

| Image | Critical | High | Other | Total |
| --- | ---: | ---: | ---: | ---: |
| 77e6aa7 Debian 12 slim | 2 | 79 | 321 | 402 |
| Alpine before package updates | 0 | 4 | 10 | 14 |
| Alpine after package updates | 0 | 0 | 0 | 0 |

Original image 214685472 bytes. The two critical package findings were
CVE-2025-7458 and CVE-2023-45853. Debian notes the latter concerns
MiniZip code not built by its zlib package. No attack tests performed.
See https://security-tracker.debian.org/tracker/CVE-2023-45853 and
https://security-tracker.debian.org/tracker/CVE-2025-7458.

Candidate image ID (Docker build identifier, not the Trivy image config ID)
`sha256:091e70cd2b9423731bf6a0e2be9656c0b92da49379a8db89f9c7d4fe2252440e`.
94587983 bytes. 40 CycloneDX components. Python 3.11.18, SQLite 3.54.1.
Alpine 3.25.1. Trivy did not recognize the lifecycle date for this Alpine
release. Check support separately. A zero scan does not cover all runtime
or upstream issues. The base manifest and MQTT wheel are pinned.
Alpine updates follow signed repository contents at build time. Rescan the
exact final image on every target architecture before any distribution.
The image scan covers amd64 only. [GitHub Actions run 50831816288](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/50831816288) passed on both AMD64 and ARM64 for commit 37237de, including Python, Node, strict Docker permissions and installer lifecycle tests.

The only application package installed with pip is paho-mqtt 2.1.0.
The build checks the wheel hash, dependencies and import, then removes
packaging tools from the runtime. Node and Playwright are test tools.
The server runs as 10001 with a read-only root filesystem in Compose.
Backups use temporary space on the data volume. Reserve at least the size
of the largest SQLite file in addition to the backup destination.

## Access and privacy

Każdy zapis wymaga klucza stacji. Kreator i pozostałe operacje używają
tego samego klucza. Odczyty i eksport historii nie wymagają logowania.
Zachowaj lokalny bind. Zdalnie używaj tunelu SSH lub HTTPS z kontrolą
dostępu. Nie udostępniaj portu bezpośrednio w internecie. Przegląd 508
historycznych obiektów Git pod kątem wybranych wzorców nie jest pełnym
audytem sekretów. Nie dołączaj konfiguracji, kopii, MP3 ani baz.
Zachowaj stare sesje w odrębnych kopiach, nie sumuj liczników.

Weather requests disclose a station location to Open-Meteo. Tile requests
disclose the map area. Metadata and image requests can identify aircraft
and the client. Internet mode sends a rounded location to its provider.
The free weather API is for non-commercial use. Use standard map caching,
visible attribution and no offline bulk tile downloads.

## Rights / Prawa

See [component notices](app/static/THIRD-PARTY.txt) and
[country data sources](app/COUNTRY-DATA.md). The project owner confirmed
redistribution rights for the two Beskidy panoramas and the README banner.
The three airline SVGs matched the linked Commons originals after text
normalization. Identification only. Trademarks remain with their owners.
Flag icons retain their MIT notice. The aircraft types snapshot cites CC0.
Natural Earth data are public domain. The tar1090-derived address mapping
requires separate consideration under the upstream GPL-2.0-or-later
notice. Do not describe the entire bundle as MIT-only. Before a public
release, settle distribution terms for the combined work and provide
corresponding source and notices as applicable. Check license and source
obligations separately if distributing prebuilt OS images.
No grant for republishing remote photos, provider databases or airline
favicons was verified. Validate provider terms for the intended use before
opening public tests. Do not package these materials.

## Tests

52 Python and 5 Node tests passed. Chrome at 1366 × 768 with local fixture,
kiosk entry and exit, screensaver touch wake and authenticated favorite
write. No station key persisted in browser storage. No physical audio test.
Run `python3 -B -m unittest discover`, `node --test test*.mjs` and
`node test_kiosk.cjs` in app with Playwright and Chromium installed.

Isolated amd64 installer exercise with a fixture on the Docker bridge:
upgrade from 0.9.6.2, MP3 discovery and HTTP headers, online SQLite
backup with read-only root, rollback, setup persistence, matching .env
and override hashes and removal of the temporary project. The strict
umask 077 test initially timed out at five seconds. HTTP was ready at
about six seconds without networking. The retry window now allows
15 seconds and the fresh strict build passed with a writable data mount.
The last re-build added license text only to the tested runtime.
No existing station was upgraded.
