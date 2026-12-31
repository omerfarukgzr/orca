import { buildSearchFoldIndex, foldSearchText } from '../../shared/locale-lowercase-index'
import type { ChatFindQuery, ChatFindRow } from './types'

export type MatchRange = [start: number, end: number]
export type FindMatches = (text: string, limit?: number) => MatchRange[]

/** The bar counts with this in main and the opened message is marked with it in the renderer. */
export function matcherFor({
  query,
  caseSensitive,
  regex
}: Pick<ChatFindQuery, 'query' | 'caseSensitive' | 'regex'>): FindMatches {
  const typed = query.normalize('NFC')
  if (regex) {
    const pattern = new RegExp(typed, caseSensitive ? 'g' : 'gi')
    return (text, limit = Infinity) => {
      const ranges: MatchRange[] = []
      for (const found of text.matchAll(pattern)) {
        if (ranges.length >= limit) {
          break
        }
        if (found[0]) {
          ranges.push([found.index, found.index + found[0].length])
        }
      }
      return ranges
    }
  }
  if (caseSensitive) {
    return (text, limit) => rangesOf(text, typed, limit)
  }
  const folded = foldSearchText(typed)
  return (text, limit) => {
    const lower = foldSearchText(text)
    const ranges = rangesOf(lower, folded, limit)
    if (lower.length === text.length || ranges.length === 0) {
      return ranges
    }
    // Folding dropped a combining dot, so offsets moved.
    const { originalStartByNormalizedOffset: starts, originalEndByNormalizedOffset: ends } =
      buildSearchFoldIndex(text)
    return ranges.map(([start, end]) => [starts?.[start] ?? start, ends?.[end - 1] ?? end])
  }
}

function rangesOf(text: string, query: string, limit = Infinity): MatchRange[] {
  const ranges: MatchRange[] = []
  let at = query ? text.indexOf(query) : -1
  while (at !== -1 && ranges.length < limit) {
    ranges.push([at, at + query.length])
    at = text.indexOf(query, at + query.length)
  }
  return ranges
}

const BEFORE_CHARS = 24
const AFTER_CHARS = 160

/** The first match's own line, cut so the match stays in view of a one-line row. */
export function snippetOf(
  text: string,
  [start, end]: MatchRange
): Pick<ChatFindRow, 'before' | 'match' | 'after'> {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const cutStart = Math.max(lineStart, start - BEFORE_CHARS)
  const lineEnd = text.indexOf('\n', end)
  const cutEnd = Math.min(lineEnd === -1 ? text.length : lineEnd, end + AFTER_CHARS)
  return {
    before: (cutStart > lineStart ? '…' : '') + text.slice(cutStart, start).trimStart(),
    match: text.slice(start, Math.min(end, start + AFTER_CHARS)),
    after: text.slice(end, cutEnd)
  }
}
