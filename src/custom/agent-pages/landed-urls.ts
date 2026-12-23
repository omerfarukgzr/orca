// Main: where the address asked of a page ended up, so the same request finds that page again. Kept on
// disk: open pages outlive a restart, and come back at the address they landed on.
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { redactKagiSessionToken } from '../../shared/browser/navigation/browser-url'
import { isSameAddress } from './same-address'

type Landing = { asked: string[]; landed: string }

const MAX_LANDINGS = 300
/** A page that replaces its own address later than this did it for something the user or agent did there. */
const REDIRECT_WINDOW_MS = 10_000

let landings: Map<string, Landing> | null = null

const storePath = (): string =>
  path.join(getAppEnvironment().getPath('userData'), 'custom-page-landings.json')

function load(): Map<string, Landing> {
  if (!landings) {
    try {
      landings = new Map(JSON.parse(readFileSync(storePath(), 'utf8')) as [string, Landing][])
    } catch {
      landings = new Map()
    }
  }
  return landings
}

function noteLanding(pageId: string, asked: readonly string[], landed: string): void {
  const all = load()
  const before = all.get(pageId)
  if (before?.landed === landed && asked.every((url) => before.asked.includes(url))) {
    return
  }
  all.delete(pageId)
  all.set(pageId, { asked: [...asked], landed })
  if (all.size > MAX_LANDINGS) {
    all.delete(all.keys().next().value!)
  }
  try {
    writeFileSync(storePath(), JSON.stringify([...all]), { mode: 0o600 })
    chmodSync(storePath(), 0o600)
  } catch (error) {
    console.warn('[agent-pages] landings not saved:', error)
  }
}

/** Page id → where it landed. A page that has since gone elsewhere no longer shows that address. */
export function landingsOf(requested: string): Record<string, string> {
  return Object.fromEntries(
    [...load()]
      .filter(([, { asked }]) => asked.some((url) => isSameAddress(requested, url)))
      .map(([pageId, { landed }]) => [pageId, landed])
  )
}

/** Follows a page's redirects, whoever opened it: the server's, and those the page's own script makes
 *  after it loaded. The latter replace the history entry; a link followed adds one. */
export function watchLandings(
  guest: Electron.WebContents,
  pageIdOf: () => string | undefined
): () => void {
  let starting: string | null = null
  let entry = { asked: [] as string[], landed: '', at: 0, index: -1, length: -1 }

  // A page can load before it is registered under its id; later events save it then.
  const save = (): void => {
    const pageId = pageIdOf()
    const asked = entry.asked.filter((url) => !isSameAddress(url, entry.landed))
    if (pageId && asked.length > 0) {
      noteLanding(pageId, asked, entry.landed)
    }
  }
  const onStart = (
    _event: Electron.Event,
    url: string,
    isInPlace: boolean,
    isMainFrame: boolean
  ): void => {
    if (isMainFrame && !isInPlace) {
      starting = redactKagiSessionToken(url)
    }
  }
  const arrive = (rawUrl: string, started: string | null): void => {
    const url = redactKagiSessionToken(rawUrl)
    // Upstream's tests drive this hook with guests that have no history.
    const index = guest.navigationHistory?.getActiveIndex?.() ?? -1
    const length = guest.navigationHistory?.length?.() ?? -1
    const replaced =
      index === entry.index && length === entry.length && Date.now() - entry.at < REDIRECT_WINDOW_MS
    const asked = [
      ...(replaced ? [...entry.asked, entry.landed] : []),
      ...(started ? [started] : [])
    ]
    entry = {
      asked: [...new Set(asked)].filter((from) => /^https?:/.test(from)),
      landed: url,
      at: replaced ? entry.at : Date.now(),
      index,
      length
    }
    save()
  }
  const onNavigate = (_event: Electron.Event, url: string): void => {
    arrive(url, starting)
    starting = null
  }
  const onInPage = (_event: Electron.Event, url: string, isMainFrame: boolean): void => {
    if (isMainFrame) {
      arrive(url, null)
    }
  }
  guest.on('did-start-navigation', onStart)
  guest.on('did-navigate', onNavigate)
  guest.on('did-navigate-in-page', onInPage)
  guest.on('did-stop-loading', save)
  return () => {
    guest.off('did-start-navigation', onStart)
    guest.off('did-navigate', onNavigate)
    guest.off('did-navigate-in-page', onInPage)
    guest.off('did-stop-loading', save)
  }
}
