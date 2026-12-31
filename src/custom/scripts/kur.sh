#!/usr/bin/env bash
# Bu fork'un son yayınlanan Orca'sını kurar. Orijinal Orca varsa Çöp Sepeti'ne taşınır; projeler ve ayarlar kalır.
#   curl -fsSL https://github.com/omerfarukgzr/orca/releases/latest/download/kur.sh | bash
set -euo pipefail

main() {
  local adres="${ORCA_KUR_ADRES:-https://github.com/omerfarukgzr/orca/releases/latest/download}"
  local hedef="${ORCA_KUR_HEDEF:-/Applications}"
  local app="$hedef/Orca.app" yeni="$hedef/.Orca-yeni.app" eski_imza="" arch gecici
  dur() { echo "Kurulmadı: $*" >&2; exit 1; }
  imza() { codesign -dv "$1" 2>&1 | sed -n 's/^TeamIdentifier=//p'; }

  [ "$(uname -s)" = Darwin ] || dur "bu paket yalnız Mac için."
  [ -w "$hedef" ] || dur "$hedef klasörüne yazma iznin yok; Mac'in yönetici hesabıyla dene."
  # Rosetta altındaki Terminal de Apple Silicon'dur.
  if [ "$(uname -m)" = arm64 ] || [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ]; then arch=arm64; else arch=x64; fi

  gecici="$(mktemp -d)"
  trap 'hdiutil detach "'"$gecici"'/disk" -quiet 2>/dev/null || true; rm -rf "'"$gecici"'" "'"$yeni"'"' EXIT
  echo "Orca iniyor ($arch)…"
  curl -fL --progress-bar "$adres/orca-macos-$arch.dmg" -o "$gecici/orca.dmg" || dur "paket indirilemedi."
  hdiutil attach "$gecici/orca.dmg" -nobrowse -readonly -quiet -mountpoint "$gecici/disk" || dur "inen paket açılamadı."
  rm -rf "$yeni"
  ditto "$gecici/disk/Orca.app" "$yeni"
  codesign --verify --deep --strict -R='anchor apple generic and certificate leaf[subject.OU] = "4PWL45KX7P"' "$yeni" 2>/dev/null ||
    dur "paketin imzası tutmuyor."

  if [ -d "$app" ]; then
    eski_imza="$(imza "$app")"
    if pgrep -qf "^$app/Contents/MacOS/Orca( |\$)"; then
      echo "Açık olan Orca kapatılıyor…"
      osascript -e "tell application \"$app\" to quit" >/dev/null 2>&1 || true
      for _ in $(seq 60); do pgrep -qf "^$app/Contents/MacOS/Orca( |\$)" || break; sleep 1; done
      if pgrep -qf "^$app/Contents/MacOS/Orca( |\$)"; then dur "Orca kapanmadı; elle kapatıp yeniden dene."; fi
    fi
    mv "$app" "$HOME/.Trash/Orca $(date '+%Y-%m-%d %H.%M.%S').app" || dur "eski Orca taşınamadı; Terminal'e uygulama yönetme izni verip yeniden dene."
  fi
  mv "$yeni" "$app"

  if [ -n "$eski_imza" ] && [ "$eski_imza" != "$(imza "$app")" ]; then
    # macOS izinleri imzaya bağlar: orijinalin kayıtları burada geçmez, dururlarsa her klasör ayrı sorulur.
    tccutil reset All com.stablyai.orca >/dev/null 2>&1 || true
    tccutil reset All com.stablyai.orca.computer-use >/dev/null 2>&1 || true
    echo "macOS izinleri (dosyalar, mikrofon, bildirim) Orca açılınca yeniden sorulur."
    echo "İşlerin bitince Mac'i bir kez yeniden başlat; orijinal Orca'nın arka planda kalan terminalleri o zaman kapanır."
  fi
  [ -n "${ORCA_KUR_ACMA:-}" ] || open "$app"
  echo "Kuruldu. Yeni sürüm çıkınca Orca kendisi haber verir."
}
main "$@"
