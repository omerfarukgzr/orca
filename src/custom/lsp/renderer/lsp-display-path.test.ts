import { describe, expect, it } from 'vitest'
import { fileAndFolder } from './lsp-display-path'

describe('fileAndFolder', () => {
  it('keeps same-named files apart by their folder relative to the worktree', () => {
    expect(fileAndFolder('/repo/backend/cmd/abasis/main.go', '/repo')).toEqual({
      name: 'main.go',
      folder: 'backend/cmd/abasis'
    })
    expect(fileAndFolder('/repo/backend/cmd/admin/main.go', '/repo/')).toEqual({
      name: 'main.go',
      folder: 'backend/cmd/admin'
    })
    expect(fileAndFolder('C:\\repo\\cmd\\admin\\main.go', 'C:\\repo')).toEqual({
      name: 'main.go',
      folder: 'cmd/admin'
    })
    expect(fileAndFolder('/repo/go.mod', '/repo')).toEqual({ name: 'go.mod', folder: '' })
    expect(fileAndFolder('/other/x/y.go', '/repo')).toEqual({ name: 'y.go', folder: '/other/x' })
  })
})
