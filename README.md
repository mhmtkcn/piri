# piri

An open map of the internet's physical layer: data centers, subsea cables, cable landing stations and internet exchange points (IXPs), all on one map.

**Live:** https://piri.akcin.net

## What's on the map

| Layer | Source | Notes |
|---|---|---|
| Subsea cables | [TeleGeography Submarine Cable Map](https://www.submarinecablemap.com/) | Routes, length, ready-for-service year, landing stations |
| Landing stations | TeleGeography | Click one to highlight every cable that lands there |
| Data centers | [PeeringDB](https://www.peeringdb.com/) facilities | Sized by number of networks present |
| Internet exchanges | PeeringDB IXPs | Placed at their most central facility, sized by member networks; click one to highlight its facilities |

Search covers every cable, IXP, data center (by name, operator, city or country) and landing station.

## How it works

A static site: `index.html`, `css/`, `js/app.js` and pre-built GeoJSON in `data/`. The map uses [MapLibre GL JS](https://maplibre.org/) with [OpenFreeMap](https://openfreemap.org/) tiles. No build step and no backend.

`scripts/fetch_data.py` (Python standard library only) downloads the sources and writes:

- `data/cables.geojson`
- `data/landing-points.geojson`
- `data/facilities.geojson`
- `data/ixps.geojson`
- `data/meta.json` (timestamp and counts)

A GitHub Action refreshes the data every Monday.

## Run locally

```bash
python3 scripts/fetch_data.py   # optional: refresh data (a few minutes)
python3 -m http.server 8000     # then open http://localhost:8000
```

Set `PEERINGDB_API_KEY` to avoid PeeringDB's anonymous rate limits.

## Deploy

`scripts/deploy.sh` copies the site to `/var/www/piri`, which Caddy serves as `piri.akcin.net`.

## Licence

Code: MIT. Data stays under its sources' terms: PeeringDB data under the [PeeringDB AUP](https://www.peeringdb.com/aup); submarine cable data © TeleGeography, [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). Map tiles © OpenMapTiles, © OpenStreetMap contributors.
