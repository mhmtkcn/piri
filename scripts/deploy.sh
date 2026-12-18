#!/usr/bin/env bash
# Build and validate before atomically publishing the static Caddy web root.
set -euo pipefail
cd "$(dirname "$0")/.."
# Serialize builds sharing this checkout, including generated data and manifests.
exec 9>"$(git rev-parse --git-path piri-deploy.lock)"
flock -x 9
bash scripts/vendor_world.sh
python3 scripts/build.py
python3 scripts/canonical.py
python3 scripts/network_search.py
if [ "${PIRI_ENABLE_TILES:-1}" = 1 ]; then
  if bash scripts/vendor_tiles.sh && BUILDER=$(bash scripts/install_tippecanoe.sh) && python3 scripts/build_tiles.py --tippecanoe "$BUILDER" && python3 scripts/verify_tiles.py; then
    echo 'Progressive vector tiles ready'
  else
    rm -f data/tile-manifest.json
    if [ "${PIRI_TILES_STRICT:-1}" = 1 ]; then
      echo 'Tile build/validation failed; live release unchanged' >&2
      exit 1
    fi
    echo 'Warning: tile build failed; explicit GeoJSON fallback permitted' >&2
  fi
else
  rm -f data/tile-manifest.json
fi
if [ "${PIRI_INSTALL_EARTH:-1}" = 1 ]; then python3 scripts/world_imagery.py || echo "Warning: one or more world tile caches could not be installed; existing caches retained" >&2; fi
# Population density (GHSL). Downloads about 450 MB once, then rebuilds only when the source or builder changes.
# A failure keeps the previous layer; with no layer at all the site simply hides the toggle.
if [ "${PIRI_ENABLE_POPULATION:-1}" = 1 ]; then
  if ! python3 -c 'import rasterio, pmtiles, PIL' 2>/dev/null; then
    echo "Warning: population layer skipped; install its build tools with: python3 -m pip install --user -r requirements-population.txt" >&2
  elif ! { bash scripts/vendor_tiles.sh && python3 scripts/population.py; }; then
    echo "Warning: population layer not rebuilt; the existing layer, if any, is kept" >&2
  fi
fi
python3 scripts/performance.py --compress
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
python3 scripts/public_assets.py "$STAGE"
python3 scripts/dataset_manifest.py "$STAGE"
python3 scripts/health.py "$STAGE"
# Stamp the staged HTML, never edit the published root in place.
V=$(cat css/*.css js/*.js | sha256sum | cut -c1-10)
sed -i -E "s#((css|js)/[A-Za-z0-9_-]+\.(css|js))\?v=[0-9a-f]+#\1?v=$V#g" "$STAGE/index.html"
ARGS=()
if [ "${PIRI_TILES_STRICT:-1}" != 1 ]; then ARGS+=(--allow-tile-fallback); fi
sudo python3 scripts/publish_release.py "$STAGE" --url "${PIRI_PUBLIC_URL:-https://piri.akcin.net/}" "${ARGS[@]}"
