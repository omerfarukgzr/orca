// Bottom-right of the status bar: which fork build is running, so "is X in this build?" is one glance.
import React from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAppStore } from '@/store/index'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from '../../renderer/src/components/status-bar/composition/status-bar-context-menu-policy'
import { isCustomFeatureEnabled } from '../features'
import { readForkBuildInfo } from '../settings-hub/fork-info'
import { forkBuildLabel } from './fork-build-label'

export function ForkBuildChip(): React.JSX.Element | null {
  const enabled = useAppStore((s) => isCustomFeatureEnabled('fork-build-chip', s.settings))
  if (!enabled) {
    return null
  }
  const label = forkBuildLabel(readForkBuildInfo())
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
          data-custom-fork-build
          className="shrink-0 cursor-default rounded px-1 py-0.5 font-mono text-[11px] text-muted-foreground"
        >
          {label.short}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6} className="max-w-80">
        <div className="flex flex-col gap-0.5">
          {label.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
