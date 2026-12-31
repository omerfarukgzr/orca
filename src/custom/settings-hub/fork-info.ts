export type ForkBuildInfo = {
  /** Fork build number: first-parent commits since the fork base 177b630, same on every Mac (record: ~/.local/state/orca-fork/builds/<n>.txt). */
  build?: number
  branch?: string
  commit?: string
  /** Commits on upstream/main the build does not have, per the last fetch before building. */
  upstreamAhead?: number
  /** Fork commits on top of upstream/main. */
  forkCommits?: number
  dirty?: boolean
  /** Built by yayinla.sh for other people: the build record exists only on the Macs that built it. */
  published?: boolean
  builtAt?: string
}

export function parseForkBuildInfo(raw: unknown): ForkBuildInfo | null {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? { ...parsed } : null
  } catch {
    return null
  }
}

/** Embedded by src/custom/scripts/fork-info-env.sh through Vite's VITE_ env. */
export function readForkBuildInfo(): ForkBuildInfo | null {
  return parseForkBuildInfo(Reflect.get(import.meta.env, 'VITE_ORCA_FORK_INFO'))
}
