# ADS-B Home Radar App v1 — experimental foundation

Independent collector, not a replacement for tar1090 or the existing frame.
Every 10 seconds it reads the existing JSON feed and stores daily unique ICAO
addresses and altitude/speed extrema in a separate SQLite volume. Counts include
all recently received ICAO aircraft, not just aircraft inside the frame's alert radius.
No browser needs to be open. Existing browser history is not imported yet.

## Pilot deployment
From this directory on the Docker host, check the external network name and
set RADAR_NETWORK / RADAR_FEED if needed. Run docker compose up -d --build.
Check curl http://127.0.0.1:8090/health and /api/days.
Stop with docker compose down (without -v to retain data).
API is loopback-only by default. Do not expose it publicly without access control.
No production frame or receiver changes required.

## Next milestones
- Validate collection on real feed, restart persistence and midnight rollover.
- Shared history API, record details, metadata enrichment and explicit migration.
- Connect existing UI on separate test endpoint, then split modules.
- HTTPS PWA and MQTT/Home Assistant integration.
- Installer, upgrade/backup policy, retention and automated tests.

This prototype is not a finished application. No runtime tests have been performed.
