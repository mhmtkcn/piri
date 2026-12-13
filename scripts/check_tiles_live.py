#!/usr/bin/env python3
"""Check that the deployed site really serves vector tiles, not only the GeoJSON fallback.

Visitors never notice the fallback, which is the point of it. This check is for the
person deploying: it exits non-zero when the live site would fall back, and says why.
"""
import argparse, json, pathlib, re, sys, urllib.error, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
KEYS = ('cables', 'landing', 'facilities', 'ixps', 'fibre')
AGENT = {'User-Agent': 'PIRI-tile-check/1'}


def request(url, headers=None, limit=64_000_000):
    req = urllib.request.Request(url, headers={**AGENT, **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            # Read at most one byte past the limit; callers judge the size.
            return res.status, res.headers, res.read(limit + 1)
    except urllib.error.HTTPError as e:
        return e.code, e.headers, b''


def check(base, expect=None):
    """Return a list of problems; empty means the live site serves tiles."""
    problems = []
    status, _, body = request(base + 'data/tile-manifest.json', {'Cache-Control': 'no-cache'})
    if status != 200:
        return [f'tile-manifest.json returned HTTP {status}']
    try:
        manifest = json.loads(body)
    except ValueError:
        return ['tile-manifest.json is not valid JSON']
    revision = manifest.get('revision')
    if manifest.get('schema') != 1 or not isinstance(revision, str) or not re.fullmatch(r'[a-f0-9]{20}', revision):
        return ['tile-manifest.json has an unexpected schema or revision']
    prefix = f'/data/tiled/{revision}/'
    if manifest.get('catalog') != prefix + 'catalog.json' or manifest.get('layers') != {k: prefix + k + '.pmtiles' for k in KEYS}:
        return ['tile-manifest.json paths do not match its revision']
    if expect and revision != expect:
        problems.append(f'live revision {revision} differs from this checkout ({expect}); the deploy may not have published the new tiles')

    status, _, body = request(base + manifest['catalog'].lstrip('/'))
    if status != 200:
        problems.append(f'catalog.json returned HTTP {status}')
    else:
        try:
            catalog = json.loads(body)
            missing = [k for k in KEYS if not isinstance(catalog.get(k, {}).get('features'), list)]
            if missing:
                problems.append('catalog.json is missing layers: ' + ', '.join(missing))
        except ValueError:
            problems.append('catalog.json is not valid JSON')

    for key in KEYS:
        url = base + manifest['layers'][key].lstrip('/')
        status, headers, body = request(url, {'Range': 'bytes=0-126', 'Accept-Encoding': 'identity'}, limit=127)
        content_range = headers.get('Content-Range', '') if headers else ''
        encoding = (headers.get('Content-Encoding', '') if headers else '') or 'identity'
        if status != 206:
            problems.append(f'{key}.pmtiles: expected HTTP 206 for a range request, got {status}')
        elif not re.fullmatch(r'bytes 0-126/\d+', content_range):
            problems.append(f'{key}.pmtiles: unexpected Content-Range "{content_range}"')
        elif encoding != 'identity':
            problems.append(f'{key}.pmtiles: served with Content-Encoding {encoding}; archives must not be compressed')
        elif len(body) != 127 or body[:7] != b'PMTiles' or body[7] != 3:
            problems.append(f'{key}.pmtiles: not a PMTiles v3 archive')

    status, _, _ = request(base + 'vendor/pmtiles/pmtiles.js')
    if status != 200:
        problems.append(f'vendor/pmtiles/pmtiles.js returned HTTP {status}')
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--url', default='https://piri.akcin.net/')
    parser.add_argument('--expect-local', action='store_true',
                        help='also require the live revision to match data/tile-manifest.json in this checkout')
    args = parser.parse_args()
    base = args.url.rstrip('/') + '/'
    expect = None
    if args.expect_local:
        local = ROOT / 'data' / 'tile-manifest.json'
        expect = json.loads(local.read_text()).get('revision') if local.is_file() else None
    try:
        problems = check(base, expect)
    except (urllib.error.URLError, OSError) as e:
        problems = [f'could not reach the site: {getattr(e, "reason", e)}']
    if problems:
        print('Vector tiles are NOT live at ' + base + ' (visitors get the GeoJSON fallback):', file=sys.stderr)
        for p in problems:
            print('  - ' + p, file=sys.stderr)
        raise SystemExit(1)
    print('Vector tiles live at ' + base)


if __name__ == '__main__':
    main()
