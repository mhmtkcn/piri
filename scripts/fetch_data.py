#!/usr/bin/env python3
"""Fetch and normalise piri's map data into data/*.geojson.

Sources
  PeeringDB      facilities (data centers), IXPs, IXP-facility links
  TeleGeography  submarine cables and landing points (CC BY-NC-SA 3.0)
  AfTerFibre     terrestrial fibre in Africa (CC BY 4.0), via its vector tiles

Standard library only. Set PEERINGDB_API_KEY to avoid anonymous rate limits.
Usage: python3 scripts/fetch_data.py [--skip-cable-details]
"""
import argparse
import datetime as dt
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data"
UA = "piri-map/1.0 (+https://github.com/mhmtkcn/piri)"
PDB = "https://www.peeringdb.com/api"
TG = "https://www.submarinecablemap.com/api/v3"


def get(url, retries=4):
    headers = {"User-Agent": UA, "Accept": "application/json"}
    key = os.environ.get("PEERINGDB_API_KEY")
    if key and url.startswith(PDB):
        headers["Authorization"] = f"Api-Key {key}"
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=120) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if attempt == retries - 1:
                raise
            wait = 2 ** attempt * (10 if "429" in str(e) else 2)
            print(f"  retry {url} in {wait}s ({e})", file=sys.stderr)
            time.sleep(wait)


def r6(x):
    return round(float(x), 5)


def write(name, obj):
    path = OUT / name
    tmp = path.with_suffix(path.suffix + ".tmp")
    raw = json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    if path.is_file() and path.read_text() == raw:
        print(f"  unchanged {name}")
        return
    tmp.write_text(raw)
    tmp.replace(path)
    print(f"  wrote {path.relative_to(OUT.parent)} ({path.stat().st_size / 1024:.0f} KiB)")


def fc(features):
    return {"type": "FeatureCollection", "features": features}


def point(lon, lat, props):
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [r6(lon), r6(lat)]}, "properties": props}


def clean(d):
    return {k: v for k, v in d.items() if v not in (None, "", [])}


# ---------------------------------------------------------------- PeeringDB

def peeringdb():
    print("PeeringDB: facilities")
    facs = get(f"{PDB}/fac?status=ok&fields=id,name,org_name,city,country,latitude,longitude,"
               "net_count,ix_count,carrier_count,website")["data"]
    print("PeeringDB: exchanges")
    ixs = get(f"{PDB}/ix?status=ok&fields=id,name,name_long,city,country,net_count,website")["data"]
    print("PeeringDB: exchange-facility links")
    ixfacs = get(f"{PDB}/ixfac?status=ok&fields=ix_id,fac_id")["data"]

    fac_pos = {}
    fac_features = []
    for f in facs:
        lat, lon = f.get("latitude"), f.get("longitude")
        if lat is None or lon is None or (lat == 0 and lon == 0):
            continue
        fac_pos[f["id"]] = (lon, lat, f.get("net_count") or 0)
        fac_features.append(point(lon, lat, clean({
            "id": f["id"], "name": f["name"], "org": f.get("org_name"),
            "city": f.get("city"), "country": f.get("country"),
            "nets": f.get("net_count") or 0, "ixs": f.get("ix_count") or 0,
            "carriers": f.get("carrier_count") or 0, "web": f.get("website"),
        })))

    ix_facs = {}
    for link in ixfacs:
        ix_facs.setdefault(link["ix_id"], []).append(link["fac_id"])

    # Fallback for IXPs with no facility on record: the busiest facility in
    # the same city and country.
    city_best = {}
    for f in facs:
        if f["id"] in fac_pos:
            key = ((f.get("city") or "").strip().lower(), f.get("country"))
            if key not in city_best or fac_pos[f["id"]][2] > fac_pos[city_best[key]][2]:
                city_best[key] = f["id"]

    ix_features = []
    approx = 0
    for ix in ixs:
        ids = [i for i in ix_facs.get(ix["id"], []) if i in fac_pos]
        if not ids:
            fid = city_best.get(((ix.get("city") or "").strip().lower(), ix.get("country")))
            if fid is None:
                continue
            lon, lat, _ = fac_pos[fid]
            approx += 1
            ix_features.append(point(lon, lat, clean({
                "id": ix["id"], "name": ix["name"], "long": ix.get("name_long"),
                "city": ix.get("city"), "country": ix.get("country"),
                "nets": ix.get("net_count") or 0, "approx": 1, "web": ix.get("website"),
            })))
            continue
        # Place the IXP at the medoid of its facilities: always a real site,
        # never a mid-ocean average for exchanges spread across cities.
        pts = [fac_pos[i] for i in ids]
        mx = sum(p[0] for p in pts) / len(pts)
        my = sum(p[1] for p in pts) / len(pts)
        lon, lat, _ = min(pts, key=lambda p: math.hypot(p[0] - mx, p[1] - my) - p[2] * 1e-9)
        ix_features.append(point(lon, lat, clean({
            "id": ix["id"], "name": ix["name"], "long": ix.get("name_long"),
            "city": ix.get("city"), "country": ix.get("country"),
            "nets": ix.get("net_count") or 0, "facs": ",".join(map(str, sorted(ids))),
            "web": ix.get("website"),
        })))

    print(f"  {len(fac_features)} facilities with coordinates (of {len(facs)}), "
          f"{len(ix_features)} IXPs placed (of {len(ixs)}; {approx} by city)")
    return fac_features, ix_features


