// Find for a Claude tab: the terminal's own bar over the whole conversation, with the matches listed under it.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  CaseSensitive,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  Regex,
  SquareTerminal,
  X
} from 'lucide-react'
import type { SearchState } from '@/components/terminal-pane/input/keyboard/terminal-keyboard-shortcut-matching'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { ImeInput } from '@/lib/text-input/ime/ime-text-field'
import type { ManagedPane } from '@/lib/pane-manager/pane-manager-types'
import { getFindRequestQuery } from '@/lib/text-search/find-query-bounds'
import { ChatFindMark } from './ChatFindMark'
import { ChatFindMessage } from './ChatFindMessage'
import { ChatFindRows } from './ChatFindRows'
import type { ChatFindSession } from './types'
import { useChatFind } from './use-chat-find'
import { useGoToMatch } from './use-go-to-match'

function BarButton({
  label,
  pressed,
  ...props
}: React.ComponentProps<typeof Button> & {
  label: string
  pressed?: boolean
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={pressed ? 'secondary' : 'ghost'}
          size="icon-xs"
          aria-label={label}
          aria-pressed={pressed}
          // A click leaves the keyboard in the search field.
          onMouseDown={(event) => event.preventDefault()}
          {...props}
        />
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

function isValidPattern(pattern: string): boolean {
  try {
    RegExp(pattern)
    return true
  } catch {
    return false
  }
}

export type ChatFindProps = {
  pane: Pick<ManagedPane, 'container' | 'terminal'>
  session: ChatFindSession
  isOpen: boolean
  onClose: () => void
  searchStateRef: React.RefObject<SearchState>
  inputRef: React.RefObject<HTMLInputElement | null>
}

export function ChatFind({
  pane,
  session,
  isOpen,
  onClose,
  searchStateRef,
  inputRef
}: ChatFindProps): React.JSX.Element | null {
  const t = useTranslate()
  const statusId = useId()
  const [typed, setTyped] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [regex, setRegex] = useState(false)
  const [tools, setTools] = useState(false)
  const term = getFindRequestQuery(typed)
  const queryError =
    term === null
      ? t('terminal.find.tooLong', 'Shorten search')
      : regex && !isValidPattern(term)
        ? t('terminal.find.invalidRegex', 'Invalid regex')
        : null
  const query = useMemo(
    () => (term === null || queryError ? null : { query: term, caseSensitive, regex, tools }),
    [caseSensitive, queryError, regex, term, tools]
  )
  const { shownQuery, rows, total, position, spot, problem, step, stepRow, openRow } = useChatFind(
    session,
    query,
    isOpen
  )
  const activeRow = rows[spot.row]
  const barRef = useRef<HTMLDivElement>(null)
  const isCovered = useCallback(
    (row: number) => {
      const screen = pane.terminal.element?.querySelector('.xterm-screen')?.getBoundingClientRect()
      const bar = barRef.current?.getBoundingClientRect()
      return (
        !!screen && !!bar && screen.top + (row * screen.height) / pane.terminal.rows < bar.bottom
      )
    },
    [pane]
  )
  const { trip, stop } = useGoToMatch({
    terminal: pane.terminal,
    session,
    query: isOpen ? shownQuery : null,
    row: activeRow,
    spot,
    isCovered
  })

  // ⌘G reaches the search from the terminal too.
  useEffect(() => {
    searchStateRef.current = {
      query: isOpen ? (query?.query ?? '') : '',
      caseSensitive,
      regex,
      isOpen,
      navigate: step
    }
    return () => {
      searchStateRef.current = { ...searchStateRef.current, navigate: undefined }
    }
  }, [caseSensitive, isOpen, query, regex, searchStateRef, step])

  // Escape ends the search from Claude's own prompt too, before Claude takes it for an interrupt.
  useEffect(() => {
    if (!isOpen) {
      return
    }
    const end = (event: KeyboardEvent): void => {
      if (
        event.key !== 'Escape' ||
        event.isComposing ||
        !(event.target instanceof Element) ||
        !pane.container.contains(event.target) ||
        !event.target.closest('.xterm, [data-terminal-search-root]')
      ) {
        return
      }
      event.preventDefault()
      event.stopImmediatePropagation()
      if (trip.state === 'going') {
        stop()
      } else {
        onClose()
      }
    }
    window.addEventListener('keydown', end, true)
    return () => window.removeEventListener('keydown', end, true)
  }, [isOpen, onClose, pane, stop, trip.state])

  const handleInputRef = useCallback(
    (input: HTMLInputElement | null) => {
      inputRef.current = input
      // The bar remounts in the active pane; only opening it takes the keyboard.
      if (!searchStateRef.current.isOpen) {
        input?.focus()
        input?.select()
      }
    },
    [inputRef, searchStateRef]
  )

  if (!isOpen) {
    return null
  }

  const error =
    queryError ??
    (problem === 'too-slow' ? 'Regex çok yavaş' : problem === 'failed' ? 'Sohbet okunamadı' : null)
  const status = !shownQuery
    ? null
    : total === 0
      ? t('auto.components.TerminalSearch.10e039b591', 'No results')
      : `${position}/${total}`
  const placeholder = t('auto.components.TerminalSearch.e07012f26e', 'Search...')
  const moveByKey = (event: React.KeyboardEvent): void => {
    if (event.key === 'Enter') {
      step(event.shiftKey ? 'previous' : 'next')
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      stepRow(event.key === 'ArrowDown' ? 1 : -1)
    }
  }

  return (
    <>
      {trip.state === 'shown' && <ChatFindMark container={pane.container} match={trip.match} />}
      <div
        data-terminal-search-root
        role="search"
        className="pointer-events-none absolute top-[var(--orca-pane-top-banner-offset,0px)] right-0 bottom-0 z-50 w-[calc(560px+1rem)] max-w-full p-2"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <div
          ref={barRef}
          // A click in the opened message takes the keyboard here, never to the Claude behind it.
          tabIndex={-1}
          data-pane-prevent-terminal-focus
          onKeyDown={(event) => {
            if (event.target === event.currentTarget) {
              moveByKey(event)
            }
          }}
          className="@container pointer-events-auto flex max-h-full flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-floating outline-none"
        >
          <div className="grid shrink-0 grid-cols-1 items-center gap-1 px-2 py-1 @[24rem]:grid-cols-[minmax(0,1fr)_auto]">
            <div className="flex min-w-0 items-center gap-1">
              <ImeInput
                ref={handleInputRef}
                type="text"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                onKeyDown={moveByKey}
                placeholder={placeholder}
                aria-label={placeholder}
                aria-invalid={!!error}
                aria-describedby={statusId}
                className="min-w-0 flex-1 border-none bg-transparent text-sm text-popover-foreground outline-none placeholder:text-muted-foreground"
              />
              <BarButton
                pressed={tools}
                onClick={() => setTools((on) => !on)}
                label="Komutları ve çıktılarını da ara"
              >
                <SquareTerminal className="size-3.5" />
              </BarButton>
              <BarButton
                pressed={caseSensitive}
                onClick={() => setCaseSensitive((on) => !on)}
                label={t('auto.components.TerminalSearch.90c61387d9', 'Case sensitive')}
              >
                <CaseSensitive className="size-3.5" />
              </BarButton>
              <BarButton
                pressed={regex}
                onClick={() => setRegex((on) => !on)}
                label={t('auto.components.TerminalSearch.42e466b9f1', 'Regex')}
              >
                <Regex className="size-3.5" />
              </BarButton>
            </div>
            <div className="flex min-w-0 items-center gap-1">
              <span
                id={statusId}
                role="status"
                title={error ?? status ?? undefined}
                className={cn(
                  'min-w-20 flex-1 truncate pr-1 text-xs tabular-nums @[24rem]:text-right',
                  error ? 'text-destructive' : 'text-muted-foreground'
                )}
              >
                {error ?? status}
              </span>
              {trip.state === 'going' && (
                <LoaderCircle className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
              )}
              <BarButton
                disabled={!activeRow}
                onClick={() => step('previous')}
                label={t('auto.components.TerminalSearch.0f3066256e', 'Previous match')}
              >
                <ChevronUp className="size-3.5" />
              </BarButton>
              <BarButton
                disabled={!activeRow}
                onClick={() => step('next')}
                label={t('auto.components.TerminalSearch.7cb40c04eb', 'Next match')}
              >
                <ChevronDown className="size-3.5" />
              </BarButton>
              <div className="mx-0.5 h-4 w-px shrink-0 bg-border" />
              <BarButton
                onClick={onClose}
                label={t('auto.components.TerminalSearch.db234b7519', 'Close')}
              >
                <X className="size-3.5" />
              </BarButton>
            </div>
          </div>
          {activeRow && shownQuery && (
            <>
              <ChatFindRows rows={rows} activeId={activeRow.id} onOpen={openRow} />
              {trip.state === 'not-drawn' && (
                <ChatFindMessage
                  session={session}
                  row={activeRow}
                  nth={spot.nth}
                  query={shownQuery}
                />
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}
