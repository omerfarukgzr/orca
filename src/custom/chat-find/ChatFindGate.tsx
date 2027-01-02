import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { ChatFind, type ChatFindProps } from './ChatFind'
import { chatFindSessionOf } from './chat-find-session'
import type { ChatFindSession } from './types'

/** Opens Find over the conversation on a Claude tab, and the terminal's own Find (`children`) elsewhere. */
export function ChatFindGate({
  pane,
  tabId,
  worktreeId,
  children,
  ...find
}: Omit<ChatFindProps, 'session' | 'pane'> & {
  pane: ManagedPane | null
  tabId: string
  worktreeId: string
  children: React.ReactNode
}): React.ReactNode {
  // Decided as the bar opens: Claude leaving its full screen must not swap the bar under the user.
  const [opened, setOpened] = useState<{
    isOpen: boolean
    paneId: number | null
    session: ChatFindSession | null
  }>({ isOpen: false, paneId: null, session: null })
  const paneId = pane?.id ?? null
  if (find.isOpen !== opened.isOpen || paneId !== opened.paneId) {
    const kept = paneId === opened.paneId ? opened.session : null
    setOpened({
      isOpen: find.isOpen,
      paneId,
      session: find.isOpen && pane ? chatFindSessionOf(pane, tabId, worktreeId) : kept
    })
  }
  // The terminal's own Find keeps its query across panes, so it stays mounted here and places itself.
  return pane && opened.session
    ? createPortal(
        <ChatFind {...find} key={pane.id} pane={pane} session={opened.session} />,
        pane.container
      )
    : children
}
