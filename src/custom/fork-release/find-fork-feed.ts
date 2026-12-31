import { requestReleaseHead } from '../../main/updater/releases/updater-release-readiness'
import { FORK_LATEST_RELEASE_URL, forkDownloadUrl, readLatestForkTag } from './fork-release'

export type ForkFeed =
  | { kind: 'found'; tag: string; url: string }
  | { kind: 'none' }
  | { kind: 'unreachable' }

/** Names the newest release itself: /latest/ may move to another one between the check and the download. */
export async function findForkFeed(): Promise<ForkFeed> {
  const response = await requestReleaseHead(FORK_LATEST_RELEASE_URL, 'manual')
  if (!response?.redirectUrl) {
    return { kind: 'unreachable' }
  }
  const tag = readLatestForkTag(response.redirectUrl)
  return tag ? { kind: 'found', tag, url: forkDownloadUrl(tag) } : { kind: 'none' }
}
