// Fork: sites that ask for a sign-in open in Chrome, where he is signed in; artifacts and local servers stay in Orca.
// custom-tools/bin/open keeps the same list for programs that call `open`.
import { isCustomFeatureEnabled } from '../features'

const KEPT_IN_ORCA = [
  /^\[/,
  /^[^.]+$/,
  /(^|\.)(localhost|local|test)$/,
  /^(127|10)\.\d+\.\d+\.\d+$/,
  /^192\.168\.\d+\.\d+$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/,
  /^0\.0\.0\.0$/,
  /(^|\.)claude\.ai$/
]

export function opensInChrome(
  url: string | undefined,
  settings: object | null | undefined
): boolean {
  if (!url || !/^https?:/i.test(url) || !isCustomFeatureEnabled('chrome-links', settings)) {
    return false
  }
  try {
    const { hostname } = new URL(url)
    return !KEPT_IN_ORCA.some((kept) => kept.test(hostname))
  } catch {
    return false
  }
}
