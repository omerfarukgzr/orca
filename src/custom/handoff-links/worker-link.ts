// Writes handoff links from the main process (no electron import, so runtime code and tests can load it).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { isCustomFeatureEnabled } from '../features'
import { customLog } from '../event-log/custom-log'
import { HANDOFF_LINKS_FILE, parseHandoffLinks, type HandoffLinks } from './handoff-links-types'

const file = (): string => join(homedir(), HANDOFF_LINKS_FILE)

export function readHandoffLinksFile(): HandoffLinks {
  try {
    return parseHandoffLinks(JSON.parse(readFileSync(file(), 'utf8')))
  } catch {
    // Missing or half-written file: no links until the next write.
    return {}
  }
}

/** Writes one child → parent link in orca-devret's shape (atomic rename, like orca-devret). */
export function recordHandoffLink(child: string, parent: string): void {
  // Tests start workers too; they must never touch the user's real link file.
  if (process.env.VITEST || !child || !parent || child === parent) {
    return
  }
  let raw: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(readFileSync(file(), 'utf8'))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      raw = parsed as Record<string, unknown>
    }
  } catch {
    // Missing or unreadable: start a new file.
  }
  raw[child] = { ebeveyn: parent, zaman: Math.floor(Date.now() / 1000) }
  mkdirSync(dirname(file()), { recursive: true })
  const tmp = `${file()}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(raw, null, 1), 'utf8')
  renameSync(tmp, file())
}

/** Puts an orchestration worker's tab under the tab that started it, the moment the tab exists. */
export async function linkWorkerTabToCreator(
  childTabId: string | undefined,
  creatorHandle: string | null | undefined,
  showTerminal: (handle: string) => Promise<{ tabId?: string }>
): Promise<void> {
  if (!childTabId || !creatorHandle || !isCustomFeatureEnabled('handoff-links')) {
    return
  }
  try {
    const parent = (await showTerminal(creatorHandle)).tabId
    if (parent) {
      customLog('handoff-links', 'worker tab linked', { child: childTabId, parent })
      recordHandoffLink(childTabId, parent)
    }
  } catch {
    // A chat creator or a gone terminal has no tab to hang under; orca-devret --bagla still can.
  }
}

/** The worker tab's title: the Task's own with the feature on, Orca's worker-<task> otherwise. */
export function handoffTaskTitle(title: string | null | undefined): string | undefined {
  return title && isCustomFeatureEnabled('handoff-links') ? title : undefined
}
