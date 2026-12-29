import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AgentHookServer } from '../main/agent-hooks/server/agent-hook-server'
import {
  PANE,
  buildBody,
  postHookEvent
} from '../main/agent-hooks/server/testing/server.test-fixtures'
import { createProgramStatusProjector } from '../shared/program-status/agent-status-projector'

const OLD = '10000000-0000-4000-8000-000000000001'
const JOB = '28db7e98-0000-4000-8000-000000000002'
const FINISHED = '2026-12-29T21:00:44.031Z'
const SLOW = { timeout: 9000, interval: 50 }

let server: AgentHookServer
let config: string
let projector: ReturnType<typeof createProgramStatusProjector>
let runsClaude: string | null

const transcript = (id: string) => join(config, 'projects', 'repo', `${id}.jsonl`)
const row = () => server.getStatusSnapshotForPane(PANE)[0]

async function startServer() {
  server = new AgentHookServer()
  projector = createProgramStatusProjector()
  server.setTerminalPaneLifecycle({
    readForegroundCommandLine: async () => runsClaude,
    confirmShellAlone: async () => false,
    ownsProcess: () => true,
    isStopping: () => false,
    isReversibleStop: () => false,
    isPlaced: () => true
  })
  await server.start({ env: 'production', userDataPath: config })
}

/** What Claude 2.1.358 writes to the terminal, as captured from a real background job. */
function report(...bodies: string[]) {
  for (const body of bodies) {
    const osc = `\x1b]7501;state=${body.replace(/^(\w+)/, '$1:app=claude-code')}\x07`
    const { payloads, facet } = projector.process(osc)
    if (facet !== undefined) {
      server.ingestProgramStatusFacet({ paneKey: PANE, facet })
    }
    for (const { payload } of payloads) {
      send(payload)
    }
  }
}

function send(
  payload: Parameters<AgentHookServer['ingestTerminalStatus']>[0]['payload'],
  extra: object = {}
) {
  server.ingestTerminalStatus({
    paneKey: PANE,
    tabId: 'tab-1',
    worktreeId: 'wt-1',
    connectionId: null,
    fromProgramStatus: true,
    payload,
    ...extra
  })
}

async function jobState(tempo: 'active' | 'idle', kinds: string[]) {
  const dir = join(config, 'jobs', JOB.slice(0, 8))
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'state.json'),
    JSON.stringify({
      sessionId: JOB,
      resumeSessionId: JOB,
      state: 'done',
      tempo,
      inFlight: { tasks: kinds.length, queued: 0, kinds },
      lastTerminalAt: FINISHED
    })
  )
}

/** A hooked turn, then the conversation moves to the job and the pane's row follows it. */
async function moveToJob() {
  for (const event of [
    { hook_event_name: 'UserPromptSubmit', prompt: 'first' },
    { hook_event_name: 'Stop', last_assistant_message: 'First answer.' }
  ]) {
    await postHookEvent(
      server,
      buildBody({ session_id: OLD, transcript_path: transcript(OLD), ...event })
    )
  }
  const moved = { type: 'continued-in', sessionId: OLD, continuedInSessionId: JOB }
  await writeFile(transcript(OLD), `${JSON.stringify(moved)}\n`)
  const answer = { role: 'assistant', content: [{ type: 'text', text: 'Job answer.' }] }
  await writeFile(
    transcript(JOB),
    `${JSON.stringify({ type: 'assistant', sessionId: JOB, message: answer })}\n`
  )
  await server.checkAgentPresence(PANE)
  expect(row()?.providerSession?.id).toBe(JOB)
}

const waiting = { state: 'working', workingMode: 'monitoring', mainAgent: { state: 'done' } }
const becomes = (expected: object) => vi.waitFor(() => expect(row()).toMatchObject(expected), SLOW)

beforeEach(async () => {
  config = await mkdtemp(join(tmpdir(), 'orca-bg-shell-'))
  await mkdir(join(config, 'projects', 'repo'), { recursive: true })
  runsClaude = 'claude'
  await startServer()
})

afterEach(async () => {
  server.stop()
  await rm(config, { recursive: true, force: true })
})

const SHELL = 'working:id=bxm6nkw7d:title=U2xlZXA='
const SHELL_NOTE = 'working:msg=MSBzaGVsbCBzdGlsbCBydW5uaW5n'

it('waits for a shell the turn left running, then follows Claude on', async () => {
  await moveToJob()
  await jobState('active', ['local_bash'])
  report('working', SHELL)
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(row()).toMatchObject({ state: 'working' })
  expect(row()?.workingMode).toBeUndefined()

  await jobState('idle', ['local_bash'])
  report(SHELL_NOTE)
  await becomes({
    ...waiting,
    turnCompletedAt: Date.parse(FINISHED),
    lastAssistantMessage: 'Job answer.'
  })
  expect(row()?.subagents).toBeUndefined()

  await jobState('active', [])
  report('working', 'clear:id=bxm6nkw7d')
  expect(row()?.workingMode).toBeUndefined()
  await jobState('idle', [])
  report('done')
  expect(row()?.state).toBe('done')
})

it('waits after a second answer, and no repeat of an old report ends or restarts it', async () => {
  await moveToJob()
  await jobState('idle', ['local_bash'])
  report('working', SHELL, 'done')
  const raw = row()!
  expect(raw.workingMode).toBeUndefined()
  await becomes(waiting)
  const { turnCompletedAt } = row()!
  const { subagents: _none, ...lead } = raw
  send({ ...lead, state: 'done' }, { lapsesProgramStatusChildHold: true })
  send(raw, { renewsProgramStatusLease: true })
  expect(row()).toMatchObject({ ...waiting, turnCompletedAt })
})

it('spins while a helper agent still works beside the shell', async () => {
  await moveToJob()
  await jobState('idle', ['local_bash', 'local_agent'])
  report('working', SHELL, 'done')
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(row()).toMatchObject({ state: 'working' })
  expect(row()?.workingMode).toBeUndefined()
})

it('rests when the shell was stopped without waking Claude', async () => {
  await moveToJob()
  await jobState('idle', ['local_bash'])
  report('working', 'done')
  await becomes(waiting)
  await jobState('idle', [])
  await becomes({ state: 'done' })
  expect(row()?.workingMode).toBeUndefined()
})

it.each([
  ['shows the wait again after a restart', 'claude', waiting],
  ['shows no wait for a Claude that did not survive the restart', null, undefined]
])(
  '%s',
  async (_, foreground, expected) => {
    await moveToJob()
    await jobState('idle', ['local_bash'])
    report('working', 'done')
    await becomes(waiting)
    server.stop()
    runsClaude = foreground
    await startServer()
    if (expected) {
      // Restored rows are marked unconfirmed until something shows their agent still runs.
      await vi.waitFor(() => expect(row()?.restoredUnconfirmed).toBeUndefined(), SLOW)
      expect(row()).toMatchObject(expected)
    } else {
      await new Promise((resolve) => setTimeout(resolve, 2600))
      const restored = row()
      expect(restored?.restoredUnconfirmed).toBe(true)
    }
  },
  15_000
)
