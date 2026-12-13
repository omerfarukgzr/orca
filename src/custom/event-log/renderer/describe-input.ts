// Turns DOM input into short, readable, content-free descriptions. Pure: no store, no IPC.

export type FocusRegion =
  | 'terminal'
  | 'editor'
  | 'browser'
  | 'chat'
  | 'dialog'
  | 'menu'
  | 'tab-bar'
  | 'sidebar'
  | 'right-sidebar'
  | 'app-rail'
  | 'settings'
  | 'other'

// First match wins, so inner surfaces come before the panels that hold them.
const REGIONS: readonly (readonly [string, FocusRegion])[] = [
  ['.xterm', 'terminal'],
  ['.monaco-editor', 'editor'],
  ['webview', 'browser'],
  ['[data-native-chat-root]', 'chat'],
  // The sidebar's rows are treeitem/listbox; its menus and dialogs are portalled outside it.
  ['[data-sidebar-content-shell]', 'sidebar'],
  ['[role="menu"],[role="menubar"],[role="listbox"]', 'menu'],
  ['[role="dialog"],[role="alertdialog"]', 'dialog'],
  ['#titlebar-tabs,[data-tab-strip-scroller],[data-tab-strip-slot]', 'tab-bar'],
  ['[data-testid="right-sidebar"]', 'right-sidebar'],
  ['[data-app-rail-item],[data-app-rail-hide-handle]', 'app-rail'],
  ['[data-settings-section]', 'settings']
]

/** Regions whose text is user content: their clicks are described by region only. */
const CONTENT_REGIONS = new Set<FocusRegion>(['terminal', 'editor', 'browser', 'chat'])

const MEANINGFUL =
  'button,a,input,select,textarea,summary,label,[role],[aria-label],[data-testid],[title],[data-tab-id]'
const ID_ATTRIBUTES = ['data-tab-id', 'data-tab-strip-slot', 'data-app-rail-item', 'data-testid']
const MAX_TEXT = 60
const MAX_TEXT_CHILDREN = 20

type ClosestCapable = {
  closest: (selector: string) => Element | null
}

function asElement(target: EventTarget | null): Element | null {
  const candidate = target as (Element & ClosestCapable) | null
  return candidate && typeof candidate.closest === 'function' ? candidate : null
}

export function focusRegionOf(target: EventTarget | null, activeView?: string | null): FocusRegion {
  const el = asElement(target)
  if (el) {
    for (const [selector, region] of REGIONS) {
      if (el.closest(selector)) {
        return region
      }
    }
  }
  return activeView === 'settings' ? 'settings' : 'other'
}

function shortText(el: Element): string | undefined {
  if (el.childElementCount > MAX_TEXT_CHILDREN) {
    return undefined
  }
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
  if (!text) {
    return undefined
  }
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text
}

function isTextEntry(el: Element): boolean {
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || (el as HTMLElement).isContentEditable === true
}

export type TargetDescription = {
  region: FocusRegion
  tag?: string
  role?: string
  label?: string
  testid?: string
  title?: string
  text?: string
  inputType?: string
  ids?: Record<string, string>
}

/** The nearest meaningful element's labels; never input values, never text inside content regions. */
export function describeTarget(
  target: EventTarget | null,
  activeView?: string | null
): TargetDescription {
  const region = focusRegionOf(target, activeView)
  const el = asElement(target)
  if (!el || CONTENT_REGIONS.has(region)) {
    return { region }
  }
  const meaningful = el.closest(MEANINGFUL) ?? el
  const out: TargetDescription = { region, tag: meaningful.tagName.toLowerCase() }
  const role = meaningful.getAttribute('role')
  const label = meaningful.getAttribute('aria-label')
  const testid = meaningful.getAttribute('data-testid')
  const title = meaningful.getAttribute('title')
  if (role) {
    out.role = role
  }
  if (label) {
    out.label = label.slice(0, MAX_TEXT)
  }
  if (testid) {
    out.testid = testid
  }
  if (title) {
    out.title = title.slice(0, MAX_TEXT)
  }
  if (isTextEntry(meaningful)) {
    out.inputType = meaningful.getAttribute('type') ?? meaningful.tagName.toLowerCase()
  } else if (!label) {
    const text = shortText(meaningful)
    if (text) {
      out.text = text
    }
  }
  for (const name of ID_ATTRIBUTES) {
    const holder = el.closest(`[${name}]`)
    const value = holder?.getAttribute(name)
    if (value && name !== 'data-testid') {
      out.ids = { ...out.ids, [name.replace(/^data-/, '')]: value.slice(0, 200) }
    }
  }
  return out
}

export type KeyLike = {
  key: string
  code: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  repeat?: boolean
}

const MODIFIER_KEYS = new Set(['Meta', 'Control', 'Alt', 'Shift', 'AltGraph', 'CapsLock', 'OS'])

function keyName(event: KeyLike): string {
  // `code` keeps ⌥-combos readable: on macOS ⌥T yields `key` "†".
  if (/^Key[A-Z]$/.test(event.code)) {
    return event.code.slice(3)
  }
  if (/^Digit\d$/.test(event.code)) {
    return event.code.slice(5)
  }
  if (event.key.length === 1) {
    return event.key.toUpperCase()
  }
  return event.key
}

/**
 * `Meta+Shift+T` for a shortcut, or null for anything that may be typed text: no ⌘/⌃/⌥, a lone
 * modifier, auto-repeat, or ⌥ alone in a text field (⌥ types characters such as @ on some layouts).
 */
export function describeShortcut(event: KeyLike, inTextEntry: boolean): string | null {
  if (event.repeat || MODIFIER_KEYS.has(event.key)) {
    return null
  }
  if (!event.metaKey && !event.ctrlKey && !event.altKey) {
    return null
  }
  if (!event.metaKey && !event.ctrlKey && inTextEntry) {
    return null
  }
  const parts: string[] = []
  if (event.metaKey) {
    parts.push('Meta')
  }
  if (event.ctrlKey) {
    parts.push('Ctrl')
  }
  if (event.altKey) {
    parts.push('Alt')
  }
  if (event.shiftKey) {
    parts.push('Shift')
  }
  parts.push(keyName(event))
  return parts.join('+')
}

/** Terminals, editors, inputs and contenteditable all take typed text. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  const el = asElement(target)
  if (!el) {
    return false
  }
  return isTextEntry(el) || el.closest('.xterm,.monaco-editor') !== null
}
