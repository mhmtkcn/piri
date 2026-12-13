# Public map data protection

## Threat model
Publicly rendered features are recoverable. A public Git repository is a direct bulk-download path, including historical commits and forks. Browser obfuscation, referrer checks, robots.txt and hiding URLs are not access control. Upstream data remains subject to provider terms; do not claim exclusive ownership.

## Implemented
Deployment stages a fixed allowlist of intended public assets, rejects symlinks and never recursively publishes arbitrary files from data/. The dedicated web root is synchronized from that stage. Review the allowlist when adding a dataset, and never place restricted data in an allowed public file. Crawler exclusions are advisory, not anti-scraping security.

## Recommended production policy
1. Keep code public if desired, move restricted raw and proprietary enrichment data to a private repository or controlled object storage. Use a read-only deploy credential; never ship it to browsers. Publish only licensed, minimum-necessary attributes and map tiles. Moving existing data does not retract copies or Git history.
2. Prefer same-origin, content-versioned vector tile delivery over whole-world GeoJSON. PMTiles by itself is NOT access control: a public archive can be downloaded. For stronger extraction resistance use a server-side tile endpoint, authorize bulk access, limit requested areas/zoom and apply quotas. Do not embed secret API tokens in JS.
3. If the existing edge provider supports it, apply rate limits only to data/tile endpoints; start in log/monitor mode, then tune per-IP and authenticated-user quotas using actual traffic. Use bot detection for automated clients, allow verified search crawlers to index public HTML, and never challenge normal tile requests indiscriminately. A CDN does not protect a bypassable origin: restrict the origin to trusted ingress before enforcing edge limits. Preserve the site's post-quantum TLS and CSP policy; do not switch providers or weaken the configuration without testing.
4. Disable server directory browsing, add X-Robots-Tag: noindex on data responses, and cache versioned public tiles. These are hygiene measures, not a guarantee against extraction.
5. Monitor unusual range requests, full-world crawling, high request concurrency and data egress. Rate-limit abusive clients; maintain logs with appropriate retention.

## Example edge rate-limit starting point
Path prefix /data/; count requests by client IP, start with a generous monitored threshold such as 120 requests per minute, exclude ordinary HTML and static app assets. Tune using measured tile concurrency and NAT/shared networks; do not treat this example as a production limit. Return 429 with Retry-After rather than a CAPTCHA for data requests. Public full snapshot URLs remain copyable even with a limit. Restrict bulk data by authentication, not by obscurity.

No edge service, repository visibility, production credentials or live Caddy settings are changed by this repository update.

## Catalog display-label policy
Selected organization and network names are withheld from the tracked catalog by stable organization ID. The catalog retains ASNs, organization IDs, facilities, exchanges, links and counts. Withheld labels are explicitly marked; this does not change upstream records or remove data from history or live provider responses.