# ------------------------------------------------------------ TeleGeography

def telegeography(details=True):
    print("TeleGeography: cables")
    geo = get(f"{TG}/cable/cable-geo.json")["features"]
    print("TeleGeography: landing points")
    lps = get(f"{TG}/landing-point/landing-point-geo.json")["features"]

    # Merge each cable's segments into one MultiLineString feature.
    cables = {}
    for f in geo:
        p = f["properties"]
        c = cables.setdefault(p["id"], {"name": p["name"], "color": p.get("color"), "lines": []})
        g = f["geometry"]
        lines = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
        c["lines"].extend([[r6(x), r6(y)] for x, y in line] for line in lines)

    info = {}
    if details:
        print(f"TeleGeography: details for {len(cables)} cables")

        def one(cid):
            try:
                return cid, get(f"{TG}/cable/{cid}.json")
            except Exception as e:  # noqa: BLE001
                raise RuntimeError(f"Cable detail fetch failed for {cid}") from e

        with ThreadPoolExecutor(max_workers=4) as pool:
            info = dict(pool.map(one, cables))

    cable_features = []
    for cid, c in sorted(cables.items()):
        d = info.get(cid, {})
        lps_of = d.get("landing_points") or []
        cable_features.append({
            "type": "Feature",
            "geometry": {"type": "MultiLineString", "coordinates": c["lines"]},
            "properties": clean({
                "id": cid, "name": c["name"], "color": c["color"],
                "length": d.get("length"), "rfs": d.get("rfs"),
                "landings": len(lps_of) or None,
                "landing_ids": ",".join(lp["id"] for lp in lps_of),
                **({
                    "owners": d.get("owners"),
                    "suppliers": d.get("suppliers"),
                    "countries": sorted({lp["country"] for lp in lps_of if lp.get("country")}),
                    "rfs_year": d.get("rfs_year"),
                    "notes": d.get("notes"),
                    "url": d.get("url"),
                    "status": "planned" if d.get("is_planned") is True else "in_service" if d.get("is_planned") is False else "unknown",
                } if os.environ.get("PIRI_APPROVED_CABLE_METADATA") == "1" else {}),
            }),
        })

    lp_features = [point(*f["geometry"]["coordinates"], clean({
        "id": f["properties"]["id"], "name": f["properties"]["name"],
    })) for f in lps]

    print(f"  {len(cable_features)} cables, {len(lp_features)} landing points")
    return cable_features, lp_features


# ---------------------------------------------------------------- AfTerFibre

AFT_TILES = "https://d316kar6yg8hyq.cloudfront.net/africa-fiber"
AFT_BOUNDS = (-17.422046, -34.499567, 55.744624, 36.867184)
AFT_ZOOM = 6  # every route appears by z6; ~210 small tile requests
# Fields we keep. Contributor names and emails are personal data: dropped.
AFT_KEEP = ("country", "fibre_cores", "go_live", "live", "operator_name", "owner_name",
            "phase_name", "source_url", "technology", "type")


