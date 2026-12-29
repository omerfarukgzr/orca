// A Claude conversation moved to the background reports by terminal alone, and there a shell it left running
// looks like a helper agent at work. The job's own state file says which it is, so the row is settled from it.
import type { EnrichedAgentHookEventPayload } from '../main/agent-hooks/server/rows/status-row-types'
import type { TerminalStatusEvent } from '../main/agent-hooks/server/ingest/terminal-status-event'
import { readJobState } from '../shared/agent-hook-listener/claude-job-state'
import type { ParsedAgentStatusPayload } from '../shared/agent-status/contracts/agent-status-types'
import { isLeadDoneUnderMonitoring } from '../shared/agent-status/lifecycle/agent-lead-status-fold'
import { isCustomFeatureEnabled } from './features'
import { isMovedClaudeRow } from './forked-claude-answer'

type Row = EnrichedAgentHookEventPayload

const FIRST_READ_MS = 200
const POLL_MS = 2000
/** Claude writes the file about when it reports; a finished turn still unexplained after this is just finished. */
const DONE_SETTLES_MS = 10_000
/** Well inside the 30 minutes after which a silent row stops counting as live. */
const RENEW_MS = 10 * 60 * 1000

type JobWait = {
  /** Only shells run; the conversation itself waits for them. */
  onShell: boolean
  idle: boolean
  finishedAt: number | undefined
}

type Watch = {
  timer?: ReturnType<typeof setTimeout>
  onShell: boolean
  /** Restored from disk: nothing has shown yet that its Claude still runs. */
  unproven: boolean
  /** The finished turn last shown, so restating it announces nothing new. */
  turn?: { finishedAt: number | undefined; completedAt: number }
}

type Host = {
  rows: () => Iterable<Row>
  row: (paneKey: string) => Row | undefined
  ingest: (event: TerminalStatusEvent) => void
  runsClaude: (paneKey: string) => Promise<boolean>
}

export function readJobWait(state: {
  tempo?: unknown
  inFlight?: unknown
  lastTerminalAt?: unknown
}): JobWait {
  const work = typeof state.inFlight === 'object' && state.inFlight ? state.inFlight : {}
  const kinds: unknown = Reflect.get(work, 'kinds')
  const tasks: unknown = Reflect.get(work, 'tasks')
  const idle = state.tempo === 'idle'
  const finishedAt =
    typeof state.lastTerminalAt === 'string' ? Date.parse(state.lastTerminalAt) : Number.NaN
  return {
    idle,
    onShell:
      idle &&
      typeof tasks === 'number' &&
      tasks > 0 &&
      Array.isArray(kinds) &&
      kinds.length > 0 &&
      kinds.every((kind) => kind === 'local_bash'),
    finishedAt: Number.isFinite(finishedAt) ? finishedAt : undefined
  }
}

/** Keeps a moved conversation's row on "waiting for its shell" for as long as that is all it does. */
export class BackgroundShellStatus {
  private readonly watches = new Map<string, Watch>()

  constructor(private readonly host: Host) {}

  /** After each terminal report the pane's row took. */
  follow(row: Row | undefined): void {
    if (!row || !isWatched(row)) {
      return
    }
    const watch = this.watches.get(row.paneKey) ?? { onShell: false, unproven: false }
    watch.unproven = false
    this.schedule(row.paneKey, watch, watch.onShell ? POLL_MS : FIRST_READ_MS)
  }

  /** Orca restarted; Claude repeats nothing by itself. */
  followRestored(): void {
    for (const row of this.host.rows()) {
      if (isWatched(row)) {
        this.schedule(row.paneKey, { onShell: false, unproven: true }, POLL_MS)
      }
    }
  }

  /** Orca's own repeats of the last report know nothing newer than the file. */
  outranks(paneKey: string, event: TerminalStatusEvent): boolean {
    return (
      this.watches.get(paneKey)?.onShell === true &&
      (event.lapsesProgramStatusChildHold === true ||
        (event.renewsProgramStatusLease === true && event.payload.workingMode !== 'monitoring'))
    )
  }

  stop(): void {
    for (const { timer } of this.watches.values()) {
      clearTimeout(timer)
    }
    this.watches.clear()
  }

