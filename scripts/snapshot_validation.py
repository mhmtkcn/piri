"""Source snapshot quality gates; bad updates must not replace good snapshots."""
import math
from collections import Counter


def coordinate(p):
    if (not isinstance(p, list) or len(p) < 2 or
        any(type(x) not in (int, float) or not math.isfinite(x) for x in p) or
        abs(p[0]) > 180 or abs(p[1]) > 90):
        raise ValueError('Invalid coordinate')


def geometry(g):
    if not isinstance(g, dict):
        raise ValueError('Invalid geometry')
    kind, coords = g.get('type'), g.get('coordinates')
    if kind == 'Point':
        coordinate(coords)
        return
    lines = [coords] if kind == 'LineString' else coords if kind == 'MultiLineString' else None
    if not isinstance(lines, list) or not lines:
        raise ValueError('Unsupported or empty geometry')
    for line in lines:
        if not isinstance(line, list) or len(line) < 2:
            raise ValueError('Invalid line geometry')
        for p in line:
            coordinate(p)


def validate_snapshot(new, previous):
    if not isinstance(new, list) or not new:
        raise ValueError('Empty or invalid snapshot')
    if previous and len(new) < len(previous) * .7:
        raise ValueError('Snapshot lost more than 30% of records; review before replacing')
    seen = set()
    for f in new:
        if not isinstance(f, dict) or f.get('type') != 'Feature' or not isinstance(f.get('properties'), dict):
            raise ValueError('Invalid GeoJSON feature')
        ident = f['properties'].get('id')
        if type(ident) not in (int, str) or not str(ident).strip():
            raise ValueError('Missing or invalid feature ID')
        ident = str(ident)
        if ident in seen:
            raise ValueError('Duplicate feature ID: ' + ident)
        seen.add(ident)
        geometry(f.get('geometry'))
    def regions(rows):
        return Counter(str(f.get('properties', {}).get('country')) for f in rows
                       if f.get('properties', {}).get('country'))
    before, after = regions(previous), regions(new)
    for key, count in before.items():
        if count >= 10 and after[key] < count * .5:
            raise ValueError('Regional coverage loss: ' + key)
    for field in ('name','country','org','landing_ids','facs'):
        old = sum(bool(f.get('properties', {}).get(field)) for f in previous)
        current = sum(bool(f['properties'].get(field)) for f in new)
        if old >= 20 and current < old * .5:
            raise ValueError('Field coverage loss: ' + field)
    return new


def validate_links(records, targets, field):
    ids = {str(f['properties']['id']) for f in targets}
    for f in records:
        values = f['properties'].get(field) or []
        if isinstance(values, str):
            values = values.split(',')
        if not isinstance(values, list):
            raise ValueError('Invalid relationship field: ' + field)
        missing = [str(v) for v in values if str(v).strip() and str(v) not in ids]
        if missing:
            raise ValueError('Broken ' + field + ' relationship: ' + ', '.join(missing[:5]))
