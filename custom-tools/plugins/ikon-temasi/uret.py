#!/usr/bin/env python3
"""Material Icon Theme'den Orca ikon teması üretir.

Orca bir temada en çok 512 eşleme ve 512 SVG kabul ediyor. Material temasında 8 binden fazla
eşleme var, o yüzden ~/Developer altındaki projelerde en sık geçen uzantı, dosya ve klasör
adları seçilir.

Kullanım: python3 uret.py <material-icon-theme paketinin klasörü>
  (npm pack material-icon-theme && tar xzf material-icon-theme-*.tgz → package/)
"""
import json
import os
import shutil
import sys
from collections import Counter
from pathlib import Path

BURASI = Path(__file__).resolve().parent
TARAMA_KOKU = Path.home() / "Developer"
ATLANACAK = {
    "node_modules", ".git", "vendor", "dist", "build", "out", ".next", ".nuxt", "target",
    ".venv", "venv", "__pycache__", ".cache", "Pods", "DerivedData", ".turbo", "coverage",
}
LIMIT = 512
UZANTI_PAYI = 220
DOSYA_ADI_PAYI = 110
# Kalan pay klasörlere: her klasör adı kapalı + açık olarak 2 eşleme harcar.
SVG_SINIRI = 64 * 1024
TOPLAM_SVG_SINIRI = 4 * 1024 * 1024 - 64 * 1024


def tara(material):
    uzantilar, dosyalar, klasorler = Counter(), Counter(), Counter()
    mext, mfile, mfold = material["fileExtensions"], material["fileNames"], material["folderNames"]
    for kok, dizinler, dosya_adlari in os.walk(TARAMA_KOKU):
        dizinler[:] = [d for d in dizinler if d not in ATLANACAK and not d.endswith(".app")]
        for d in dizinler:
            if d.lower() in mfold:
                klasorler[d.lower()] += 1
        for f in dosya_adlari:
            ad = f.lower()
            if ad in mfile:
                dosyalar[ad] += 1
            parcalar = ad.split(".")
            for i in range(1, len(parcalar)):
                uzanti = ".".join(parcalar[i:])
                if uzanti in mext:
                    uzantilar[uzanti] += 1
    return uzantilar, dosyalar, klasorler


def main():
    paket = Path(sys.argv[1]).resolve()
    material = json.loads((paket / "dist" / "material-icons.json").read_text())
    tanimlar = material["iconDefinitions"]

    def svg_yolu(tanim_id):
        yol = (paket / "dist" / tanimlar[tanim_id]["iconPath"]).resolve()
        return yol if yol.exists() and yol.stat().st_size <= SVG_SINIRI else None

    uzantilar, dosyalar, klasorler = tara(material)
    klasor_payi = (LIMIT - 3 - UZANTI_PAYI - DOSYA_ADI_PAYI) // 2

    secilen = {"fileExtensions": {}, "fileNames": {}, "folderNames": {}, "folderNamesExpanded": {}}
    kullanilan = {}  # svg dosya adı -> kaynak yol

    def ekle(tanim_id):
        yol = svg_yolu(tanim_id)
        if yol is None:
            return None
        kullanilan[yol.name] = yol
        return f"icons/{yol.name}"

    icons = {}
    for slot, tanim in (("file", material["file"]), ("folder", material["folder"]),
                        ("folder-open", material["folderExpanded"])):
        hedef = ekle(tanim)
        if hedef:
            icons[slot] = hedef

    for ad, _ in uzantilar.most_common(UZANTI_PAYI):
        hedef = ekle(material["fileExtensions"][ad])
        if hedef:
            secilen["fileExtensions"][ad] = hedef
    for ad, _ in dosyalar.most_common(DOSYA_ADI_PAYI):
        hedef = ekle(material["fileNames"][ad])
        if hedef:
            secilen["fileNames"][ad] = hedef
    for ad, _ in klasorler.most_common(klasor_payi):
        kapali = ekle(material["folderNames"][ad])
        acik = ekle(material["folderNamesExpanded"].get(ad, material["folderNames"][ad]))
        if kapali and acik:
            secilen["folderNames"][ad] = kapali
            secilen["folderNamesExpanded"][ad] = acik

    toplam = sum(p.stat().st_size for p in kullanilan.values())
    if toplam > TOPLAM_SVG_SINIRI or len(kullanilan) > 512:
        sys.exit(f"sınır aşıldı: {len(kullanilan)} SVG, {toplam} bayt")

    hedef_klasor = BURASI / "icons"
    if hedef_klasor.exists():
        shutil.rmtree(hedef_klasor)
    hedef_klasor.mkdir()
    for ad, yol in kullanilan.items():
        shutil.copyfile(yol, hedef_klasor / ad)

    tema = {"schemaVersion": 1, "icons": icons, **secilen}
    (BURASI / "material.json").write_text(json.dumps(tema, ensure_ascii=False, separators=(",", ":")))
    shutil.copyfile(paket / "LICENSE", BURASI / "LICENSE-material-icon-theme")

    eslesme = len(icons) + sum(len(v) for v in secilen.values())
    print(f"eşleme {eslesme}/{LIMIT}, SVG {len(kullanilan)}, toplam {toplam // 1024} KiB, "
          f"json {(BURASI / 'material.json').stat().st_size // 1024} KiB")
    print("uzantı:", len(secilen["fileExtensions"]), "dosya adı:", len(secilen["fileNames"]),
          "klasör:", len(secilen["folderNames"]))


if __name__ == "__main__":
    main()
