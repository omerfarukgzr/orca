import React from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { useHandoffFoldStore } from './handoff-fold'

export type HandoffFold = { openerId: string; handoffs: number; folded: boolean }

/** At an opener row's right edge: folds its handoffs away, then shows how many there are. It keeps one place and
 *  width in every state, so × never lands under a pointer that came for it. */
export function HandoffFoldToggle({ openerId, handoffs, folded }: HandoffFold): React.JSX.Element {
  const Chevron = folded ? ChevronRight : ChevronDown
  return (
    <button
      type="button"
      data-handoff-fold={folded ? 'closed' : 'open'}
      aria-expanded={!folded}
      aria-label={folded ? `${handoffs} devri göster` : 'Devirleri gizle'}
      className="absolute right-[3px] top-1/2 flex h-[18px] min-w-[34px] -translate-y-1/2 items-center justify-end gap-0.5 rounded px-0.5 text-[11px] leading-none tabular-nums text-muted-foreground hover:bg-worktree-sidebar-accent hover:text-foreground"
      {...keepPaneFocusPressProps}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        useHandoffFoldStore.getState().toggle(openerId)
      }}
    >
      {folded ? handoffs : null}
      <Chevron className="size-3" />
    </button>
  )
}
