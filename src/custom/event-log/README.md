# event-log

Orca'da ne olduğunu sonradan yalnız dosyayı okuyarak cevaplamak için: tık → hangi özel kanca çalıştı → hangi tab/worktree/odak değişti.

## Dosya

`<userData>/custom-logs/events.jsonl` — macOS'ta `~/Library/Application Support/orca/custom-logs/events.jsonl` (dev: `orca-dev`). 5 MB'ta döner, en çok 5 dosya (`events.jsonl.1` … `.4`). Yazım main süreçte, bloklamadan (`bounded-log-file-writer`); çıkışta ve renderer çöküşünde flush.

## Satır biçimi (JSON Lines)

Her olay tek satır:

```text
{"ts":"2026-12-13T10:00:00.123Z","seq":41,"proc":"renderer","win":1,"src":"orca","kind":"tab","event":"opened","data":{"tabId":"…","type":"terminal","title":"zsh","worktree":"repo::/yol","group":"g1","cause":40}}
```

- `seq`: süreç içinde artan sayı (main ve her renderer ayrı sayar; `proc`+`win` ile birlikte okunur).
- `src`: `orca` ya da `custom:<kanca>`.
- `data.cause`: tab/worktree/odak değişiminden en çok 1.5 sn önceki tık ya da kısayolun `seq`'i.

## kind listesi (`event-log-types.ts` → `EVENT_KINDS`)

| kind       | event'ler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `click`    | `pointerdown`, `dblclick` — `button`, `mods`, `target` (bölge, tag, role, aria-label, testid, title, ≤60 karakter metin, `data-tab-id` gibi kimlikler). Terminal/editor/browser/chat içinde yalnız bölge yazılır.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `key`      | `shortcut` — yalnız ⌘/⌃/⌥ kombinasyonları (`Meta+Shift+T`). Düz yazı, Enter/Escape, tekrar ve metin alanında tek ⌥ yazılmaz.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `focus`    | `region-changed` — terminal, editor, browser, chat, dialog, menu, tab-bar, sidebar, right-sidebar, app-rail, settings, other.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `view`     | `changed` — üst görünüm (`terminal`, `settings`, …).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `tab`      | `opened`, `closed`, `moved`, `activated`, `restored`, `group-created`, `group-removed`, `group-activated`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `worktree` | `activated` (`from`, `to`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `window`   | main: `created`, `focused`, `blurred`, `shown`, `hidden`, `closed`, `app-quitting`; renderer: `renderer-started`, `renderer-focused`, `renderer-blurred`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `settings` | `changed` — yalnız değişen anahtar adları; `customFeatures` için `features: {id: true/false}`. `event-log-on/off`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `error`    | `uncaught`, `unhandled-rejection` (mesaj + ilk 4 stack satırı), `render-process-gone`, `child-process-gone`, `event-log-dropped`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `hook`     | `customLog` ile yazılanlar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `cli`      | `request` — `orca` CLI'nin yerel sokete gönderdiği her istek (`runtime-rpc-request-admission.ts`): `method`, `ms`, `ok`/`error`, çağıran (`callerTabId`, `terminalHandle`…) ve hedef (`worktree`, `tab`, `url`…). İçerik yazılmaz. Aynı komut + çağıran + hedef 5 sn içinde tekrarlanırsa sonraki satırda `repeats`.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `stream`   | Eşli Mac'in terminal bağlantısı, `terminal-stream-log.ts`. `side: view` terminali gösteren, `side: host` sahibi olan uç; iki dosya `streamId` + `terminal` ile yan yana okunur. view: `connect`, `subscribe-sent`, `subscribed`, `ended-by-host`, `error-from-host`, `stalled` (`reason`), `watchdog-tripped`, `recovery-state`, `control-socket-closed`; host: `connection-opened`, `subscribe`, `snapshot-answer`, `stream-detached`, `send-failed`, `send-refused`, `error-sent`, `subscribe-malformed`; ikisi de: `connection-closed`, `health` (frame geçtikçe dakikada bir, gönderilen/alınan frame sayıları). `connect`, `subscribe`, `snapshot-answer` 5 sn cevapsız kalırsa ayrıca `<adım>-waiting`. Terminal çıktısı ve yazılan metin yazılmaz. |

## Özel kancadan yazmak

Main ve renderer'da aynı import:

```ts
import { customLog } from '../event-log/custom-log'

customLog('project-view', 'row-clicked', { worktreeId })
// → {"src":"custom:project-view","kind":"hook","event":"row-clicked","data":{"worktreeId":"…"}}
```

Değer olarak içerik (dosya metni, terminal çıktısı, yazılan metin) koyma; kimlik ve karar yeter.

## Açma/kapama

`customFeatures.enabled['event-log']` (yoksa açık). Okuma: `isEventLogEnabled(settings)` (`event-log-types.ts`). Kişisel ayar kartı henüz yok.

## Okuma

```sh
src/custom/scripts/olaylar.sh              # son 50 satır
src/custom/scripts/olaylar.sh -f           # canlı
src/custom/scripts/olaylar.sh -n 200 --kind click,tab,hook
src/custom/scripts/olaylar.sh --src custom # yalnız özel kancalar
src/custom/scripts/olaylar.sh --dev        # orca-dev profili
```

## Dosyalar

- `event-log-types.ts` — biçim, kind'lar, kanal adı, `isEventLogEnabled`.
- `custom-log.ts` — `logEvent`, `customLog`, `cause` takibi (iki süreçte de).
- `main.ts` — yazıcı, renderer IPC'si, pencere/çöküş olayları, ayar değişimleri.
- `preload.ts` — `window.orcaEventLog.send`.
- `renderer/install.ts` — DOM dinleyicileri, store aboneliği, 250 ms toplu gönderim.
- `renderer/describe-input.ts`, `renderer/layout-diff.ts` — saf yardımcılar (testli).
