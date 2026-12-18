// CUSTOM-HOOK: desktop-relay-pairing
// The fork's Kişisel switch reaches shared pairing code through this setter instead of an import:
// the packaged CLI runtime ships src/shared without src/custom, so a direct import breaks it.
let gate: () => boolean = () => false

/** Main registers the Kişisel switch once (src/custom/features.ts); everywhere else it stays off. */
export function setDesktopRelayPairingGate(next: () => boolean): void {
  gate = next
}

export function desktopRelayPairingGateOn(): boolean {
  return gate()
}
