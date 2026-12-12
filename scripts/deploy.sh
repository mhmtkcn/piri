#!/usr/bin/env bash
# Copy the static site to /var/www/piri (served by Caddy as piri.akcin.net).
set -euo pipefail
cd "$(dirname "$0")/.."
sudo mkdir -p /var/www/piri
sudo rsync -a --delete \
  --include='/index.html' --include='/favicon.ico' --include='/icon.svg' \
  --include='/apple-touch-icon.png' --include='/robots.txt' --include='/sitemap.xml' \
  --include='/css/***' --include='/js/***' --include='/data/***' \
  --exclude='*' ./ /var/www/piri/
sudo chown -R root:root /var/www/piri
echo "deployed to /var/www/piri"
