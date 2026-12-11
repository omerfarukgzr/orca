import { X } from 'lucide-react'
import { createRoot, type Root } from 'react-dom/client'
import { cn } from '@/lib/class-names'
import type { CustomLspLocation } from '../lsp-types'

export type UsagesPanelState = {
  title: string
  rootPath: string | null
  locations: CustomLspLocation[]
  onPick: (location: CustomLspLocation) => void
}

function groupByFile(locations: CustomLspLocation[]): [string, CustomLspLocation[]][] {
  const groups = new Map<string, CustomLspLocation[]>()
  for (const location of locations) {
    const list = groups.get(location.filePath) ?? []
    list.push(location)
    groups.set(location.filePath, list)
  }
  return [...groups.entries()]
}

function displayPath(filePath: string, rootPath: string | null): string {
  return rootPath && filePath.startsWith(`${rootPath}/`)
    ? filePath.slice(rootPath.length + 1)
    : filePath
}

/** JetBrains "Find Usages" tool window: a docked list grouped by file that stays until closed. */
export function UsagesPanel({
  state,
  onClose
}: {
  state: UsagesPanelState
  onClose: () => void
}): React.JSX.Element {
  return (
    <div
      data-orca-custom="lsp-usages-panel"
      className="fixed inset-x-2 bottom-8 z-[65] flex h-64 flex-col overflow-hidden rounded-md border border-floating-border bg-floating-surface text-xs text-popover-foreground shadow-[0_16px_36px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl dark:shadow-[0_20px_44px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.04)]"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          onClose()
        }
      }}
    >
      <div className="flex items-center justify-between border-b border-floating-border px-2.5 py-1">
        <span className="font-medium">{state.title}</span>
        <button
          type="button"
          aria-label="Kapat"
          onClick={onClose}
          className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="overflow-y-auto py-1">
        {groupByFile(state.locations).map(([filePath, items]) => (
          <div key={filePath}>
            <div className="flex gap-2 px-2.5 pt-1.5 pb-0.5 font-medium">
              <span className="truncate">{displayPath(filePath, state.rootPath)}</span>
              <span className="text-muted-foreground">{items.length}</span>
            </div>
            {items.map((location) => (
              <button
                key={`${location.startLine}:${location.startCharacter}`}
                type="button"
                onClick={() => state.onPick(location)}
                className={cn(
                  'flex w-full items-baseline gap-2 py-0.5 pr-2.5 pl-6 text-left',
                  'hover:bg-accent hover:text-accent-foreground'
                )}
              >
                <span className="w-10 shrink-0 text-right text-muted-foreground">
                  {location.startLine + 1}
                </span>
                <span className="truncate font-mono">{location.preview}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

let panelRoot: Root | null = null

export function closeUsagesPanel(): void {
  panelRoot?.render(null)
}

export function showUsagesPanel(state: UsagesPanelState): void {
  if (!panelRoot) {
    const host = document.createElement('div')
    host.dataset.orcaCustom = 'lsp-usages-panel'
    document.body.appendChild(host)
    panelRoot = createRoot(host)
  }
  panelRoot.render(<UsagesPanel state={state} onClose={closeUsagesPanel} />)
}
