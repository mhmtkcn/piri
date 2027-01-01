# Atomic static deployment (roadmap #18, phase 1)

- Linux Caddy web root remains `/var/www/piri`. The publisher uses same-filesystem `renameat2(RENAME_EXCHANGE)` instead of a symlink migration, including on the existing directory. No Caddy configuration change is needed. The live path must be a real directory (or absent for first install). Unsupported platforms/filesystems fail without an in-place copy.
- Build, verify vector tiles, and stage an allowlisted release before activation. Default strict tile-build failures leave the old site untouched; `PIRI_TILES_STRICT=0` explicitly permits fallback. `PIRI_ENABLE_TILES=0` intentionally disables tile delivery for new sessions.
- Publication takes a host-local lock; builds sharing a checkout take a separate lock. The previous complete directory is retained until HTTP checks confirm the new build identity, index response and (if enabled) expected PMTiles revision/ranges. Failed checks atomically restore the old root. If rollback itself fails, the previous directory is retained and its location logged.
- The publisher runs as root on a stage an unprivileged user wrote. It first copies the stage into a private directory, then checks and publishes only that copy, so later changes to the stage have no effect. Symlinks, hard links, special files and files with setuid, setgid or sticky bits stop the publication. Published files are always mode 0644 and directories 0755.
- Previous immutable tile archives, catalogs and detail shards remain available for at least 48 hours from supersession and at least the two most recent prior revisions. Only known public tile paths are carried forward. Other obsolete assets are not copied. This is not a permanent historical archive.
- Deployment requires Linux with libc renameat2 support, compatible filesystem, flock and existing sudo permission. Test on a nonproduction Caddy instance before first production rollout. SIGKILL/power loss cannot guarantee automatic rollback; activation is still an atomic exchange. Hidden release directories are outside the served root; inspect them after an interrupted deployment.
- Run `python3 -m unittest discover -s tests -v` and `bash -n scripts/deploy.sh`. Verify two real deployments and a forced HTTP probe failure on staging before production. No live configuration or deployment is changed by this PR.

## Production (piri.akcin.net), since 2026-12-13

Since 2027-01-01 the server looks at `main` every 5 minutes and deploys a new commit once its `build`, `accounts`, `tiles` and `menu` checks have passed on GitHub. Automatic data commits get no checks, so they deploy only when they change nothing but data files on top of a commit that is live already or has passed. A root-owned script builds and stages in a sandbox, as a separate user without sudo rights that can't reach services on the server itself, then runs `publish_release.py` as root from reviewed copies in `/usr/local/lib/piri` (with `check_tiles_live.py` and `public_assets.py`; `SOURCE` records the commit). Repository code never runs as root, so changes to these three scripts reach production only when they are copied there again after review. A failed tile build stops the deploy and leaves the live site unchanged. Before switching, the publisher was trialled on a copy of the live root on the same filesystem: one verified swap and one forced verification failure, which restored the previous directory.

### Web server settings (since v1.0.4)

The production Caddy site block for piri.akcin.net also:

- serves `/404.html` for any missing path (`handle_errors 404 { rewrite * /404.html; file_server }`), keeping the 404 status;
- sends `/site.webmanifest` as `application/manifest+json`.

`404.html` and `site.webmanifest` are optional public assets, so a deploy without them still succeeds; the 404 rule then falls back to an empty 404.
