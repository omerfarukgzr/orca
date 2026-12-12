#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"

echo "=== CUSTOM-HOOK sayımı ==="
rg -n "CUSTOM-HOOK" src/ config/ || true

BASE_VERSION="${ORCA_FORK_BASE_VERSION:-}"
if [ -z "$BASE_VERSION" ] && command -v gh >/dev/null 2>&1; then
  TAG="$(gh release view --repo stablyai/orca --json tagName -q .tagName 2>/dev/null || true)"
  BASE_VERSION="${TAG#v}"
fi
if [ -z "$BASE_VERSION" ]; then
  BASE_VERSION="1.4.305"
fi

echo "=== Hedef sürüm tabanı: $BASE_VERSION ==="
export ORCA_FORK_BASE_VERSION="$BASE_VERSION"
export ORCA_FORK_ARCH="${ORCA_FORK_ARCH:-arm64}"
export pnpm_config_pm_on_fail=ignore
# Upstream bazen worker boyut sınırını birkaç KB aşıyor; yalnız yerel derlemede %10 pay.
export ORCA_LOCAL_BUDGET_SLACK="${ORCA_LOCAL_BUDGET_SLACK:-1.1}"
export VITE_ORCA_FORK_INFO="$(bash src/custom/scripts/fork-info-env.sh)"
echo "=== Fork bilgisi: $VITE_ORCA_FORK_INFO ==="
export PATH="$HOME/.cargo/bin:$PATH"

if ! command -v cargo >/dev/null 2>&1; then
  echo "HATA: build:mac için Rust (cargo) gerekiyor (orca-terminal-host). Kurulum: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
  exit 1
fi

pnpm run build:mac
