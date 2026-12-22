// Reads Claude Code's prompt box off the screen: a rule, `❯ …`, a rule; while it records, the row
// above the box says `⏺ REC · tap to send`.

const RULE = /^\s*─{8,}/
const PROMPT = /^\s*❯(?:[\s\u00a0]|$)/
const RECORDING = /[⏺●]\s*REC(?:\s|$)/

function promptRow(rows: readonly string[]): number {
  for (let row = rows.length - 1; row > 0; row -= 1) {
    if (PROMPT.test(rows[row] ?? '') && RULE.test(rows[row - 1] ?? '')) {
      return row
    }
  }
  return -1
}

/** Only the row on the box counts: the conversation above may talk about "REC" too. */
export function isClaudeRecording(rows: readonly string[]): boolean {
  const prompt = promptRow(rows)
  return prompt > 1 && RECORDING.test(rows[prompt - 2] ?? '')
}

export type PromptCell = { chars: string; muted: boolean }

/** True on the empty prompt: the cursor right after `❯ `, and nothing after it but the muted hint. */
export function isEmptyClaudePrompt(args: {
  above: string
  below: string
  cells: readonly PromptCell[]
  cursorColumn: number
}): boolean {
  const { above, below, cells, cursorColumn } = args
  if (!RULE.test(above) || !RULE.test(below) || cells[0]?.chars !== '❯' || cursorColumn !== 2) {
    return false
  }
  return cells.slice(1).every(({ chars, muted }) => muted || chars.trim() === '')
}
