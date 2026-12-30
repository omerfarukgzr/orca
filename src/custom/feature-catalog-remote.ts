// Settings › Kişisel rows for reaching another Orca; split out so feature-catalog.ts stays under the line limit.
import type { CustomFeature } from './feature-catalog-types'

export const REMOTE_FEATURES = [
  {
    id: 'desktop-relay-pairing',
    group: 'Görünüm ve sistem',
    title: 'Uzak Orca sunucusuna Relay ile bağlan',
    description:
      'Uzak Orca Sunucuları eşleştirmesi telefondaki gibi Orca Relay üzerinden olur, aynı ağ ya da Tailscale gerekmez. İki bilgisayarda da açık olmalı. Upstream’in test yolunu açar: bağlanan Orca yeniden başlayınca eşleştirme yeniden yapılır.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'remote-mic',
    group: 'Claude',
    title: 'Uzak Claude bu Mac’in mikrofonunu dinler',
    description:
      'Eşli Mac’teki Claude’da istem boşken boşluğa basınca ses, önünde oturduğun Mac’in varsayılan mikrofonundan gider; ikinci boşluk gönderir, Esc vazgeçer; bağlantı koparsa o ana kadar söylediklerin gönderilir. İki Mac’te de açık olmalı. Claude’un çalıştığı Mac’te BlackHole 2ch kurulu ve /voice tap açık olmalı; o Mac’in girişi yalnız kayıt sürerken değişir.',
    defaultEnabled: true,
    applies: 'now',
    macOnly: true
  },
  {
    id: 'git-panel-host',
    group: 'Görünüm ve sistem',
    title: 'Git paneli projenin olduğu Mac’te çalışır',
    description:
      'Eşli Mac’teki bir projeye bakarken Git paneli o Mac’in deposunu gösterir; commit, pull ve push orada koşar. Dosyalar bu pencerede, farklar panelin içinde açılır. Eklenti iki Mac’te de açık olmalı.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'git-panel-agent-worktree',
    group: 'Görünüm ve sistem',
    title: 'Git paneli öndeki ajanın dalını gösterir',
    description:
      'Öndeki sekmenin Claude’u başka bir worktree’de çalışıyorsa Git paneli o worktree’yi ve dalını açar; öbür sekmeye geçince onunkine döner. WT listesinden elle seçtiğin, sekme değişene kadar kalır.',
    defaultEnabled: true,
    applies: 'now'
  }
] as const satisfies readonly CustomFeature[]
