import { describe, expect, it } from 'vitest'
import { ConversationMap } from './conversation-map'
import { halfScreensTo, matchOnScreen, type ScreenRow } from './on-screen'
import type { MatchRange } from './find-matches'
import type { IndexedText } from './transcript-index'

const drawn = (rows: string[]): ScreenRow[] =>
  rows.map((text) => ({ text, columns: Array.from(text, (_, index) => index) }))
const rangeOf = (text: string, part: string): MatchRange => [
  text.indexOf(part),
  text.indexOf(part) + part.length
]
const said = (id: string, text: string, from: IndexedText['from'] = 'assistant'): IndexedText => ({
  id,
  from,
  at: null,
  text
})
const COMPOSER = ['─'.repeat(40), '❯ ', '─'.repeat(40)]

/** Goes the way the app does: the rows' places come from the whole conversation. */
function look(texts: IndexedText[], id: string, part: string, rows: string[]) {
  const map = new ConversationMap(texts)
  const text = texts.find((said) => said.id === id)?.text ?? ''
  const range = rangeOf(text, part)
  return matchOnScreen(drawn(rows), text, range, {
    target: map.placeOf(id, range[0]) ?? -1,
    places: map.placesOf(rows)
  })
}

describe('matchOnScreen', () => {
  it('finds a match Claude wrapped and drew without its Markdown', () => {
    const texts = [said('1', 'Paket `imzalı` ve **çok sağlam** duruyor.')]
    const rows = ['❯ önceki soru', '⏺ Paket imzalı ve çok', '  sağlam duruyor.', ...COMPOSER]
    expect(look(texts, '1', 'çok sağlam', rows)).toEqual([
      { row: 1, from: 18, to: 21 },
      { row: 2, from: 2, to: 8 }
    ])
  })

  it('tells the match from the same word in another sentence', () => {
    const texts = [
      said('1', 'Yeni testler yazdım, hepsi yerinde.'),
      said('2', 'Testler geçti. Sonra testler durdu.')
    ]
    const rows = [
      '',
      '⏺ Yeni testler yazdım, hepsi yerinde.',
      '⏺ Testler geçti. Sonra testler durdu.'
    ]
    expect(look(texts, '2', 'testler', rows)?.[0].row).toBe(2)
  })

  it('does not take a one-word message for the same word in another one', () => {
    const texts = [
      said('1', 'Claude compact öncesindeki mesajlara da kayıyor'),
      said('2', 'Arada başka bir cevap daha var'),
      said('3', 'compact', 'user'),
      said('4', 'Compact burada bir işe yaramaz artık')
    ]
    const first = ['', '⏺ Claude compact öncesindeki mesajlara da kayıyor']
    expect(look(texts, '3', 'compact', first)).toBeNull()
    const both = [
      ...first,
      '⏺ Arada başka bir cevap daha var',
      '  Ran 6 shell commands',
      '❯ compact'
    ]
    expect(look(texts, '3', 'compact', both)).toEqual([{ row: 4, from: 2, to: 9 }])
  })

  it('finds a match in a boxed table', () => {
    const texts = [
      said('1', '| İş | Durum |\n|---|---|\n| Mesajın yerine gitmek | Kod bugün yazıldı |')
    ]
    const rows = ['', '  │ Mesajın yerine │ Kod bugün │', '  │ gitmek         │ yazıldı   │']
    expect(look(texts, '1', 'yazıldı', rows)).toEqual([{ row: 2, from: 21, to: 28 }])
  })

  it('leaves out the pinned prompt and the composer', () => {
    const rows = ['❯ kelime', 'boş', ...COMPOSER.with(1, '❯ kelime')]
    expect(look([said('1', 'kelime')], '1', 'kelime', rows)).toBeNull()
  })
})

describe('ConversationMap', () => {
  const texts = [
    said('1', 'İlk soru burada uzunca duruyor', 'user'),
    said('2', 'tamam'),
    said('3', 'ls -la', 'tool'),
    said('4', 'İkinci cevabın bütün metni budur')
  ]
  const map = new ConversationMap(texts)

  it('places the rows it can tell, and a target between them', () => {
    const places = map.placesOf([
      '',
      '❯ İlk soru burada uzunca duruyor',
      '⏺ tamam',
      '⏺ İkinci cevabın bütün metni'
    ])
    expect(places.map(({ row }) => row)).toEqual([1, 3])
    const target = map.placeOf('2', 0) ?? -1
    expect(halfScreensTo(places, target)).toBe(0)
  })

  it('says which way a text out of view is', () => {
    const places = map.placesOf(['', '⏺ İkinci cevabın bütün metni'])
    expect(halfScreensTo(places, map.placeOf('1', 0) ?? -1)).toBeLessThan(0)
    expect(map.placeOf('3', 4)).toBe(map.placeOf('4', 0))
  })

  it('takes up what the transcript gained', () => {
    texts.push(said('5', 'Sonradan gelen yepyeni bir cevap'))
    expect(map.placesOf(['', 'Sonradan gelen yepyeni bir cevap'])).toEqual([
      { row: 1, at: map.placeOf('5', 0) }
    ])
  })

  it('drops a row quoted out of order', () => {
    const places = map.placesOf([
      '',
      '  İkinci cevabın bütün metni',
      '❯ İlk soru burada uzunca duruyor',
      '⏺ İkinci cevabın bütün',
      'Sonradan gelen yepyeni bir'
    ])
    expect(places.map(({ row }) => row)).toEqual([2, 3, 4])
  })
})
