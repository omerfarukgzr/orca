---
name: orca-devir
description: Bir işi Orca'daki bir projede açılan yeni, bağımsız bir Claude veya agy oturumuna devret (tam devir, alt ajan değil) ve Orca'nın orchestration mesajlarıyla takip et. Kullanıcı "şunu devret", "bu işi ayrı oturuma ver", "handoff", "başka oturumda yürüsün", "bunu X projesine devret", "devret takip et" dediğinde kullan.
---

# Orca devri

Devir, işi Orca'nın `orchestration worker-start` komutuyla yeni bir işçi sekmesine verir. Sekme arkada açılır,
başlığı `"<iş> · devir"` olur ve sol barda devreden oturumun altında ├/└ ile görünür. Takip için durum dosyası
ve Monitor kullanılmaz: işçi soru sorunca ya da bitirince Orca bu oturumun terminaline
`You have N orchestration message(s). Run orca orchestration check …` satırını yazar, oturum bununla uyanır.
Kullanıcı "takip etme" ya da "devret bırak" derse orchestration kullanma (bkz. "Takipsiz devir"): işçi
koordinatöre bağlı olur, soruları kullanıcıya değil bu oturuma gider.

Kural bu skill'de, Orca komutlarının ayrıntısı (uç durumlar, Codex'e review, paralel işçi) Orca'nın
`orchestration` skill'inde. İkisi çelişirse bu skill'deki kural (doğrulama, başlık, worktree) geçerli.

## 1. Kendi kendine yeten devir notu

İşçi senin bağlamını görmez. Notu oturumun scratchpad'ine yaz:

- Amaç (kullanıcının sözüyle), şimdiye kadar bulunanlar, dosyaların tam yolları.
- Yasaklar ve sınırlar, kabul ölçütü (nasıl doğrulanır), karar sırası (hangi soruyu kim cevaplar).
- Soru sorma ve bitirme komutlarını yazma: Orca işçiye kendi talimatını (`ask`, `escalation`, tek `worker_done`)
  zaten veriyor (`orca orchestration brief --dispatch <id>` ile görülür).

## 2. Devir

```sh
orca orchestration worker-start --spec-file <not> --task-title "<iş adı>" \
  --agent claude|antigravity|codex [--model <id>] \
  --worktree path:<proje klasörü> --keep-open --json
~/.local/bin/orca-devret --bagla <term_…> --baslik "<iş adı>"
```

- `--worktree path:<tam yol>`: projenin klasörü, `orca repo list` gösterir (ör. `hv-risale-online2`, `hay360`,
  `Genel` = ev klasörü). Bu oturumun klasörü için `--worktree current`. `--repo`, `--name`, `--setup` yalnız yeni
  worktree açarken geçer; var olan klasörde verilirse `invalid_argument` döner. Sormadan yeni worktree açma.
- `--model`: tam kimlik (`claude-sonnet-5-5`, `claude-opus-5-5`, `claude-haiku-5-5`); `orca agent models` listeler.
- `--keep-open`: işçi bitince sekme kapanmasın, doğrulama sonrası düzeltme aynı sekmeye gidebilsin.
- Dönüşte `dispatchId`, `runId` ve `terminal` gelir; kullanıcıya proje, başlık ve terminali söyle.
- `orca-devret --bagla`: işçi sekmesine sabit başlık koyar (işçi kendi başlığını değiştirse de bu kalır) ve
  `~/.config/orca-devir/baglar.json`'a devreden sekmenin altına bağlar. Çıktı `"durum":"tamam"` değilse
  `bag`/`baslik_hata` alanını kullanıcıya söyle; devir yine de geçerlidir.

## 3. Takip

- Devirden sonra turu bitir; Monitor ya da döngü kurma. Orca seni uyandırır.
- Uyanınca `orca orchestration check --run <run> --terminal $ORCA_TERMINAL_HANDLE --json` ile mesajı oku ve
  kullanıcıya tek satır haber ver.
- `question`: karar sırasına göre cevapla: `orca orchestration reply --id <msg_id> --run <run> --body "…"`.
  Kararı kullanıcı vermeliyse ona sor, cevabını aynı komutla ilet. `terminal send` ile işçiye yazı basma.
- `escalation`: işçi takıldı; nedenini kullanıcıya söyle, çözülebiliyorsa `reply` ile cevap ver.
- Uzun süre mesaj gelmezse: `orca orchestration worker-show --dispatch <id> --json` (`state`, `activity`) ya da
  `worker-read --dispatch <id>`. İşçi izin sorusunda takılıyorsa Orca'da "Needs you"a düşer; kullanıcıya söyle.
- Yeni iş ya da düzeltme vermek için:
  `orca orchestration send --to dispatch:<id> --type handoff --subject "…" --body "…"`.

## 4. Bitti

- `worker_done` gelince `outcome`, `body` ve `filesModified`'ı oku, ama "bitti"ye güvenme: kabul ölçütünü kendin
  doğrula (build/test, her plan maddesini kodda grep'le). Eksik varsa dosya:satır ile `send --to dispatch:<id>`.
- Doğrulanınca başlığı kesinleştir: `~/.local/bin/orca-devret --baslik-degistir <term_…> "<iş> · bitti"`.
- Kullanıcı sekmeyi kullanmayacaksa `orca orchestration worker-release --dispatch <id>`.
- main'e alma ve push yalnız kullanıcı onayıyla.

## Takipsiz devir

"Takip etme" / "devret bırak" denince iş bağımsız, normal bir ajan sekmesinde başlar; kullanıcı oraya geçip
kendisi devam eder. Notta `Durum dosyası:` satırı olmasın (izleyici başlamaz):

```sh
~/.local/bin/orca-devret --proje "<proje>" --not "<not>" --baslik "<iş adı>" --takipsiz \
  [--ajan claude|antigravity|codex] [--model opus|sonnet|haiku]
```

Sekme bağımsız satır olur, devredenin altına bağlanmaz. Sonra takip etme.

## Eski takip yöntemi

`orca-devret` + durum dosyası + Monitor hâlâ çalışır; yalnız orchestration bozulursa kullan ve bunu kullanıcıya söyle.
