#!/usr/bin/env bash
# Prints the JSON that Settings › Kişisel shows as fork info (export as VITE_ORCA_FORK_INFO).
set -euo pipefail
cd "$(dirname "$0")/../../.."
branch="$(git rev-parse --abbrev-ref HEAD)"
commit="$(git rev-parse --short HEAD)"
ahead="$(git rev-list --count HEAD..upstream/main 2>/dev/null || echo null)"
fork="$(git rev-list --count upstream/main..HEAD 2>/dev/null || echo null)"
dirty=false
[ -n "$(git status --porcelain)" ] && dirty=true
built="$(date '+%Y-%m-%d %H:%M')"
build="${ORCA_FORK_BUILD:-null}"
case "${ORCA_LOCAL_BUILD_VERSION:-}" in *-fork.*) published=true ;; *) published=false ;; esac
printf '{"build":%s,"branch":"%s","commit":"%s","upstreamAhead":%s,"forkCommits":%s,"dirty":%s,"published":%s,"builtAt":"%s"}\n' \
  "$build" "$branch" "$commit" "$ahead" "$fork" "$dirty" "$published" "$built"
