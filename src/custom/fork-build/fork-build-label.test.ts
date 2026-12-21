import { describe, expect, it } from 'vitest'
import { forkBuildLabel } from './fork-build-label'

describe('forkBuildLabel', () => {
  it('shows the build number, marking uncommitted changes', () => {
    const label = forkBuildLabel({ build: 14, branch: 'custom', commit: 'abc1234', dirty: true })
    expect(label.short).toBe('#14+ · abc1234')
    expect(label.lines).toContain('custom · abc1234 + commit edilmemiş değişiklik')
    expect(label.lines.at(-1)).toContain('builds/14.txt')
  })

  it('shows a clean build without the mark', () => {
    expect(forkBuildLabel({ build: 3, commit: 'abc', dirty: false }).short).toBe('#3 · abc')
  })

  it('says dev when nothing is embedded, and numarasız for an old build', () => {
    expect(forkBuildLabel(null).short).toBe('dev')
    expect(forkBuildLabel({}).short).toBe('numarasız')
  })
})
