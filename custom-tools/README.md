# custom-tools

Bu fork'un (`custom` dalı) uygulama dışındaki özelleştirmeleri. Uygulamanın kendi değişiklikleri `src/custom/`
altında ve derlemeyle gelir; buradakiler ise Orca'nın yanında çalışan komutlar, Claude Code skill'i, launchd ajanı
ve Orca eklentileridir. Depoyu alan biri `./install.sh` ile hepsini kendi makinesine kurar.

```sh
cd custom-tools
./install.sh            # hepsi
./install.sh devir      # yalnız biri: devir | open | hesap | eklenti
```

Kurulum dosya kopyalamaz, depodaki asıllarına symlink verir. Depo güncellenince araçlar da güncellenir. Hedefte
gerçek bir dosya varsa ezilmez, `.yedek` adıyla kenara alınır.

## İçindekiler

| Araç                     | Dosya                                                                      | Kurulduğu yer                                                    | Ne işe yarar                                                                                                                                                                                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `orca-devret`            | `bin/orca-devret`                                                          | `~/.local/bin/orca-devret`                                       | Bir işi yeni, bağımsız bir ajan sekmesine devreder; sekmeye `"<iş> · devir"` başlığı koyar, devreden sekmenin altına bağlar (`~/.config/orca-devir/baglar.json`), durum dosyası `bitti` deyince başlığı `· bitti (doğrulanmadı)` yapar.                                               |
| `orca-devir` skill'i     | `skills/orca-devir/SKILL.md`                                               | `~/.claude/skills/orca-devir`                                    | Claude Code'a devir usulünü öğretir: kendi kendine yeten devir notu, `orca orchestration worker-start`, takip, doğrulama ve başlığı kesinleştirme.                                                                                                                                    |
| `open` ara betiği        | `bin/open`                                                                 | `~/.local/bin/open`                                              | Orca terminalinde bir program tek bir web adresi açarsa (Claude artifact'ı, `gh --web`, `vite --open`) adres Chrome yerine o projenin Orca tarayıcısında, odağı çalmadan açılır. Diğer her durumda gerçek `/usr/bin/open` çalışır. `~/.local/bin` PATH'te `/usr/bin`'den önce olmalı. |
| Claude hesap geçiş onayı | `bin/claude-hesap-gecis-onay` + `launchd/claude-hesap-onay.plist.template` | `~/Library/LaunchAgents/com.orca-custom.claude-hesap-onay.plist` | Orca'da Claude hesabı değişince her sekmede çıkan "This session belongs to another account" sorusunu önler: bütün Orca profillerine hesap çiftleri için onay yazar. Orca'nın `claude-profiles` klasörünü izler.                                                                       |
| Sesli Mod eklentisi      | `plugins/sesli-mod`                                                        | Orca eklentisi                                                   | Alt durum çubuğunda `~/.claude/voice/acik` dosyasını açıp kapatan düğme. Kod çalıştırdığı için kurulumda Orca onay ister; çıktıdaki `--approve` komutunu çalıştırın.                                                                                                                  |
| İkon Temaları eklentisi  | `plugins/ikon-temasi`                                                      | Orca eklentisi                                                   | Dosya ağacı için Material ve JetBrains ikon temaları. `uret.py` / `uret_jetbrains.py` temayı yeniden üretir.                                                                                                                                                                          |

Git paneli eklentisi ayrı depoda durur (`omerfarukgzr/orca-git-plugin`) ve Orca'nın community kataloğundan kurulur:
`orca plugin install omerfarukgzr.git-panel`.

## Gereksinimler

- Orca (bu fork'un derlemesi önerilir: proje görünümündeki devir dalları ve başlıklar fork'ta var) ve `orca` CLI.
- `python3` (macOS'unki yeter).
- Claude Code (skill için).

## Kaldırma

```sh
rm ~/.local/bin/orca-devret ~/.local/bin/open ~/.claude/skills/orca-devir
launchctl bootout gui/$(id -u)/com.orca-custom.claude-hesap-onay
rm ~/Library/LaunchAgents/com.orca-custom.claude-hesap-onay.plist
```
