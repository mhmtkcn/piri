# v0.11 P1 — independent releases and data scalability

## Independent release lifecycle
The new workflow builds and verifies a bounded-retention core infrastructure bundle without committing snapshot updates to main. It includes only the explicitly authorized public source inputs, canonical outputs, coverage, changes and a manifest. The network catalog and dynamic world overlays retain their own existing schedules and are not part of the core migration. No credentials or raw API caches are included.

Initially run the independent workflow manually with source=none to compare the baseline. Download its artifact (piri-infrastructure-data) using the authorized GitHub CLI. Verify it locally:
    python3 scripts/data_release.py verify /path/to/bundle
Install into a disposable source checkout, not a live directory:
    git worktree add --detach /path/to/piri-release main
    python3 scripts/data_release.py install /path/to/bundle --root /path/to/piri-release
    cd /path/to/piri-release
    bash scripts/deploy.sh

The existing atomic publisher still checks and rolls back the web root. Only after successful staging and host migration, set repository variable PIRI_INDEPENDENT_DATA_RELEASES=1 to enable scheduled independent core collection and disable the legacy weekly commit job. The operator must arrange downloading and deploying the selected artifacts on the production host; the current git-pull deploy cannot consume them automatically. Do not enable the variable before the host consumes these artifacts. Existing tracked datasets remain bootstrap/fallback; no Git history rewrite. Other independent source workflows still commit data to main.

The independent job restores the artifact of its own last successful run on main before collection; artifacts from pull request runs are ignored. When none is available it bootstraps from tracked snapshots, so retain/export artifacts beyond 90 days if uninterrupted history is required. Source=none makes a no-download release; selected refreshes retain unselected source timestamps and stale flags. Periodic full refresh is still required to detect deletions; no unsupported provider delta API is assumed. A failed source retains last-good data.

## Integrity and history
The manifest uses SHA-256 and size for each explicitly listed artifact, plus a content-derived revision. Verify all hashes before installation. This detects corruption, not authenticity; trust the repository and workflow. A deployment also emits /data/dataset-manifest.json for its canonical and tile outputs, and /data/coverage.json. Reported source differences use stable IDs and keep up to 52 transitions; first seen/no longer observed does not mean opened/closed. Ownership changes are observation differences, not confirmed transactions. Retrieval-only differences do not become change events. Country coverage counts only explicit ISO-like country codes and reports unknowns; no invented country attribution or claim of national completeness.

## Processing and caching
Unchanged source snapshots are not rewritten. Tile builds reuse unchanged rendered layers using a cache key including actual geometry/render attributes, flags and builder version. The cache is bounded per layer and not public. Canonical detail metadata still receives a new release revision when changed. A Caddy example is provided in docs/caddy-cache.example; merge it into the current Caddy configuration only after testing. Keep PMTiles range responses identity encoded, manifests revalidated, dynamic observations short-lived, and content-versioned archives immutable. Old tile revisions still have the existing 48-hour/two-revision grace, not a guarantee of indefinite origin availability. No CDN or server config change is made. Measure actual cache headers and browser timing before choosing a CDN.

## Scope
No UI changes, new runtime dependencies or provider integrations. This is a staged migration, not an automatic production cutover.

After staging the Caddy changes, run `python3 scripts/check_cache_policy.py --url https://your-staging-host/` or manually dispatch the delivery workflow with check_cache_policy enabled. The checker verifies real cache headers and identity PMTiles ranges rather than assuming that the configuration was installed.
