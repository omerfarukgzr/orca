import type * as Monaco from 'monaco-editor'
import { describe, expect, it } from 'vitest'
import type { CustomLspLocation } from '../lsp-types'
import { LSP_PREVIEW_SCHEME, targetUri } from './lsp-preview-models'

type FakeModel = {
  uri: { scheme: string; path: string; toString: () => string }
  lines: string[]
  disposed: boolean
}

function fakeMonaco(open: FakeModel[] = []) {
  const models = new Map<string, FakeModel>(open.map((m) => [m.uri.toString(), m]))
  const uriOf = (scheme: string, path: string) => ({
    scheme,
    path,
    toString: () => `${scheme}://${path}`
  })
  const asModel = (m: FakeModel) => ({
    uri: m.uri,
    isDisposed: () => m.disposed,
    isAttachedToEditor: () => false,
    dispose: () => {
      m.disposed = true
      models.delete(m.uri.toString())
    },
    getLinesContent: () => m.lines,
    setValue: (text: string) => {
      m.lines = text.split('\n')
    }
  })
  const monaco = {
    Uri: { from: ({ scheme, path }: { scheme: string; path: string }) => uriOf(scheme, path) },
    editor: {
      getModels: () => [...models.values()].map(asModel),
      getModel: (uri: { toString: () => string }) => {
        const m = models.get(uri.toString())
        return m ? asModel(m) : null
      },
      createModel: (text: string, _language: string, uri: FakeModel['uri']) => {
        const m = { uri, lines: text.split('\n'), disposed: false }
        models.set(uri.toString(), m)
        return asModel(m)
      }
    }
  }
  return { monaco: monaco as unknown as typeof Monaco, models, uriOf }
}

const sameFile = (filePath: string, model: Monaco.editor.ITextModel) => model.uri.path === filePath

function location(filePath: string, startLine: number, context: string[]): CustomLspLocation {
  return {
    filePath,
    startLine,
    startCharacter: 0,
    endLine: startLine,
    endCharacter: 1,
    preview: '',
    context
  }
}

describe('targetUri', () => {
  it('builds a hidden preview model with the definition at its real line', () => {
    const { monaco, models, uriOf } = fakeMonaco()
    const source = monaco.editor.createModel('', 'go', uriOf('file', '/repo/a.go') as never)
    const uri = targetUri(monaco, location('/repo/b.go', 3, ['type B struct{}']), source, sameFile)
    expect(uri.scheme).toBe(LSP_PREVIEW_SCHEME)
    expect(models.get(uri.toString())?.lines).toEqual(['', '', '', 'type B struct{}'])
  })

  it('merges a second definition of the same file instead of replacing the first', () => {
    const { monaco, models, uriOf } = fakeMonaco()
    const source = monaco.editor.createModel('', 'go', uriOf('file', '/repo/a.go') as never)
    targetUri(monaco, location('/repo/c.go', 1, ['func One()']), source, sameFile)
    const uri = targetUri(monaco, location('/repo/c.go', 3, ['func Two()']), source, sameFile)
    expect(models.get(uri.toString())?.lines).toEqual(['', 'func One()', '', 'func Two()'])
  })

  it('uses an open tab model and the source model before making a preview', () => {
    const { monaco, uriOf } = fakeMonaco()
    const source = monaco.editor.createModel('', 'go', uriOf('file', '/repo/a.go') as never)
    const tab = monaco.editor.createModel('', 'go', uriOf('file', '/repo/b.go') as never)
    expect(targetUri(monaco, location('/repo/b.go', 0, ['x']), source, sameFile)).toBe(tab.uri)
    expect(targetUri(monaco, location('/repo/a.go', 0, ['x']), source, sameFile)).toBe(source.uri)
  })
})
