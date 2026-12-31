import { Suspense, useEffect, useState } from 'react'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { watchImageClicks } from './watch-image-clicks'

const PanZoomImageDialog = lazy(() =>
  import('@/components/editor/document-images/PanZoomImageDialog').then((module) => ({
    default: module.PanZoomImageDialog
  }))
)

/** The second click of a double click lands on the window that has just opened. */
const STAYS_OPEN_MS = 500

/** Opens a clicked Claude image in a window over the terminal. */
export function ClaudeImageClicks({
  pane,
  tabId,
  worktreeId
}: {
  pane: ManagedPane
  tabId: string
  worktreeId: string
}): React.ReactNode {
  const [opened, setOpened] = useState<{ src: string; at: number } | null>(null)
  // Orca wraps the same pane in a new object now and then, which must not drop a click on its way.
  const { terminal, container, leafId } = pane
  useEffect(
    () =>
      watchImageClicks({ terminal, container, leafId }, tabId, worktreeId, (picture) =>
        setOpened({ src: URL.createObjectURL(picture), at: Date.now() })
      ),
    [terminal, container, leafId, tabId, worktreeId]
  )
  useEffect(
    () => () => {
      if (opened) {
        URL.revokeObjectURL(opened.src)
      }
    },
    [opened]
  )
  return opened ? (
    <Suspense fallback={null}>
      <PanZoomImageDialog
        open
        onOpenChange={() => {
          if (Date.now() - opened.at > STAYS_OPEN_MS) {
            setOpened(null)
          }
        }}
        src={opened.src}
        title="Resim"
      />
    </Suspense>
  ) : null
}
