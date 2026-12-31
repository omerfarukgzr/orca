import { useEffect, useState } from 'react'
import { drawnCells, type DrawnMatch } from './go-to-match'

type Box = { top: number; left: number; width: number; height: number }

/** Marks the match on Claude's own screen, and follows it while the user scrolls. */
export function ChatFindMark({
  container,
  match
}: {
  container: HTMLElement
  match: DrawnMatch
}): React.JSX.Element {
  const [boxes, setBoxes] = useState<Box[]>([])

  useEffect(() => {
    const { terminal } = match
    let isLooking = false
    let isStale = false
    let isGone = false
    const mark = async (): Promise<void> => {
      // One look at a time; a screen drawn meanwhile gets its own after this one.
      isStale = isLooking
      if (isLooking) {
        return
      }
      isLooking = true
      const cells = await drawnCells(match)
      isLooking = false
      if (isGone) {
        return
      }
      if (isStale) {
        void mark()
        return
      }
      const screen = terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect()
      const origin = container.getBoundingClientRect()
      const height = (screen?.height ?? 0) / terminal.rows
      const width = (screen?.width ?? 0) / terminal.cols
      setBoxes((shown) =>
        cells.length === 0 && shown.length === 0
          ? shown
          : cells.map(({ row, from, to }) => ({
              top: (screen?.top ?? 0) - origin.top + row * height,
              left: (screen?.left ?? 0) - origin.left + from * width,
              width: (to - from) * width,
              height
            }))
      )
    }
    void mark()
    const rendered = terminal.onRender(() => void mark())
    return () => {
      isGone = true
      rendered.dispose()
    }
  }, [container, match])

  return (
    <>
      {boxes.map((box) => (
        <div
          key={`${box.top}:${box.left}`}
          data-chat-find-mark
          className="pointer-events-none absolute z-40 rounded-[2px] bg-search-match/45 ring-1 ring-search-match"
          style={box}
        />
      ))}
    </>
  )
}
