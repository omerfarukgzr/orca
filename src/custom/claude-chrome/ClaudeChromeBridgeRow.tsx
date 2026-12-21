import React, { useEffect, useState } from 'react'
import { useAppStore } from '@/store/index'
import { Button } from '@/components/ui/button'
import { isCustomFeatureEnabled } from '../features'
import type { ClaudeChromeBridge } from './chrome-note-types'

// Orca's Chrome bridge in the accounts settings: one line saying whether Chrome can follow the
// Claude account, and the step that installs or updates the bridge when it cannot.

const INSTALL_STEP =
  'Açılan chrome://extensions sayfasında Geliştirici modunu aç ve Finder’da seçili chrome-bridge klasörünü sayfaya sürükle.'

const LINE: Record<ClaudeChromeBridge['state'], string> = {
  connected: 'bağlı',
  outdated: 'eski sürüm',
  offline: 'bağlı değil',
  missing: 'kurulu değil'
}

function detail(bridge: ClaudeChromeBridge): string {
  switch (bridge.state) {
    case 'connected':
      return 'Hesap değişince Chrome’daki claude.ai da o hesaba geçer.'
    case 'outdated':
      return `Chrome’daki köprü eski (${bridge.version ?? '?'}). Güncellemek için chrome://extensions’ta eskisini kaldır; sonra ${INSTALL_STEP.charAt(0).toLowerCase()}${INSTALL_STEP.slice(1)}`
    case 'offline':
      return 'Chrome kapalıysa açınca kendiliğinden bağlanır. Köprüyü Chrome’dan kaldırdıysan yeniden ekle.'
    case 'missing':
      return `Chrome hesabı izlesin diye köprüyü bir kez Chrome’a ekle. ${INSTALL_STEP}`
  }
}

/** The "Chrome'a ekle" / "Güncelle" button: shows the bridge's folder and opens Chrome's extensions page. */
export function ClaudeChromeBridgeButton({
  label = 'Chrome’a ekle'
}: {
  label?: string
}): React.JSX.Element | null {
  const bridge = window.orcaClaudeChrome
  if (!bridge) {
    return null
  }
  return (
    <Button variant="outline" size="xs" onClick={() => void bridge.installBridge()}>
      {label}
    </Button>
  )
}

export function useClaudeChromeBridge(): ClaudeChromeBridge | null {
  const [state, setState] = useState<ClaudeChromeBridge | null>(null)
  useEffect(() => {
    const bridge = window.orcaClaudeChrome
    if (!bridge) {
      return
    }
    let live = true
    bridge
      .readBridge()
      .then((b) => live && setState(b))
      .catch(() => {})
    const off = bridge.onBridgeChange(setState)
    return () => {
      live = false
      off()
    }
  }, [])
  return state
}

/** Hidden off macOS, with the Chrome follow off, and until the main process has answered. */
export function ClaudeChromeBridgeRow(): React.JSX.Element | null {
  const settings = useAppStore((s) => s.settings)
  const bridge = useClaudeChromeBridge()
  if (!bridge || !isCustomFeatureEnabled('claude-chrome-follow', settings)) {
    return null
  }
  return (
    <div className="flex items-start justify-between gap-2 py-2" data-testid="claude-chrome-bridge">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm">
          Chrome bağlantısı:{' '}
          <span className={bridge.state === 'connected' ? undefined : 'font-medium'}>
            {LINE[bridge.state]}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">{detail(bridge)}</p>
        {bridge.copyError ? (
          <p role="alert" className="text-xs text-destructive">
            Orca köprüyü kendi klasörüne kopyalayamadı: {bridge.copyError}
          </p>
        ) : null}
      </div>
      {bridge.state === 'connected' ? null : (
        <ClaudeChromeBridgeButton
          label={bridge.state === 'outdated' ? 'Güncelle' : 'Chrome’a ekle'}
        />
      )}
    </div>
  )
}
