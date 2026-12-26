import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AgentHookEventPayload } from '../../../../../../shared/agent-hook-listener/listener-event'
import { AgentHookServer } from '../../../agent-hook-server'
import { buildBody, PANE, postHookEvent } from '../../server.test-fixtures'

vi.mock('../../../../../telemetry/client', () => ({ track: vi.fn() }))
vi.mock('../../../../../telemetry/cohort-classifier', () => ({ getCohortAtEmit: () => ({}) }))

const FIRST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const JOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
let root: string
let server: AgentHookServer

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'orca-forked-answer-'))
  server = new AgentHookServer()
  await server.start({ env: 'production', userDataPath: join(root, 'orca') })
})

afterEach(() => {
  server.stop()
  rmSync(root, { recursive: true, force: true })
})

const row = () => server.getStatusSnapshot().find((entry) => entry.paneKey === PANE)
const transcript = (id: string) => join(root, `${id}.jsonl`)

function write(id: string, ...records: Record<string, unknown>[]): void {
  writeFileSync(
    transcript(id),
    records.map((record) => `${JSON.stringify({ sessionId: id, ...record })}\n`).join('')
  )
}

const said = (text: string) => ({
  type: 'assistant',
  message: { role: 'assistant', content: [{ type: 'text', text }] }
})

function terminal(state: 'working' | 'done', outcome?: 'success' | 'interruption'): void {
  const current = row()
  server.ingestTerminalStatus({
    paneKey: PANE,
    tabId: current?.tabId,
    worktreeId: current?.worktreeId,
    fromProgramStatus: true,
    payload: {
      state,
      prompt: '',
      agentType: 'claude',
      mainAgent: { state, stateStartedAt: Date.now(), ...(outcome ? { outcome } : {}) }
    }
  })
}

async function firstTurn(backgroundTasks: Record<string, unknown>[] = []): Promise<void> {
  for (const event of [
    { hook_event_name: 'UserPromptSubmit', prompt: 'first' },
    {
      hook_event_name: 'Stop',
      last_assistant_message: 'First answer.',
      background_tasks: backgroundTasks
    }
  ]) {
    await postHookEvent(
      server,
      buildBody({ session_id: FIRST, transcript_path: transcript(FIRST), ...event })
    )
  }
}

async function moveToJob(): Promise<void> {
  await firstTurn()
  await moveFirstToJob()
}

async function moveFirstToJob(): Promise<void> {
  write(FIRST, { type: 'continued-in', continuedInSessionId: JOB })
  write(JOB, said('Job answer.\n\n🔇 Short line.'))
  await server.checkAgentPresence(PANE)
  expect(row()?.providerSession?.id).toBe(JOB)
}

it("takes a background job's answer from its transcript when the terminal reports the finish", async () => {
  await moveToJob()
  terminal('working')
  terminal('done', 'success')
  await vi.waitFor(() => expect(row()?.lastAssistantMessage).toBe('Job answer.\n\n🔇 Short line.'))
  expect(row()?.state).toBe('done')
})

it('reads nothing for an interrupted turn', async () => {
  await moveToJob()
  terminal('working')
  terminal('done', 'interruption')
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(row()?.lastAssistantMessage).toBeUndefined()
})

it('hears the next turn right after an answer was read', async () => {
  await moveToJob()
  terminal('working')
  terminal('done', 'success')
  await vi.waitFor(() => expect(row()?.lastAssistantMessage).toContain('Short line.'))
  terminal('working')
  expect(row()?.state).toBe('working')
  write(JOB, said('Second answer.\n\n🔇 Second line.'))
  terminal('done', 'success')
  await vi.waitFor(() => expect(row()?.lastAssistantMessage).toContain('Second line.'))
})

it('hears the terminal after an interrupt that left a background shell running', async () => {
  await firstTurn([{ id: 'shell-1', type: 'shell', status: 'running', command: 'sleep 99' }])
  await moveFirstToJob()
  terminal('working')
  const working = row()!
  expect(
    server.inferInterrupt({
      paneKey: PANE,
      intent: 'ctrl-c',
      baselineUpdatedAt: working.receivedAt,
      baselineStateStartedAt: working.stateStartedAt,
      baselinePrompt: working.prompt,
      baselineAgentType: 'claude'
    })
  ).toBe(true)
  // The first session's shell still holds the row Orca restated.
  expect(row()).toMatchObject({ state: 'working', mainAgent: { state: 'done' } })
  terminal('working')
  terminal('done', 'success')
  await vi.waitFor(() => expect(row()?.lastAssistantMessage).toContain('Short line.'))
  expect(row()?.state).toBe('done')
})

it('takes the answer when the row lost its owner after the move', async () => {
  await moveToJob()
  terminal('working')
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: both members exist on the server; the test writes the row a lost owner leaves behind.
  const inside = server as unknown as {
    state: { lastStatusByPaneKey: ReadonlyMap<string, AgentHookEventPayload> }
    writeLegacyStatusRow(row: AgentHookEventPayload): boolean
  }
  const stored = () => inside.state.lastStatusByPaneKey.get(PANE)!
  expect(stored().agentPresence?.session).toBe(FIRST)
  inside.writeLegacyStatusRow({ ...stored(), agentPresence: undefined })
  expect(stored().agentPresence).toBeUndefined()
  terminal('done', 'success')
  await vi.waitFor(() => expect(row()?.lastAssistantMessage).toContain('Short line.'))
  expect(row()?.state).toBe('done')
})
