// Catalog rows of the notification features. feature-catalog.ts lists them.
import type { CustomFeature } from './feature-catalog-types'

export const NOTICE_FEATURES = [
  {
    id: 'short-notifications',
    group: 'Bildirimler',
    title: 'Kısa bildirimler',
    description:
      'Masaüstü bildiriminin başlığını ve metnini ilk satıra indirip kelime sınırında kısaltır.',
    defaultEnabled: true,
    applies: 'now',
    numbers: [
      { key: 'titleMax', label: 'Başlık sınırı (karakter)', default: 52, min: 10, max: 200 },
      { key: 'bodyMax', label: 'Metin sınırı (karakter)', default: 90, min: 10, max: 500 }
    ]
  },
  {
    id: 'claude-notice',
    group: 'Bildirimler',
    title: 'Cave usulü Claude bildirimi',
    description:
      'Claude bitince ya da izin isteyince bildirim Cave’deki gibi gelir: başlıkta proje, altında “✅ Bitti” ya da “✋ İzin bekliyor” ve sekme adı, metinde cevabın sondaki 🔇 satırı.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'quiet-terminal-bell',
    group: 'Bildirimler',
    title: 'Terminal zili bildirim göstermesin',
    description:
      'Terminalde zil çalınca (“… içinde zil çaldı”) masaüstü bildirimi gelmez. Ayarlardaki Terminal zili seçeneği açık olsa da geçerlidir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'phone-push-owner',
    group: 'Bildirimler',
    title: 'Telefona oturumun çalıştığı Mac bildirsin',
    description:
      'Bir oturumun telefon bildirimini yalnız o oturumun çalıştığı Mac yollar; ona bağlı öbür Mac ayrıca yollamaz. Bildirime dokununca oturum doğru Mac’te açılır.',
    defaultEnabled: true,
    applies: 'now'
  }
] as const satisfies readonly CustomFeature[]
