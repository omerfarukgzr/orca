import { launchSleepingAgentSession } from '@/lib/agent-session/resume/sleeping-agent-session-launch'
import { registerAgentTabResumeLauncher } from './reopen-agent-tab'

// Renderer entry side effect: hands the store-importing launcher to the ⌘⇧T reopen without a store cycle.
registerAgentTabResumeLauncher(launchSleepingAgentSession)
