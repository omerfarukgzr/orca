import React, { createContext, useContext } from 'react'
import { Volume2 } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useCapsuleOpener } from '../handoff-strip/handoff-strip-items'
import { speaksInTab, useSpeakingSpot } from './speaking-live'

/** Lit beside the session whose reply is being read aloud. */
export function SpeakingMark({ className }: { className?: string }): React.JSX.Element {
  return (
    <span
      role="img"
      aria-label="Sesli okunuyor"
      data-speaking=""
      className={cn('inline-flex shrink-0 text-foreground', className)}
    >
      <Volume2 className="size-3.5 motion-safe:animate-pulse" aria-hidden />
    </span>
  )
}

const RowSpeaks = createContext(false)
export const RowSpeaksProvider = RowSpeaks.Provider

/** Agent row hook: after the row's title. */
export function RowSpeakingMark(): React.JSX.Element | null {
  return useContext(RowSpeaks) ? <SpeakingMark /> : null
}

/** Tells a strip tab whether it speaks, itself or through a handoff that rides in it. */
export function useSpeakingInStrip(): (tabId: string) => boolean {
  const spot = useSpeakingSpot()
  const opener = useCapsuleOpener((tabId) => speaksInTab(spot, tabId))
  return (tabId) => tabId === opener || speaksInTab(spot, tabId)
}

/** Strip tab hook: after the tab's title. */
export function TabSpeakingMark({ tabId }: { tabId: string }): React.JSX.Element | null {
  return useSpeakingInStrip()(tabId) ? <SpeakingMark className="mr-1" /> : null
}
