# piri

An open map of the internet's physical layer: data centers, subsea cables, terrestrial fibre, cable landing stations and internet exchange points (IXPs), all on one map.

**Live:** https://piri.akcin.net

> **Before production use.** Use this software at your own risk. We
> recommend testing each release in a staging environment that mirrors
> production. In particular, verify the data you rely on against the original
> sources and review their terms of use. The [MIT License](LICENSE) covers the
> software.

## What's on the map

| Layer | Source | Notes |
|---|---|---|
| Subsea cables | [TeleGeography Submarine Cable Map](https://www.submarinecablemap.com/) | Routes, length, ready-for-service year, owners and suppliers; filter by status, owner or supplier |
| Terrestrial fibre (Africa) | [AfTerFibre](https://afterfibre.opentelecomdata.org/) | Live routes solid, planned or under construction dashed; operator, owner, go-live year, cores |
| Landing stations | TeleGeography | Click one to highlight every cable that lands there |
| Data centers | [PeeringDB](https://www.peeringdb.com/) facilities | Sized by number of networks present |
| Internet exchanges | PeeringDB IXPs | Placed at their most central facility, sized by member networks; click one to draw lines to its facilities |
| Population density (optional, off by default) | [GHSL GHS-POP R2023A](https://human-settlement.emergency.copernicus.eu/ghs_pop2023.php), European Commission JRC | People per km² for 2025 as a heat map under the infrastructure, with city names on top; in Map views |
| Cable faults | Submarine Cable Status | Open faults and repairs on subsea cables: position, dates, expected repair and source |
| Earth & space (optional, off by default) | USGS, NASA EONET, CelesTrak, GCAT | Earthquakes, storms, wildfires, floods, volcanoes; satellites by constellation, operator and hardware |

Views: flat (the default), globe, tilted perspective, NASA Blue Marble imagery and Mapterhorn terrain, each with a day or night base map. Search covers every cable, internet exchange, data center (by name, operator, city or country), landing station, country, AS number and network or company, with results grouped by type.

Keyboard: `/` search, `z` zoom to the selection or highlight, `c` copy a link, `t` switch Day and Night, `Esc` close, `?` list these. "Reset map" in the footer clears selections, highlights and extra layers.

What changed in each release is in [CHANGELOG.md](CHANGELOG.md).

## How it works

A static site: `index.html`, `css/`, `js/app.js`, `js/world.js` and pre-built data in `data/`. The map uses [MapLibre GL JS](https://maplibre.org/) 5.24 (vendored in `vendor/`) with [OpenFreeMap](https://openfreemap.org/) base map tiles. The map needs no backend. Optional sign-in is a small separate service in `accounts/`; see [docs/accounts.md](docs/accounts.md).

`scripts/fetch_data.py` (Python standard library only) downloads the infrastructure sources, checks them and writes `data/cables.geojson`, `data/landing-points.geojson`, `data/fibre.geojson` (AfTerFibre, with contributor names and emails dropped), `data/facilities.geojson`, `data/ixps.geojson` and `data/meta.json`. A source that fails, comes back empty or loses more than 30% of its records keeps its previous file, and the footer says so.

Cable faults come from `scripts/cable_incidents.py`, which runs with the Earth-event job. It checks every record, keeps the last good file when the source is down, and never marks an unconfirmed report as confirmed. Everything after that is in `js/incidents.js`. Red is reserved for faults: a cable whose TeleGeography colour is red is drawn in violet (`cableColor()` in `js/app.js`). Active filters are kept in the address (`?landing=TR`, `?owner=…`, `?dc-country=DE`; see `FILTER_KEYS` in `js/app.js`). A record with no update for 30 days is flagged as possibly out of date.

GitHub Actions attempts infrastructure collection weekly and Earth-event collection every 30 minutes, though GitHub often runs that schedule only once or twice a day. On piri.akcin.net the server itself therefore fetches earthquakes, natural events and cable faults every 30 minutes. Satellite requests are at least two hours apart. Production data-only delivery checks world observations every 2 hours, network intelligence every 12 hours and core infrastructure every 24 hours. Collection and publication are independent; successful source timestamps and freshness are not guaranteed by a timer. New application code deploys within minutes of its GitHub checks passing ([details](docs/atomic-deployment.md)). See [independent data delivery](docs/independent-data-delivery.md) for the current host procedure. Run `python3 scripts/check_health.py` for core health and optional world warnings, or add `--require-world` to require fresh, broad world coverage.

## Data credits

piri exists because these projects make data available under their individual terms. Each source keeps its own licence: piri's MIT licence covers only the code. The same list, written for visitors, is at [piri.akcin.net/web/credits.html](https://piri.akcin.net/web/credits.html), and the map's footer and attribution button credit the sources shown.

| Data | Source | Licence or terms |
|---|---|---|
| Data centers, internet exchanges | [PeeringDB](https://www.peeringdb.com/) | [PeeringDB AUP](https://www.peeringdb.com/aup) |
| Networks (ASNs), organizations, IXP members, country profiles | [PeeringDB](https://www.peeringdb.com/) public records, no contacts or IPs (`data/network-catalog.json`) | [PeeringDB AUP](https://www.peeringdb.com/aup) |
| Subsea cables, landing stations | © [TeleGeography](https://www.submarinecablemap.com/) | [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/), non-commercial |
| African terrestrial fibre | © [AfTerFibre](https://afterfibre.opentelecomdata.org/) contributors | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Base map and 3D buildings | [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://openmaptiles.org/), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | ODbL 1.0 |
| Earth imagery | NASA Blue Marble, [NASA Earth Observatory](https://earthobservatory.nasa.gov/) / [NASA GIBS](https://www.earthdata.nasa.gov/gibs) | NASA, no copyright |
| Terrain | [Mapterhorn and its data contributors](https://mapterhorn.com/attribution/) | Per Mapterhorn attribution |
| Cable faults and repairs | [Submarine Cable Status](https://submarinecablestatus.com) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Earthquakes | [USGS](https://earthquake.usgs.gov/) | US public domain |
| Natural events | [NASA EONET](https://eonet.gsfc.nasa.gov/) | NASA, no copyright |
| Cable ownership evidence | Public disclosures by Google Cloud, Meta Engineering, Telxius, Seaborn Networks and Global Cloud Xchange (`data/cable-owners-curated.json`) | Reported observations, each with its reference |
| Cable ownership (open catalogue) | [Wikidata](https://www.wikidata.org/) contributors (`data/cable-owners-wikidata.json`), used where no operator disclosure exists | CC0 |
| Satellite positions (optional layer) | [CelesTrak](https://celestrak.org/) active catalogue, at most one request every two hours | Per CelesTrak terms |
| Satellite operator, hardware, launch year | J. McDowell, [GCAT](https://planet4589.org/space/gcat/) (`data/satellite-metadata.json`) | CC BY 4.0, modified |
| Extra cable details (when enabled) | [Tristan Hotham, The Internet's Seabed](https://github.com/Tristan-Hotham/submarine-cables) | CC BY-NC-SA 4.0 |

TeleGeography-derived datasets are subject to the non-commercial and share-alike conditions of their licence; keep publication non-commercial unless separate rights are obtained. Public accessibility is not blanket permission to redistribute or combine datasets. The code's MIT licence does not change any data licence. Adding a source means adding it here, to `web/credits.html` and to the map's attribution in the same change.

## Post-quantum ready

The intended TLS configuration supports hybrid post-quantum key exchange X25519MLKEM768 (TLS 1.3). Actual negotiation depends on the client and current server configuration and must be checked:

- `piri.akcin.net` itself (Caddy 2.10+, which offers X25519MLKEM768 by default)
- `tiles.openfreemap.org` for the base map, the only third-party host the page loads

MapLibre, Earth imagery, terrain and every dataset are served from piri.akcin.net rather than fetched from providers, and the documented production Content-Security-Policy restricts resource origins. Verify the deployed policy and negotiated TLS rather than assuming a universal guarantee. Check it with [PQ Ready](https://pq.akcin.net/?d=piri.akcin.net).

Upstream dataset collection happens outside the visitor's browser. Browser downloads use published snapshots. Upstream API TLS is separate from visitor TLS.

## Run locally

```bash
python3 scripts/fetch_data.py   # optional: refresh data (a few minutes)
python3 scripts/build.py        # writes build.json for the footer
python3 -m http.server 8000     # then open http://localhost:8000
```

Set `PEERINGDB_API_KEY` to avoid PeeringDB's anonymous rate limits. Run the tests with `python3 -m unittest discover -s tests`.

## Deploy

`scripts/deploy.sh` builds `build.json`, installs the Earth imagery and terrain tile caches (`PIRI_INSTALL_EARTH=0` skips them) and copies the site to `/var/www/piri`, which Caddy serves as `piri.akcin.net`.

After publishing, it runs `scripts/check_tiles_live.py` against the live site and exits with an error if vector tiles are not being served or do not match the data just deployed (visitors still get the GeoJSON fallback). `PIRI_TILES_STRICT=0` turns the failure into a warning; `PIRI_PUBLIC_URL` checks another address. You can also run the check by hand: `python3 scripts/check_tiles_live.py`.

The population layer is built on the server by `scripts/population.py` from the GHSL 2025 grid (a download of several hundred MB, cached in `data/population-cache/`). It needs `pip install -r requirements-population.txt`; without those packages the deploy skips the layer with a warning and the toggle stays hidden. `PIRI_ENABLE_POPULATION=0` turns the step off.

## Licence

Code: MIT. MapLibre GL JS: BSD-3-Clause (`vendor/maplibre-gl/LICENSE.txt`). Optional vector-tile mode: PMTiles 4.5.0, BSD-3-Clause (`vendor/pmtiles/LICENSE`, copy in `licenses/`), with archives built by tippecanoe 2.79.0, BSD-2-Clause. Data stays under its sources' terms; see [Data credits](#data-credits).

## V0.4 — current map and advanced atlas

The root map preserves the existing data refresh and deployment flow. It adds day/night appearance, version/build metadata, feedback, cable owner/supplier/status filters and optional reconciled data center observations. The advanced atlas source is available at `web/index.html` for local evaluation only. Its external tile and imagery dependencies must be reconciled with the production CSP before deployment.

Cable metadata enrichment is deliberately opt-in: set the repository Actions variable `PIRI_APPROVED_CABLE_METADATA=1` only after confirming rights for intended publication. Existing cable records without status remain unknown. Construction and retirement require dated evidence; use `scripts/subsea.py` for more detailed imports. No new bulk source data is included in this change.

The root map optionally reads `data/facility-evidence.json`: generate and inspect `web/data/facilities.json` with `scripts/facilities.py`, then install only an authorized publication snapshot. Coordinate and source disagreements are candidate matches, not certified identities. Counts are observations, not unique sites. Do not publish mixed ODbL and restricted datasets unless licenses are compatible.

# PİRİ — Global Internet Atlas

An extensible, independent infrastructure atlas inspired by Ottoman cartographer Piri Reis. V1 uses MapLibre GL JS, a CARTO basemap, and a local snapshot of authorized infrastructure data. No source dataset is included.

## Run locally

Requires Python 3.10+ and a browser with WebGL. The basemap and MapLibre assets require internet access. Obtain PeeringDB approval for intended bulk storage/display; an organizational read-only API key is recommended. Sponsorship alone does not establish permission. Obtain licensed cable route and landing point GeoJSON from TeleGeography (or an authorized source). Do not publish the resulting snapshot to an unauthenticated server unless the licenses explicitly allow it.

```sh
export PEERINGDB_API_KEY='YOUR_READ_ONLY_KEY' # keep outside Git
python3 scripts/sync.py --approved-pdb --approved-cables \
  --cables /path/to/cables.geojson --landings /path/to/landings.geojson
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
```

Open http://127.0.0.1:8080. To use PeeringDB alone, omit the three cable arguments. API imports use documented depth-zero listing endpoints; API errors abort the entire replacement, retaining the previous snapshot. Full active listings are requested; validate counts against PeeringDB before treating the import as complete. No contact records, emails, phone numbers, or IX member IP addresses are imported. The selected public infrastructure fields are normalized; this is not a verbatim database mirror.

## V1

- Clustered data centers, IX points derived from linked facilities, cable routes and landing points; independent toggles.
- Search network names, ASNs, organizations, facilities, exchanges, carriers, campuses, cables and landing points. Network presence is based on declared facilities, not inferred physical paths.
- Facility / network / IX relationships and details; unmapped entries remain searchable.
- All active records from 12 relevant endpoints, with selected infrastructure fields: org, fac, ix, net, ixfac, netfac, ixlan, netixlan, ixpfx, carrier, carrierfac, campus.
- Snapshot schema separates tables and GeoJSON layers. Add future sources as independent adapters and layers. Next: vector tiles, country analytics, RPKI, terrestrial fiber, cloud regions, route observations, incremental sync, authentication, automated data validation.

## Deployment and permissions

Code can be hosted independently. **Do not deploy `web/data/` publicly without express authorization.** A production private deployment must serve all files behind authentication (including snapshot URLs); the development server binds to localhost. Keep source credentials outside the web root and repository. Third-party basemap assets are external and subject to their own terms; retain attribution.

PeeringDB: https://www.peeringdb.com/apidocs/ · https://tools.peeringdb.com/aup · https://docs.peeringdb.com/howto/api_keys/

TeleGeography: https://www.submarinecablemap.com/ · https://www2.telegeography.com/license-geocoded-map-data

The source map and underlying data have distinct permissions. Cable paths are schematic; facility and exchange records are self-reported. Do not interpret network membership as a physical cable path or inter-network BGP session.

## V2 — Extended atlas

15 independent map controls (including selected network presence and the original facility, IX, cable and landing layers). The extended snapshot can be loaded independently of the main snapshot; all optional overlays are initially off to limit clutter. Each source has its own timestamp, interpretation and feature details. Failed imports retain the previous successful layer; failed runs exit nonzero. The snapshot is updated atomically. The application is an inventory and observation explorer, not a real-time network digital twin.

| Layer | Adapter | Coverage / interpretation |
|---|---|---|
| BGP | RIPEstat ASN neighbours | One selected ASN, observed AS adjacency, mapped to declared facility presence; no fabricated paths |
| RPKI | RIPEstat origin validation | One selected ASN/prefix; not global ROA coverage |
| Atlas probes | RIPE Atlas REST | Paginated public probes; locations approximate |
| Latency | RIPE Atlas latest results | One selected public ping measurement and valid RTTs |
| DNS roots | Authorized GeoJSON | Root-server instance locations, not all authoritative DNS servers |
| Cloud | Authorized GeoJSON | Cloud regions (metro-level), not exact buildings |
| Outages | IODA events | Previous 24 hours, country events only, up to 1,000 records; mapping requires supplied country representative points |
| Traffic | Cloudflare Radar HTTP timeseries | Selected country codes, independently normalized 7-day trends, not total traffic or directly comparable volumes |
| Fiber | Authorized GeoJSON | Reported terrestrial paths; no inferred routes |
| Satellites | CelesTrak GP/OMM | Active catalogue. The collector stores each satellite's mean elements plus an SGP4 position; the browser estimates the sub-satellite point for the current minute (Kepler orbit with J2 drift, `js/satellite-filters.js`). Snapshots older than 72 hours are hidden; older files without elements, after 3 hours. Not service availability |

### Import examples

```sh
python3 -m pip install -r requirements.txt
# Confirm terms for each source, including private/public display rights.
python3 scripts/extend.py --authorized-use --probes
python3 scripts/extend.py --authorized-use --measurement YOUR_PUBLIC_PING_MEASUREMENT_ID
python3 scripts/extend.py --authorized-use --bgp 7195
python3 scripts/extend.py --authorized-use --rpki YOUR_ASN YOUR_PREFIX
python3 scripts/extend.py --authorized-use --roots /approved/roots.geojson --cloud /approved/cloud.geojson --fiber /approved/fiber.geojson
python3 scripts/extend.py --authorized-use --country-points /approved/country-points.geojson --outages
# Set CLOUDFLARE_API_TOKEN in your shell or secrets manager, never in the client.
python3 scripts/extend.py --authorized-use --country-points /approved/country-points.geojson --traffic US BR CO MX CL TR
python3 scripts/extend.py --authorized-use --satellites starlink oneweb
```

ASN and RPKI views require the base PeeringDB snapshot. They store one selected query each; a subsequent query replaces that layer. Root, cloud and fiber imports require actual licensed/geocoded GeoJSON files with `name`, `source`, and `observed_at` properties on each feature; use Point for roots/cloud and LineString or MultiLineString for fiber. Country points must be a FeatureCollection of Point features with ISO alpha-2 `iso2` and `name`. Never substitute city coordinates for a physical facility or represent estimated fiber paths as fact. Satellite data must be refreshed in accordance with CelesTrak's usage policy (do not poll more often than its update interval). All data and credentials stay out of Git. Add an authenticated service before exposing restricted data.

### Sources and verification

- https://stat.ripe.net/docs/data-api/api-endpoints/asn-neighbours and https://stat.ripe.net/docs/data-api/api-endpoints/rpki-validation
- https://atlas.ripe.net/docs/apis/rest-api-manual/introduction/ and https://atlas.ripe.net/docs/apis/rest-api-manual/measurements/results-and-latest/
- https://root-servers.org/ ; https://aws.amazon.com/about-aws/global-infrastructure/regions_az/ ; https://learn.microsoft.com/en-us/azure/reliability/regions-list ; https://cloud.google.com/about/locations
- https://api.ioda.inetintel.cc.gatech.edu/v2/docs ; https://developers.cloudflare.com/api/radar/http/methods/timeseries/
- https://celestrak.org/NORAD/documentation/gp-data-formats.php ; https://www.openstreetmap.org/copyright (if using OSM data)

```sh
python3 -m unittest discover -s tests -v
python3 -m py_compile scripts/*.py
node --check web/app.js
```

Tests use mocked external responses and do not establish live API compatibility. A production launch needs full ingestion, license confirmation, real-browser testing, data volume/performance benchmarking and deployment configuration. Use vector tiles and an indexed API for larger data collections.

## V3 — The Heart of the Internet

The original 15 layers remain available. A 16th layer, public hyperscale campus localities, is bundled independently of the optional snapshots. The 29 seed points cover Google, Meta, Microsoft and AWS; they represent approximate, rounded city/county centers, **not** individual buildings, exact site coordinates, capacity, or campus boundaries. Each entry links to the operator's own public announcement or location page. This is a starter catalog, not a comprehensive operator inventory. Add or update entries in `web/catalog/campuses.geojson` using the same fields and explicit precision metadata.

- Earth mode: global Sentinel-2 imagery from EOxCloudless 2016–17 (CC BY 4.0, fair-use public endpoint; no live imagery or SLA). Attribution is shown on the map. Newer vintages require separate terms. See https://cloudless.eox.at/documentation/license and https://cloudless.eox.at/license-non-commercial.
- Night mode: the original CARTO vector basemap, with its original attribution.
- Optional elevation and tilted camera: Mapterhorn terrain, with source credits at https://mapterhorn.com/attribution/. Tile availability depends on third-party service; test and arrange production hosting as needed.
- Orbit, region shortcuts, map URL hash, latitude/longitude readout.
- Google Earth handoff: opens the current map center in Google Earth in a separate browser tab. Does not embed or redistribute Google imagery. Public campus KML can be imported into Google Earth manually; other source datasets are deliberately excluded from KML pending export rights.

Run locally: `python -m http.server 8080 --directory web` and open http://localhost:8080. The catalog works without an API key or PeeringDB snapshot. All existing data ingestion commands remain unchanged. A public production instance requires appropriate source permissions, approved snapshots and validation of third-party tile endpoints and browser compatibility. No API secrets should be deployed in the static site.

## V0.4.0: Subsea and facility intelligence

Day and night map styles are selectable and persist locally. The Get updates section links to the release feed (GitHub's Atom feed of CHANGELOG.md) and the release notes. The footer displays the release, actual build UTC date and short Git SHA when built in CI. The feedback button opens a GitHub issue form (requires GitHub login); set a public email in `web/config.js` to enable an additional direct email option. The map keeps mandatory attribution and a separate credits page; ordinary cards do not display raw source fields.

### Cable catalog

After obtaining appropriate authorization for the intended use, run `python scripts/subsea.py --approved-cables --fetch` or pass authorized `--routes`, `--landings`, and `--metadata` files. `--status-overrides` accepts dated, sourced status evidence keyed by cable ID. Filter by owner, supplier, landing country, RFS year, or operating/planned/construction status. Planned does not necessarily mean under construction; dates alone do not establish operational service. Geometry and records may be incomplete.

### Facility evidence

`python scripts/facilities.py --approved-use --pdb web/data/atlas.json --osm private-data/osm.json --input operator=private-data/operators.csv`

The importer supports native PeeringDB snapshots and Overpass JSON, and normalized CSV/JSON observations for Epoch AI, Wikidata, operator announcements, permit records, PNNL, and authorized directory exports. Normalized fields: `id,name,operator,address,city,country,latitude,longitude,status,kind,precision,observed_at,source_url,mw,mw_basis`. Use ISO country codes, explicit dates, and `unknown` for missing status/precision. Never use chip owner as facility operator, country centroids as buildings, or planned MW as operating capacity. PNNL-derived OSM records do not count as independent corroboration. Directory data may also be dependent; match candidates do not certify independence or prove physical identity. The algorithm flags name/address/location and status/operator conflicts for review, never silently merges or deletes records. Country/region centroids should not be imported as site coordinates; keep records unmapped or explicitly approximate. For OSM-derived deployments ensure applicable ODbL compliance; do not distribute a mixed derivative database until rights are compatible. No external datasets are committed. The frontend supports status, operator, country, type, evidence confidence, precision, visible-map-only and text filters, plus one-click presets. Without a reconciled snapshot, facilities fall back to available PeeringDB records with unknown operating status.

### Source registry / acquisition

- PeeringDB: https://www.peeringdb.com/ — interconnection and network presence, authorized snapshot.
- OpenStreetMap: https://wiki.openstreetmap.org/wiki/Telecommunication — public mapping; ODbL, native Overpass JSON input. Use a permitted provider or local extract for bulk work.
- Epoch AI: https://epoch.ai/data/data-centers-documentation — CC BY 4.0; AI campus and dated estimates, normalized input; hardware owner is not real-estate owner.
- Wikidata: https://www.wikidata.org/ — CC0 structured data, normalized input.
- PNNL IM3: https://www.osti.gov/biblio/2550666 — US, derived from OSM; normalized input.
- Data Center Map, Baxtel, Cloudscene — licensed exports only; no scraping.
- Public operator releases and permits — manually normalized observations with specific dated evidence.

No direct API calls to these additional providers were validated in this build. Do not publish the private-data or generated data directories by default. Use a deployment-specific data-serving arrangement only after confirming redistribution terms, including any required credits.

## v0.5 Earth & space
The root atlas supports globe, flat and tilted perspective after the deployment script installs MapLibre 5.6 via npm (self-hosted). Optional historical imagery: PIRI_INSTALL_EARTH=1 bash scripts/deploy.sh. Terrain requires same-origin raster DEM tiles configured in data/world-config.json (terrain: {tiles,encoding,maxzoom,attribution}); unavailable views are disabled. No browser connection to new third-party hosts. USGS and NASA feeds refresh every 30 minutes by GitHub Actions; the production server must deploy updated data. Storm tracks show observations, not forecasts. Starlink estimated positions are opt-in (PIRI_APPROVED_STARLINK=1 after reviewing usage terms) and expire after three hours; these are not live telemetry or service coverage. The cable enrichment importer uses an exact pinned GitHub revision dated 2026-11-01, requires authorization, matches existing IDs only, and fills missing metadata. It never overwrites known values or treats historic status as current. Sources remain in credits, not the main detail card.

## v0.6 — Fast infrastructure-first view
All natural hazards and satellite layers are off by default. Optional observations are fetched from same-origin snapshots only when selected, in parallel, and polling pauses in background tabs. Core filters change MapLibre filters instead of re-uploading full geometry. Since v0.7.0 the core layers are served as PMTiles vector tiles, rebuilt on deploy by scripts/build_tiles.py (tippecanoe 2.79.0), with GeoJSON as the automatic fallback; add ?tiles=0 to force GeoJSON. Deploy installs bounded historical NASA Blue Marble and Mapterhorn terrain caches by default (85 tiles per source through zoom 3), preserving existing caches if a provider fails. Set PIRI_INSTALL_EARTH=0 for an offline deploy. Higher zoom terrain requires regional or self-hosted tile assets. Starlink and catalogued active satellites use a single CelesTrak compressed CSV request per eligible update, never scraped from SatelliteMap.space. Enable the relevant repository variable only after reviewing provider permissions; estimates are timestamped snapshots, not live telemetry. Server deployment is required.

## Snapshot policy
Infrastructure records are normalized into tracked files under `data/`; Git history retains the previous snapshots. The web application reads these same-origin files, never the PeeringDB or submarine cable APIs at page load. GitHub Actions refreshes infrastructure on Mondays at 04:17 UTC (or by explicit manual dispatch), including the authorized pinned cable supplement if missing. Static deployment copies the files without refetching infrastructure. Each source has its own last-success timestamp; a failed or suspiciously truncated feed retains the previous copy and flags staleness. Only data authorized for publication belongs in the public repository; no API keys, personal contacts, or unrestricted raw database dumps are committed. Keep any restricted upstream snapshots in access-controlled storage. Hazard and satellite observations have a separate, faster workflow and are also stored locally rather than fetched from upstream by visitors. Map basemap tiles are separate from infrastructure datasets. Production must pull and deploy the committed snapshots for updates to be visible.

## Cable ownership evidence
`data/cable-owners-curated.json` contains 12 independently sourced, dated or explicitly undated operator/consortium disclosures. These are reported ownership observations, not a certified current legal register. Some are partial or historic. The source references stay in the data file; the main website displays ownership, evidence type and date, not a link to the data provider. `data/cable-ownership.json` is a separate weekly generated metadata snapshot; the existing authorized TeleGeography fetch supplies its fields without additional network requests. Set PIRI_APPROVED_CABLE_METADATA=1 only after obtaining applicable permission to redistribute the underlying metadata. Existing catalog and research metadata take precedence over the older curated fallback; the UI exposes coverage. No bulk restricted ownership database was committed in this change.

## 3D city mode (v0.6.3)
Select 3D city and zoom in, or choose a metro shortcut. MapLibre extrudes existing OpenFreeMap/OpenMapTiles building footprints using render_height and render_min_height at zoom 15+, with day/night colors and click-to-inspect approximate rendered height. Missing heights are not fabricated, and the map does not infer that a marked infrastructure facility occupies a particular building. No additional provider, building database, credentials or upfront geometry downloads are required. City mode is optional and resets correctly with map style changes. Buildings are map-derived simplified extrusions, not photorealistic meshes; coverage and height accuracy vary.

## Performance and delivery (v0.6.4)

The build checks a conservative transitional budget of 5 MiB raw and 1.5 MiB gzip for eagerly loaded local assets, including the MapLibre renderer and infrastructure snapshots. This is a static byte budget, not a measurement of browser loading time. The weekly updater reports a warning rather than discarding valid infrastructure data on size alone. The deployment script produces deterministic gzip sidecars for known public static assets, not private files or PMTiles archives. Index HTML and build metadata are excluded from sidecars because deployment changes them. To activate precompression, add `precompressed gzip` inside the existing Caddy `file_server` block, and enable gzip/zstd fallback using `encode zstd gzip` as appropriate. Do not replace the existing TLS/CSP policy. Keep content-hashed assets cached long-term; HTML and mutable data should revalidate, while short-lived observation snapshots must have short TTLs. When PMTiles is introduced, exclude PMTiles archives from HTTP compression and verify byte ranges and immutable versioned URLs. Run `python scripts/check_delivery.py --require-gzip` against the deployed site or manually dispatch the delivery workflow. This reports actual transferred bytes, compression, cache headers and response timings for one probe; browser LCP and frame rates require separate browser tests. The vector tile migration should generate map geometry and a compact searchable metadata index separately, retain canonical snapshots in Git, and allow fallbacks until verified. No server settings are modified by this PR.

## World overlay provisioning and data protection
Earth and space feeds seed on merge of the world workflow or collector files, can be run manually, and retain their scheduled refresh. The browser reports missing, stale, empty or failed snapshots separately when selected; use the top Refresh button to retry. Satellite publication still requires a configured approval variable and successful collection. Deployment stages an explicit public-asset allowlist; it does not publish arbitrary files or follow source symlinks. See [Data protection](docs/data-protection.md) for practical rate limits, private storage and tile-delivery recommendations. Public Git snapshots and rendered public data remain copyable. No production edge settings were changed.

## Open ownership and Starlink bootstrap (v0.6.5)
Weekly Wikidata CC0 ownership assertions are matched by exact P13628 cable identifiers and stored separately in data/cable-owners-wikidata.json. No fuzzy matches or browser upstream requests. Operator disclosures supplement the open catalogue; coverage is incomplete and assertions are not legal verification. Bulk restricted metadata still requires permission. The Starlink collector now runs by default on explicit project request, publishing derived position estimates only, not raw elements. Set PIRI_APPROVED_STARLINK=0 to disable; the broader active catalogue remains separately opt-in. CelesTrak requests use CSV/gzip and a persistent two-hour cooldown even after failed requests. No actual provider response has been validated in this change. Check the world workflow, deployment and snapshot age before claiming availability.

## Marker accessibility (v0.6.6)
Data centers use blue squares; internet exchanges use violet diamonds; earthquakes use red seismic-pulse disks; landing stations remain gold circles. Outlined sprites are generated locally and rendered as MapLibre GPU symbols. They remain upright during tilted views, are restored when map styles change, and require no external image requests. Marker size represents network counts or earthquake magnitude. Earth events remain optional and off by default.


## Satellite categories
A single optional Satellites control with category selector (All, Starlink, OneWeb, Amazon Leo/Kuiper, Iridium, Globalstar, Other). The collector requests the active CelesTrak catalogue by default unless explicitly disabled, respecting its persistent two-hour cooldown. Older Starlink-only snapshots remain visible but are explicitly identified as partial. Categories are inferred conservatively from catalogue names, not authoritative classifications; zero counts are shown honestly. The layer remains off by default. Actual coverage requires successful collection and deployment.

## Satellite catalog filters
GCAT (Jonathan McDowell, CC BY 4.0) supplies reported owner organization, spacecraft bus and launch year, joined to the existing orbital snapshot by exact NORAD number. Starlink hardware variants are mapped only from documented bus labels; unmatched types remain Unknown. Weekly metadata refresh and first-merge bootstrap save a separate local JSON snapshot. The satellite panel supports constellation, operator, type, country/state, launch year, altitude and text search, with counts and a reset. Metadata downloads only when the layer is selected; no browser upstream calls. Source: https://planet4589.org/space/gcat/ . Actual coverage depends on successful metadata ingestion.

## Map-first UX and renderer efficiency (v0.6.7)
Desktop menu is independently minimizable, with the map resized to use the remaining viewport. Mobile uses a compact bottom drawer. Search is always near the top, `/` focuses it, Escape dismisses results or the menu when not editing. Independent native sections remember open/closed state. Selecting an infrastructure feature reveals its details at the top. Natural hazards and satellites stay off by default and sit below infrastructure filters. The app retains canonical metadata for search/details but passes only rendering attributes to MapLibre; optional source updates are independent and search is debounced. PMTiles/MVT migration and actual end-to-end WebGL performance benchmarks remain separate work. See MapLibre's large data guide: https://maplibre.org/maplibre-gl-js/docs/guides/large-data/.

Browser UI smoke tests run in Chromium through Playwright with network data and MapLibre stubbed out, verifying collapse/expand, persistence, keyboard access and mobile sizing without relying on an external map server. The production app emits local User Timing marks `piri-infrastructure-ready` and `piri-first-idle` for developer profiling; these are not field measurements or a substitute for real WebGL and network testing.

## Progressive vector tiles (v0.7.0)
The deployment builds PMTiles v3 using pinned Tippecanoe 2.79.0 and installs the local PMTiles JS 4.5.0 client. Prerequisites: git, make, C++ compiler, zlib and SQLite development headers, npm. It creates five content-versioned archives, a compact global filter/search catalog (point coordinates and line bounds only), and full metadata shards of 128 records. Canonical snapshots remain in Git. Tiles are generated only when the geometry or build script changes. The browser validates 206 byte range support and uses the GeoJSON fallback if the manifest/library/catalog/range check fails. Add `?tiles=0` to force compatibility mode. Set `PIRI_ENABLE_TILES=0` at deployment to disable. Caddy must serve .pmtiles with identity encoding and range support; do not gzip or transform archives. Cache content-versioned tiles long-term, revalidate the manifest. Public archives are not access control. No production server configuration is modified here. Initial catalog and tiles are still downloads; no measured speed claims until CI and production profiling. Full details load in bounded shards on selection; all existing weekly data enrichment remains available.

The vector tile workflow also runs a local Chromium/MapLibre integration test with a minimal basemap, checks actual archive byte-range requests, verifies that full GeoJSON is not fetched in tile mode and confirms that selection requests a detail shard. It exercises the explicit compatibility fallback. This is an automated local test, not a production latency measurement.

## Network intelligence (v0.8.0)
PIRI adds ASN and organization search, IXP members, reported network footprints and country dashboards using PeeringDB exact IDs (`net`, `org`, `fac`, `ix`, `ixlan`, `netfac`, `netixlan`). `network-catalog.json` is generated weekly and on the first merge, with paced requests, deduplication and last-good coverage validation. Configure `PEERINGDB_API_KEY` for reliable automated requests. Only public organizational names, ASNs and presence IDs are collected; no contact records, IP addresses or private data. Network catalog loads only when requested. Country counts use mapped observations and reported country matches, not exhaustive infrastructure totals. Organization-listed facilities are distinct from network presence and are not verified legal title. A listed IXP connection does not imply bilateral peering or a physical path. This noncommercial atlas must comply with the PeeringDB Acceptable Use Policy. Actual network coverage depends on a successful first import and deployment.

## Footprint focus (v0.8.1)
Select an ASN or organization to automatically fit its documented mapped presence; unrelated infrastructure fades, and highlighted points remain independently visible even when ordinary layer filters hide them. Hover for names, click for details, and use the map focus bar to refit or clear. Organization-listed facilities are separate from network presence, and do not establish verified legal ownership. No inferred routes or sites are added. For future compute catalog entries, prioritize public disclosures by the actual owner, operator, developer or builder, retain source links, dates and original capacity basis; distinguish announced, development, construction and operating status. Use public planning records or independent sources only with clear attribution and lawful reuse; do not copy restricted commercial databases.

## Project information

Project overview: [piri](https://mehmet.akcin.net/tools/piri/), an open-source project by [Mehmet Akcin](https://mehmet.akcin.net/).
