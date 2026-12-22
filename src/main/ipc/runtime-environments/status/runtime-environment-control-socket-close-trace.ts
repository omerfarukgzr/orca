import { startSpan } from '../../../observability/tracer'
import type { SharedControlSocketCloseRecord } from '../../../../shared/remote-runtime/control/remote-runtime-shared-control-types'

import { logStream } from '../../../../custom/event-log/terminal-stream-log' // CUSTOM-HOOK: event-log

/** One trace span per closed control socket, so a support bundle shows why a host reconnected. */
export function traceSharedControlSocketClose(
  environmentId: string,
  record: SharedControlSocketCloseRecord
): void {
  startSpan('remote-runtime.control-socket-close', {
    kind: 'client',
    attributes: { environmentId, ...record }
  }).end()
  logStream('view', 'control-socket-closed', { host: environmentId, ...record }) // CUSTOM-HOOK: event-log
}
