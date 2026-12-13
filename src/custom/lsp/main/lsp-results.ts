import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { CustomLspLocation } from '../lsp-types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

type LspRange = {
  start: { line: number; character: number }
  end: { line: number; character: number }
}

function isPosition(value: unknown): value is LspRange['start'] {
  return isRecord(value) && typeof value.line === 'number' && typeof value.character === 'number'
}

function isRange(value: unknown): value is LspRange {
  return isRecord(value) && isPosition(value.start) && isPosition(value.end)
}

/** Location and LocationLink both reduce to a file uri and the range to select. */
function uriAndRange(item: unknown): { uri: string; range: LspRange } | null {
  if (!isRecord(item)) {
    return null
  }
  if (typeof item.targetUri === 'string' && isRange(item.targetSelectionRange)) {
    return { uri: item.targetUri, range: item.targetSelectionRange }
  }
  if (typeof item.uri === 'string' && isRange(item.range)) {
    return { uri: item.uri, range: item.range }
  }
  return null
}

const CONTEXT_LINES = 24

function fileLines(): (filePath: string) => string[] {
  const files = new Map<string, string[]>()
  return (filePath) => {
    let lines = files.get(filePath)
    if (!lines) {
      try {
        lines =
          statSync(filePath).size > 4_000_000 ? [] : readFileSync(filePath, 'utf8').split('\n')
      } catch {
        lines = []
      }
      files.set(filePath, lines)
    }
    return lines
  }
}

/** withContext: attach the lines Monaco's definition hover previews (definition answers only). */
export function toLocations(result: unknown, withContext = false): CustomLspLocation[] {
  const list: unknown[] = Array.isArray(result) ? result : result ? [result] : []
  const linesOf = fileLines()
  return list.flatMap((item) => {
    const found = uriAndRange(item)
    if (!found?.uri.startsWith('file:')) {
      return []
    }
    const filePath = fileURLToPath(found.uri)
    const { start, end } = found.range
    const lines = linesOf(filePath)
    return [
      {
        filePath,
        startLine: start.line,
        startCharacter: start.character,
        endLine: end.line,
        endCharacter: end.character,
        preview: (lines[start.line] ?? '').trim().slice(0, 200),
        ...(withContext && lines.length > start.line
          ? { context: lines.slice(start.line, start.line + CONTEXT_LINES) }
          : {})
      }
    ]
  })
}

function hoverPart(part: unknown): string {
  if (typeof part === 'string') {
    return part
  }
  if (!isRecord(part) || typeof part.value !== 'string') {
    return ''
  }
  return typeof part.language === 'string'
    ? `\`\`\`${part.language}\n${part.value}\n\`\`\``
    : part.value
}

export function hoverText(result: unknown): string | null {
  const contents = isRecord(result) ? result.contents : undefined
  if (!contents) {
    return null
  }
  const parts: unknown[] = Array.isArray(contents) ? contents : [contents]
  return parts.map(hoverPart).join('\n\n').trim() || null
}
