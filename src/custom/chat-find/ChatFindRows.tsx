import { useCallback, useState } from 'react'
import { VirtualizedList } from '@/components/ui/virtualized-list'
import { cn } from '@/lib/class-names'
import type { ChatFindRow } from './types'

const ROW_HEIGHT_PX = 28
const rowKey = (row: ChatFindRow): string => row.id

const time = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' })
const dayAndTime = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit'
})

function whenText(at: number | null): string {
  if (at === null) {
    return ''
  }
  const date = new Date(at)
  return date.toDateString() === new Date().toDateString()
    ? time.format(date)
    : dayAndTime.format(date)
}

function whoText(row: ChatFindRow): string {
  if (row.from === 'tool') {
    return row.tool ?? 'Komut'
  }
  return row.from === 'user' ? 'Sen' : 'Claude'
}

export function ChatFindRows({
  rows,
  activeId,
  onOpen
}: {
  rows: readonly ChatFindRow[]
  activeId: string | undefined
  onOpen: (rowId: string) => void
}): React.JSX.Element {
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const renderRow = useCallback(
    (row: ChatFindRow) => (
      <button
        key={row.id}
        type="button"
        data-current={row.id === activeId}
        // The search field keeps the keyboard, so Enter still steps on.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onOpen(row.id)}
        className={cn(
          'flex h-7 w-full items-center gap-2 px-3 text-left text-xs hover:bg-accent',
          row.id === activeId && 'bg-accent'
        )}
      >
        <span
          className={cn(
            'w-11 shrink-0 truncate text-2xs text-muted-foreground',
            row.from === 'user' && 'font-semibold text-foreground'
          )}
        >
          {whoText(row)}
        </span>
        <span className="min-w-0 flex-1 truncate">
          {row.before}
          <mark className="rounded-[2px] bg-search-match/45 text-foreground dark:bg-search-match/25">
            {row.match}
          </mark>
          {row.after}
        </span>
        <span className="shrink-0 text-2xs text-muted-foreground tabular-nums">
          {row.count > 1 && `${row.count}× · `}
          {whenText(row.at)}
        </span>
      </button>
    ),
    [activeId, onOpen]
  )
  return (
    <div
      ref={setScroller}
      className="scrollbar-sleek max-h-42 shrink-0 overflow-y-auto border-t border-border"
    >
      <VirtualizedList
        rows={rows}
        getRowKey={rowKey}
        renderRow={renderRow}
        scrollElement={scroller}
        estimateRowHeightPx={ROW_HEIGHT_PX}
        activeRowKey={activeId}
        minimumRows={1}
        fixedRowHeight
      />
    </div>
  )
}
