#!/usr/bin/env bash
# custom dalının son commit'ini yayınlar: Intel paketi iMac'te, Apple Silicon paketi MacBook'ta derlenir, ikisi tek
# GitHub sürümünde birleşir. Yayınlanan paketi kuranların Orca'sında "güncelleme var" çıkar (src/custom/fork-release).
#   yayinla.sh          yayınlar
#   yayinla.sh --dene   iki paketi derler ve birleştirir, GitHub'a hiçbir şey yüklemez
set -euo pipefail
cd "$(dirname "$0")/../../.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
NODE_MAJOR="$(sed -n 's/^ *"node": "\([0-9]*\).*/\1/p' package.json | head -1)"
export PATH="$(ls -d "$HOME/.nvm/versions/node/v$NODE_MAJOR".* | sort -V | tail -1)/bin:$PATH"
REPO=omerfarukgzr/orca
KOK="$HOME/.cache/orca-yayin"
DENE=""
if [ "${1:-}" = "--dene" ]; then DENE=1; fi
dur() { echo "DURDU: $*" >&2; exit 1; }

SHA="$(git rev-parse custom)"
git fetch -q origin custom
git merge-base --is-ancestor "$SHA" origin/custom || dur "son commit'ler GitHub'da yok, önce custom dalını push'la."
ACIK="$(git status --porcelain)"
if [ -n "$ACIK" ]; then printf 'Commit edilmemiş şu işler pakete girmeyecek:\n%s\n' "$ACIK"; fi

# Numara build-local.sh'ınkiyle aynı sayımdır.
BUILD="$(git rev-list --count --first-parent "177b630183c..$SHA")"
TAG="fork-$BUILD"
BASE="$(gh release view -R stablyai/orca --json tagName -q .tagName)"
VERSION="${BASE#v}-fork.$BUILD"
SON="$(gh release list -R "$REPO" --exclude-drafts -L 100 --json tagName -q '.[].tagName' | sed -n 's/^fork-//p' | sort -n | tail -1)"
if [ -z "$DENE" ] && [ -n "$SON" ] && [ "$BUILD" -le "$SON" ]; then dur "fork-$SON zaten yayında, bu commit ondan yeni değil (fork-$BUILD)."; fi

if [ "$(uname -m)" = "arm64" ]; then ARCH=arm64; DIGER=imac; DIGER_ARCH=x64; else ARCH=x64; DIGER=macbook; DIGER_ARCH=arm64; fi
diger() { mac-sync run "$DIGER" --sure "${SURE:-60}" "$1"; }
diger true >/dev/null 2>&1 || dur "$DIGER cevap vermiyor; iki paket birden çıkmadan yayın yapılmaz."

YUKLE="$TAG"
if [ -n "$DENE" ]; then
  YUKLE=""
elif ! gh release view "$TAG" -R "$REPO" >/dev/null 2>&1; then
  NOT="$(mktemp)"
  {
    echo "## Kurulum"
    echo
    echo "Terminal'e yapıştır:"
    echo
    echo '```sh'
    echo "curl -fsSL https://github.com/$REPO/releases/latest/download/kur.sh | bash"
    echo '```'
    echo
    echo "Sonraki sürümler Orca'nın içinden gelir."
    if [ -n "$SON" ]; then
      echo
      echo "## fork-$SON sürümünden beri"
      echo
      git log --first-parent --format='- %s' "$(git ls-remote origin "refs/tags/fork-$SON" | cut -f1)..$SHA" 2>/dev/null || true
    fi
  } > "$NOT"
  gh release create "$TAG" -R "$REPO" --draft --target "$SHA" --title "Orca $VERSION" --notes-file "$NOT" >/dev/null
fi

echo "=== $VERSION: $ARCH burada, $DIGER_ARCH $DIGER'ta derleniyor ==="
diger "mkdir -p ~/.cache/orca-yayin && cd ~/Developer/kisisel/orca && { git cat-file -e $SHA^{commit} 2>/dev/null || git fetch -q origin custom; } && git show $SHA:src/custom/scripts/yayin-derle.sh > ~/.cache/orca-yayin/derle.sh && rm -f ~/.cache/orca-yayin/sonuc && { nohup bash -c '~/.local/bin/hr kos --sinif agir -- bash ~/.cache/orca-yayin/derle.sh $SHA $VERSION $YUKLE; echo \$? > ~/.cache/orca-yayin/sonuc' > ~/.cache/orca-yayin/derle.log 2>&1 < /dev/null & echo basladi; }" | grep -q basladi || dur "$DIGER'ta derleme başlamadı."

mkdir -p "$KOK"
git show "$SHA:src/custom/scripts/yayin-derle.sh" > "$KOK/derle.sh"
hr kos --sinif agir -- bash "$KOK/derle.sh" "$SHA" "$VERSION" $YUKLE > "$KOK/derle.log" 2>&1 || { tail -20 "$KOK/derle.log"; dur "$ARCH paketi derlenemedi (tamamı: $KOK/derle.log)."; }
echo "=== $ARCH hazır, $DIGER bekleniyor ==="

SONUC=""
for _ in $(seq 120); do
  SONUC="$(diger 'cat ~/.cache/orca-yayin/sonuc 2>/dev/null' 2>/dev/null | tr -dc '0-9' || true)"
  if [ -n "$SONUC" ]; then break; fi
  sleep 20
done
if [ "$SONUC" != 0 ]; then diger 'tail -20 ~/.cache/orca-yayin/derle.log' || true; dur "$DIGER_ARCH paketi derlenemedi ya da 40 dakikada bitmedi."; fi

CIKTI="$KOK/cikti"
diger "cat ~/.cache/orca-yayin/cikti/$DIGER_ARCH.json" | sed -n '/^{/p' > "$CIKTI/$DIGER_ARCH.json"
BIRLESTIR="$KOK/kaynak/config/scripts/desktop-distribution/macos/adhoc-mac-manifests.mjs"
if [ -n "$DENE" ]; then
  node "$BIRLESTIR" merge "$VERSION" "$CIKTI" --skip-remote-check
  echo "=== Deneme bitti, GitHub'a bir şey yüklenmedi: $CIKTI/latest-mac.yml ==="
  exit 0
fi
gh release view "$TAG" -R "$REPO" --json assets > "$CIKTI/assets.json"
node "$BIRLESTIR" merge "$VERSION" "$CIKTI"
git show "$SHA:src/custom/scripts/kur.sh" > "$CIKTI/kur.sh"
gh release upload "$TAG" -R "$REPO" --clobber "$CIKTI/latest-mac.yml" "$CIKTI/kur.sh"
gh release edit "$TAG" -R "$REPO" --draft=false --latest >/dev/null
echo "=== Yayında: https://github.com/$REPO/releases/tag/$TAG ==="
