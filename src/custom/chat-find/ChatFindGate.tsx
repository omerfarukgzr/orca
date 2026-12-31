import { useState } from 'react'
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
  pane: ManagedPane
  tabId: string
  worktreeId: string
  children: React.ReactNode
}): React.ReactNode {
  // Decided as the bar opens: Claude leaving its full screen must not swap the bar under the user.
  const [opened, setOpened] = useState<{ isOpen: boolean; session: ChatFindSession | null }>({
    isOpen: false,
    session: null
  })
  if (find.isOpen !== opened.isOpen) {
    setOpened({
      isOpen: find.isOpen,
      session: find.isOpen ? chatFindSessionOf(pane, tabId, worktreeId) : opened.session
    })
  }
  return opened.session ? <ChatFind {...find} pane={pane} session={opened.session} /> : children
}
