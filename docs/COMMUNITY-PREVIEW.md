# IKAR1090 Community Preview RC1

**Status: published community prerelease for testing. Not a stable release.**

IKAR1090 Community Beta RC1 is published as the tagged GitHub prerelease [v0.10.0-community-beta-rc1](https://github.com/qbakas-cmd/adsb-home-radar/releases/tag/v0.10.0-community-beta-rc1). It invites community testers to evaluate the isolated `release/community-beta-rc1` branch and report reproducible findings. It is not a production recommendation and does not replace real-hardware, long-duration or real-feed validation.

## Get the preview

- [GitHub prerelease and release notes](https://github.com/qbakas-cmd/adsb-home-radar/releases/tag/v0.10.0-community-beta-rc1)
- [Source branch](https://github.com/qbakas-cmd/adsb-home-radar/tree/release/community-beta-rc1)
- [Installation instructions](../app/COMMUNITY-INSTALL.md)
- [Polish user guide](USER-PL.md)
- [English user guide](USER-EN.md)
- [Security policy](../SECURITY.md)
- [Privacy policy](../PRIVACY.md)
- [External data and provider conditions](../EXTERNAL-SOURCES.md)
- [RC1 validation gate and known limitations](RC1-GATE.md)

Use the documented clean-host installation with a separate Compose project and new volume. Do not install over an existing production instance or reuse its data volume. Keep the service bound to localhost and access it through a trusted LAN, VPN or SSH tunnel. Do not expose it directly to the public internet. Keep `.env`, setup tokens, receiver coordinates, databases, exports and recordings private.

## What to test

1. Installation and first-run setup on supported 64-bit Debian-family systems.
2. LOCAL feed connection, freshness and aircraft identification.
3. Radar interaction, history, rankings and collection.
4. Audio Manager with user-owned MP3 files in Polish and English.
5. Restart, backup and documented rollback on a disposable test instance.
6. Browser layout at common desktop and 1366×768 kiosk resolutions.
7. Resource use and stability on the tester's actual hardware.

INTERNET mode and optional third-party enrichment are subject to the provider conditions and rate limits in `EXTERNAL-SOURCES.md`. Optional external routes, photos and weather are disabled by default. Do not enable a provider unless its current terms permit your intended use.

## Report a problem

Use [GitHub Issues](https://github.com/qbakas-cmd/adsb-home-radar/issues). Include:

- exact commit SHA and installation method;
- host OS, CPU architecture, Docker/Compose versions and browser;
- concise reproduction steps;
- expected and actual result;
- relevant logs after removing tokens, IP addresses, station coordinates and other private data.

Never attach `.env`, databases, full configuration exports, private receiver locations, personal data or audio files unless you own them and have intentionally sanitized the material. Please check existing issues before opening a duplicate.

## Scope and limitations

IKAR1090 is a hobbyist ADS-B visualization and analysis project. It is not an air-traffic-control, navigation, collision-avoidance or safety-alert system. Data can be delayed, incomplete, misidentified or unavailable. Never use it to make operational or safety-critical decisions.

The RC1 automated checks currently recorded for this candidate are:

- Strict Docker permissions, browser tests and historical secret audit passed on final RC1 commit `e131301d522ea963632ec8b26367ae6532fffeda`.
- Community installer workflow passed on `bc2c79bf83d5695ee0a4c0ecfd78d63ae9f8443c`.
- Candidate image audit passed on `07ef43cecb2bd0cd723d0946ff3b1fdc153b2ebb`.

The installer and image-audit successes above are from earlier commits, not the final RC1 commit. CI success is not a substitute for testing on real receivers and hardware. Real-feed validation and a 72-hour hardware soak remain outstanding. See [RC1-GATE.md](RC1-GATE.md) for the validation status and limitations.

The GitHub prerelease is published for community testing. The associated pull request remains a draft review candidate; no stable-release or production-readiness claim is made. Feedback may result in breaking changes before a stable release.

## Licensing and third-party material

The combined project is distributed under GPL-2.0-or-later; original contributions are also offered under MIT as described by the repository license files. Third-party components, marks, imagery, provider data and services retain their own terms. Read [THIRD-PARTY-NOTICES](../THIRD-PARTY-NOTICES.md), [third-party inventory](../app/static/THIRD-PARTY.txt) and [external-source conditions](../EXTERNAL-SOURCES.md). Trademark references identify operators only; they do not imply affiliation or endorsement.
