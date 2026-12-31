#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"

# Upstream builds with the Node major in package.json's engines; its scripts use built-ins older ones lack
# (RegExp.escape). The nvm default may be older, so pick that major here instead of changing the default.
NODE_MAJOR="$(sed -n 's/^ *"node": "\([0-9]*\).*/\1/p' package.json | head -1)"
if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || true)" != "$NODE_MAJOR" ]; then
  NODE_DIR="$(ls -d "$HOME/.nvm/versions/node/v$NODE_MAJOR".* 2>/dev/null | sort -V | tail -1 || true)"
  if [ ! -x "$NODE_DIR/bin/pnpm" ]; then
    echo "HATA: Node $NODE_MAJOR ve pnpm gerekiyor. Kurulum: nvm install $NODE_MAJOR && corepack enable pnpm"
    exit 1
  fi
  export PATH="$NODE_DIR/bin:$PATH"
fi
echo "=== Node $(node -v) ==="
# yayin-derle.sh derlediği kopyanın bağımlılıklarını da ister.
if [ "${ORCA_FORK_INSTALL:-}" = 1 ]; then pnpm install --frozen-lockfile --prefer-offline; fi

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
# Default to this Mac's own CPU: the iMac is Intel (x64), the MacBook Apple Silicon (arm64).
if [ "$(uname -m)" = "arm64" ]; then DEFAULT_ARCH=arm64; else DEFAULT_ARCH=x64; fi
export ORCA_FORK_ARCH="${ORCA_FORK_ARCH:-$DEFAULT_ARCH}"
export pnpm_config_pm_on_fail=ignore
# Upstream bazen worker boyut sınırını birkaç KB aşıyor; yalnız yerel derlemede %10 pay.
export ORCA_LOCAL_BUDGET_SLACK="${ORCA_LOCAL_BUDGET_SLACK:-1.1}"
# Fork build number: first-parent commits since the fork's first commit (177b630), so the same
# commit gets the same number on every Mac (iMac and MacBook compare at a glance; bigger = newer).
# Counted from a fixed commit, not the root: clones are shallow and their depth differs per Mac.
# builds/<n>.txt keeps what went into that build, so "#14'te ne vardı" has an answer.
STATE_DIR="${ORCA_FORK_STATE_DIR:-$HOME/.local/state/orca-fork}"
mkdir -p "$STATE_DIR/builds"
FORK_BASE=177b630183c
if ! git cat-file -e "$FORK_BASE^{commit}" 2>/dev/null; then
  echo "HATA: fork'un ilk commit'i ($FORK_BASE) bu klonda yok; derleme numarası hesaplanamaz. git fetch --deepen=200 deneyin."
  exit 1
fi
BUILD_NUMBER="$(git rev-list --count --first-parent "$FORK_BASE..HEAD")"
export ORCA_FORK_BUILD="$BUILD_NUMBER"
trap 'rm -f "$STATE_DIR/builds/$BUILD_NUMBER.txt"' ERR
{
  echo "derleme #$BUILD_NUMBER  $(date '+%Y-%m-%d %H:%M')"
  echo "dal $(git rev-parse --abbrev-ref HEAD)  commit $(git rev-parse --short HEAD)"
  echo
  echo "== son commit'ler"
  git log --oneline -10
  echo
  echo "== commit edilmemiş değişiklikler"
  git status --short
  echo
  git diff HEAD --stat | tail -1
} > "$STATE_DIR/builds/$BUILD_NUMBER.txt"
echo "=== Fork derleme numarası: #$BUILD_NUMBER ($STATE_DIR/builds/$BUILD_NUMBER.txt) ==="
export VITE_ORCA_FORK_INFO="$(bash src/custom/scripts/fork-info-env.sh)"
echo "=== Fork bilgisi: $VITE_ORCA_FORK_INFO ==="
export PATH="$HOME/.cargo/bin:$PATH"

# Ana uygulama ve içindeki yardımcılar (terminal host, computer use) aynı sertifikayla
# imzalanmalı. CSC_NAME boşken electron-builder ana uygulamaya "Apple Development",
# yardımcılara "Apple Distribution" seçiyor; imzalar ayrışınca macOS Tam Disk Erişimi gibi
# izinleri tutmuyor ve her klasörü ayrı soruyor. Sabit sertifika her yeni pakette aynı
# designated requirement'ı verir, böylece izinler paketten pakete korunur.
export CSC_NAME="${CSC_NAME:-omerfarukgezerr857@gmail.com (U5KCXQC6X3)}"
if ! security find-identity -v -p codesigning | grep -qF "$CSC_NAME"; then
  echo "HATA: imza sertifikası bulunamadı: $CSC_NAME"
  exit 1
fi
echo "=== İmza sertifikası: $CSC_NAME ==="

if ! command -v cargo >/dev/null 2>&1; then
  echo "HATA: build:mac için Rust (cargo) gerekiyor (orca-terminal-host). Kurulum: curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh"
  exit 1
fi

# The desktop package embeds the mobile web app, whose dependencies live in mobile/'s own
# workspace; the root install does not reach them (upstream CI installs them separately).
echo "=== mobile/ bağımlılıkları ==="
pnpm -C mobile install --frozen-lockfile --prefer-offline

if [ "$ORCA_FORK_ARCH" = "x64" ]; then
  # Intel Macs have no tsrs, so upstream's typecheck falls back to bun, which reports every
  # src/custom file as TS6307 (no tsconfig lists src/custom; tsrs tolerates that). The same
  # commit is typechecked on the Apple Silicon Mac, so the Intel build runs build:mac without it.
  echo "=== Intel: tip kontrolü atlanıyor (Apple Silicon derlemesinde yapılıyor) ==="
  pnpm run build:desktop:assets
  pnpm run build:native
  pnpm run ensure:electron-runtime
  node config/scripts/desktop-distribution/macos/build-mac-local.mjs
else
  pnpm run build:mac
fi

# Paket çıkınca imzaların gerçekten tek sertifikada birleştiğini doğrula.
# electron-builder writes x64 to dist/mac and every other arch to dist/mac-<arch>.
if [ "$ORCA_FORK_ARCH" = "x64" ]; then APP="dist/mac/Orca.app"; else APP="dist/mac-${ORCA_FORK_ARCH}/Orca.app"; fi
leaf() {
  local out
  out="$(codesign -dvv "$1" 2>&1 || true)"
  printf '%s\n' "$out" | sed -n 's/^Authority=//p' | head -1
}
APP_LEAF="$(leaf "$APP")"
echo "=== İmza kontrolü: $APP_LEAF ==="
for helper in "$APP"/Contents/Helpers/*.app; do
  [ -e "$helper" ] || continue
  if [ "$(leaf "$helper")" != "$APP_LEAF" ]; then
    echo "HATA: $(basename "$helper") başka sertifikayla imzalı: $(leaf "$helper")"
    exit 1
  fi
done
