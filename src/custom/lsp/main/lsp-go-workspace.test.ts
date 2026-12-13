import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { absolutizeGoWork } from './lsp-go-workspace'

describe('absolutizeGoWork', () => {
  it('makes only relative use/replace paths absolute', () => {
    const root = resolve('/repo')
    const input = [
      'go 1.24',
      '',
      'use ./tools',
      'use backend/',
      'use (',
      '\tcmd/tool',
      '\t// note',
      '\t./backend // api',
      '\t"../shared lib"',
      '\t/abs/mod',
      ')',
      'replace example.com/x => ../x',
      'replace (',
      '\texample.com/y v1.2.0 => ./third_party/y',
      '\texample.com/z => example.com/z v1.0.0',
      ')'
    ].join('\n')
    expect(absolutizeGoWork(input, root).split('\n')).toEqual([
      'go 1.24',
      '',
      `use ${resolve(root, 'tools')}`,
      `use ${resolve(root, 'backend')}`,
      'use (',
      `\t${resolve(root, 'cmd/tool')}`,
      '\t// note',
      `\t${resolve(root, 'backend')} // api`,
      `\t"${resolve(root, '../shared lib')}"`,
      '\t/abs/mod',
      ')',
      `replace example.com/x => ${resolve(root, '../x')}`,
      'replace (',
      `\texample.com/y v1.2.0 => ${resolve(root, 'third_party/y')}`,
      '\texample.com/z => example.com/z v1.0.0',
      ')'
    ])
  })
})
