#!/bin/bash
# Bu fork'un Orca dışı araçlarını kurar. Dosyalar kopyalanmaz, depodaki asıllarına symlink verilir;
# depoyu güncelleyince araçlar da güncellenir. Tekrar çalıştırmak güvenlidir.
#
#   ./install.sh            hepsini kur
#   ./install.sh devir      yalnız orca-devret + orca-devir skill'i
#   ./install.sh open       yalnız open ara betiği
#   ./install.sh hesap      yalnız Claude hesap geçiş onayı (launchd)
#   ./install.sh eklenti    yalnız Orca eklentileri (sesli-mod, ikon-temasi)
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DST="$HOME/.local/bin"
SKILL_DST="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/skills"
LABEL="com.orca-custom.claude-hesap-onay"

# Hedefte gerçek bir dosya varsa ezmez, .yedek adıyla kenara alır.
bagla() {
  local kaynak="$1" hedef="$2"
  mkdir -p "$(dirname "$hedef")"
  if [ -L "$hedef" ]; then
    rm "$hedef"
  elif [ -e "$hedef" ]; then
    mv "$hedef" "$hedef.yedek"
    echo "  eski $hedef → $hedef.yedek"
  fi
  ln -s "$kaynak" "$hedef"
  echo "  $hedef → $kaynak"
}

kur_devir() {
  echo "devir:"
  bagla "$DIR/bin/orca-devret" "$BIN_DST/orca-devret"
  bagla "$DIR/skills/orca-devir" "$SKILL_DST/orca-devir"
}

kur_open() {
  echo "open:"
  bagla "$DIR/bin/open" "$BIN_DST/open"
  case ":$PATH:" in
    *":$BIN_DST:"*) ;;
    *) echo "  UYARI: $BIN_DST PATH'te yok; /usr/bin'den önce gelecek şekilde ekleyin." ;;
  esac
}

kur_hesap() {
  echo "hesap:"
  local plist="$HOME/Library/LaunchAgents/$LABEL.plist"
  mkdir -p "$HOME/Library/LaunchAgents"
  sed -e "s|__HOME__|$HOME|g" -e "s|__BIN__|$DIR/bin|g" -e "s|__LABEL__|$LABEL|g" \
    "$DIR/launchd/claude-hesap-onay.plist.template" >"$plist"
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$plist"
  echo "  $plist yüklendi"
}

kur_eklenti() {
  echo "eklenti:"
  if ! command -v orca >/dev/null; then
    echo "  orca CLI yok; Orca açıkken Ayarlar > CLI'dan kurup tekrar çalıştırın."
    return
  fi
  for p in "$DIR"/plugins/*/; do
    orca plugin install "${p%/}" && echo "  ${p%/} kuruldu"
  done
}

case "${1:-hepsi}" in
  devir) kur_devir ;;
  open) kur_open ;;
  hesap) kur_hesap ;;
  eklenti) kur_eklenti ;;
  hepsi) kur_devir; kur_open; kur_hesap; kur_eklenti ;;
  *) echo "bilinmeyen: $1 (devir|open|hesap|eklenti)"; exit 2 ;;
esac
