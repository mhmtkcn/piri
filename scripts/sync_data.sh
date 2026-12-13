#!/usr/bin/env bash
# Run from the installed, trusted application checkout; fetch data only.
set -euo pipefail
cd "$(dirname "$0")/.."
GROUP="${1:-world}"
case "$GROUP" in world|network|core) ;; *) echo "Usage: sync_data.sh world|network|core" >&2; exit 2;; esac
exec 9>"$(git rev-parse --git-path piri-deploy.lock)"
flock -x 9
git fetch --quiet origin main:refs/remotes/origin/main
REF=$(git rev-parse refs/remotes/origin/main)
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
ARGS=()
if [ "$GROUP" = core ] && [ -f /var/www/piri/data/tile-manifest.json ]; then
  # Never build/install software from the data sync; use existing pinned builder.
  BUILDER="$PWD/.tile-tools/tippecanoe"
  [ -x "$BUILDER" ] || { echo "Install the pinned tile builder through a full deployment first" >&2; exit 1; }
  ARGS+=(--tippecanoe "$BUILDER")
fi
python3 scripts/sync_data.py prepare "$GROUP" "$STAGE" --ref "$REF" "${ARGS[@]}"
if [ -f "$STAGE/plan.json" ]; then
  sudo -n python3 scripts/sync_data.py publish "$STAGE" --url "${PIRI_PUBLIC_URL:-https://piri.akcin.net/}"
fi
