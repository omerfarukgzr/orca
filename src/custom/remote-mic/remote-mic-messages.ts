import { toast } from 'sonner'
import type { RemoteMicFailure } from './remote-mic-types'

const FAILURE_TEXT: Record<RemoteMicFailure, string | null> = {
  busy: 'Karşı Mac’te başka bir kayıt sürüyor.',
  'no-device': 'Karşı Mac’te BlackHole 2ch kurulu değil.',
  'helper-failed': 'Karşı Mac’te sanal mikrofon açılamadı.',
  'not-listening': 'Karşıdaki Claude kayda başlamadı.',
  cancelled: null
}

export function failureText(reason: RemoteMicFailure): string | null {
  return FAILURE_TEXT[reason]
}

export function microphoneErrorText(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') {
    return 'Orca’nın mikrofon izni yok. Sistem Ayarları › Gizlilik ve Güvenlik › Mikrofon’dan aç.'
  }
  if (name === 'NotFoundError') {
    return 'Bu Mac’te mikrofon bulunamadı.'
  }
  return `Mikrofon açılamadı: ${error instanceof Error ? error.message : String(error)}`
}

export function showRemoteMicLinkLost(): void {
  toast.error('Karşı Mac’le bağlantı koptu', {
    description:
      'Kayıt durdu. Karşı Mac’e ulaşan sözlerin silinmez, orada kendiliğinden gönderilir.',
    id: 'remote-mic',
    duration: 8_000
  })
}

export function showRemoteMicFailure(description: string | null): void {
  if (description) {
    toast.error('Ses gönderilemedi', { description, id: 'remote-mic', duration: 8_000 })
  }
}
