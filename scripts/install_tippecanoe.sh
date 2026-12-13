#!/usr/bin/env bash
# Install pinned builder in the local build cache, not the public web root.
set -euo pipefail
cd "$(dirname "$0")/.."
B="$PWD/.tile-tools"
if [ ! -x "$B/tippecanoe" ]; then
 mkdir -p "$B"
 T=$(mktemp -d)
 trap 'rm -rf "$T"' EXIT
 git clone --quiet --depth 1 --branch 2.79.0 https://github.com/felt/tippecanoe.git "$T/tippecanoe"
 make -C "$T/tippecanoe" -j2 tippecanoe >&2
 install -m755 "$T/tippecanoe/tippecanoe" "$B/tippecanoe"
fi
printf '%s\n' "$B/tippecanoe"
