import React, { useEffect } from 'react'
import { Minus, Plus } from 'lucide-react'
import { useAppStore } from '@/store/index'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { isCustomFeatureEnabled } from '../features'
import { isProjectViewEnabled } from './project-view-model'

const SETTING = 'customProjectRowTextPx'
const MIN = 10
const MAX = 18
const DEFAULT = 13

function readSize(settings: unknown): number {
  if (!isCustomFeatureEnabled('project-row-size', settings as object | null | undefined)) {
    return DEFAULT
  }
  const raw = settings == null ? undefined : Reflect.get(settings as object, SETTING)
  return typeof raw === 'number' && raw >= MIN && raw <= MAX ? raw : DEFAULT
}

/** Row text size and height as CSS variables, so tab and worktree rows follow the menu's stepper. */
export function useProjectRowSizeVars(): void {
  const size = useAppStore((s) => readSize(s.settings))
  useEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--pv-row-text', `${size}px`)
    root.setProperty('--pv-row-h', `${Math.round(size * 2.3)}px`)
  }, [size])
  useEffect(() => {
    if (document.getElementById('pv-row-header-css')) {
      return
    }
    const style = document.createElement('style')
    style.id = 'pv-row-header-css'
    style.textContent = HEADER_CSS
    document.head.append(style)
  }, [])
}

/** Roomy rows (design 1.e): project headers and agent rows grow with the stepper (32px / 30px at 13px),
 * rows sit 3px apart and projects 8px apart, without touching Orca's own components. Agent rows show the
 * title alone; Orca's " - <last activity>" tail stays in the hover title. Followed handoffs
 * hang off the tab that opened them by a ├ / └ branch. */
const HEADER_CSS = `[data-repo-header-id]{height:calc(var(--pv-row-text,13px) * 2.5)}
[data-repo-header-id] .truncate.leading-4{font-size:var(--pv-row-text,13px)}
[data-pv-card]{margin-bottom:8px}
[data-pv-card] .gap-px{gap:3px}
[data-pv-card] .compact-agent-row{height:var(--pv-row-h,30px)}
[data-pv-card] .compact-agent-row .truncate>span+span{display:none}
[data-pv-handoff]::before{content:"";position:absolute;left:calc(var(--pv-row-text,13px) * -0.75);top:-3px;bottom:0;width:1px;background:color-mix(in srgb,var(--foreground) 16%,transparent)}
[data-pv-handoff=last]::before{bottom:calc(var(--pv-row-h,30px) / 2);border-bottom-left-radius:4px}
[data-pv-handoff]::after{content:"";position:absolute;left:calc(var(--pv-row-text,13px) * -0.75);top:calc(var(--pv-row-h,30px) / 2);width:calc(var(--pv-row-text,13px) * 0.6);height:1px;background:color-mix(in srgb,var(--foreground) 16%,transparent)}`

function save(size: number): void {
  void useAppStore.getState().updateSettings({ [SETTING]: size } as Partial<GlobalSettings>)
}

/** "Satır boyu − 13 +" in the sidebar's options menu; only with the project view. */
export function ProjectRowSizeOption(): React.JSX.Element | null {
  const settings = useAppStore((s) => s.settings)
  if (!isProjectViewEnabled(settings) || !isCustomFeatureEnabled('project-row-size', settings)) {
    return null
  }
  const size = readSize(settings)
  const step = (delta: number) => (event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    save(Math.min(MAX, Math.max(MIN, size + delta)))
  }
  const button =
    'inline-flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40'
  return (
    <div className="flex items-center justify-between px-2 py-1.5 text-sm">
      <span>Satır boyu</span>
      <span className="flex items-center gap-1.5">
        <button
          type="button"
          className={button}
          disabled={size <= MIN}
          onClick={step(-1)}
          aria-label="Küçült"
        >
          <Minus className="size-3" />
        </button>
        <span className="w-5 text-center text-xs tabular-nums">{size}</span>
        <button
          type="button"
          className={button}
          disabled={size >= MAX}
          onClick={step(1)}
          aria-label="Büyüt"
        >
          <Plus className="size-3" />
        </button>
      </span>
    </div>
  )
}
