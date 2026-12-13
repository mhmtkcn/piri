#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p vendor/pmtiles
if [ ! -s vendor/pmtiles/LICENSE ] || [ ! -s vendor/pmtiles/pmtiles.js ] || ! grep -qx 4.5.0 vendor/pmtiles/VERSION 2>/dev/null; then
 T=$(mktemp -d)
 trap 'rm -rf "$T"' EXIT
 if command -v npm >/dev/null 2>&1; then
  npm pack pmtiles@4.5.0 --ignore-scripts --pack-destination "$T" >/dev/null
 else
  # No npm (e.g. the production server): fetch the same tarball and check it
  # against the integrity hash the npm registry publishes for 4.5.0.
  curl -fsSL --proto '=https' --max-time 60 -o "$T/pmtiles-4.5.0.tgz" https://registry.npmjs.org/pmtiles/-/pmtiles-4.5.0.tgz
  GOT="sha512-$(openssl dgst -sha512 -binary "$T/pmtiles-4.5.0.tgz" | base64 -w0)"
  [ "$GOT" = "sha512-CBeD4SoUluFziGdy/8k7FOjQxQy486n+929W/tWophauvMICpkZ26vGBWhDt/6b1FZQWNaf4jFdT/5+q0Wii5w==" ] || { echo "pmtiles tarball checksum mismatch" >&2; exit 1; }
 fi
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
