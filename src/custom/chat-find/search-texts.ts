import { runInNewContext } from 'node:vm'
import { matcherFor, snippetOf } from './find-matches'
import type { IndexedText } from './transcript-index'
import type { ChatFindQuery, ChatFindResult, ChatFindRow } from './types'

/** A backtracking regex would otherwise freeze every window. */
const REGEX_TIMEOUT_MS = 1000

export function searchTexts(texts: readonly IndexedText[], query: ChatFindQuery): ChatFindResult {
  if (!query.query) {
    return { state: 'found', total: 0, rows: [] }
  }
  const search = (): ChatFindResult => {
    const matches = matcherFor(query)
    const rows: ChatFindRow[] = []
    let total = 0
    for (let index = texts.length - 1; index >= 0; index--) {
      const { text, ...source } = texts[index]
      if (source.from === 'tool' && !query.tools) {
        continue
      }
      const ranges = matches(text)
      if (ranges.length > 0) {
        total += ranges.length
        rows.push({ ...source, count: ranges.length, ...snippetOf(text, ranges[0]) })
      }
    }
    return { state: 'found', total, rows }
  }
  if (!query.regex) {
    return search()
  }
  try {
    return runInNewContext('search()', { search }, { timeout: REGEX_TIMEOUT_MS })
  } catch (error) {
    // The timeout error comes from the other context, so `instanceof Error` is false for it.
    if (Reflect.get(Object(error), 'code') === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
      return { state: 'too-slow' }
    }
    throw error
  }
}
