"""Minimal Mapbox Vector Tile (MVT) decoder, standard library only.

Decodes LineString / MultiLineString features to lon/lat coordinates.
Spec: https://github.com/mapbox/vector-tile-spec/tree/master/2.1
"""
import math


def _varint(buf, i):
    shift = result = 0
    while True:
        b = buf[i]
        i += 1
        result |= (b & 0x7F) << shift
        if not b & 0x80:
            return result, i
        shift += 7


def _fields(buf):
    """Yield (field_number, wire_type, value) for one protobuf message."""
    i, n = 0, len(buf)
    while i < n:
        key, i = _varint(buf, i)
        field, wire = key >> 3, key & 7
        if wire == 0:
            val, i = _varint(buf, i)
        elif wire == 1:
            val, i = buf[i:i + 8], i + 8
        elif wire == 2:
            ln, i = _varint(buf, i)
            val, i = buf[i:i + ln], i + ln
        elif wire == 5:
            val, i = buf[i:i + 4], i + 4
        else:
            raise ValueError(f"unsupported wire type {wire}")
        yield field, wire, val


def _packed(buf):
    out, i = [], 0
    while i < len(buf):
        v, i = _varint(buf, i)
        out.append(v)
    return out


def _zigzag(n):
    return (n >> 1) ^ -(n & 1)


def _value(buf):
    import struct
    for field, _, val in _fields(buf):
        if field == 1:
            return bytes(val).decode("utf-8", "replace")
        if field == 2:
            return struct.unpack("<f", val)[0]
        if field == 3:
            return struct.unpack("<d", val)[0]
        if field in (4, 5):
            return val
        if field == 6:
            return _zigzag(val)
        if field == 7:
            return bool(val)
    return None


def _lines(cmds):
    """Decode geometry commands into lists of (x, y) tile coordinates."""
    lines, cur, x, y, i = [], [], 0, 0, 0
    while i < len(cmds):
        cmd, count = cmds[i] & 7, cmds[i] >> 3
        i += 1
        if cmd == 7:  # ClosePath
            if cur:
                cur.append(cur[0])
            continue
        for _ in range(count):
            x += _zigzag(cmds[i])
            y += _zigzag(cmds[i + 1])
            i += 2
            if cmd == 1:  # MoveTo
                if len(cur) > 1:
                    lines.append(cur)
                cur = [(x, y)]
            else:  # LineTo
                cur.append((x, y))
    if len(cur) > 1:
        lines.append(cur)
    return lines


def decode(data, z, tx, ty, layer_name=None):
    """Return GeoJSON-like features (dicts) for line features in a tile."""
    feats = []
    for field, _, layer in _fields(data):
        if field != 3:
            continue
        name, keys, values, raw, extent = None, [], [], [], 4096
        for f, _, v in _fields(layer):
            if f == 1:
                name = bytes(v).decode()
            elif f == 2:
                raw.append(v)
            elif f == 3:
                keys.append(bytes(v).decode())
            elif f == 4:
                values.append(_value(v))
            elif f == 5:
                extent = v
        if layer_name and name != layer_name:
            continue
        size = extent * 2 ** z
        for fbuf in raw:
            tags, gtype, geom = [], 0, []
            for f, _, v in _fields(fbuf):
                if f == 2:
                    tags = _packed(v)
                elif f == 3:
                    gtype = v
                elif f == 4:
                    geom = _packed(v)
            if gtype != 2:  # lines only
                continue
            props = {keys[tags[k]]: values[tags[k + 1]] for k in range(0, len(tags) - 1, 2)}
            coords = []
            for line in _lines(geom):
                pts = []
                for px, py in line:
                    gx, gy = tx * extent + px, ty * extent + py
                    lon = gx / size * 360 - 180
                    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * gy / size))))
                    pts.append((lon, lat))
                coords.append(pts)
            feats.append({"properties": props, "lines": coords})
    return feats


def tile_range(bounds, z):
    """Tile x/y ranges covering (west, south, east, north) at zoom z."""
    w, s, e, n = bounds
    def tx(lon):
        return int((lon + 180) / 360 * 2 ** z)
    def ty(lat):
        r = math.radians(lat)
        return int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * 2 ** z)
    return range(tx(w), tx(e) + 1), range(ty(n), ty(s) + 1)
