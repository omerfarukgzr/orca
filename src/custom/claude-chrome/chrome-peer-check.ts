import { execFile } from 'node:child_process'

// The Origin header proves nothing on its own: any local process can send it. The socket's other end
// must be a process signed by Google (Chrome and its helpers), checked on the running process itself.

const GOOGLE_REQUIREMENT = 'anchor apple generic and certificate leaf[subject.OU] = "EQHXZ8M8AV"'

function exec(file: string, args: string[]): Promise<{ ok: boolean; out: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 5_000 }, (error, stdout) =>
      resolve({ ok: !error, out: String(stdout) })
    )
  })
}

/** Pids in `lsof -F pn` output that hold the client end `127.0.0.1:<port>`, except our own. */
export function peerPids(lsofOutput: string, clientPort: number, ownPid: number): number[] {
  const pids = new Set<number>()
  let pid = 0
  for (const line of lsofOutput.split('\n')) {
    if (line.startsWith('p')) {
      pid = Number(line.slice(1))
    } else if (line.startsWith('n') && pid !== ownPid) {
      // "n127.0.0.1:<client>-><server>": the client end is the left side.
      const local = line.slice(1).split('->')[0]
      if (local.endsWith(`:${clientPort}`)) {
        pids.add(pid)
      }
    }
  }
  return [...pids].filter((p) => Number.isInteger(p) && p > 0)
}

/** True when the connection from `clientPort` belongs to a Google-signed process on this Mac. */
export async function isChromePeer(clientPort: number): Promise<boolean> {
  const lsof = await exec('/usr/sbin/lsof', [
    '-nP',
    `-iTCP:${clientPort}`,
    '-sTCP:ESTABLISHED',
    '-Fpn'
  ])
  const pids = peerPids(lsof.out, clientPort, process.pid)
  if (pids.length !== 1) {
    return false
  }
  const signed = await exec('/usr/bin/codesign', [
    '--verify',
    `-R=${GOOGLE_REQUIREMENT}`,
    String(pids[0])
  ])
  return signed.ok
}
