// Main: an agent's `tab create` and `goto` follow the rule of clicked links. Orca's browser has no sign-in for
// outside sites, so the command is refused with the way to Chrome instead of ending on a sign-in page.
import { BrowserError } from '../../main/browser/browser-error'
import { normalizeBrowserNavigationUrl } from '../../shared/browser/navigation/browser-url'
import { opensInChrome } from './opens-in-chrome'

/** `callerTabId` is sent only by the CLI in an Orca terminal; the user's own navigation carries none. */
export function refuseChromeAddress(params: { url?: string; callerTabId?: string }): void {
  if (!params.callerTabId || !params.url) {
    return
  }
  if (opensInChrome(normalizeBrowserNavigationUrl(params.url) ?? undefined, undefined)) {
    throw new BrowserError(
      'invalid_argument',
      "Not opened: Orca's browser is only for claude.ai pages and local servers. The user is signed in to other sites in Chrome. To show this page to the user, run `/usr/bin/open -g <url>`; to read or use it yourself, use Claude in Chrome. Do not retry in Orca."
    )
  }
}
