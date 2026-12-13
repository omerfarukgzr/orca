// A browser tab's title is its URL until the page names itself, so `?code=`/`#token=` could reach the log file.

/** A URL-looking token (scheme://, www., localhost:/, host.tld/ or host:port/) followed by its query or hash. */
const URL_WITH_QUERY =
  /((?:\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\blocalhost[:/]|\b[\w-]+(?:\.[\w-]+)+(?::\d+)?\/)[^\s?#]*)[?#]\S*/gi

/** Cuts the query and hash off every URL in the text; everything else stays as it was. */
export function stripUrlQueries(text: string): string {
  return text.includes('?') || text.includes('#') ? text.replace(URL_WITH_QUERY, '$1') : text
}

/** JSON.stringify replacer: every string written to the log goes through stripUrlQueries. */
export function redactUrlsReplacer(_key: string, value: unknown): unknown {
  return typeof value === 'string' ? stripUrlQueries(value) : value
}
