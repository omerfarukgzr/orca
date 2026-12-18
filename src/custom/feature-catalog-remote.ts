// Settings › Kişisel rows for reaching another Orca; split out so feature-catalog.ts stays under the line limit.
import type { CustomFeature } from './feature-catalog-types'

export const REMOTE_FEATURES = [
  {
    id: 'desktop-relay-pairing',
    group: 'Görünüm ve sistem',
    title: 'Uzak Orca sunucusuna Relay ile bağlan',
    description:
      'Uzak Orca Sunucuları eşleştirmesi telefondaki gibi Orca Relay üzerinden olur, aynı ağ ya da Tailscale gerekmez. İki bilgisayarda da açık olmalı. Upstream’in test yolunu açar: bağlanan Orca yeniden başlayınca eşleştirme yeniden yapılır.',
    defaultEnabled: false,
    applies: 'now'
  }
] as const satisfies readonly CustomFeature[]
