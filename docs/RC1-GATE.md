# RC1 validation status (community prerelease)

**Release:** [IKAR1090 0.10.0 Community Beta RC1](https://github.com/qbakas-cmd/adsb-home-radar/releases/tag/v0.10.0-community-beta-rc1)  
**Tag:** `v0.10.0-community-beta-rc1`  
**Candidate branch:** `release/community-beta-rc1`  
**Final reviewed commit:** `e131301d522ea963632ec8b26367ae6532fffeda`  
**Base commit:** `f751ca53e20ef240a62bd61871c76f5a10182eb0`

The community prerelease has been published for controlled testing. This does not mean that all release gates are complete or that the project is production-ready. The pull request remains a draft and has not been merged.

## Validation completed

### Local checks

- 57 Python tests passed on synthetic fixtures.
- 5 Node tests passed on synthetic fixtures.
- Coverage included the 0.9.4 schema migration, stats/identity preservation, existing source contracts, authorization and Audio Manager behavior.
- An FFmpeg-generated 8,585-byte tone passed framing validation.
- A Python simulation reported a maximum snapshot pair of approximately 64 ms and ranking of approximately 23 ms. These are environment-specific simulation results, not production benchmarks.

### GitHub Actions

| Workflow | Result | Commit |
|---|---|---|
| Strict Docker permissions | Success | `e131301d` |
| RC1 browser tests | Success | `e131301d` |
| RC1 historical secret audit | Success | `e131301d` |
| Community installer | Success | `bc2c79bf` |
| Candidate image audit | Success | `07ef43ce` |

The installer and image-audit workflows passed on earlier commits in the RC branch, not on the final reviewed commit. Do not interpret this table as evidence that every workflow was rerun against the final SHA.

Workflow runs:
- [Strict Docker permissions](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/51830607288)
- [RC1 browser tests](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/51830601843)
- [RC1 historical secret audit](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/51830601837)
- [Community installer](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/51830582618)
- [Candidate image audit](https://github.com/qbakas-cmd/adsb-home-radar/actions/runs/51830586949)

The historical secret audit found no confirmed credentials or private station coordinates in the scanned content. It is not proof that no private data exists: the scan has defined scope and does not replace manual review of images, metadata, logs or unscanned Git references.

## Outstanding validation

The following work has not been completed and must not be represented as passed:

- Real receiver/feed validation under normal operating conditions.
- A 72-hour soak test on representative hardware, including LXC and Raspberry Pi-class systems.
- Measured CPU, RAM and disk behavior during that soak.
- Extended checks across varying aircraft counts and database sizes.
- Full restart, offline recovery, backup restoration and rollback testing on representative hardware.
- Final review of browser legibility and behavior on the target hardware/resolutions.

These are community-test objectives and remaining release-readiness work. Collect reproducible measurements; do not estimate or fabricate results.

## Asset and licensing review

- The maintainer confirmed publication rights for the Beskidy backgrounds and IKAR1090 banner on 2026-12-24.
- The bundled LOT, Ryanair and easyJet SVGs were checked against their exact Wikimedia Commons records on 2026-12-25. The notices record their provenance and public-domain copyright status as identified by Commons.
- Public-domain copyright status does not automatically clear trademark restrictions. The logos are used only for referential airline identification; no affiliation, sponsorship or endorsement is claimed.
- The Ryanair intrinsic dimensions in both notices are recorded as 430 × 74.

See [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md) and [the bundled third-party inventory](../app/static/THIRD-PARTY.txt).

## Security and privacy reminders

- Keep the service bound to localhost and use a trusted LAN, VPN or SSH tunnel.
- Do not expose the service directly to the public internet.
- Never publish `.env`, setup tokens, private receiver coordinates, databases, full configuration exports or unsanitized logs.
- Review screenshots and image metadata before sharing them.
- Follow [SECURITY.md](../SECURITY.md), [PRIVACY.md](../PRIVACY.md) and [EXTERNAL-SOURCES.md](../EXTERNAL-SOURCES.md).

## Decision

**GO:** publish and maintain this version as a clearly labelled community prerelease for controlled testing.  
**NOT APPROVED:** stable release, production-readiness claim or merge of the draft pull request.

The prerelease is already published. Remaining real-feed and hardware validation must be completed and reviewed before considering a stable release. IKAR1090 is a hobbyist ADS-B visualization and analysis project, not an air-traffic-control, navigation or safety-critical system.
