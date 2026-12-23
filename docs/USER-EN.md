# IKAR1090 – user guide

Community review candidate for self-hosting in a trusted network. Hobby display, not a navigation, ATC or safety system.

## Install and configure
Use a 64-bit Debian/Ubuntu/Raspberry Pi OS host with Docker Engine, Compose v2, Git and iproute2. Start with a separate project and volume. See [installer commands, upgrades and rollback](../app/COMMUNITY-INSTALL.md) and [bilingual quick start](../README.md). Read [security](../SECURITY.md), [privacy](../PRIVACY.md) and [external sources](../EXTERNAL-SOURCES.md).

Use the private station key from .env in the wizard. Enter a receiver aircraft.json URL reachable from the container, station position, timezone, units and theme. LOCAL requires your receiver; INTERNET uses adsb.lol with a separate database and rate-limited snapshots. Predicted positions are not received measurements. No HYBRID mode.

## Use
- Radar Live: select aircraft, inspect telemetry, range, traces and identification.
- History, rankings and collection: LOCAL and INTERNET remain separate. Missing identification means uncertainty.
- Settings: themes, language, units, animations, alerts, kiosk and screensaver.
- [Audio Manager](AUDIO-MANAGER.md): upload, preview, replace and remove your PL/EN recordings.
- Optional weather, routes and photos depend on provider permissions and availability; defaults stay disabled.

## Upgrade and troubleshoot
Record the commit, take a backup, check out the approved version, then run update. The installer stores both flight databases and custom audio, configuration and previous image. Rollback restores the image and managed Compose, not database contents. Restore verified backups into a stopped separate project; never overwrite active SQLite. Keep a separate copy of mounted audio/branding. Check /health, /api/feed, /api/live, source freshness and logs; HTTP 200 alone does not establish receiver health. Do not delete the volume. Report version, architecture, steps and sanitized logs only; omit secrets, IPs, coordinates, databases and recordings.
