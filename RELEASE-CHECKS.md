# IKAR1090 0.10.0-beta.1 • GO / NO-GO

**GO** dla ograniczonych testów źródeł w zaufanej sieci. **NO-GO** dla publicznego serwera, dalszej dystrybucji cudzych baz i fotografii oraz publikacji obrazów bez odpowiadających im źródeł. Wydanie oficjalne czeka na decyzję właściciela. Nie utworzono tagu, wydania ani obrazu w rejestrze.

## Evidence / Wyniki

- [Installer CI, dc31196](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/50833385374) passed on Ubuntu AMD64 and ARM64. 53 Python and 5 Node tests, restrictive file permissions, update, backup and rollback. Local Chrome 1366 × 768 passed kiosk, wake, authenticated write and default external service checks on synthetic data.
- The first audit failed before scanning because the scanner could not read the archive. Commit 93dd029 changed only CI to grant read access to that temporary archive. No elevated scanner privileges or Docker socket.
- [Image audit, 93dd029](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/50887024376) built native Linux images, checked architecture, UID 10001, imports and read-only startup checks. Trivy 0.77.0 scanned Alpine 3.25.1 and Python packages. No severity filter. Build artifacts contain reports only and expire after seven days.

| Target | Image ID | Bytes | Findings | SBOM components |
| --- | --- | ---: | ---: | ---: |
| [arm64](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/50887024376/artifacts/17475073551) | 44e5c404e5a935d340289fb1a029836cdeb396d3301e1b1dac64e8fd6182178f | 66422599 | 0 | 40 |
| [amd64](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/50887024376/artifacts/17475925457) | 2d986b08881263f4c4a88afcbe9a2e07a88acc5e10b1bee6e17d9048eaad3b6a | 61318015 | 0 | 40 |

Zero findings applies to the scanned archives and scanner database, not future builds. Rebuilds can change Alpine packages. Rescan any release binaries. No physical ARM board or speaker was tested.

## Conditions / Warunki

1. Combined application GPL-2.0-or-later, original project contributions also available under MIT. Include LICENSE, LICENSE-MIT, third-party notices, preferred source and build scripts. Preserve attribution and mark changes. Supply corresponding sources when distributing binaries, including applicable system package obligations.
2. Follow [provider policy](EXTERNAL-SOURCES.md). No implied permission for API content. External photos, weather and adsbdb enrichment default off. External favicons removed. Keep disabled where authority is uncertain. Existing stored data are not cleared.
3. Default loopback only. Public reads include history. Restrict access to trusted users, protect the key and use SSH forwarding or authenticated TLS. Keep .env, private MP3, SQLite and backups outside version control.
4. No automatic deployment. Existing installations retain their current settings until explicitly upgraded.
