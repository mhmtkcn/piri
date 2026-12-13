#!/usr/bin/env bash
# Copy the static site to /var/www/piri (served by Caddy as piri.akcin.net).
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/vendor_world.sh
python3 scripts/build.py
if [ "${PIRI_ENABLE_TILES:-1}" = 1 ]; then
  if bash scripts/vendor_tiles.sh && BUILDER=$(bash scripts/install_tippecanoe.sh) && python3 scripts/build_tiles.py --tippecanoe "$BUILDER"; then echo 'Progressive vector tiles ready'; else rm -f data/tile-manifest.json; echo 'Warning: vector tile build failed; GeoJSON fallback retained' >&2; fi
else rm -f data/tile-manifest.json; fi
if [ "${PIRI_INSTALL_EARTH:-1}" = 1 ]; then python3 scripts/world_imagery.py || echo "Warning: one or more world tile caches could not be installed; existing caches retained" >&2; fi
python3 scripts/performance.py --compress
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
python3 scripts/public_assets.py "$STAGE"
sudo mkdir -p /var/www/piri
# This is the dedicated PIRI web root. Unknown files are intentionally excluded
# from the staged release and removed from the public root, not from source.
sudo rsync -a --delete "$STAGE/" /var/www/piri/
# Stamp asset URLs with a content hash so browsers fetch each release fresh.
V=$(cat css/*.css js/*.js | sha256sum | cut -c1-10)
sudo sed -i -E "s#((css|js)/[A-Za-z0-9_-]+\.(css|js))\?v=[0-9a-f]+#\1?v=$V#g" /var/www/piri/index.html
sudo chown -R root:root /var/www/piri
echo "deployed to /var/www/piri"
