import { useEffect, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { cn } from '@/lib/class-names'
import type { CustomLspLocation } from '../lsp-types'
import { fileAndFolder } from './lsp-display-path'

export type UsagesPopupState = {
  title: string
  rootPath: string | null
  x: number
  y: number
  locations: CustomLspLocation[]
  onPick: (location: CustomLspLocation) => void
}

function UsagesPopup({
  state,
  onClose
}: {
  state: UsagesPopupState
  onClose: () => void
}): React.JSX.Element {
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      } else if (event.key === 'ArrowDown') {
        setActive((index) => Math.min(index + 1, state.locations.length - 1))
      } else if (event.key === 'ArrowUp') {
        setActive((index) => Math.max(index - 1, 0))
      } else if (event.key === 'Enter') {
        const location = state.locations[active]
        onClose()
        if (location) {
          state.onPick(location)
        }
      } else {
        return
      }
      event.preventDefault()
      event.stopPropagation()
    }
    const onPointer = (event: PointerEvent): void => {
      if (!(event.target instanceof Node) || !listRef.current?.contains(event.target)) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPointer, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pointerdown', onPointer, true)
    }
  }, [active, onClose, state])

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const maxTop = window.innerHeight - 340
  return (
    <div
      ref={listRef}
      role="listbox"
      data-orca-custom="lsp-usages"
      style={{ left: Math.min(state.x, window.innerWidth - 620), top: Math.min(state.y, maxTop) }}
      className="fixed z-[70] flex max-h-80 w-[600px] flex-col overflow-hidden rounded-md border border-floating-border bg-floating-surface text-xs text-popover-foreground shadow-[0_16px_36px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl dark:shadow-[0_20px_44px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.04)]"
    >
      <div className="border-b border-floating-border px-2.5 py-1.5 font-medium text-muted-foreground">
        {state.title}
      </div>
      <div className="overflow-y-auto py-1">
        {state.locations.map((location, index) => {
          const { name, folder } = fileAndFolder(location.filePath, state.rootPath)
          return (
            <button
              key={`${location.filePath}:${location.startLine}:${location.startCharacter}`}
              type="button"
              role="option"
              aria-selected={index === active}
              data-index={index}
              onMouseEnter={() => setActive(index)}
              onClick={() => {
                onClose()
                state.onPick(location)
              }}
              className={cn(
                'flex w-full items-baseline gap-2 px-2.5 py-1 text-left',
                index === active && 'bg-accent text-accent-foreground'
              )}
            >
              <span className="shrink-0 font-medium">{name}</span>
              <span className="max-w-[40%] shrink-0 truncate text-muted-foreground">{folder}</span>
              <span className="shrink-0 text-muted-foreground">{location.startLine + 1}</span>
              <span className="truncate font-mono text-muted-foreground">{location.preview}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

let root: Root | null = null

export function closeUsagesPopup(): void {
  root?.render(null)
}

export function showUsagesPopup(state: UsagesPopupState): void {
  if (!root) {
    const host = document.createElement('div')
    host.dataset.orcaCustom = 'lsp-usages'
    document.body.appendChild(host)
    root = createRoot(host)
  }
  root.render(<UsagesPopup key={Date.now()} state={state} onClose={closeUsagesPopup} />)
}
