#!/usr/bin/env python3
"""Draw og.png (1200x630), the social/search preview, from piri's own data."""
import json, pathlib
from PIL import Image, ImageDraw, ImageFont
ROOT = pathlib.Path(__file__).resolve().parents[1]
W, H, S = 1200, 630, 2                      # draw at 2x, then downsample
img = Image.new('RGB', (W*S, H*S), '#0b1020'); d = ImageDraw.Draw(img, 'RGBA')
def xy(lon, lat):                            # equirectangular, lat 78..-58
    return ((lon + 180) / 360 * W * S, (78 - lat) / 136 * H * S)
def load(n): return json.loads((ROOT/'data'/n).read_text())['features']
for f in load('fibre.geojson'):
    g = f['geometry']; lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
    for ln in lines: d.line([xy(*p[:2]) for p in ln], fill=(255,153,51,150), width=S)
for f in load('cables.geojson'):
    g = f['geometry']; lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
    c = f['properties'].get('color') or '#2dd4bf'; rgb = tuple(int(c.lstrip('#')[i:i+2], 16) for i in (0, 2, 4))
    for ln in lines:
        pts = [xy(*p[:2]) for p in ln]
        for a, b in zip(pts, pts[1:]):        # skip antimeridian jumps
            if abs(a[0]-b[0]) < W*S/2: d.line([a, b], fill=rgb+(190,), width=S)
for f in load('facilities.geojson'):
    x, y = xy(*f['geometry']['coordinates'][:2]); r = 1.6*S
    d.ellipse([x-r, y-r, x+r, y+r], fill=(129,140,248,200))
img = img.resize((W, H), Image.LANCZOS); d = ImageDraw.Draw(img, 'RGBA')
d.rectangle([0, H-150, W, H], fill=(11,16,32,225))
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans'
d.text((48, H-138), 'piri', font=ImageFont.truetype(F+'-Bold.ttf', 64), fill='#ffffff')
d.text((200, H-118), 'An open map of the internet', font=ImageFont.truetype(F+'.ttf', 34), fill='#e2e8f0')
n = {k: len(load(v)) for k, v in [('c','cables.geojson'),('f','facilities.geojson'),('i','ixps.geojson'),('a','fibre.geojson')]}
d.text((50, H-58), f"{n['c']:,} subsea cables · {n['f']:,} data centers · {n['i']:,} internet exchanges · {n['a']} African fibre networks",
       font=ImageFont.truetype(F+'.ttf', 22), fill='#94a3b8')
d.text((W-245, H-118), 'piri.akcin.net', font=ImageFont.truetype(F+'.ttf', 28), fill='#2dd4bf')
img.quantize(colors=256, method=Image.Quantize.MEDIANCUT).save(ROOT/'og.png', optimize=True); print('og.png', (ROOT/'og.png').stat().st_size//1024, 'KiB')
