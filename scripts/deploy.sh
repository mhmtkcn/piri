#!/usr/bin/env bash
# Copy the static site to /var/www/piri (served by Caddy as piri.akcin.net).
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/vendor_world.sh
python3 scripts/build.py
TILES_FAILED=0
if [ "${PIRI_ENABLE_TILES:-1}" = 1 ]; then
  if bash scripts/vendor_tiles.sh && BUILDER=$(bash scripts/install_tippecanoe.sh) && python3 scripts/build_tiles.py --tippecanoe "$BUILDER"; then echo 'Progressive vector tiles ready'; else TILES_FAILED=1; rm -f data/tile-manifest.json; echo 'Warning: vector tile build failed; GeoJSON fallback retained' >&2; fi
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
# The GeoJSON fallback keeps the site working, so a broken tile build is easy to miss.
# Check the live site and fail loudly (non-zero exit) when tiles are not being served.
# Set PIRI_TILES_STRICT=0 to only warn, PIRI_PUBLIC_URL to check another address.
if [ "${PIRI_ENABLE_TILES:-1}" = 1 ]; then
  if [ "$TILES_FAILED" = 0 ] && python3 scripts/check_tiles_live.py --url "${PIRI_PUBLIC_URL:-https://piri.akcin.net/}" --expect-local; then :
  else
    echo '############################################################' >&2
    echo '# VECTOR TILES ARE NOT LIVE: visitors get the GeoJSON fallback.' >&2
    [ "$TILES_FAILED" = 1 ] && echo '# The tile build failed earlier in this deploy; see the warning above.' >&2
    echo '############################################################' >&2
    [ "${PIRI_TILES_STRICT:-1}" = 1 ] && exit 1
  fi
fi
