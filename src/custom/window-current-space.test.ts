import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { showOnCurrentSpace } from './window-current-space'

function fakeWindow() {
  const calls: string[] = []
  const win = {
    id: 1,
    isDestroyed: () => false,
    setVisibleOnAllWorkspaces: (on: boolean, opts?: { skipTransformProcessType?: boolean }) =>
      calls.push(`all:${on}:${opts?.skipTransformProcessType === true}`)
  }
  return { win: win as unknown as BrowserWindow, calls }
}

describe('showOnCurrentSpace', () => {
  const platform = process.platform
  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(process, 'platform', { value: 'darwin' })
  })
  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(process, 'platform', { value: platform })
  })

  it('pins the window to every Space while it shows, then lets go, keeping the Dock icon', () => {
    const { win, calls } = fakeWindow()
    showOnCurrentSpace(win, () => calls.push('show'), { fullScreen: false })
    expect(calls).toEqual(['all:true:true', 'show'])
    vi.runAllTimers()
    expect(calls).toEqual(['all:true:true', 'show', 'all:false:true'])
  })

  it('just shows for a fullscreen restore', () => {
    const { win, calls } = fakeWindow()
    showOnCurrentSpace(win, () => calls.push('show'), { fullScreen: true })
    vi.runAllTimers()
    expect(calls).toEqual(['show'])
  })
})