def afterfibre():
    import gzip
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import mvt

    print(f"AfTerFibre: terrestrial fibre tiles (z{AFT_ZOOM})")
    xs, ys = mvt.tile_range(AFT_BOUNDS, AFT_ZOOM)
    jobs = [(x, y) for x in xs for y in ys]

    def one(xy):
        x, y = xy
        req = urllib.request.Request(f"{AFT_TILES}/{AFT_ZOOM}/{x}/{y}.mvt", headers={"User-Agent": UA})
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=60) as r:
                    data = r.read()
                break
            except urllib.error.HTTPError as e:
                if e.code in (204, 403, 404):  # empty ocean tile
                    return []
                if attempt == 2:
                    raise
            except Exception:  # noqa: BLE001
                if attempt == 2:
                    raise
            time.sleep(2 ** attempt)
        if not data:
            return []
        if data[:2] == b"\x1f\x8b":
            data = gzip.decompress(data)
        return mvt.decode(data, AFT_ZOOM, x, y, "fiber")

    routes = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for feats in pool.map(one, jobs):
            for f in feats:
                p = f["properties"]
                rid = p.get("cartodb_id")
                # Missing provider IDs cannot safely be combined or assigned row-order IDs.
                if type(rid) not in (int,float) or not math.isfinite(rid) or int(rid)!=rid or rid<=0:
                    raise ValueError("AfTerFibre route has no valid stable provider ID; retaining last-good snapshot")
                rid = int(rid)
                r = routes.setdefault(rid, {"props": p, "lines": [], "seen": set()})
                for line in f["lines"]:
                    pts = [[r6(x), r6(y)] for x, y in line]
                    key = (tuple(pts[0]), tuple(pts[-1]), len(pts))
                    if key not in r["seen"]:
                        r["seen"].add(key)
                        r["lines"].append(pts)

    features = []
    for rid, r in sorted(routes.items(), key=lambda kv: kv[0] or 0):
        p = r["props"]
        props = {k: p.get(k) for k in AFT_KEEP}
        props["name"] = p.get("operator_name") or p.get("owner_name") or p.get("phase_name") or "Fibre route"
        props["id"] = f"aft-{rid}"
        props["source_route_id"] = rid
        if isinstance(props.get("go_live"), float):
            props["go_live"] = int(props["go_live"])
        features.append({"type": "Feature",
                         "geometry": {"type": "MultiLineString", "coordinates": r["lines"]},
                         "properties": clean(props)})
    print(f"  {len(features)} terrestrial fibre routes")
    return features


from snapshot_validation import validate_snapshot, validate_links


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--skip-cable-details", action="store_true",
                    help="skip per-cable requests (no length/RFS/landing links)")
    ap.add_argument("--source", action="append", choices=("PeeringDB","TeleGeography","AfTerFibre"),
                    help="refresh only selected source groups; retain other snapshots and freshness")
    args = ap.parse_args()
    selected=set(args.source or ("PeeringDB","TeleGeography","AfTerFibre"))
    OUT.mkdir(exist_ok=True)

    # Each source is independent: if one fails (rate limit, outage), keep its
    # previous files rather than publishing an empty layer.
    failed = []
    meta_path = OUT / "meta.json"
    old_meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    freshness = dict(old_meta.get("last_success", {}))
    failed = [s for s in old_meta.get("stale",[]) if s not in selected]
    # Existing snapshots may have only a global timestamp. Never assign that
    # timestamp to a source already flagged stale.
    for source in ("PeeringDB", "TeleGeography", "AfTerFibre"):
        if source not in freshness:
            freshness[source] = None if source in old_meta.get("stale", []) else old_meta.get("updated")
    attempt_time = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

    def attempt(name, fn, files):
        if name not in selected:
            return tuple(json.loads((OUT / f).read_text())["features"] for f in files)
        try:
            result = fn()
            if len(result) != len(files):
                raise ValueError("Incomplete source result")
            for layer, filename in zip(result, files):
                path = OUT / filename
                previous = json.loads(path.read_text())["features"] if path.exists() else []
                validate_snapshot(layer, previous)
            if name == 'PeeringDB':
                validate_links(result[1], result[0], 'facs')
            elif name == 'TeleGeography':
                validate_links(result[0], result[1], 'landing_ids')
            freshness[name] = attempt_time
            return result
        except Exception as e:  # noqa: BLE001
            print(f"  {name} FAILED ({e}); keeping previous data", file=sys.stderr)
            failed.append(name)
            try:
                return tuple(json.loads((OUT / f).read_text())["features"] for f in files)
            except FileNotFoundError:
                sys.exit(f"{name} failed and there is no previous data to keep")

    facs, ixps = attempt("PeeringDB", peeringdb, ("facilities.geojson", "ixps.geojson"))
    cables, landing = attempt("TeleGeography", lambda: telegeography(details=not args.skip_cable_details),
                              ("cables.geojson", "landing-points.geojson"))
    (fibre,) = attempt("AfTerFibre", lambda: (afterfibre(),), ("fibre.geojson",))

    write("facilities.geojson", fc(facs))
    write("ixps.geojson", fc(ixps))
    write("cables.geojson", fc(cables))
    write("landing-points.geojson", fc(landing))
    write("fibre.geojson", fc(fibre))
    write("meta.json", {
        "attempted_sources": sorted(selected),
        "updated": attempt_time,
        "last_attempt": attempt_time,
        "last_success": freshness,
        "refresh_interval_days": 7,
        "counts": {"facilities": len(facs), "ixps": len(ixps), "cables": len(cables),
                   "landing_points": len(landing), "fibre_routes": len(fibre)},
        "sources": {
            "peeringdb": "https://www.peeringdb.com/",
            "telegeography": "https://www.submarinecablemap.com/ (CC BY-NC-SA 3.0)",
            "afterfibre": "https://afterfibre.opentelecomdata.org/ (CC BY 4.0)",
        },
        "stale": failed,
    })
    if failed:
        print(f"done, but kept previous data for: {', '.join(failed)}", file=sys.stderr)


if __name__ == "__main__":
    main()
