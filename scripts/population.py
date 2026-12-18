#!/usr/bin/env python3
"""Build piri's population density layer from GHSL GHS-POP (European Commission JRC, CC BY 4.0).

Input: the 30 arc-second WGS84 population grid for one epoch, where each cell holds a number of people.
Output: a raster-DEM PMTiles archive (zoom 0-7) and data/population.json, which the site reads.

Each tile pixel stores people per km² on a log scale, so the browser can colour it with a MapLibre
color-relief layer and use a different palette for Day and Night without rebuilding the tiles:

    value = round(1000 * log10(1 + people_per_km2)),  stored as R * 256 + G  (B = 0)

The source is downloaded once and kept in data/population-cache/. The archive is rebuilt only when the
source file or this builder changes.
"""
import argparse
import hashlib
import io
import json
import math
import os
import pathlib
import shutil
import sys
import tempfile
import urllib.request
import zipfile

# Tiles store the value in red*256 + green; blue is always 0. Blue still needs a
# non-zero factor: MapLibre's color-relief packs its colour stops by dividing by
# the smallest factor, so 0 there turns every stop into NaN.
ENCODING = {'redFactor': 256, 'greenFactor': 1, 'blueFactor': 1 / 256, 'baseShift': 0}
ROOT = pathlib.Path(__file__).resolve().parents[1]
EPOCH = 2025
NAME = f'GHS_POP_E{EPOCH}_GLOBE_R2023A_4326_30ss'
URL = f'https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_POP_GLOBE_R2023A/{NAME}/V1-0/{NAME}_V1_0.zip'
CACHE = ROOT / 'data/population-cache'
OUT = ROOT / 'data/population'
MANIFEST = ROOT / 'data/population.json'
BUILDER = 2  # bump when the tile encoding or resampling changes, to force a rebuild
SCALE = 1000.0
MAXZOOM = 7
BLOCK_ZOOM = 3  # tiles are computed in blocks of one zoom-3 tile at a time to bound memory
EARTH_RADIUS_KM = 6371.0088
MERCATOR_MAX_LAT = 85.0511287798066
ATTRIBUTION = ('Population: <a href="https://human-settlement.emergency.copernicus.eu/ghs_pop2023.php">GHS-POP R2023A</a> '
               f'({EPOCH}), European Commission JRC, CC BY 4.0')
CITATION = ('Schiavina M., Freire S., Carioli A., MacManus K. (2023): GHS-POP R2023A - GHS population grid multitemporal '
            '(1975-2030). European Commission, Joint Research Centre (JRC). doi:10.2905/2FF68A52-5B5B-4A22-8F40-C41DA8332CFE')


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def zip_ok(path):
    """A complete zip: the central directory is readable and every member's CRC matches."""
    try:
        with zipfile.ZipFile(path) as z:
            return z.testzip() is None
    except (zipfile.BadZipFile, OSError):
        return False


