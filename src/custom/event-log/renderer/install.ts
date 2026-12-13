// Renderer side of the event log: DOM listeners for clicks, shortcuts, focus and errors, a store
// subscription for tab/worktree changes, and a 250 ms batch to main. Imported once from main.tsx.
import { currentCause, installEventLogSink, logEvent, noteInputEvent } from '../custom-log'
import { EVENT_LOG_BATCH_MS, isEventLogEnabled, type EventLine } from '../event-log-types'
import {
  describeShortcut,
  describeTarget,
  focusRegionOf,
  isTextEntryTarget,
  type FocusRegion
} from './describe-input'
import { diffLayout, pickLayout, type LayoutSnapshot } from './layout-diff'

type StoreLike = {
  getState: () => LayoutSnapshot & { settings?: object | null }
  subscribe: (
    listener: (state: LayoutSnapshot & { settings?: object | null }) => void
  ) => () => void
}

const MAX_QUEUE = 2000
const STACK_LINES = 4

let store: StoreLike | null = null
let queue: EventLine[] = []
let timer: ReturnType<typeof setTimeout> | null = null

function enabled(): boolean {
  // Until the store loads, settings are unknown; the default is on.
  return store === null || isEventLogEnabled(store.getState().settings)
}

function flush(): void {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (queue.length === 0) {
    return
  }
  const lines = queue
  queue = []
  try {
    window.orcaEventLog?.send(lines)
  } catch {
    // A closing window can refuse the send; the lines are lost with it.
  }
}

function write(line: EventLine): void {
  if (queue.length >= MAX_QUEUE) {
    queue.shift()
  }
  queue.push(line)
  timer ??= setTimeout(flush, EVENT_LOG_BATCH_MS)
}

function activeView(): string | null {
  return store?.getState().activeView ?? null
}

const BUTTONS: Record<number, string> = { 0: 'left', 1: 'middle', 2: 'right' }

function modifiers(event: MouseEvent | KeyboardEvent): string[] | undefined {
  const mods: string[] = []
  if (event.metaKey) {
    mods.push('meta')
  }
  if (event.ctrlKey) {
    mods.push('ctrl')
  }
  if (event.altKey) {
    mods.push('alt')
  }
  if (event.shiftKey) {
    mods.push('shift')
  }
  return mods.length > 0 ? mods : undefined
}

function onPointer(event: PointerEvent | MouseEvent, name: 'pointerdown' | 'dblclick'): void {
  const button = BUTTONS[event.button]
  if (!button || !enabled()) {
    return
  }
  const seq = logEvent('click', name, {
    button,
    mods: modifiers(event),
    target: describeTarget(event.target, activeView())
  })
  noteInputEvent(seq)
}

function onKeyDown(event: KeyboardEvent): void {
  if (!enabled()) {
    return
  }
  const combo = describeShortcut(event, isTextEntryTarget(event.target))
  if (!combo) {
    return
  }
  noteInputEvent(
    logEvent('key', 'shortcut', { combo, region: focusRegionOf(event.target, activeView()) })
  )
}

let lastRegion: FocusRegion | null = null

function onFocusIn(event: FocusEvent): void {
  const region = focusRegionOf(event.target, activeView())
  if (region === lastRegion || !enabled()) {
    return
  }
  const from = lastRegion
  lastRegion = region
  logEvent('focus', 'region-changed', {
    from,
    to: region,
    target: describeTarget(event.target, activeView()),
    cause: currentCause()
  })
}

function stackHead(stack: string | undefined): string[] | undefined {
  return stack
    ?.split('\n')
    .slice(0, STACK_LINES + 1)
    .map((line) => line.trim().slice(0, 200))
}

function onError(event: Event): void {
  // Resource load failures also arrive as plain `error` events; only script errors are logged.
  if (!(event instanceof ErrorEvent)) {
    return
  }
  const error: unknown = event.error
  logEvent('error', 'uncaught', {
    message: String(event.message).slice(0, 300),
    source: event.filename ? `${event.filename}:${event.lineno}:${event.colno}` : undefined,
    stack: error instanceof Error ? stackHead(error.stack) : undefined
  })
}

function onRejection(event: PromiseRejectionEvent): void {
  const reason: unknown = event.reason
  logEvent('error', 'unhandled-rejection', {
    message: (reason instanceof Error ? reason.message : String(reason)).slice(0, 300),
    stack: reason instanceof Error ? stackHead(reason.stack) : undefined
  })
}

/** Exported for tests; install() calls it with the app store. */
export function followStore(next: StoreLike): void {
  store = next
  let last = pickLayout(next.getState())
  next.subscribe((state) => {
    const current = pickLayout(state)
    const changes = diffLayout(last, current)
    last = current
    if (changes.length === 0 || !enabled()) {
      return
    }
    const cause = currentCause()
    for (const change of changes) {
      logEvent(
        change.kind,
        change.event,
        cause === undefined ? change.data : { ...change.data, cause }
      )
    }
  })
}

function install(): void {
  installEventLogSink({ proc: 'renderer', write, isEnabled: enabled })
  const capture = { capture: true, passive: true } as const
  window.addEventListener('pointerdown', (e) => onPointer(e, 'pointerdown'), capture)
  window.addEventListener('dblclick', (e) => onPointer(e, 'dblclick'), capture)
  window.addEventListener('keydown', onKeyDown, capture)
  window.addEventListener('focusin', onFocusIn, capture)
  window.addEventListener('focus', () => logEvent('window', 'renderer-focused'))
  window.addEventListener('blur', () => logEvent('window', 'renderer-blurred'))
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  window.addEventListener('pagehide', flush)
  logEvent('window', 'renderer-started', { href: location.pathname.slice(0, 120) })
  void import('@/store/index')
    .then(({ useAppStore }) => followStore(useAppStore as unknown as StoreLike))
    .catch(() => logEvent('error', 'event-log-store-unavailable'))
}

if (typeof window !== 'undefined' && import.meta.env?.MODE !== 'test') {
  install()
}
