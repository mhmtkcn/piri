#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p vendor/pmtiles
if [ ! -s vendor/pmtiles/LICENSE ] || [ ! -s vendor/pmtiles/pmtiles.js ] || ! grep -qx 4.5.0 vendor/pmtiles/VERSION 2>/dev/null; then
 T=$(mktemp -d)
 trap 'rm -rf "$T"' EXIT
 npm pack pmtiles@4.5.0 --ignore-scripts --pack-destination "$T" >/dev/null
 tar -xzf "$T/pmtiles-4.5.0.tgz" -C "$T"
 install -m644 "$T/package/dist/pmtiles.js" vendor/pmtiles/pmtiles.js
 LICENSE=$(find "$T/package" -maxdepth 1 -iname 'license*' -type f | head -n1)
 if [ -n "$LICENSE" ]; then
  install -m644 "$LICENSE" vendor/pmtiles/LICENSE
 else
  install -m644 licenses/PMTiles-4.5.0.txt vendor/pmtiles/LICENSE
 fi
 echo 4.5.0 > vendor/pmtiles/VERSION
fi
