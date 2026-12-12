#!/usr/bin/env python3
"""JetBrains Icon Theme'in (2023+ New UI, koyu) VS Code sürümünden Orca ikon teması üretir.

Kaynak: https://github.com/chadalen/vscode-jetbrains-icon-theme (MIT). Temada ~250 eşleme var,
Orca'nın 512 sınırına sığdığı için hepsi alınır.

Kullanım: python3 uret_jetbrains.py <vscode-jetbrains-icon-theme klasörü>
  (git clone --depth 1 https://github.com/chadalen/vscode-jetbrains-icon-theme.git)
"""
import json
import shutil
import sys
from pathlib import Path

BURASI = Path(__file__).resolve().parent
HEDEF = BURASI / "jetbrains-icons"
# Kaynak temada olmayan ama projelerde sık geçen eşlemeler.
EK_UZANTILAR = {"txt": "file_text", "log": "file_text"}
# Kaynaktaki ikonun yerine ozel-ikonlar/ içindeki kendi çizimimiz kullanılır.
OZEL_UZANTILAR = {"ts": "typescript.svg", "mts": "typescript.svg", "cts": "typescript.svg"}


def main():
    kok = Path(sys.argv[1]).resolve()
    tema_klasoru = kok / "assets" / "2023"
    kaynak = json.loads((tema_klasoru / "theme-dark.json").read_text())
    tanimlar = kaynak["iconDefinitions"]
    kullanilan = {}

    def ekle(tanim_id):
        yol = (tema_klasoru / tanimlar[tanim_id]["iconPath"]).resolve()
        kullanilan[yol.name] = yol
        return f"jetbrains-icons/{yol.name}"

    def harita(girdi):
        sonuc = {}
        for ad, tanim in girdi.items():
            sonuc.setdefault(ad.lower(), ekle(tanim))
        return sonuc

    klasor = ekle(kaynak["folder"])
    tema = {
        "schemaVersion": 1,
        "icons": {"file": ekle(kaynak["file"]), "folder": klasor, "folder-open": klasor},
        "fileExtensions": harita({**EK_UZANTILAR, **kaynak["fileExtensions"]}),
        "fileNames": harita(kaynak["fileNames"]),
        "folderNames": harita(kaynak["folderNames"]),
    }
    for uzanti, dosya in OZEL_UZANTILAR.items():
        yol = BURASI / "ozel-ikonlar" / dosya
        kullanilan[yol.name] = yol
        tema["fileExtensions"][uzanti] = f"jetbrains-icons/{yol.name}"
    tema["folderNamesExpanded"] = dict(tema["folderNames"])

    if HEDEF.exists():
        shutil.rmtree(HEDEF)
    HEDEF.mkdir()
    for ad, yol in kullanilan.items():
        shutil.copyfile(yol, HEDEF / ad)
    (BURASI / "jetbrains.json").write_text(json.dumps(tema, ensure_ascii=False, separators=(",", ":")))
    shutil.copyfile(kok / "LICENSE.md", BURASI / "LICENSE-jetbrains-icon-theme")

    eslesme = len(tema["icons"]) + sum(len(tema[k]) for k in
                                       ("fileExtensions", "fileNames", "folderNames", "folderNamesExpanded"))
    print(f"eşleme {eslesme}/512, SVG {len(kullanilan)}")


if __name__ == "__main__":
    main()
