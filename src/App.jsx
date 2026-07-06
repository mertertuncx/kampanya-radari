import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  campaigns,
  generatedAt,
  isSampleData,
  overview,
  overviewFacts,
} from './data/campaigns.js'
import { prefersReducedMotionNow } from './hooks/usePrefersReducedMotion.js'
import {
  CATEGORY_LABELS,
  TYPE_LABELS,
  endingSoonCount,
  filterByCategory,
  filterByInsurer,
  filterByType,
  insurersOf,
  isCurrent,
  rewardAmount,
  searchCampaigns,
  sortCampaigns,
  topType,
  typesOf,
} from './lib/campaigns.js'
import { printToPdf, pdfFilename } from './lib/print.js'
import { socialAccounts, socialMeta } from './data/social.js'
import {
  officialSector,
  licensedCompanies,
  companyStats,
  companySource,
} from './data/official.js'
import { funds as officialFunds, fundsByInsurer, fundsTotals } from './data/funds.js'
import { useMotion } from './motion/motion-context.js'
import ScrollCinema from './motion/ScrollCinema.jsx'
import CursorGlow from './motion/CursorGlow.jsx'
import Header from './components/Header.jsx'
import PrintHeader from './components/PrintHeader.jsx'
import PrintReport from './components/report/PrintReport.jsx'
import Masthead from './components/Masthead.jsx'
import OverviewSummary from './components/OverviewSummary.jsx'
import CoverageNetwork from './components/CoverageNetwork.jsx'
import ResmiVeri from './components/resmi/ResmiVeri.jsx'
import SosyalNabiz from './components/sosyal-nabiz/SosyalNabiz.jsx'
import PartnerStrip from './components/PartnerStrip.jsx'
import Toolbar from './components/Toolbar.jsx'
import CampaignGrid from './components/CampaignGrid.jsx'
import ArchiveLedger from './components/ArchiveLedger.jsx'
import Footer from './components/Footer.jsx'

// 3D Kampanya Evreni (three.js) lazy — three chunk'ı ilk-yük kritik yolundan
// çıkar (fold altı; AuroraBackdrop'taki ErrorBoundary deseniyle aynı mantık).
const CampaignCosmos = lazy(() => import('./components/cosmos/CampaignCosmos.jsx'))

const DEFAULTS = { filter: 'all', query: '', insurer: 'all', type: 'all' }

// — URL-as-state: filtre durumu paylaşılabilir linktedir —
// kat=bes|hayat · firma=<ad> · tur=<tip> · q=<arama>. Bilinmeyen firma/tür
// zaten 0-sonuç + görünür sıfırlama tetiğiyle kurtarılır; kategori doğrulanır.
function readUrlState() {
  if (typeof window === 'undefined') return DEFAULTS
  const p = new URLSearchParams(window.location.search)
  const kat = p.get('kat')
  return {
    filter:
      kat === 'bes' || kat === 'hayat' || kat === 'marka' ? kat : DEFAULTS.filter,
    query: p.get('q') ?? DEFAULTS.query,
    insurer: p.get('firma') ?? DEFAULTS.insurer,
    type: p.get('tur') ?? DEFAULTS.type,
  }
}
const INITIAL = readUrlState()

// Filtre geçişlerini View Transitions API ile koreografiye bağlar: kalan
// kartlar yeni konumlarına morph olur, giren/çıkanlar yumuşak biner.
// Desteksiz tarayıcı ve reduced-motion'da düz (anlık) güncelleme — zarif
// bozulma; ek kütüphane/FLIP yok. flushSync: DOM, snapshot callback'i
// içinde senkron güncellenmek zorunda.
function withTransition(update) {
  if (
    typeof document === 'undefined' ||
    !document.startViewTransition ||
    prefersReducedMotionNow()
  ) {
    update()
    return
  }
  document.startViewTransition(() => {
    flushSync(update)
  })
}

