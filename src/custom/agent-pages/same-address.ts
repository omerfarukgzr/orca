// Whether an open page already shows the address a `tab create` asks for. Used by main and the renderer.
import { ORCA_BROWSER_BLANK_URL } from '../../shared/browser/browser-blank-page'
import { normalizeBrowserNavigationUrl } from '../../shared/browser/navigation/browser-url'

function parse(url: string): URL | null {
  const normalized = normalizeBrowserNavigationUrl(url)
  return normalized && normalized !== ORCA_BROWSER_BLANK_URL ? new URL(normalized) : null
}

const artifactId = (url: URL): string | null =>
  url.hostname === 'claude.ai' ? (/^\/artifact\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? null) : null

const keyOf = (url: URL): string =>
  [
    `${url.protocol}//${url.username}:${url.password}@${url.host}${url.pathname.replace(/\/$/, '')}`,
    url.search,
    url.hash
  ].join('\n')

/** Query and hash count: a hash route is a page of its own. An open Claude artifact adds its own
 *  (`?sk=…#page-…`), so there only a hash the request names counts. */
export function isSameAddress(requested: string, open: string): boolean {
  const wanted = parse(requested)
  const shown = parse(open)
  if (!wanted || !shown) {
    return false
  }
  const artifact = artifactId(wanted)
  if (artifact && artifact === artifactId(shown)) {
    return !wanted.hash || wanted.hash === shown.hash
  }
  return keyOf(wanted) === keyOf(shown)
}
