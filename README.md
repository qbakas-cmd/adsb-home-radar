# IKAR1090 · 0.10.0 Community Beta RC1

**Community Preview RC1 – testy społecznościowe / community testing preview; not a stable release** · [Instrukcje testerów / Tester guide](docs/COMMUNITY-PREVIEW.md) · [RC1 checks](docs/RC1-GATE.md) · [PL](docs/USER-PL.md) · [EN](docs/USER-EN.md) · [Audio Manager](docs/AUDIO-MANAGER.md) · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

[Licencje i źródła / Third-party notices](app/static/THIRD-PARTY.txt) · [Dane krajów / Country data](app/COUNTRY-DATA.md)

Połączony program / Combined program: [GPL-2.0-or-later](LICENSE).
Własny kod / Original contributions also available under [MIT](LICENSE-MIT).
[Warunki usług i ustawienia / Provider terms and defaults](EXTERNAL-SOURCES.md).
No warranty. No grant to republish remote content.

## Docker Compose • PL / EN

Linux, Git, Docker Engine, Compose v2, OpenSSL. Nowa instalacja na oddzielnym hoście. Nie uruchamiaj na istniejącym wolumenie. / Use a clean host and a new volume. Do not reuse a production volume.

```sh
git clone --branch release/community-beta-rc1 --single-branch https://github.com/qbakas-cmd/adsb-home-radar.git ikar-beta
cd ikar-beta/app
mkdir -p audio/pl audio/en branding
(umask 077; set -C; printf 'RADAR_SETUP_TOKEN=%s\nRADAR_IMAGE=ikar1090:0.10.0-rc.1\nRADAR_BIND=127.0.0.1\nRADAR_PORT=8093\n' "$(openssl rand -hex 32)" > .env)
docker compose -p ikar010 config --quiet
docker compose -p ikar010 up -d --build
curl -fsS http://127.0.0.1:8093/health
```

### Polski

Otwórz http://127.0.0.1:8093 na hoście lub przez tunel SSH. W kreatorze użyj tokena z lokalnego pliku .env i wybierz własne źródło danych dostępne z kontenera. Adres pętli zwrotnej w kontenerze oznacza sam kontener. Sprawdź świeżość danych odbiornika w /api/feed. Domyślnie wyłączono adsbdb, zdjęcia zewnętrzne i pogodę. Zobacz EXTERNAL-SOURCES.md przed włączeniem.

Własny komunikat umieść jako audio/pl/test.mp3 lub audio/en/test.mp3. Użyj prawdziwego pliku MP3 do 4 MiB czytelnego przez UID 10001, bez dowiązań. Sprawdź /api/audio?lang=pl i /audio/pl/test.mp3, odśwież stronę i zezwól przeglądarce na dźwięk. Tylko polski wariant ma zapasowy katalog audio/. Lista nazw poniżej.

Zatrzymaj przez `docker compose -p ikar010 down` bez opcji usuwania wolumenów. Przed aktualizacją zachowaj obraz, .env, audio, branding i kopię zatrzymanego wolumenu radar-history. Odtwarzaj komplet w osobnym projekcie. Nie publikuj ustawień, eksportów ani baz. Nie udostępniaj portu publicznie. Klucz RADAR_SETUP_TOKEN jest wymagany przez kreator oraz przy zapisie lokalizacji, ulubionych, reguł i imporcie. Bez klucza zapis jest wyłączony. Używaj tunelu SSH lub HTTPS. Odczyty i eksport historii pozostają dostępne bez klucza. Ogranicz dostęp do zaufanych użytkowników.

### English

Open http://127.0.0.1:8093 locally or through SSH forwarding. Use the private .env setup token and choose a receiver reachable from Docker. Container loopback refers to the container itself. Check /api/feed for fresh data. External enrichment, photos and weather default off. Read EXTERNAL-SOURCES.md before enabling them.

Place a real MP3 up to 4 MiB in audio/en/test.mp3 or audio/pl/test.mp3. Ensure UID 10001 can read it. Avoid symlinks. Check /api/audio?lang=en and /audio/en/test.mp3, reload and enable sound in the browser. Only Polish falls back to audio/. Supported file stems for both languages

`military rare rescue emergency favorite startup offline online test`

Stop with `docker compose -p ikar010 down` and keep volumes. Before upgrading, save the image, .env, audio, branding and the stopped radar-history volume. Restore into an independent project. Keep exports and databases private. Bind locally. The wizard and all writes require RADAR_SETUP_TOKEN. With no key, writes are disabled. Use SSH forwarding or HTTPS. Reads and history exports remain unauthenticated. Restrict access to trusted users. Never expose the dashboard to the public internet. For hobby use only.

[Application](app/README.md) · [Legacy frame / Starsza ramka](FRAME.md)
