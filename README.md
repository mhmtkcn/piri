# piri

An open map of the internet's physical layer: data centers, subsea cables, terrestrial fibre, cable landing stations and internet exchange points (IXPs), all on one map.

**Live:** https://piri.akcin.net

## What's on the map

| Layer | Source | Notes |
|---|---|---|
| Subsea cables | [TeleGeography Submarine Cable Map](https://www.submarinecablemap.com/) | Routes, length, ready-for-service year, landing stations |
| Terrestrial fibre (Africa) | [AfTerFibre](https://afterfibre.opentelecomdata.org/) | Live routes solid, planned or under construction dashed; operator, owner, go-live year, cores |
| Landing stations | TeleGeography | Click one to highlight every cable that lands there |
| Data centers | [PeeringDB](https://www.peeringdb.com/) facilities | Sized by number of networks present |
| Internet exchanges | PeeringDB IXPs | Placed at their most central facility, sized by member networks; click one to draw lines to its facilities |

Search covers every cable, IXP, data center (by name, operator, city or country) and landing station.

## How it works

A static site: `index.html`, `css/`, `js/app.js` and pre-built GeoJSON in `data/`. The map uses [MapLibre GL JS](https://maplibre.org/) (vendored in `vendor/`) with [OpenFreeMap](https://openfreemap.org/) tiles. No build step and no backend.

`scripts/fetch_data.py` (Python standard library only) downloads the sources and writes:

- `data/cables.geojson`
- `data/landing-points.geojson`
- `data/fibre.geojson` (AfTerFibre; contributor names and emails are dropped)
- `data/facilities.geojson`
- `data/ixps.geojson`
- `data/meta.json` (timestamp and counts)

A GitHub Action refreshes the data every Monday.

## Post-quantum ready

Every connection a visitor's browser makes uses the hybrid post-quantum key exchange X25519MLKEM768 (TLS 1.3):

- `piri.akcin.net` itself (Caddy 2.10+, which offers X25519MLKEM768 by default)
- `tiles.openfreemap.org` for the base map, the only third-party host the page loads

MapLibre is served from this site rather than a CDN, and a Content-Security-Policy limits the page to those two hosts, so a new dependency can't quietly add a classical-only connection. Check it with [PQ Ready](https://pq.akcin.net/?d=piri.akcin.net).

The build script also fetches from PeeringDB and the AfTerFibre tile CDN (both X25519MLKEM768). TeleGeography's API still negotiates classical P-384; that fetch runs only in the build, never in a visitor's browser.

## Run locally

```bash
python3 scripts/fetch_data.py   # optional: refresh data (a few minutes)
python3 -m http.server 8000     # then open http://localhost:8000
```

Set `PEERINGDB_API_KEY` to avoid PeeringDB's anonymous rate limits.

## Deploy

`scripts/deploy.sh` copies the site to `/var/www/piri`, which Caddy serves as `piri.akcin.net`.

## Licence

Code: MIT. MapLibre GL JS: BSD-3-Clause (`vendor/maplibre-gl/LICENSE.txt`). Data stays under its sources' terms: PeeringDB data under the [PeeringDB AUP](https://www.peeringdb.com/aup); submarine cable data © TeleGeography, [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/); African terrestrial fibre © [AfTerFibre](https://afterfibre.opentelecomdata.org/) contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Map tiles © OpenMapTiles, © OpenStreetMap contributors.
