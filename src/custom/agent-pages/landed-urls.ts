// Main: where a redirected `tab create` ended up, so the same request finds its page again.
import { isSameAddress } from './same-address'

const MAX_LANDINGS = 300
const landings = new Map<string, { requested: string; landed: string }>()

export function noteLanding(pageId: string, requested: string, landed: string): void {
  landings.delete(pageId)
  if (isSameAddress(requested, landed)) {
    return
  }
  landings.set(pageId, { requested, landed })
  if (landings.size > MAX_LANDINGS) {
    landings.delete(landings.keys().next().value!)
  }
}

/** Page id → where it landed. A page that has since gone elsewhere no longer shows that address. */
export function landingsOf(requested: string): Record<string, string> {
  return Object.fromEntries(
    [...landings]
      .filter(([, landing]) => isSameAddress(requested, landing.requested))
      .map(([pageId, landing]) => [pageId, landing.landed])
  )
}