def download(url, dest):
    """Download to a .part file and rename, so an interrupted run never leaves a truncated source.
    The zip is checked after downloading and again whenever the cached copy is reused, because a
    server that sends no Content-Length gives no other sign that a transfer was cut short."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file():
        if zip_ok(dest):
            return dest
        dest.unlink()
    part = dest.with_name(dest.name + '.part')
    req = urllib.request.Request(url, headers={'User-Agent': 'piri-population-build (+https://piri.akcin.net)'})
    with urllib.request.urlopen(req, timeout=120) as r, open(part, 'wb') as f:
        total = int(r.headers.get('Content-Length') or 0)
        shutil.copyfileobj(r, f, length=1 << 20)
    if (total and part.stat().st_size != total) or not zip_ok(part):
        part.unlink(missing_ok=True)
        raise RuntimeError(f'Incomplete or damaged download of {url}; try again later')
    part.rename(dest)
    return dest


def open_source(path):
    """Open a GeoTIFF directly, or the single GeoTIFF inside the GHSL zip, without extracting it."""
    import rasterio
    path = pathlib.Path(path)
    if path.suffix.lower() == '.zip':
        with zipfile.ZipFile(path) as z:
            tifs = [n for n in z.namelist() if n.lower().endswith('.tif')]
        if len(tifs) != 1:
            raise ValueError(f'Expected one GeoTIFF in {path.name}, found {len(tifs)}')
        return rasterio.open(f'zip://{path}!/{tifs[0]}')
    return rasterio.open(path)


def lat_of_merc_row(pixel_row, world_px):
    """Latitude in degrees of a Web Mercator pixel edge (row 0 is the north edge)."""
    import numpy as np
    y = pixel_row / world_px
    return np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * y))))


def density_block(src, bx, by, size, maxzoom=MAXZOOM):
    """People per km² for one zoom-3 block, as a size x size array of pixels at maxzoom."""
    import numpy as np
    from rasterio.windows import Window
    world_px = 256 * 2 ** maxzoom
    row_edges = by * size + np.arange(size + 1, dtype=np.float64)
    col_edges = bx * size + np.arange(size + 1, dtype=np.float64)
    lat_edges = lat_of_merc_row(row_edges, world_px)
    lon_edges = col_edges / world_px * 360.0 - 180.0

    t = src.transform
    res_x, res_y = t.a, -t.e
    if t.b or t.d or res_x <= 0 or res_y <= 0:
        raise ValueError('Source must be a north-up WGS84 grid')
    # Source row/column position of every output pixel edge, rounded so neighbouring pixels share cells exactly.
    rpos = np.round((t.f - lat_edges) / res_y)
    cpos = np.round((lon_edges - t.c) / res_x)
    r_lo, r_hi = int(max(rpos.min(), 0)), int(min(rpos.max(), src.height))
    c_lo, c_hi = int(max(cpos.min(), 0)), int(min(cpos.max(), src.width))
    if r_hi <= r_lo or c_hi <= c_lo:
        return None
    counts = src.read(1, window=Window(c_lo, r_lo, c_hi - c_lo, r_hi - r_lo), out_dtype='float64')
    nodata = src.nodata
    if nodata is not None:
        counts[counts == nodata] = 0
    counts[~np.isfinite(counts) | (counts < 0)] = 0
    if not counts.any():
        return None

    # Integral image of people, and running sum of cell area by row (cells shrink towards the poles).
    integral = np.zeros((counts.shape[0] + 1, counts.shape[1] + 1))
    np.cumsum(np.cumsum(counts, axis=0), axis=1, out=integral[1:, 1:])
    lat_centres = t.f - (r_lo + np.arange(counts.shape[0]) + 0.5) * res_y
    cell_area = (EARTH_RADIUS_KM ** 2) * math.radians(res_x) * math.radians(res_y) * np.cos(np.radians(lat_centres))
    area_rows = np.concatenate([[0.0], np.cumsum(cell_area)])

    r0 = np.clip(rpos[:-1] - r_lo, 0, counts.shape[0]).astype(np.int64)
    r1 = np.clip(rpos[1:] - r_lo, 0, counts.shape[0]).astype(np.int64)
    c0 = np.clip(cpos[:-1] - c_lo, 0, counts.shape[1]).astype(np.int64)
    c1 = np.clip(cpos[1:] - c_lo, 0, counts.shape[1]).astype(np.int64)
    # Every output pixel covers at least one source cell where the source exists.
    r1 = np.maximum(r1, np.minimum(r0 + 1, counts.shape[0]))
    c1 = np.maximum(c1, np.minimum(c0 + 1, counts.shape[1]))
    people = (integral[r1][:, c1] - integral[r0][:, c1] - integral[r1][:, c0] + integral[r0][:, c0])
    area = (area_rows[r1] - area_rows[r0])[:, None] * (c1 - c0)[None, :]
    with np.errstate(divide='ignore', invalid='ignore'):
        density = np.where(area > 0, people / area, 0.0)
    # Pixels outside the source extent (beyond its north or south edge) stay empty.
    outside = (lat_edges[:-1] > t.f) | (lat_edges[1:] < t.f - src.height * res_y)
    density[outside, :] = 0
    return density.astype(np.float32)


def encode(density):
    """PNG bytes for one 256 x 256 tile, or None when it holds nobody."""
    import numpy as np
    from PIL import Image
    v = np.clip(np.round(SCALE * np.log10(1.0 + np.maximum(density, 0))), 0, 65535).astype(np.uint16)
    if not v.any():
        return None
    rgb = np.zeros(v.shape + (3,), dtype=np.uint8)
    rgb[..., 0] = v >> 8
    rgb[..., 1] = v & 0xFF
    buf = io.BytesIO()
    Image.fromarray(rgb, 'RGB').save(buf, format='PNG', compress_level=6)
    return buf.getvalue()


def halve(a):
    """Average 2 x 2 pixel blocks (equal Web Mercator area) to step one zoom level down."""
    return a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean(axis=(1, 3))


def build_tiles(src, progress=print, maxzoom=MAXZOOM):
    """Return {(z, x, y): png_bytes} for zoom 0 to maxzoom."""
    import numpy as np
    if maxzoom < BLOCK_ZOOM:
        raise ValueError(f'maxzoom must be at least {BLOCK_ZOOM}')
    tiles = {}
    per_block = 2 ** (maxzoom - BLOCK_ZOOM)
    size = 256 * per_block
    block_tiles = {}  # zoom-3 densities, used to build zoom 0-2
    n = 2 ** BLOCK_ZOOM
    for by in range(n):
        for bx in range(n):
            d = density_block(src, bx, by, size, maxzoom)
            if d is None:
                continue
            level = d
            for z in range(maxzoom, BLOCK_ZOOM - 1, -1):
                k = 2 ** (z - BLOCK_ZOOM)
                step = level.shape[0] // k
                for ty in range(k):
                    for tx in range(k):
                        png = encode(level[ty * step:(ty + 1) * step, tx * step:(tx + 1) * step])
                        if png:
                            tiles[(z, bx * k + tx, by * k + ty)] = png
                if z > BLOCK_ZOOM:
                    level = halve(level)
            block_tiles[(bx, by)] = level
        progress(f'population: block row {by + 1}/{n}, {len(tiles)} tiles')
    # Zoom 0-2 from the zoom-3 blocks.
    level = np.zeros((256 * n, 256 * n), dtype=np.float32)
    for (bx, by), d in block_tiles.items():
        level[by * 256:(by + 1) * 256, bx * 256:(bx + 1) * 256] = d
    for z in range(BLOCK_ZOOM - 1, -1, -1):
        level = halve(level)
        k = 2 ** z
        for ty in range(k):
            for tx in range(k):
                png = encode(level[ty * 256:(ty + 1) * 256, tx * 256:(tx + 1) * 256])
                if png:
                    tiles[(z, tx, ty)] = png
    return tiles


def write_pmtiles(tiles, dest, metadata, maxzoom=MAXZOOM):
    from pmtiles.tile import Compression, TileType, zxy_to_tileid
    from pmtiles.writer import Writer
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.name + '.tmp')
    with open(tmp, 'wb') as f:
        w = Writer(f)
        for tid, data in sorted((zxy_to_tileid(z, x, y), data) for (z, x, y), data in tiles.items()):
            w.write_tile(tid, data)
        w.finalize({
            'tile_type': TileType.PNG, 'tile_compression': Compression.NONE,
            'min_zoom': 0, 'max_zoom': maxzoom,
            'min_lon_e7': -1800000000, 'min_lat_e7': int(-MERCATOR_MAX_LAT * 1e7),
            'max_lon_e7': 1800000000, 'max_lat_e7': int(MERCATOR_MAX_LAT * 1e7),
            'center_zoom': 2, 'center_lon_e7': 0, 'center_lat_e7': 200000000,
        }, metadata)
    tmp.rename(dest)


def build(source_path, source_url=None, progress=print):
    source_hash = sha256(source_path)
    if MANIFEST.is_file():
        old = json.loads(MANIFEST.read_text())
        if (old.get('source', {}).get('sha256') == source_hash and old.get('builder') == BUILDER
                and (ROOT / old.get('url', '/missing').lstrip('/')).is_file()):
            progress('population: up to date')
            return old
    with open_source(source_path) as src:
        if src.crs and src.crs.to_epsg() != 4326:
            raise ValueError(f'Expected an EPSG:4326 grid, got {src.crs}')
        tiles = build_tiles(src, progress)
    if not tiles:
        raise RuntimeError('Population build produced no tiles')
    metadata = {
        'name': 'piri population density', 'type': 'raster-dem', 'format': 'png',
        'encoding': {**ENCODING, 'scale': SCALE,
                     'value': 'round(scale * log10(1 + people_per_km2))'},
        'attribution': ATTRIBUTION, 'citation': CITATION, 'epoch': EPOCH, 'license': 'CC BY 4.0',
    }
    with tempfile.TemporaryDirectory(dir=ROOT / 'data') as td:
        tmp = pathlib.Path(td) / 'population.pmtiles'
        write_pmtiles(tiles, tmp, metadata)
        rev = sha256(tmp)[:20]
        final = OUT / rev / 'population.pmtiles'
        final.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(tmp), final)
    doc = {
        'schema': 1, 'builder': BUILDER, 'revision': rev, 'url': f'/data/population/{rev}/population.pmtiles',
        'epoch': EPOCH, 'maxzoom': MAXZOOM, 'tiles': len(tiles),
        'encoding': {**ENCODING, 'scale': SCALE},
        'attribution': ATTRIBUTION, 'citation': CITATION, 'license': 'CC BY 4.0',
        'source': {'name': NAME if source_url else pathlib.Path(source_path).name, 'url': source_url or '', 'sha256': source_hash},
    }
    MANIFEST.write_text(json.dumps(doc, indent=1) + '\n')
    # Keep only the current archive.
    for old_dir in OUT.iterdir():
        if old_dir.is_dir() and old_dir.name != rev:
            shutil.rmtree(old_dir)
    progress(f'population: {len(tiles)} tiles, {final.stat().st_size / 1e6:.1f} MB, revision {rev}')
    return doc


def main():
    a = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    a.add_argument('--source', help='Local GHSL zip or GeoTIFF (default: download the pinned GHSL file)')
    args = a.parse_args()
    if args.source:
        source, url = pathlib.Path(args.source), None
    else:
        source, url = download(URL, CACHE / f'{NAME}_V1_0.zip'), URL
    build(source, url)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:  # deploy keeps the previous layer when this fails
        print(f'population build failed: {e}', file=sys.stderr)
        sys.exit(1)
