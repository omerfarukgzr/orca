import React from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { HANDOFF_ROW } from './HandoffBranch'
import { HandoffFoldToggle, type HandoffFold } from './HandoffFoldToggle'

/** The front row sits on the active project's surface, so it takes a stronger wash and bold text. */
const FRONT_ROW =
  'bg-worktree-sidebar-foreground/13 [&_.worktree-agent-row-hover:hover]:bg-transparent [&_.compact-agent-row_.truncate>span:first-child]:font-semibold [&_.compact-agent-row_.truncate>span:first-child]:text-foreground'

/** Terminal and page icons share one 13px box so their labels line up. */
export const ICON_BOX = 'inline-flex size-[13px] shrink-0 items-center justify-center'

export const ROW_CLASS =
  'flex h-[var(--pv-row-h,26px)] min-w-0 cursor-pointer items-center gap-1.5 rounded-[6px] px-1.5 text-[length:var(--pv-row-text,13px)] leading-none text-muted-foreground worktree-agent-row-hover'

/** Hover swaps the row's trailing meta for ×, the tab strip's own close. */
export function RowShell({
  label,
  front,
  handoff = false,
  fold,
  onClose,
  children
}: {
  label: string
  front: boolean
  /** Opened by orca-devret and not opened by him yet: the title in Cave's "in use" blue. */
  handoff?: boolean
  /** Set on a row that opened handoffs. */
  fold?: HandoffFold
  onClose: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'group/pv-row relative min-w-0 rounded-[6px] [&_.compact-agent-row]:text-[length:var(--pv-row-text,13px)] [&_.compact-agent-row]:rounded-[6px] [&_.compact-agent-row]:px-1.5 [&_.compact-agent-row>.min-w-6]:hidden [&>:first-child]:group-hover/pv-row:pr-7',
        front && FRONT_ROW,
        handoff && HANDOFF_ROW,
        fold &&
          (fold.folded
            ? '[&>:first-child]:!pr-10 [&>:first-child]:group-hover/pv-row:!pr-[62px]'
            : '[&>:first-child]:!pr-6 [&>:first-child]:group-hover/pv-row:!pr-[62px]')
      )}
      data-pv-row={front ? 'front' : ''}
    >
      {children}
      {fold ? <HandoffFoldToggle {...fold} /> : null}
      <button
        type="button"
        aria-label={label}
        className={cn(
          'absolute top-1/2 hidden size-[18px] -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-worktree-sidebar-accent hover:text-foreground group-hover/pv-row:flex',
          fold ? 'right-[41px]' : 'right-[3px]'
        )}
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <X className="size-3" />
      </button>
    </div>
  )
}
