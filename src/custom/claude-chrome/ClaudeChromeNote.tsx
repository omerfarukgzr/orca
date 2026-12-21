import React, { useEffect, useState } from 'react'
import { useAppStore } from '@/store/index'
import { isCustomFeatureEnabled } from '../features'
import type { ClaudeChromeNote as Note } from './chrome-note-types'
import { ClaudeChromeBridgeButton } from './ClaudeChromeBridgeRow'

/** The Chrome follow's line in the Claude account menu: what stopped it and the one step to take. */
export function ClaudeChromeNote(): React.JSX.Element | null {
  const settings = useAppStore((s) => s.settings)
  const [note, setNote] = useState<Note>(null)
  useEffect(() => {
    const bridge = window.orcaClaudeChrome
    if (!bridge) {
      return
    }
    let live = true
    void bridge.read().then((n) => live && setNote(n))
    const off = bridge.onChange(setNote)
    return () => {
      live = false
      off()
    }
  }, [])
  if (!note || !isCustomFeatureEnabled('claude-chrome-follow', settings)) {
    return null
  }
  return note.state === 'failed' ? (
    <div role="alert" className="space-y-1.5 px-3 py-2 text-xs text-destructive">
      <p>{note.text}</p>
      {note.action === 'install_bridge' ? <ClaudeChromeBridgeButton /> : null}
    </div>
  ) : (
    <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
      {note.text}
    </p>
  )
}
