import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { FeatureTipDialogFrame } from '@/components/feature-tips/FeatureTipDialogFrame'
import { Button } from '@/components/ui/button'
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/class-names'
import { appStoreActions } from '@/store/actions'
import { CUSTOM_SETTINGS_SECTION_ID } from '../settings-hub/custom-settings-nav'
import { AccountsVisual, BundlesVisual, ProjectsVisual, SwitchesVisual } from './ForkIntroVisuals'

type Page = { title: string; body: ReactNode; visual: JSX.Element }

function openPersonalSettings(): void {
  // Closed first, so leaving Settings cannot bring the introduction back.
  appStoreActions.closeModal()
  appStoreActions.openSettingsTarget({ pane: CUSTOM_SETTINGS_SECTION_ID, repoId: null })
  appStoreActions.openSettingsPage()
}

const PAGES: readonly Page[] = [
  {
    title: 'Bütün projelerin tek listede',
    body: (
      <>
        <span className="block">
          Sol menüde artık projelerin durur. Her projenin altında açık terminallerini, Claude
          oturumlarını ve tarayıcı sayfalarını görürsün; biten oturum yeşil işaretle belli olur.
        </span>
        <span className="block text-muted-foreground">
          Projenin yanındaki + o projede yeni terminal, Claude ya da tarayıcı açar.
        </span>
      </>
    ),
    visual: <ProjectsVisual />
  },
  {
    title: 'Sekmelerini grupla, yer aç',
    body: (
      <>
        <span className="block">
          Sekmeye sağ tıklayıp “Gruba ekle” de. Grubun adına basınca sekmeleri toplanır, yalnız
          sayısı kalır. Sol menü de aynı grupları gösterir.
        </span>
        <span className="block text-muted-foreground">
          Sağ panelde açık olan simgeye bir daha basınca panel kapanır. ⌘⇧T, kapattığın Claude
          sekmesini aynı konuşmayla geri getirir.
        </span>
      </>
    ),
    visual: <BundlesVisual />
  },
  {
    title: 'Claude hesapların bir tık uzakta',
    body: (
      <>
        <span className="block">
          Birden çok Claude hesabın varsa birine basman yeter: açık oturumların da yeni açacakların
          da o hesapla çalışır. Haftalık kullanımları yan yana görünür.
        </span>
        <span className="block text-muted-foreground">
          Claude bitince ya da izin isteyince bildirim gelir; hangi proje, hangi sekme, içinde
          yazar.
        </span>
      </>
    ),
    visual: <AccountsVisual />
  },
  {
    title: 'Beğenmediğini kapat',
    body: (
      <>
        <span className="block">
          Özelliklerin hepsi açık gelir ve her birinin kendi anahtarı vardır. “Hepsini kapat”
          Orca’yı bir anda orijinal haline döndürür, seçimlerin de kaybolmaz.
        </span>
        <span className="block text-muted-foreground">
          Anahtarlar Ayarlar → Kişisel sayfasında. Yeni sürüm çıkınca Orca haber verir, basınca
          kurulur.
        </span>
      </>
    ),
    visual: <SwitchesVisual />
  }
]

function PageNav({ page, onPage }: { page: number; onPage: (page: number) => void }): JSX.Element {
  const arrow =
    'inline-flex size-6.5 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35'
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        className={arrow}
        aria-label="Önceki sayfa"
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft className="size-3.5" />
      </button>
      {PAGES.map(({ title }, index) => (
        <button
          key={title}
          type="button"
          aria-label={`Sayfa ${index + 1}: ${title}`}
          aria-current={index === page}
          onClick={() => onPage(index)}
          className={cn(
            'h-2 rounded-full outline-none transition-[width,background-color] focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none',
            index === page ? 'w-8 bg-foreground' : 'w-2 bg-foreground/20 hover:bg-foreground/40'
          )}
        />
      ))}
      <button
        type="button"
        className={arrow}
        aria-label="Sonraki sayfa"
        disabled={page === PAGES.length - 1}
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight className="size-3.5" />
      </button>
    </span>
  )
}

export function ForkIntroDialog({ initialPage = 0 }: { initialPage?: number }): JSX.Element {
  const [page, setPage] = useState(initialPage)
  const primaryButtonRef = useRef<HTMLButtonElement>(null)
  const last = page === PAGES.length - 1
  const { title, body, visual } = PAGES[page]

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
      if (step !== 0) {
        setPage((current) => Math.min(PAGES.length - 1, Math.max(0, current + step)))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <FeatureTipDialogFrame
      open
      onOpenChange={(open) => {
        if (!open) {
          appStoreActions.closeModal()
        }
      }}
      onOpenAutoFocus={(event) => {
        event.preventDefault()
        primaryButtonRef.current?.focus({ preventScroll: true })
      }}
      scope="fork-intro"
      visual={
        <div
          key={title}
          aria-hidden
          inert
          className="flex h-full items-center justify-center p-6 animate-in fade-in duration-200 motion-reduce:animate-none"
        >
          {visual}
        </div>
      }
    >
      <DialogHeader className="text-left">
        <div className="mb-2 flex h-5 items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <span className="rounded-full bg-accent px-2 py-0.5 text-foreground">Yeni</span>
          Bu Orca’ya eklenenler
        </div>
        <DialogTitle
          aria-live="polite"
          className="text-2xl font-semibold leading-tight tracking-tight md:text-[1.75rem]"
        >
          {title}
        </DialogTitle>
        <DialogDescription className="mt-3 space-y-3 text-sm leading-relaxed">
          {body}
        </DialogDescription>
      </DialogHeader>
      <div className="mt-8 flex items-center gap-2">
        <PageNav page={page} onPage={setPage} />
        <span className="flex-1" />
        {last ? (
          <Button variant="outline" onClick={openPersonalSettings}>
            Kişisel’i aç
          </Button>
        ) : null}
        <Button
          ref={primaryButtonRef}
          onClick={() => (last ? appStoreActions.closeModal() : setPage(page + 1))}
        >
          {last ? 'Başla' : 'İleri'}
        </Button>
      </div>
    </FeatureTipDialogFrame>
  )
}
