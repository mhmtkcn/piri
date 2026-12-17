#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if grep -qx 5.24.2 vendor/maplibre-gl/VERSION 2>/dev/null; then exit 0; fi
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
npm pack maplibre-gl@5.24.2 --ignore-scripts --pack-destination "$T" >/dev/null
tar -xzf "$T/maplibre-gl-5.24.2.tgz" -C "$T"
for name in maplibre-gl.js maplibre-gl.css; do install -m644 "$T/package/dist/$name" "vendor/maplibre-gl/$name"; done
install -m644 "$T/package/LICENSE.txt" vendor/maplibre-gl/LICENSE.txt
echo 5.24.2 > vendor/maplibre-gl/VERSION
