// The drawings beside each page of the introduction: miniatures with made-up projects, in the app's own tokens.
import type { JSX, ReactNode } from 'react'
import {
  ChevronDown,
  Folder,
  GitBranch,
  Globe,
  PanelRight,
  Plus,
  SquareTerminal
} from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/class-names'
import { colorVar } from '../tab-bundle/BundleMenu'
import { getCustomFeature, type CustomFeatureId } from '../features'
import '../tab-bundle/tab-bundle.css'

const PURPLE = '#a855f7'
const ORANGE = '#f97316'

function Card({ className, children }: { className?: string; children: ReactNode }): JSX.Element {
  return (
    <div
      className={cn(
        'w-full max-w-[22rem] overflow-hidden rounded-xl border border-border/80 bg-card text-left text-xs shadow-xs',
        className
      )}
    >
      {children}
    </div>
  )
}

function Row({
  icon,
  label,
  end,
  current = false
}: {
  icon: ReactNode
  label: string
  end?: ReactNode
  current?: boolean
}): JSX.Element {
  return (
    <div
      className={cn(
        'flex h-7 items-center gap-2 rounded-md px-2 text-muted-foreground',
        current && 'bg-worktree-sidebar-accent text-foreground'
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {end}
    </div>
  )
}

const claude = <AgentIcon agent="claude" size={13} />
const terminal = <SquareTerminal className="size-3.5 shrink-0" />
const page = <Globe className="size-3.5 shrink-0" />
const working = <AgentStateDot state="working" size="md" />
const finished = <AgentStateDot state="done" size="md" unread />

function Project({
  name,
  open = true,
  children
}: {
  name: string
  open?: boolean
  children?: ReactNode
}): JSX.Element {
  return (
    <div className={cn('rounded-lg p-1', open && 'bg-foreground/5')}>
      <div className="flex h-7 items-center gap-2 px-2 font-medium text-foreground">
        <Folder className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="flex-1 truncate">{name}</span>
        <Plus className="size-3.5 text-muted-foreground" />
      </div>
      {children}
    </div>
  )
}

export function ProjectsVisual(): JSX.Element {
  return (
    <Card className="flex flex-col gap-1.5 bg-worktree-sidebar p-2">
      <Project name="web-sitesi">
        <Row icon={claude} label="Ödeme sayfası" end={working} current />
        <Row icon={claude} label="Testleri düzelt" end={finished} />
        <Row icon={terminal} label="sunucu" />
        <Row icon={page} label="localhost:3000" />
      </Project>
      <Project name="mobil-uygulama">
        <Row icon={claude} label="Bildirim izni" end={finished} />
        <Row icon={terminal} label="zsh" />
      </Project>
      <Project name="notlar" open={false} />
    </Card>
  )
}

function BundleName({
  name,
  color,
  count
}: {
  name: string
  color: string
  count?: number
}): JSX.Element {
  return (
    <span data-bundle-label="" style={colorVar(color)}>
      <span>
        {name}
        {count ? <span className="opacity-70">{count}</span> : null}
      </span>
    </span>
  )
}

function StripTab({
  icon,
  label,
  color,
  current = false
}: {
  icon: ReactNode
  label: string
  color?: string
  current?: boolean
}): JSX.Element {
  return (
    <span
      className={cn(
        'relative flex h-full items-center gap-1.5 px-2 whitespace-nowrap text-muted-foreground',
        current && 'bg-background text-foreground'
      )}
    >
      {icon}
      {label}
      {color ? (
        <span className="absolute inset-x-0 bottom-0 h-0.5" style={{ backgroundColor: color }} />
      ) : null}
    </span>
  )
}

export function BundlesVisual(): JSX.Element {
  return (
    <Card className="flex h-[19rem]">
      <div className="flex w-24 shrink-0 flex-col border-r border-border bg-worktree-sidebar p-1.5">
        <div data-pv-bundle="">
          <div data-pv-bundle-name="">
            <BundleName name="Ödeme" color={PURPLE} />
          </div>
          <div data-pv-bundle-rows="" style={colorVar(PURPLE)}>
            <Row icon={claude} label="Form" current />
            <Row icon={terminal} label="test" />
          </div>
        </div>
        <div data-pv-bundle="">
          <div data-pv-bundle-name="">
            <BundleName name="Giriş" color={ORANGE} count={3} />
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-9 shrink-0 items-center border-b border-border pl-1.5">
          <BundleName name="Ödeme" color={PURPLE} />
          <span className="w-1" />
          <StripTab icon={claude} label="Form" color={PURPLE} current />
          <StripTab icon={terminal} label="test" color={PURPLE} />
          <span className="w-1.5" />
          <BundleName name="Giriş" color={ORANGE} count={3} />
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 bg-background p-3">
            {[80, 55, 68, 35].map((width) => (
              <span
                key={width}
                className="h-1.5 rounded-full bg-foreground/10"
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
          <div className="flex w-8 shrink-0 flex-col items-center gap-3.5 border-l border-border py-3 text-muted-foreground">
            <Folder className="size-3.5" />
            <GitBranch className="size-3.5" />
            <PanelRight className="size-3.5" />
          </div>
        </div>
      </div>
    </Card>
  )
}

function Account({
  name,
  used,
  current = false
}: {
  name: string
  used: number
  current?: boolean
}): JSX.Element {
  return (
    <div className={cn('rounded-lg px-3 py-2.5', current && 'bg-accent')}>
      <div className="flex items-center gap-2">
        {claude}
        <span className="flex-1 truncate font-medium text-foreground">{name}</span>
        <span className="text-muted-foreground">{current ? 'Kullanılan' : 'Geç'}</span>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
        <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/10">
          <span
            className="block h-full rounded-full bg-foreground/60"
            style={{ width: `${used}%` }}
          />
        </span>
        haftalık %{used}
      </div>
    </div>
  )
}

export function AccountsVisual(): JSX.Element {
  return (
    <div className="flex w-full max-w-[22rem] flex-col gap-4">
      <Card>
        <div className="flex h-9 items-center gap-1.5 border-b border-border px-3 font-medium">
          Claude hesapları
          <ChevronDown className="size-3 text-muted-foreground" />
        </div>
        <div className="flex flex-col gap-1 p-1.5">
          <Account name="is@ornek.com" used={82} />
          <Account name="kisisel@ornek.com" used={24} current />
        </div>
      </Card>
      <Card className="flex items-start gap-3 rounded-2xl bg-popover p-3 shadow-md">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent">
          <AgentIcon agent="claude" size={18} />
        </span>
        <div className="min-w-0">
          <div className="font-semibold text-foreground">web-sitesi</div>
          <div className="text-foreground">✅ Bitti · Ödeme sayfası</div>
          <div className="mt-0.5 text-muted-foreground">Form hazır, testler geçti.</div>
        </div>
      </Card>
    </div>
  )
}

/** Real switch titles, so what is read here is what is found on the page. */
const SHOWN_SWITCHES: readonly { id: CustomFeatureId; on: boolean }[] = [
  { id: 'project-view', on: true },
  { id: 'tab-bundle', on: true },
  { id: 'claude-account-switch', on: true },
  { id: 'terminal-zoom-stepper', on: false },
  { id: 'right-panel-fold', on: true }
]

function SwitchLine({ label, on }: { label: string; on: boolean }): JSX.Element {
  return (
    <div className="flex h-10 items-center gap-3 px-3">
      <span
        className={cn('min-w-0 flex-1 truncate', on ? 'text-foreground' : 'text-muted-foreground')}
      >
        {label}
      </span>
      <Switch size="compact" checked={on} tabIndex={-1} />
    </div>
  )
}

export function SwitchesVisual(): JSX.Element {
  return (
    <div className="flex w-full max-w-[22rem] flex-col gap-3">
      <Card className="divide-y divide-border">
        <div className="flex h-9 items-center px-3 text-muted-foreground">Ayarlar → Kişisel</div>
        {SHOWN_SWITCHES.map(({ id, on }) => (
          <SwitchLine key={id} label={getCustomFeature(id).title} on={on} />
        ))}
      </Card>
      <Card>
        <SwitchLine label="Hepsini kapat" on={false} />
      </Card>
    </div>
  )
}
