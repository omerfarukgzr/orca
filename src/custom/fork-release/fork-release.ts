// A package published with src/custom/scripts/yayinla.sh is versioned "1.4.329-fork.125" and updates from
// this fork's GitHub releases. A package built with build-local.sh says "-local." and never updates itself.

const FORK_REPO_URL = 'https://github.com/omerfarukgzr/orca'
const FORK_VERSION_RE = /^\d+\.\d+\.\d+-fork\.(\d+)$/
const FORK_TAG_PATH_RE = /^\/omerfarukgzr\/orca\/releases\/tag\/(fork-\d+)$/

export const FORK_LATEST_RELEASE_URL = `${FORK_REPO_URL}/releases/latest`

export function isForkRelease(version: string): boolean {
  return FORK_VERSION_RE.test(version)
}

/** The release page of a published fork version; null for any other version. */
export function forkReleasePageUrl(version: string): string | null {
  const build = version.match(FORK_VERSION_RE)?.[1]
  return build ? `${FORK_REPO_URL}/releases/tag/fork-${build}` : null
}

/** GitHub sends /releases/latest to the newest release's page, or to the bare list while there is none. */
export function readLatestForkTag(redirectUrl: string): string | null {
  const target = URL.parse(redirectUrl, FORK_LATEST_RELEASE_URL)
  if (target?.origin !== 'https://github.com') {
    return null
  }
  return target.pathname.match(FORK_TAG_PATH_RE)?.[1] ?? null
}

export function forkDownloadUrl(tag: string): string {
  return `${FORK_REPO_URL}/releases/download/${tag}`
}
