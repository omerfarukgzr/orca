import React, { Suspense, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { cn } from '@/lib/class-names'
import { usePluginPanels } from '@/store/plugins/catalog/plugin-contribution-catalog'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import {
  BOTTOM_PANEL_MIN_HEIGHT,
  clampBottomPanelHeight,
  useBottomPanelStore
} from './bottom-panel-store'

const PluginPanel = lazy(() => import('@/components/right-sidebar/plugin-panels/PluginPanel'))

/** JetBrains-style tool window under the center area; shows a plugin panel whose sidebar tab is hidden. */
export function CustomBottomPanel({ visible }: { visible: boolean }): React.JSX.Element | null {
  const tabKey = useBottomPanelStore((s) => s.tabKey)
  const height = useBottomPanelStore((s) => s.height)
  const setHeight = useBottomPanelStore((s) => s.setHeight)
  const close = useBottomPanelStore((s) => s.close)
  const title = usePluginPanels().find((panel) => panel.tabKey === tabKey)?.title ?? ''
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [dragHeight, setDragHeight] = useState<number | null>(null)
  if (!tabKey || !isCustomFeatureEnabled('bottom-panel', useAppStore.getState().settings)) {
    return null
  }
  const available = (): number => rootRef.current?.parentElement?.clientHeight ?? window.innerHeight
  const shownHeight = clampBottomPanelHeight(dragHeight ?? height, available())

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    const startY = event.clientY
    const startHeight = shownHeight
    event.currentTarget.setPointerCapture(event.pointerId)
    const next = (clientY: number): number =>
      clampBottomPanelHeight(startHeight + startY - clientY, available())
    const target = event.currentTarget
    const onMove = (move: PointerEvent): void => setDragHeight(next(move.clientY))
    const onUp = (up: PointerEvent): void => {
      target.removeEventListener('pointermove', onMove)
      target.removeEventListener('pointerup', onUp)
      setHeight(next(up.clientY))
      setDragHeight(null)
    }
    target.addEventListener('pointermove', onMove)
    target.addEventListener('pointerup', onUp)
  }

  return (
    <div
      ref={rootRef}
      data-custom-bottom-panel=""
      className="relative flex shrink-0 flex-col border-t border-sidebar-border bg-app-canvas"
      style={{
        height: shownHeight,
        minHeight: BOTTOM_PANEL_MIN_HEIGHT,
        display: visible ? undefined : 'none'
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault()
          close()
        }
      }}
    >
      <div
        className={cn(
          'panel-drag-handle is-horizontal absolute -top-0.5 left-0 z-20 h-1 w-full cursor-row-resize',
          dragHeight !== null && 'is-dragging'
        )}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize bottom panel"
        onPointerDown={onPointerDown}
      >
        <span className="panel-drag-handle-band" />
      </div>
      {/* No title strip: the close button sits right of the plugin's first row, on Hay Git's --g-panel color. */}
      <div className="flex min-h-0 flex-1 flex-row" aria-label={title}>
        {/* Why: a guest webview swallows pointer moves, so it ignores the pointer while dragging. */}
        <div
          className={cn(
            'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
            dragHeight !== null && 'pointer-events-none'
          )}
        >
          <Suspense fallback={null}>
            <PluginPanel key={tabKey} tabKey={tabKey} visible={visible} />
          </Suspense>
        </div>
        <div className="flex w-8 shrink-0 items-start justify-center bg-[#262624] pt-2">
          <button
            type="button"
            className="sidebar-toggle"
            onClick={close}
            aria-label="Close bottom panel"
            title="Close (Esc)"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    </div>
  )
}
