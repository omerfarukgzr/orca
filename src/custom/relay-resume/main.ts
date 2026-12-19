// Wires the kept Relay credentials (relay-resume-store.ts) into main: where they live, and dropping
// a server's entry once its pairing is removed or replaced.
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { listEnvironments } from '../../shared/remote-runtime/host-store/runtime-environment-store'
import { onRuntimeEnvironmentRemoved } from '../../main/ipc/runtime-environments/catalog/runtime-environment-removal-hooks'
import { pruneRelayResume, setRelayResumeUserDataPath } from './relay-resume-store'

export function startRelayResumeStore(): void {
  const userData = (): string => getAppEnvironment().getPath('userData')
  setRelayResumeUserDataPath(userData)
  // At start (a server paired again since) and after each removal.
  const prune = (): void => {
    void listEnvironments(userData())
      .then((environments) =>
        pruneRelayResume(
          environments.flatMap((environment) =>
            environment.endpoints.flatMap((endpoint) =>
              endpoint.deviceToken ? [endpoint.deviceToken] : []
            )
          )
        )
      )
      .catch((error) => console.warn('[custom-relay-resume] prune failed', error))
  }
  prune()
  onRuntimeEnvironmentRemoved(prune)
}
