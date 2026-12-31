#!/usr/bin/env bash
# Bir commit'i bu Mac'in işlemcisi için yayın paketi (dmg + zip) olarak derler; etiket verilirse GitHub'daki
# taslağa yükler. yayinla.sh iki Mac'te birer kez çağırır: yayin-derle.sh <commit> <sürüm> [etiket]
set -euo pipefail
SHA="$1"
VERSION="$2"
TAG="${3:-}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"

# Ayrı kopyada derlenir: asıl depoda o an açık olan commit edilmemiş işler pakete girmez, derleme de onları bozmaz.
KOK="$HOME/.cache/orca-yayin"
KAYNAK="$KOK/kaynak"
if [ ! -d "$KAYNAK/.git" ]; then
  mkdir -p "$KOK"
  cp -Rc "${ORCA_FORK_DIR:-$HOME/Developer/kisisel/orca}" "$KAYNAK"
  # Swift'in modül önbelleği klasörün eski yolunu saklar, taşınınca derleme durur.
  rm -rf "$KAYNAK/native/computer-use-macos/.build"
fi
cd "$KAYNAK"
git cat-file -e "$SHA^{commit}" 2>/dev/null || git fetch -q origin custom
git checkout -q -f -B custom "$SHA"
git clean -fdq
rm -rf dist

if [ "$(uname -m)" = "arm64" ]; then ARCH=arm64; else ARCH=x64; fi
env -u ORCA_TAB_ID \
  ORCA_FORK_ARCH="$ARCH" \
  ORCA_FORK_BASE_VERSION="${VERSION%%-*}" \
  ORCA_FORK_INSTALL=1 \
  ORCA_FORK_STATE_DIR="$KOK/durum" \
  ORCA_FORK_TARGETS="dmg zip" \
  ORCA_LOCAL_BUILD_VERSION="$VERSION" \
  bash src/custom/scripts/build-local.sh

NODE_MAJOR="$(sed -n 's/^ *"node": "\([0-9]*\).*/\1/p' package.json | head -1)"
export PATH="$(ls -d "$HOME/.nvm/versions/node/v$NODE_MAJOR".* | sort -V | tail -1)/bin:$PATH"
node config/scripts/desktop-distribution/macos/adhoc-mac-manifests.mjs stage "$ARCH" "$VERSION" dist "$KOK/cikti"
if [ -n "$TAG" ]; then
  cd dist
  tr '\n' '\0' < "$KOK/cikti/$ARCH-assets.txt" | xargs -0 gh release upload "$TAG" -R omerfarukgzr/orca --clobber
fi
echo "=== $ARCH paketi hazır: $VERSION ==="
