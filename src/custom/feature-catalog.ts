// Fork feature catalog: one row here makes a card in Settings › Kişisel. Safe for main and renderer.
import type { CustomFeature } from './feature-catalog-types'
import { NOTICE_FEATURES } from './feature-catalog-notices'
import { REMOTE_FEATURES } from './feature-catalog-remote'

export {
  CUSTOM_FEATURE_GROUPS,
  type CustomFeature,
  type CustomFeatureGroup,
  type CustomFeatureNumber
} from './feature-catalog-types'

export const CUSTOM_FEATURES = [
  ...NOTICE_FEATURES,
  {
    id: 'tab-bundle',
    group: 'Sekmeler ve kısayollar',
    title: 'Sekme grupları',
    description:
      'Sekmeye sağ tıklayıp “Gruba ekle” deyince renkli adı olan bir grup açılır. Ada basınca grup kapanır ve sekme sayısı kalır. Sekme, gruptaki bir sekmenin üstüne ya da grubun adına bırakılınca gruba girer; addan tutunca bütün grup taşınır. Proje görünümünde sol menü aynı grupları gösterir; satırlar orada da tutulup taşınır, sağ tık menüsü aynıdır, ama grup solda ve üstte ayrı ayrı açılıp kapanır. Eşli Mac’in sekmeleri de buradan gruplanır, gruplar iki Mac’te aynıdır.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'claude-account-switch',
    group: 'Claude',
    title: 'Claude hesap geçişi Orca’da',
    description:
      'Orca’da bir Claude hesabına basınca Claude Code’un tek girişi o hesaba geçer: açık oturumlar da yeni açılanlar da o hesapla çalışır. Boştaki hesapların girişini Orca yeniler, kullanımları görünür kalır. Orca tarayıcısındaki claude.ai oturumu ve Claude eklentisi de hesabı izler.',
    defaultEnabled: true,
    applies: 'now',
    macOnly: true
  },
  {
    id: 'chat-find',
    group: 'Claude',
    title: '⌘F bütün sohbeti arasın',
    description:
      'Claude sekmesinde ⌘F yalnız ekrandakini değil sohbetin tamamını arar, compact öncesi de dahil. Eşleşmeler çubuğun altında en yeniden eskiye listelenir; Enter, ⌘G ya da ok tuşlarıyla gezilir, sohbet seçilen mesaja kayar ve kelime orada işaretlenir. Claude’un ekranında olmayan metin çubuğun altında açılır. Esc aramayı kapatır, Claude’u durdurmaz. Çubuktaki terminal düğmesi komutları ve çıktılarını da ekler. Yalnız bu Mac’te çalışan sekmelerde; öbür terminallerde arama eskisi gibidir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'claude-images',
    group: 'Claude',
    title: 'Claude’un resmi hemen açılsın',
    description:
      'Claude sekmesinde bir resme tıklayınca Orca resmi sohbet kaydından okuyup terminalin üstünde net açar, Claude’un yeniden çizmesi beklenmez. Tekerlekle yakınlaşır; Esc ya da resmin dışına tıklamak kapatır. Resim kayıtta bulunamazsa tık eskisi gibi Claude’a gider. Yalnız bu Mac’te çalışan sekmelerde.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'claude-chrome-follow',
    group: 'Claude',
    requires: 'claude-account-switch',
    title: 'Chrome da hesabı izlesin',
    description:
      'Hesap geçişinden sonra gerçek Chrome’daki claude.ai oturumu Orca Chrome köprüsüyle değişir (Ayarlar › Hesaplar › Claude’dan bir kez Chrome’a eklenir), Claude in Chrome eklentisi yeni hesapla yeniden giriş yapar. Geçmezse hesap menüsünde nedeni yazar.',
    defaultEnabled: true,
    applies: 'now',
    macOnly: true
  },
  {
    id: 'background-shell-status',
    group: 'Claude',
    title: 'Arka plandaki komutu beklerken nabız çizgisi',
    description:
      'Arka plana geçmiş bir Claude konuşmasında cevap bitip yalnız terminal komutu beklenirken sekmede dönen simge yerine nabız çizgisi durur, komut bitene kadar da kaybolmaz. Yardımcı ajan çalışıyorsa simge dönmeye devam eder.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'weekly-usage-headline',
    group: 'Claude',
    title: 'Kullanımda hep haftalık',
    description:
      'Alt bar, Kompakt görünüm ve hesap satırları tek sayı olarak hep haftalık kullanımı gösterir; 5 saatlik pencere yalnız ayrıntılarda görünür.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'disable-auto-updater',
    group: 'Görünüm ve sistem',
    keepInSafeMode: true,
    title: 'Otomatik güncellemeyi kapat',
    description: 'Orca’nın kendi sürümünü indirip forkun üstüne yazmasını engeller.',
    defaultEnabled: true,
    applies: 'restart'
  },
  {
    id: 'window-current-space',
    group: 'Görünüm ve sistem',
    title: 'Pencere baktığın masaüstünde açılır',
    description:
      'Orca açılırken (yeni sürüm kurulup yeniden açılınca da) pencere macOS’un hatırladığı eski masaüstünde değil, o an baktığın masaüstünde açılır. Tam ekran açılışta karışmaz.',
    defaultEnabled: true,
    applies: 'restart',
    macOnly: true
  },
  {
    id: 'project-view',
    group: 'Proje görünümü',
    title: 'Proje görünümü',
    description:
      'Sol barda worktree listesi yerine projeleri, terminallerini ve tarayıcı sayfalarını gösterir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'read-only-opened',
    group: 'Proje görünümü',
    title: 'Yalnız açılan oturum görüldü sayılır',
    description:
      'Başka projedeki bir oturuma geçerken o projede son açık kalan oturumun yeşil “bitti” işareti silinmez; yalnız tıklanan oturum görüldü sayılır.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'bottom-panel',
    group: 'Paneller',
    title: 'Alt Git paneli',
    description:
      'Gizlenen eklenti panellerini alttan açar ve sağ paneldeki yerleşik sekmeleri gizlemeye izin verir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'lsp',
    group: 'Editör',
    title: 'Kod gezintisi (LSP)',
    description:
      'Editörde Go ve TypeScript için tanıma git, kullanımları bul ve üstüne gelince bilgi gösterir (gopls, vtsls).',
    defaultEnabled: true,
    applies: 'restart'
  },
  {
    id: 'app-rail-shortcuts',
    group: 'Sekmeler ve kısayollar',
    title: 'Ayar kısayolları',
    description:
      'Sol ince çubuğa Ayarlar bölümlerini kısayol olarak ekler; çubuğa sağ tıklayıp Özelleştir menüsünden seçilir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'editor-links',
    group: 'Editör',
    title: 'Editör linkleri Orca’da',
    description:
      'Editörde tıklanan http(s) linklerini terminaldeki linkler gibi Orca’nın yönlendirmesinden geçirip projenin tarayıcısında açar.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'jetbrains-file-colors',
    group: 'Editör',
    title: 'JetBrains dosya renkleri',
    description:
      'Dosya ağacında, sekmelerde ve kaynak kontrolünde git durumunu harf rozeti olmadan yalnız JetBrains renkleriyle gösterir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'cmd-t-by-focus',
    group: 'Sekmeler ve kısayollar',
    title: '⌘T odağa göre',
    description:
      'Tarayıcı sekmesi öndeyken (sayfanın içine tıklanmışken de) ⌘T yeni tarayıcı sekmesi açar; terminalde yeni terminal açmaya devam eder.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'cmd-click-plus',
    group: 'Sekmeler ve kısayollar',
    title: '⌘+tık artıda doğrudan açar',
    description:
      'Projenin artısına ⌘ ile basınca form açılmadan yeni çalışma alanı açılır ve içinde Claude başlar. Sekme çubuğundaki artıya ⌘ ile basınca menü açılmaz: tarayıcı öndeyse yeni tarayıcı, değilse yeni Claude sekmesi açılır.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'agent-tab-in-caller-group',
    group: 'Sekmeler ve kısayollar',
    title: 'Ajanın sekmesi kendi grubunda',
    description:
      'Bir terminaldeki ajan `orca tab create` ile sayfa açınca sekme o terminalin projesinde ve grubunda arkada açılır; sen o sırada başka projeye ya da başka tarayıcı grubuna bakıyor olsan da.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'agent-pages',
    group: 'Sekmeler ve kısayollar',
    title: 'Ajanın açtığı sayfalar birikmez',
    description:
      'Ajanın açtığı sayfanın sağında ok yerine ajanın simgesi durur. Adres projede zaten açıksa yeni sekme açılmaz, açık sayfa yenilenmeden kullanılır. Ajan işi bitince hiç bakmadığın sayfa kapanır; ajan kapatmayı unutursa terminal sekmesi kapanınca kapanır. Baktığın sayfa açık kalır, sen kapatırsın.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'reopen-agent-tab',
    group: 'Sekmeler ve kısayollar',
    title: '⌘⇧T ajanı geri getirir',
    description:
      'Claude, Gemini ya da Codex çalışan bir sekmeyi kapatıp ⌘⇧T ile geri açınca boş shell yerine aynı konuşma kaldığı yerden açılır. Eşli Mac’in sekmesinde de böyledir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'file-icon-size',
    group: 'Editör',
    title: 'Büyük dosya ikonları',
    description:
      'Simge teması seçiliyken dosya ağacındaki ikonları 12 piksel yerine verilen boyutta çizer. Yerleşik ikonlar değişmez.',
    defaultEnabled: true,
    applies: 'now',
    numbers: [{ key: 'px', label: 'İkon boyutu (piksel)', default: 16, min: 12, max: 20 }]
  },
  {
    id: 'project-new-tab',
    group: 'Proje görünümü',
    requires: 'project-view',
    title: 'Proje artısında yeni sekme menüsü',
    description:
      'Proje satırındaki artı, yeni çalışma alanı formu yerine o projede terminal, Claude ya da tarayıcı sekmesi açan menüyü gösterir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'project-row-size',
    group: 'Proje görünümü',
    requires: 'project-view',
    title: 'Proje satırı boyu seçeneği',
    description:
      'Sol barın seçenekler menüsüne “Satır boyu − 13 +” ayarını ekler; proje ve sekme satırlarının yazısı ve yüksekliği buna göre büyür. Kapalıyken satırlar 13 boyunda kalır.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'pick-one-host',
    group: 'Proje görünümü',
    title: 'Host seçince yalnız o görünür',
    description:
      'Sol barın host listesinde bir Mac’e basınca yalnız o Mac’in projeleri kalır. İkisini birden görmek için “Tüm host’lar” seçilir. Kapalıyken basılan host seçiliye eklenir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'handoff-links',
    group: 'Proje görünümü',
    title: 'Devir sekmelerini bağla',
    description:
      'orca-devret ya da orkestrasyonla açılan sekme, açan sekmenin altında ├/└ ile durur ve görevin adıyla açılır.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'handoff-fold',
    group: 'Proje görünümü',
    requires: 'project-view',
    title: 'Sol menüde devirleri daralt',
    description:
      'Devir açan satırın sağındaki ok altındaki devirleri gizler, yerine sayıları kalır. İçinde olduğun ve sana soru soran devir gizlenmez.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'handoff-strip',
    group: 'Proje görünümü',
    requires: 'project-view',
    title: 'Devirler sekme çubuğunda kapsül',
    description:
      'Devredilen sekmeler ayrı sekme olarak durmaz, açan sekmede yalnız sayıları görünür; sayıya basınca liste aşağı açılır. Bir devir açıkken açan sekme seçili görünür.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'tab-create-menu',
    group: 'Sekmeler ve kısayollar',
    title: 'Artı menüsü düzenleyicisinde düz satırlar',
    description:
      'Artı menüsünü özelleştirirken “Sırayı sıfırla” ve “Tüm kısayollar” ⋮ altında saklı durmaz, listenin altında görünür.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'right-sidebar-tabs',
    group: 'Paneller',
    title: 'Sağ panel sekmelerini özelleştir',
    description:
      'Sağ panelin sekme şeridine sağ tıklayınca “Sekmeleri özelleştir…” çıkar; sekmeleri artı menüsü gibi sıralar ve gizlersin.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'right-panel-fold',
    group: 'Paneller',
    title: 'Sağ paneli simgesiyle daralt',
    description:
      'Simgeler yandayken açık sekmenin simgesine basınca panel kapanır, simgeler yerinde kalır; tekrar basınca açılır. Sağ üstteki düğme eskisi gibi hepsini gizler.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'terminal-look',
    group: 'Görünüm ve sistem',
    title: 'iTerm usulü terminal alt çizgisi',
    description:
      'Terminaldeki alt çizgiler harflerin içinden değil hücrenin altından geçer (p, g, y kesilmez).',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'terminal-zoom-stepper',
    group: 'Görünüm ve sistem',
    title: 'Alt çubukta terminal yazı boyutu',
    description:
      'Alttaki çubukta Sesli düğmesinin yanında − ve + ile bütün terminallerin yazısını küçültüp büyütür.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'chrome-links',
    group: 'Görünüm ve sistem',
    title: 'Giriş isteyen siteler Chrome’da',
    description:
      'Tıklanan GitHub, Google ve öbür dış site linkleri Chrome’da açılır, çünkü girişler orada. claude.ai sayfaları (artifact, tasarım tuvali) ve yerel sunucular Orca’da kalır. Ajanların `orca tab create` ve `orca goto` komutları da aynı kurala uyar: dış siteyi Orca’da açmaz, Chrome’u gösterir.',
    defaultEnabled: true,
    applies: 'now'
  },
  {
    id: 'fork-build-chip',
    group: 'Görünüm ve sistem',
    keepInSafeMode: true,
    title: 'Derleme numarası',
    description:
      'Alttaki çubuğun en sağında çalışan fork derlemesinin numarasını gösterir (#14; yıldız varsa commit edilmemiş değişiklikle derlenmiş). Üstüne gelince commit’i, derleme saatini ve içeriğinin yazdığı dosyayı söyler.',
    defaultEnabled: true,
    applies: 'now'
  },
  ...REMOTE_FEATURES,
  {
    id: 'event-log',
    group: 'Görünüm ve sistem',
    keepInSafeMode: true,
    title: 'Olay günlüğü',
    description:
      'Tıkları, kısayolları, odağı, sekme ve çalışma alanı değişimlerini ve özel kancaların çalışmasını custom-logs/events.jsonl dosyasına yazar. Yazılan metin kaydedilmez.',
    defaultEnabled: true,
    applies: 'now'
  }
] as const satisfies readonly CustomFeature[]
