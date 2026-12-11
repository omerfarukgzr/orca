import { describe, expect, it } from 'vitest'
import { formatCustomNotification } from './notifications'

describe('formatCustomNotification', () => {
  it('keeps short notifications unchanged', () => {
    const out = formatCustomNotification({
      title: 'hay360 · Claude',
      body: 'Görev tamamlandı.'
    })
    expect(out).toEqual({ title: 'hay360 · Claude', body: 'Görev tamamlandı.' })
  })

  it('drops trailing lines and clips long bodies cleanly at word boundaries', () => {
    const out = formatCustomNotification({
      title: 'Çok uzun bir proje ve oturum başlığı burada uzayıp gidiyor ve ekrandan taşıyor',
      body: 'İlk satır oldukça uzun bir açıklama içeriyor ve bildirim penceresini dolduruyor devamı kesilmeli\nİkinci satır hiç gelmemeli'
    })
    expect(out.title.length).toBeLessThanOrEqual(52)
    expect(out.title.endsWith('…')).toBe(true)
    expect(out.body.length).toBeLessThanOrEqual(90)
    expect(out.body.endsWith('…')).toBe(true)
    expect(out.body).not.toContain('İkinci satır')
  })
})