  private schedule(paneKey: string, watch: Watch, delayMs: number): void {
    clearTimeout(watch.timer)
    watch.timer = setTimeout(() => void this.check(paneKey, watch), delayMs)
    watch.timer.unref?.()
    this.watches.set(paneKey, watch)
  }

  private async check(paneKey: string, watch: Watch): Promise<void> {
    const timer = watch.timer
    const row = this.host.row(paneKey)
    if (!row || !isWatched(row)) {
      this.watches.delete(paneKey)
      return
    }
    const { transcriptPath, id } = row.providerSession
    const state = await readJobState(transcriptPath, id)
    const job = state && readJobWait(state)
    const proven =
      !watch.unproven || (job?.onShell === true && (await this.host.runsClaude(paneKey)))
    // A report that came meanwhile scheduled its own check.
    if (this.watches.get(paneKey) !== watch || watch.timer !== timer) {
      return
    }
    if (this.host.row(paneKey) === row && proven) {
      watch.unproven = false
      this.settle(row, job, watch)
    }
    const waitsForProof = job?.onShell === true && !proven
    const finished =
      this.host.row(paneKey)?.payload.state === 'done' &&
      Date.now() - row.receivedAt > DONE_SETTLES_MS
    if (finished && !waitsForProof) {
      this.watches.delete(paneKey)
    } else {
      this.schedule(paneKey, watch, POLL_MS)
    }
  }

  private settle(row: Row, job: JobWait | undefined, watch: Watch): void {
    const monitoring = isLeadDoneUnderMonitoring(row.payload)
    watch.onShell = job?.onShell === true
    if (job?.onShell) {
      if (!monitoring || row.restoredUnconfirmed) {
        if (row.payload.state === 'working' || row.payload.state === 'done') {
          this.ingest(row, waitingPayload(row, job, watch))
        }
      } else if (Date.now() - row.receivedAt > RENEW_MS) {
        this.ingest(row, row.payload, { renewsProgramStatusLease: true })
      }
    } else if (monitoring && job?.idle) {
      // The shell was stopped without waking Claude, so no report will say so.
      const { workingMode: _mode, ...payload } = row.payload
      this.ingest(row, { ...payload, state: 'done' })
    }
  }

  private ingest(
    row: Row,
    payload: ParsedAgentStatusPayload,
    extra: Partial<TerminalStatusEvent> = {}
  ): void {
    this.host.ingest({
      paneKey: row.paneKey,
      tabId: row.tabId,
      worktreeId: row.worktreeId,
      connectionId: null,
      terminalHandle: row.terminalHandle,
      fromProgramStatus: true,
      payload,
      ...extra
    })
  }
}

type WatchedRow = Row & {
  providerSession: NonNullable<Row['providerSession']> & { transcriptPath: string }
}

function isWatched(row: Row): row is WatchedRow {
  return (
    row.connectionId === null &&
    row.providerSessionOnly !== true &&
    row.agentPresence?.ended !== true &&
    row.providerSession?.transcriptPath !== undefined &&
    row.payload.agentType === 'claude' &&
    // Moved in this pane, or opened in it again with `claude attach`.
    (isMovedClaudeRow(row) || row.attachedFrom !== undefined) &&
    isCustomFeatureEnabled('background-shell-status')
  )
}

/** The row a hooked Claude has here: its turn is over, and only a shell keeps it from resting. */
function waitingPayload(row: Row, job: JobWait, watch: Watch): ParsedAgentStatusPayload {
  const { subagents: _shells, toolInput: _note, sessionBoundary: _rest, ...payload } = row.payload
  const lead = payload.mainAgent?.state === 'done' ? payload.mainAgent : undefined
  if (!watch.turn || watch.turn.finishedAt !== job.finishedAt) {
    const completedAt =
      payload.turnCompletedAt ??
      (payload.state === 'done' ? row.stateStartedAt : (job.finishedAt ?? Date.now()))
    watch.turn = { finishedAt: job.finishedAt, completedAt }
  }
  return {
    ...payload,
    state: 'working',
    workingMode: 'monitoring',
    turnCompletedAt: watch.turn.completedAt,
    mainAgent: lead ?? {
      state: 'done',
      outcome: 'success',
      stateStartedAt: watch.turn.completedAt
    }
  }
}
