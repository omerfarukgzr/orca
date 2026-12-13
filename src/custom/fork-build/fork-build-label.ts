import type { ForkBuildInfo } from '../settings-hub/fork-info'

export type ForkBuildLabel = { short: string; lines: string[] }

/** "#14" for a numbered build, "#14*" when it carried uncommitted changes, "dev" for a dev run. */
export function forkBuildLabel(info: ForkBuildInfo | null): ForkBuildLabel {
  if (!info) {
    return { short: 'dev', lines: ['Geliştirme sürümü: derleme numarası yok.'] }
  }
  const number = typeof info.build === 'number' ? `#${info.build}` : 'numarasız'
  const lines = [`Fork derlemesi ${number}`]
  if (info.commit) {
    lines.push(
      `${info.branch ?? '?'} · ${info.commit}${info.dirty ? ' + commit edilmemiş değişiklik' : ''}`
    )
  }
  if (info.builtAt) {
    lines.push(`Derlendi: ${info.builtAt}`)
  }
  if (typeof info.build === 'number') {
    lines.push(`İçeriği: ~/.local/state/orca-fork/builds/${info.build}.txt`)
  }
  return { short: `${number}${info.dirty ? '*' : ''}`, lines }
}
