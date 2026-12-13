import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ screen: { getAllDisplays: () => [] } }))

import { fitRectToOneDisplay } from './window-restore-bounds'

// Measured on the user's Mac: monitor 2560x1440 at 0,0 (menu bar 30), laptop 1280x800 at -1280,156.
const monitor = { x: 0, y: 30, width: 2560, height: 1410 }
const laptop = { x: -1280, y: 186, width: 1280, height: 770 }

describe('fitRectToOneDisplay', () => {
  it('pulls the saved rect that straddled both screens onto the monitor it mostly covered', () => {
    expect(
      fitRectToOneDisplay({ x: -771, y: 186, width: 2560, height: 770 }, [monitor, laptop])
    ).toEqual({ x: 0, y: 186, width: 2560, height: 770 })
  })

  it('keeps a rect that already fits on one screen', () => {
    const rect = { x: 687, y: 237, width: 1280, height: 770 }
    expect(fitRectToOneDisplay(rect, [monitor, laptop])).toEqual(rect)
  })

  it('keeps a window that lives on the laptop screen there', () => {
    const rect = { x: -1100, y: 300, width: 900, height: 500 }
    expect(fitRectToOneDisplay(rect, [monitor, laptop])).toEqual(rect)
  })

  it('shrinks a rect larger than the screen it mostly covers', () => {
    expect(
      fitRectToOneDisplay({ x: -1200, y: 100, width: 1400, height: 900 }, [monitor, laptop])
    ).toEqual({ x: -1280, y: 186, width: 1280, height: 770 })
  })

  it('leaves a rect on no screen alone', () => {
    const rect = { x: 9000, y: 9000, width: 800, height: 600 }
    expect(fitRectToOneDisplay(rect, [monitor, laptop])).toEqual(rect)
  })
})
