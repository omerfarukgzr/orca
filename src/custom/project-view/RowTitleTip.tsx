import React, { cloneElement, useRef, useState } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAppStore } from '@/store/index'
import { isProjectViewEnabled } from './project-view-model'

const DELAY_MS = 150
const GAP_PX = 8

/** From the name's right edge to past the row's, so × and the fold stay in sight. */
function offsetPastRow(name: HTMLElement | null): number {
  const row = name?.closest('[data-pv-row]')
  return name && row
    ? row.getBoundingClientRect().right - name.getBoundingClientRect().right + GAP_PX
    : GAP_PX
}

/** Agent row hook: only the session's name, at once, in place of Orca's slow native title with the whole reply. */
export function RowTitleTip({
  name,
  children
}: {
  /** Absent when the row has something else to say. */
  name: string | undefined
  children: React.ReactElement<{ title?: string }>
}): React.JSX.Element {
  const enabled = useAppStore((s) => isProjectViewEnabled(s.settings))
  const trigger = useRef<HTMLButtonElement>(null)
  const [offset, setOffset] = useState(GAP_PX)
  if (!enabled || !name) {
    return children
  }
  return (
    <Tooltip
      delayDuration={DELAY_MS}
      onOpenChange={(open) => {
        if (open) {
          setOffset(offsetPastRow(trigger.current))
        }
      }}
    >
      <TooltipTrigger asChild ref={trigger}>
        {cloneElement(children, { title: undefined })}
      </TooltipTrigger>
      <TooltipContent
        variant="surface"
        side="right"
        sideOffset={offset}
        showArrow={false}
        className="max-w-80"
      >
        <span className="line-clamp-2">{name}</span>
      </TooltipContent>
    </Tooltip>
  )
}