export default function App() {
  const { scrollToId } = useMotion()
  const [filter, setFilter] = useState(INITIAL.filter)
  const [query, setQuery] = useState(INITIAL.query)
  const [insurer, setInsurer] = useState(INITIAL.insurer)
  const [type, setType] = useState(INITIAL.type)

  // Arama → şirket → kategori → tür zinciri (her biri immutable); sıralama
  // her zaman aciliyet (kullanıcı kontrolü kaldırıldı).
  const searchList = useMemo(() => searchCampaigns(campaigns, query), [query])
  const insurerScoped = useMemo(
    () => filterByInsurer(searchList, insurer),
    [searchList, insurer],
  )
  const categoryScoped = useMemo(
    () => filterByCategory(insurerScoped, filter),
    [insurerScoped, filter],
  )
  const typeOptions = useMemo(() => typesOf(categoryScoped), [categoryScoped])

  // Seçili Tür, kategori/şirket/arama değişince artık geçerli değilse 'all'
  // olarak TÜRETİLİR (state'i effect ile senkronlamak yerine render'da türet) —
  // kontrollü <select> boş kalmaz, ızgara sessizce boşalmaz.
  const effectiveType =
    type === 'all' || typeOptions.some((t) => t.id === type) ? type : 'all'

  const typeScoped = useMemo(
    () => filterByType(categoryScoped, effectiveType),
    [categoryScoped, effectiveType],
  )
  // Varsayılan sıralama: başlangıç tarihi — en son başlatılan kampanya en üstte.
  const visible = useMemo(
    () => sortCampaigns(typeScoped, 'start'),
    [typeScoped],
  )

  // Marka/ayrıcalık kategorisi yalnız veride varsa sekme olarak gösterilir (örnek
  // veride boş sekme gürültüsü olmasın).
  const hasMarka = useMemo(() => campaigns.some((c) => c.category === 'marka'), [])

  // Facet sayımları diğer aktif filtreleri yansıtır, ama kendini hariç tutar.
  const categories = useMemo(() => {
    const scope = filterByType(insurerScoped, effectiveType)
    const list = [
      { id: 'all', label: 'Tümü', count: scope.length },
      { id: 'bes', label: 'BES', count: filterByCategory(scope, 'bes').length },
      { id: 'hayat', label: 'Hayat', count: filterByCategory(scope, 'hayat').length },
    ]
    if (hasMarka) {
      list.push({
        id: 'marka',
        label: 'Ayrıcalık',
        count: filterByCategory(scope, 'marka').length,
      })
    }
    return list
  }, [insurerScoped, effectiveType, hasMarka])
  const insurers = useMemo(() => insurersOf(searchList), [searchList])

  // Pano KPI'ları — tüm veri üzerinden (filtreden bağımsız), yalnız gerçek sayılar.
  const stats = useMemo(() => {
    const ins = insurersOf(campaigns)
    const tIns =
      overviewFacts?.topInsurer ??
      [...ins].sort((a, b) => b.count - a.count)[0] ??
      null
    // Bu takvim ayında başlayan kampanyalar (gerçek startDate üzerinden)
    const now = new Date()
    const startedThisMonth = campaigns.filter((c) => {
      if (!c.startDate) return false
      const d = new Date(c.startDate)
      return (
        d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
      )
    }).length
    // En yüksek TL ödüllü kampanya (teminat/prim hariç; yalnız gerçek reward)
    let topReward = null
    for (const c of campaigns) {
      const a = rewardAmount(c)
      if (a > 0 && (!topReward || a > topReward.amount)) {
        topReward = { amount: a, insurer: c.insurer }
      }
    }
    return {
      active: campaigns.filter((c) => isCurrent(c)).length,
      total: campaigns.length,
      startedThisMonth,
      topReward,
      endingSoon: endingSoonCount(campaigns),
      companies: ins.length,
      bes: filterByCategory(campaigns, 'bes').length,
      hayat: filterByCategory(campaigns, 'hayat').length,
      marka: filterByCategory(campaigns, 'marka').length,
      topInsurer: tIns,
      topType: topType(campaigns),
      // İzlenen/taranan şirket sayısı (kampanyası olmayan/elenen dahil). Kararlı
      // toplam kaynak sayısı tercih edilir (geçici fetch hatası göstergeyi
      // düşürmesin); örnek veride yok.
      scanned: overviewFacts?.totalSources ?? overviewFacts?.scannedCompanies ?? null,
    }
  }, [])

  // Gerçek veride derlenme anı payload'ın generatedAt'ıdır (kayıtlar artık
  // fetchedAt taşımaz); örnek veri kayıt-düzeyi fetchedAt'ten en yenisini alır.
  const lastUpdated =
    generatedAt ??
    campaigns.reduce(
      (latest, c) => ((c.fetchedAt ?? '') > latest ? c.fetchedAt : latest),
      '',
    )

  // Sağ üstteki "sinyal" sayacı: radar her kampanyayı VE her sosyal gönderiyi bir
  // sinyal sayar → toplam alınan kampanya + sosyal medya postu. campaigns = tüm
  // derlenen kampanyalar; socialMeta.postCount = toplam çekilen gönderi.
  const signalCampaignCount = campaigns.length
  const signalPostCount = socialMeta?.postCount ?? 0
  const totalSignals = signalCampaignCount + signalPostCount

  const hasFilters =
    filter !== DEFAULTS.filter ||
    query !== DEFAULTS.query ||
    insurer !== DEFAULTS.insurer ||
    effectiveType !== DEFAULTS.type

  // Filtre durumunu URL'e yansıt (paylaşılabilir link). Varsayılanlar URL'i
  // kirletmez; replaceState geçmişe kayıt eklemez (filtre = navigasyon değil).
  useEffect(() => {
    const p = new URLSearchParams()
    if (filter !== DEFAULTS.filter) p.set('kat', filter)
    if (insurer !== DEFAULTS.insurer) p.set('firma', insurer)
    if (effectiveType !== DEFAULTS.type) p.set('tur', effectiveType)
    const q = query.trim()
    if (q) p.set('q', q)
    const qs = p.toString()
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname)
  }, [filter, insurer, effectiveType, query])

  // Facet değişimleri View Transition koreografisiyle uygulanır; arama hariç
  // (her tuş vuruşunda geçiş gürültü olur). Her facet değişiminden sonra SONUÇ
  // IZGARASINA kaydırılır — aksi halde büyük ızgara küçülünce (ör. 31→1 sonuç)
  // kaydırma konumu kullanıcıyı alt bölümlerde bırakıyordu. Araç çubuğu STICKY
  // (ve mobilde panel açıkken UZUN) olduğu için `#filtreler`'e kaydırmak ilk kartı
  // sabitlenmiş çubuğun ARKASINDA bırakıyordu (yalnız kartın altı görünüyordu).
  // Bunun yerine ilk kartı sticky başlık+çubuğun HEMEN ALTINA getir: offset = o
  // an sabitlenen yüksekliğin negatifi (panel açık/kapalı fark etmez).
  const scrollToResults = () => {
    const header = document.querySelector('header')
    const toolbar = document.getElementById('filtreler')
    const headerH = header ? header.getBoundingClientRect().height : 64
    const toolbarH = toolbar ? toolbar.getBoundingClientRect().height : 0
    scrollToId('kampanyalar', -(headerH + toolbarH + 20))
  }
  const applyFilter = (v) => {
    withTransition(() => setFilter(v))
    scrollToResults()
  }
  const applyInsurer = (v) => {
    withTransition(() => setInsurer(v))
    scrollToResults()
  }
  const applyType = (v) => {
    withTransition(() => setType(v))
    scrollToResults()
  }

  // Radar kadranındaki veya Kapsam ağındaki bir şirkete tıklayınca: o şirkete
  // filtrele + filtre/sonuç bölgesine kaydır (applyInsurer zaten kaydırır).
  const selectInsurer = (name) => applyInsurer(name)
  const reset = () =>
    withTransition(() => {
      setFilter(DEFAULTS.filter)
      setQuery(DEFAULTS.query)
      setInsurer(DEFAULTS.insurer)
      setType(DEFAULTS.type)
    })

  // Mobil token şeridi için aktif facet listesi (arama hariç — input'un kendi
  // "temizle"si var). Tür kaldırma effectiveType üzerinden stale state'i de
  // temizler (setType('all')).
  const activeFilters = useMemo(() => {
    const list = []
    if (filter !== 'all')
      list.push({
        id: 'cat',
        label: CATEGORY_LABELS[filter] ?? filter,
        onRemove: () => withTransition(() => setFilter('all')),
      })
    if (insurer !== 'all')
      list.push({
        id: 'insurer',
        label: insurer,
        onRemove: () => withTransition(() => setInsurer('all')),
      })
    if (effectiveType !== 'all')
      list.push({
        id: 'type',
        label: TYPE_LABELS[effectiveType],
        onRemove: () => withTransition(() => setType('all')),
      })
    return list
  }, [filter, insurer, effectiveType])

  // PDF başlığı için o an listelenen (filtrelenmiş) kümenin özeti.
  const printStats = useMemo(
    () => ({
      count: visible.length,
      companies: insurersOf(visible).length,
      bes: filterByCategory(visible, 'bes').length,
      hayat: filterByCategory(visible, 'hayat').length,
      marka: filterByCategory(visible, 'marka').length,
    }),
    [visible],
  )
  const filterNote = useMemo(() => {
    const parts = []
    if (filter !== 'all') parts.push(CATEGORY_LABELS[filter] ?? filter)
    if (insurer !== 'all') parts.push(insurer)
    if (effectiveType !== 'all') parts.push(TYPE_LABELS[effectiveType])
    const q = query.trim()
    if (q) parts.push(`“${q}” araması`)
    return parts.join(' · ')
  }, [filter, insurer, effectiveType, query])

  const handleExport = () => printToPdf(pdfFilename())

  return (
    <>
      <Header
        isSampleData={isSampleData}
        signalCount={totalSignals}
        signalTitle={`${signalCampaignCount} kampanya · ${signalPostCount} sosyal gönderi`}
      />
      <main id="main">
        <PrintHeader
          count={printStats.count}
          companies={printStats.companies}
          bes={printStats.bes}
          hayat={printStats.hayat}
          marka={printStats.marka}
          filterNote={filterNote}
          isSampleData={isSampleData}
          lastUpdated={lastUpdated}
        />
        <section className="cosmos-band" aria-labelledby="cosmos-title">
          <div className="container cosmos-band__head">
            <p className="cosmos-band__eyebrow label">Canlı harita</p>
            <h2 id="cosmos-title" className="cosmos-band__title">
              BES ve Hayat Sigortası Evreni
            </h2>
            <p className="cosmos-band__lede">
              Her yıldız bir sigortacı (büyüklük = katılımcı sayısı + fon
              büyüklüğü), her uydu bir aktif kampanya; parlaklık kampanya
              yoğunluğu + sosyal nabız. Yıldıza ya da uyduya gel: bilgisini gör,
              kampanyalarına in.
            </p>
          </div>
          <Suspense fallback={null}>
            <CampaignCosmos campaigns={campaigns} onSelectInsurer={selectInsurer} />
          </Suspense>
        </section>
        <Masthead stats={stats} isSampleData={isSampleData} />
        <OverviewSummary text={overview} count={stats.total} facts={overviewFacts} />
        <CoverageNetwork campaigns={campaigns} onSelectInsurer={selectInsurer} />
        <SosyalNabiz accounts={socialAccounts} meta={socialMeta} />
        <Toolbar
          categories={categories}
          insurers={insurers}
          types={typeOptions}
          filter={filter}
          onFilter={applyFilter}
          insurer={insurer}
          onInsurer={applyInsurer}
          type={effectiveType}
          onType={applyType}
          query={query}
          onQuery={setQuery}
          resultCount={visible.length}
          totalCount={searchList.length}
          activeFilters={activeFilters}
          onReset={reset}
          onExport={handleExport}
        />
        <p className="visually-hidden" role="status" aria-live="polite">
          {visible.length} kampanya listeleniyor
        </p>
        <CampaignGrid campaigns={visible} onReset={reset} hasFilters={hasFilters} />
        <PartnerStrip campaigns={campaigns} />
        <ArchiveLedger />
        {/* Resmî Sektör Verisi — sayfanın en altında (kullanıcı isteği: kampanya
            akışından sonra, referans/derinlik katmanı olarak). */}
        <ResmiVeri
          sector={officialSector}
          companies={licensedCompanies}
          companyStats={companyStats}
          funds={officialFunds}
          byInsurer={fundsByInsurer}
          fundsTotals={fundsTotals}
          companySource={companySource}
          onSelectInsurer={selectInsurer}
        />
      </main>
      <Footer lastUpdated={lastUpdated} isSampleData={isSampleData} />
      {/* Filtreden bağımsız birleşik rapor — ekranda gizli, yalnız baskıda
          (print.css canlı uygulamayı gizleyip yalnız bunu gösterir). */}
      <PrintReport />
      <ScrollCinema />
      <CursorGlow />
    </>
  )
}
