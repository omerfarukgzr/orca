#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"

git fetch upstream --tags
LATEST_TAG="$(git tag -l 'v*' --sort=-v:refname | head -n 1)"
echo "Son upstream tag: ${LATEST_TAG:-yok}"
echo "CUSTOM-HOOK noktaları:"
rg -n "CUSTOM-HOOK" src/ config/ || true
echo ""
echo "Güncelleme için:"
echo "  git checkout main && git merge --ff-only upstream/main"
echo "  git checkout custom && git rebase ${LATEST_TAG:-upstream/main}"
