#!/usr/bin/env bash
set -euo pipefail
# Never force push. If main advances, rebase our snapshot commit and retry.
for attempt in 1 2 3 4 5; do
  git fetch origin main
  git rebase origin/main
  if git push origin HEAD:main; then exit 0; fi
  sleep "$((attempt*2))"
done
echo 'Snapshot push failed after five attempts' >&2
exit 1
