#!/usr/bin/env bash
# Copy the static site to /var/www/piri (served by Caddy as piri.akcin.net).
set -euo pipefail
cd "$(dirname "$0")/.."
bash scripts/vendor_world.sh
python3 scripts/build.py
if [ "${PIRI_INSTALL_EARTH:-1}" = 1 ]; then python3 scripts/world_imagery.py || echo "Warning: one or more world tile caches could not be installed; existing caches retained" >&2; fi
python3 scripts/performance.py --compress
sudo mkdir -p /var/www/piri
sudo rsync -a --delete \
  --include='/index.html' --include='/favicon.ico' --include='/icon.svg' \
  --include='/apple-touch-icon.png' --include='/robots.txt' --include='/sitemap.xml' \
  --include='/build.json' --include='/web/' --include='/web/credits.html' \
  --include='/css/***' --include='/js/***' --include='/data/***' --include='/vendor/***' \
  --exclude='*' ./ /var/www/piri/
# Stamp asset URLs with a content hash so browsers fetch each release fresh.
V=$(cat css/style.css js/app.js js/world.js js/city.js | sha256sum | cut -c1-10)
sudo sed -i -E "s#(css/style\.css|js/app\.js|js/world\.js|js/city\.js)\?v=[0-9a-f]+#\1?v=$V#g" /var/www/piri/index.html
sudo chown -R root:root /var/www/piri
echo "deployed to /var/www/piri"
