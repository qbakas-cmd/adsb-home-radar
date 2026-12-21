# IKAR1090 0.10.0-beta.1 • local GO / public hold

Jedna aplikacja IKAR1090, domyślny port hosta 8093. Kiosk i wygaszacz są funkcjami tej samej aplikacji. Bez odrębnego wydania minimalistycznego. Aktualizacja zachowuje istniejący port w .env.

## Validation

- Chrome 1366 × 768 with a local fixture and external traffic blocked. Radar Live, kiosk entry and exit, screensaver and touch wake, authenticated favorite write. The key was absent from localStorage and sessionStorage after saving.
- Clean Docker Compose smoke test with fresh volume before hardening. Verified health, HTML, UID 10001, MP3 discovery and HTTP bytes. Rejected symlink. Physical speakers and audio decoding not tested.
- Hardened candidate passed 52 Python tests and 5 Node tests. Installer log verified upgrade from 0.9.6.2, nine recording entries, rollback, setup persistence, matching .env and override checksums after both transitions and container removal. Used an isolated temporary project and a test receiver bound to the Docker bridge. No clean OS or ARM deployment.
- From app/ run `python3 -B -m unittest discover`, `node --test test*.mjs` and `node test_kiosk.cjs` with Playwright and Chromium installed. Set CHANNEL=chrome to use installed Chrome.
- Preserve legacy SQLite snapshots separately. Validate any migration offline.

## Security / Bezpieczeństwo

The setup wizard requires the existing station key. POST requests to /api/site, /api/favorites, /api/import and /api/collector-rules require the same key as a Bearer credential. The UI prompts on each write. Missing or invalid keys fail closed. Browser requests handling credentials reject redirects. Use SSH forwarding or TLS. No separate permissions for operators. Anyone holding the key can configure the station.

Odczyty wraz z eksportem historii są dostępne bez logowania. Nie wystawiaj portu do Internetu. Zachowaj domyślne powiązanie lokalne i ogranicz dostęp do zaufanych użytkowników. Przy aktualizacji sprawdź obecność RADAR_SETUP_TOKEN w prywatnym pliku .env.

A limited pattern check of 508 historical Git blobs found no matches for the selected token, key and private network patterns. This does not certify the history or binary assets. Review asset rights and run dependency and final container image scans before public release. Owner approval is pending.
