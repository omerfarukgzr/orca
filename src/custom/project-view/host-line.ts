import type { Row } from '../../shared/sidebar-list/row-types'
import {
  getRepoExecutionHostIdOrDefault,
  LOCAL_EXECUTION_HOST_ID
} from '../../shared/execution-host/execution-host'

type HostRow = {
  type: string
  repo?: Extract<Row, { type: 'header' }>['repo']
  projectGroupDepth?: number
}

const hostStarts = new WeakSet<object>()

/** SectionHeader hook: a line goes above this header, the first of another host's projects. */
export function startsHostProjects(row: object): boolean {
  return hostStarts.has(row)
}

/** Orca gives header rows a fixed height; this is what the line and its spacing (ProjectHeaderShell) add to it. */
export function hostLineHeight(row: object): number {
  return hostStarts.has(row) ? 8 : 0
}

/** "All hosts" mixes the hosts' projects in one order; this keeps that order within each host, this Mac first. */
export function rowsByHost<R extends HostRow>(rows: R[]): R[] {
  // Orca's own host sections already separate them.
  if (rows.some((row) => row.type === 'host-header')) {
    return rows
  }
  const hosts = new Map<string, R[]>([[LOCAL_EXECUTION_HOST_ID, []]])
  const hostless: R[] = []
  let block: R[] = []
  const place = (): void => {
    const repo = block.find((row) => row.type === 'header' && row.repo)?.repo
    if (!repo) {
      hostless.push(...block)
      return
    }
    const host = getRepoExecutionHostIdOrDefault(repo, LOCAL_EXECUTION_HOST_ID)
    hosts.set(host, [...(hosts.get(host) ?? []), ...block])
  }
  for (const row of rows) {
    if (row.type === 'header' && !row.projectGroupDepth) {
      place()
      block = []
    }
    block.push(row)
  }
  place()
  const sections = [...hosts.values()].filter((section) => section.length > 0)
  rows.forEach((row) => hostStarts.delete(row))
  sections.slice(1).forEach(([first]) => hostStarts.add(first))
  return sections.length > 1 ? [...sections.flat(), ...hostless] : rows
}
