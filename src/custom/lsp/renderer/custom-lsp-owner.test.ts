import { describe, expect, it } from 'vitest'
import { claimCustomLspLanguages, customLspOwns } from './custom-lsp-owner'

const model = (scheme: string, language: string) => ({
  uri: { scheme },
  getLanguageId: () => language
})

describe('customLspOwns', () => {
  claimCustomLspLanguages(['go', 'typescript'])

  it('claims only local file models of a claimed language', () => {
    expect(customLspOwns(model('file', 'go'))).toBe(true)
    expect(customLspOwns(model('file', 'typescript'))).toBe(true)
    expect(customLspOwns(model('file', 'python'))).toBe(false)
  })

  it('leaves SSH and other non-file models to upstream navigation', () => {
    expect(customLspOwns(model('vscode-remote', 'go'))).toBe(false)
    expect(customLspOwns(model('orca-nav', 'typescript'))).toBe(false)
  })
})
