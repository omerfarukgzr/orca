// Status bar: Orca's own terminal font size (Settings › Terminal) with − and +, beside the voice button.
import React from 'react'
import { Minus, Plus, Type } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { keepPaneFocusPressProps } from '@/lib/overlay-interaction/focus-keeping-press'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { isCustomFeatureEnabled } from '../features'
import { MAX_ZOOM_FONT, MIN_ZOOM_FONT, stepTerminalFont } from './step-terminal-font'

const BUTTON_CLASS =
  'inline-flex size-4 cursor-pointer items-center justify-center rounded hover:bg-accent/70 hover:text-foreground disabled:pointer-events-none disabled:opacity-40'

// The size lands in the store only after main saves it, so a quick second press waits for the first.
let lastPress: Promise<void> = Promise.resolve()

function step(delta: 1 | -1): void {
  lastPress = lastPress.then(() => {
    const { settings, updateSettings } = useAppStore.getState()
    return updateSettings({
      terminalFontSize: stepTerminalFont(settings?.terminalFontSize, delta)
    })
  })
}

export function TerminalZoomStepper(): React.JSX.Element | null {
  const enabled = useAppStoreKey('settings', (settings) =>
    isCustomFeatureEnabled('terminal-zoom-stepper', settings)
  )
  const size = useAppStoreKey('settings', (settings) => settings?.terminalFontSize ?? 14)
  if (!enabled) {
    return null
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          role="group"
          aria-label="Terminal yazı boyutu"
          data-custom-terminal-zoom
          className="inline-flex shrink-0 items-center gap-0.5 text-muted-foreground"
          {...keepPaneFocusPressProps}
        >
          <Type className="size-3" />
          <button
            type="button"
            aria-label="Terminal yazısını küçült"
            className={BUTTON_CLASS}
            disabled={size <= MIN_ZOOM_FONT}
            onClick={() => step(-1)}
          >
            <Minus className="size-3" />
          </button>
          <span className="min-w-4 text-center text-[11px] tabular-nums">{size}</span>
          <button
            type="button"
            aria-label="Terminal yazısını büyüt"
            className={BUTTON_CLASS}
            disabled={size >= MAX_ZOOM_FONT}
            onClick={() => step(1)}
          >
            <Plus className="size-3" />
          </button>
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        Terminal yazı boyutu
      </TooltipContent>
    </Tooltip>
  )
}
