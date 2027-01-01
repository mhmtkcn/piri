# Independent data-only delivery

The application is built only when the application changes. Data source collection stays separate from publication. The host can now pull data from one pinned Git commit without changing its application checkout or running any incoming code.

| Data group | Suggested host sync | Work on change |
|---|---|---|
| Earth events, earthquakes, satellite estimates and metadata | Every 2 hours | Validate and replace only changed observation files |
| Network intelligence | Every 12 hours | Validate catalog and regenerate compact network search index |
| Core infrastructure (PeeringDB, cable routes, fibre, ownership and approved facility evidence) | Every 24 hours | Normalize, validate, regenerate catalog/details, reuse unchanged rendered tile layers |

These are deliberately conservative delivery polling intervals, NOT new upstream collection frequencies. Grouped metadata is checked alongside its associated snapshot without forcing a new provider request or rewriting unchanged files. The example cron phases are illustrative, not a guarantee of alignment with GitHub Actions. The satellite provider's existing two-hour cooldown is unchanged. Since v1.0.8 satellite snapshots carry orbital elements and the browser estimates current positions, so they expire after 72 hours (three hours for older files without elements); an expired or partial feed is not presented as a successful active catalog. Static imagery and terrain are unchanged and are provisioned separately by the existing deployment.

## Host rollout

After reviewing and merging the PR, update the trusted application checkout using the normal deployment procedure. The updater must match the live JS build for network/core data (world observations can update independently). The existing pinned tippecanoe binary is reused; no software installation occurs during the updater.

Run the three groups manually as the existing deploy user:
    bash scripts/sync_data.sh world
    bash scripts/sync_data.sh network
    bash scripts/sync_data.sh core

The shell fetches Git data without pulling or checking out new application code. It requires the same approved deployment sudo permission; cron uses noninteractive sudo and fails rather than prompting. Do not grant broad passwordless Python access to an untrusted or writable-by-others checkout. A root-owned trusted installation or an already-authorized deploy account is required. Configure the existing deploy user's crontab, replacing the path with the real checkout:
    5 */2 * * * cd /path/to/piri && bash scripts/sync_data.sh world >> /path/to/piri-world-sync.log 2>&1
    20 0,12 * * * cd /path/to/piri && bash scripts/sync_data.sh network >> /path/to/piri-network-sync.log 2>&1
    40 3 * * * cd /path/to/piri && bash scripts/sync_data.sh core >> /path/to/piri-core-sync.log 2>&1

Use log rotation. Keep the existing full application deployment until verified, then run full deployment on application changes rather than a fixed data cadence. Do not activate the independent artifact workflow until the host consumes its artifacts; to consume one, use sync_data.py prepare core <empty-output> --source <verified-bundle> --tippecanoe <installed-builder> followed by the publish command. Local authorized facility evidence remains available when Git does not supply it; an explicit bundle governs its own optional inputs.

## Safety

- Data groups are allowlisted. The publisher copies the prepared directory into a private one first, then checks hashes and publishes from that copy, so later changes to the prepared files have no effect. Links and special files are refused. No private data or arbitrary files are copied from Git.
- Unchanged inputs skip preparation and publication. A core change uses the existing tile layer cache. The deployed application build identity is never changed by data-only publication.
- The current live directory is hardlinked into a staging directory, changed files are atomically replaced (never edited through hardlinks), and the existing Linux atomic directory exchange and shared deployment lock are used. HTTP checks run after activation and failure restores the prior directory. Previous tile revisions retain their normal grace period. Requires a compatible local filesystem.
- A full software deploy retains newer/broader world snapshots and refuses to downgrade core/network freshness. Intentional data removal, license revocation or rollback to an earlier source requires a separately reviewed operator procedure.
- Monitor actual public snapshot timestamps and category counts; do not claim live satellite coverage until a non-Starlink active catalog was collected AND served. GitHub scheduling and host polling are separate, and the code changes alone do not install cron on the host.

## Production (piri.akcin.net), since 2026-12-13

`sync_data.sh` is not used there, because it runs repository code as root through `sudo`. Instead, the root-owned `/usr/local/sbin/piri-sync-data world|network|core` runs `sync_data.py prepare` as the unprivileged deploy user (reading data at one pinned commit of `origin/main`) and then `sync_data.py publish` as root from reviewed copies in `/usr/local/lib/piri` (`SOURCE` lists the modules and the commit they came from). Changes to `sync_data.py`, `publish_release.py`, `observation_delivery.py` or the modules they import reach production only when copied there again after review.

systemd runs `piri-sync@world.service` every 2 hours at :35, `piri-sync@network.service` at 00:20 and 12:20, and `piri-sync@core.service` at 03:40 UTC (logs in the journal). Since 2026-12-16 `piri-refresh-hazards.timer` also runs at :12 and :42 of every hour, because GitHub runs the `world.yml` schedule far less often than asked. The root-owned `/usr/local/sbin/piri-refresh-hazards` has the unprivileged deploy user run `world_data.py --hazards --output <temporary folder>` and `sync_data.py prepare world --source`, then publishes with the same reviewed root copy as the other groups. If one feed fails, the other is still published and the run is marked failed. The older GitHub snapshots never replace these newer ones. Satellites still come from GitHub.

The full deploy runs separately, within minutes of a new commit passing its checks (see [atomic deployment](atomic-deployment.md)), and refuses to replace newer data with older data. Since 2027-01-01 the data jobs run repository code in the same sandbox as the full deploy. Before enabling, a trial on a copy of the live root published a newer earthquake snapshot and, with a forced verification failure, restored the older one.
