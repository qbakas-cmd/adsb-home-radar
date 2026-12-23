# RC1 GO / NO-GO (review candidate)

Base: f751ca53e20ef240a62bd61871c76f5a10182eb0. Backup branch retains this commit; RC work stays on release/community-beta-rc1. No production changes, publication or merge.

Local review: 57 Python tests, 5 Node tests passed on synthetic fixtures. Includes 0.9.4 schema migration, stats/identity preservation, existing source contracts, authorization and four Audio Manager tests (replacement, removal, persistence, invalid upload, atomic storage, backup, symlink rejection). FFmpeg-generated 8,585 byte tone passed framing validation. Python simulation reported max snapshot pair around 64 ms and ranking 23 ms; environment-specific and not a production benchmark.

Pending: native AMD64/ARM64 installer/update/rollback (including 0.9.9) and image/SBOM scan, historical Git secret audit, 1366×768 browser run and synthetic screenshots. Dedicated workflows execute on RC branch; consult actual results. Local workspace has no Docker or working Chromium executable; direct git clone was blocked by certificate verification; source obtained through GitHub API. Previous audit of 91 reachable commits found no confirmed credentials or private station coordinates in inspected files, but did not scan all PR refs or image metadata. The new CI secret audit covers available refs and scans text blobs using Trivy; it does not prove absence of private data. Check EXIF and visual content separately.

P0: rights confirmation for Beskidy illustrations, banner and exact airline marks (or neutral substitutes); review secret audit findings, final native tests, browser tests, migration and restore, privacy conditions. Owner must approve public release and default-branch plan. P1: real feed and 72 h LXC/Pi soak, CPU/RAM/disk, 1366×768 legibility, 10–200 aircraft, 50/250/500 MB DB, restart and offline; no fabricated measurements. Q-HUB endpoints retained but actual Q-HUB integration must pass on isolated station. P2: later feedback only; no Lite.

Verdict: NO-GO for official publication pending CI, asset rights and owner review. GO for review of this isolated source candidate; not a claim of deployment readiness.

First CI iteration found a JavaScript duplicate identifier and a request-semaphore release race. Both corrected before the second run; add syntax checks for every static JS module. Earlier history scan and both image audits succeeded, but final commit must pass again. Local JPG inspection: both Beskidy files decode, no EXIF tags; banner and rights remain pending.
