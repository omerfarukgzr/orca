import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { toLocations } from './lsp-results'

describe('toLocations', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lsp-results-'))
  const file = join(dir, 'model.go')
  writeFileSync(file, ['package ai', '', 'type Model struct {', '\tID int', '}'].join('\n'))
  const result = [
    {
      uri: pathToFileURL(file).href,
      range: { start: { line: 2, character: 5 }, end: { line: 2, character: 10 } }
    }
  ]

  it('attaches the definition lines only when asked', () => {
    const [plain] = toLocations(result)
    expect(plain.preview).toBe('type Model struct {')
    expect(plain.context).toBeUndefined()

    const [withContext] = toLocations(result, true)
    expect(withContext.context).toEqual(['type Model struct {', '\tID int', '}'])
  })

  it('skips context for a missing file', () => {
    const [location] = toLocations(
      [{ uri: pathToFileURL(join(dir, 'gone.go')).href, range: result[0].range }],
      true
    )
    expect(location.preview).toBe('')
    expect(location.context).toBeUndefined()
  })
})
