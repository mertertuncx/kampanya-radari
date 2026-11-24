import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react'
import { useNow } from './components/app/useNow.js'
import {
  focusWhenScrollSettles,
  useInitialHashScroll,
  useStickyChromeVars,
} from './components/app/page-scroll.js'
import {
  archivedCampaigns,
  campaigns,
  generatedAt,
  isSampleData,
  overview,
  overviewFacts,
} from './data/campaigns.js'
import { socialAccounts, socialMeta } from './data/social.js'
import {
  officialSector,
  licensedCompanies,
  companyStats,
  companySource,
} from './data/official.js'
import { funds as officialFunds, fundsAsOf, fundsByInsurer, fundsTotals } from './data/funds.js'
import { TRACKED_INSURERS } from './data/insurers.js'
import { buildLiveModel, freshnessOf } from './lib/live-model.js'
import { insurerMapFrom, socialAnchorMs, windowPosts } from './lib/social.js'
import { useMotion } from './motion/motion-context.js'
import ScrollCinema from './motion/ScrollCinema.jsx'
import CursorGlow from './motion/CursorGlow.jsx'
import { useCampaignFilters } from './components/app/useCampaignFilters.js'
import { usePrintReport } from './components/report/usePrintReport.js'
import PrintPending from './components/report/PrintPending.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import CosmosPlaceholder from './components/cosmos/CosmosPlaceholder.jsx'
import { webglSupported } from './components/cosmos/webgl-support.js'
import Header from './components/Header.jsx'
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
// çıkar. Yüklenirken AYNI ölçüde eager poster (CLS yok); WebGL yoksa chunk HİÇ
// indirilmez (statik harita); chunk inmezse de AYNI ölçüde statik harita (sayfa
// kaymaz — eskiden 540px bant 79px'lik nota çöküp her şeyi yukarı itiyordu).
const CampaignCosmos = lazy(() => import('./components/cosmos/CampaignCosmos.jsx'))

// Gerçek veride derlenme anı payload'ın generatedAt'ıdır; örnek veri kayıt-düzeyi
// fetchedAt'ten en yenisini alır.
const LAST_UPDATED =
  generatedAt ??
  campaigns.reduce((latest, c) => ((c.fetchedAt ?? '') > latest ? c.fetchedAt : latest), '')

const INSURER_MAP = insurerMapFrom(TRACKED_INSURERS)
const RESULTS_ID = 'kampanyalar'
const RESULTS_HEADING_ID = 'kampanyalar-baslik'

/** Sonuç ızgarasının üstünü yapışkan başlık + araç çubuğunun HEMEN ALTINA getirir.
 *  Pay App'te hesaplanmaz: scrollToId hedefin konumunda üstünü örtecek GERÇEK
 *  yapışkan katmanı ölçer (eskiden burada sabit/çift sayılan pay vardı). */
function useScrollToResults() {
  const { scrollToId } = useMotion()
  return useCallback(() => scrollToId(RESULTS_ID), [scrollToId])
}

function CosmosStage({ live, onSelectInsurer, selectedInsurer }) {
  const [hasWebGL] = useState(() => webglSupported())
  const poster = <CosmosPlaceholder campaigns={live} unavailable />
  if (!hasWebGL) return poster
  return (
    <ErrorBoundary fallback={poster}>
      <Suspense fallback={<CosmosPlaceholder unavailable={false} />}>
        <CampaignCosmos
          campaigns={live}
          onSelectInsurer={onSelectInsurer}
          selectedInsurer={selectedInsurer}
        />
      </Suspense>
    </ErrorBoundary>
  )
}

function CosmosBand({ live, onSelectInsurer, selectedInsurer }) {
  return (
    <section className="cosmos-band" aria-labelledby="cosmos-title">
      <div className="container cosmos-band__head">
        <p className="cosmos-band__eyebrow label">Etkileşimli harita</p>
        <h2 id="cosmos-title" className="cosmos-band__title">
          BES ve Hayat Sigortası Evreni
        </h2>
        <p className="cosmos-band__lede">
          Her yıldız bir sigortacı (büyüklük = katılımcı sayısı + fon büyüklüğü), her
          uydu bir aktif kampanya; parlaklık kampanya yoğunluğu + sosyal nabız. Yıldıza
          ya da uyduya gel: bilgisini gör, kampanyalarına in.
        </p>
      </div>
      <CosmosStage live={live} onSelectInsurer={onSelectInsurer} selectedInsurer={selectedInsurer} />
    </section>
  )
}

export default function App() {
  // Tek "şimdi": tüm bölümler aynı referans ana göre karar verir. TR günü
  // değişince (sekme dönüşü / gece yarısı / baskı öncesi) yenilenir — usePrintReport'tan
  // ÖNCE çağrılmalı (beforeprint dinleyicisi raporu bağlayandan önce koşsun).
  const now = useNow()
  const { lenis } = useMotion()
  useStickyChromeVars()
  useInitialHashScroll(lenis)
  const model = useMemo(
    () =>
      buildLiveModel(
        { campaigns, archived: archivedCampaigns, payloadFacts: overviewFacts },
        now,
      ),
    [now],
  )
  const freshness = useMemo(() => freshnessOf(generatedAt, now), [now])
  const searchRef = useRef(null)
  const scrollToResults = useScrollToResults()
  const focusSearch = useCallback(() => searchRef.current?.focus({ preventScroll: true }), [])
  // "Kampanyalarını listele" / atlama bağlantısı: sonuca kaydır, kaydırma durunca
  // odağı sonuç başlığına taşı (tetikleyici ekran dışında kalıp Tab geri zıplamasın).
  // Lenis ref'i: yumuşak iniş BİTMEDEN (lerp kuyruğu) odak taşınmasın. İniş sürerken
  // Tab gelirse iniş (landOn) anında biter, odak başlığa geçer, Tab sonuçlardan sürer.
  // Bekleyen taşıma döner: geçiş güncellemesi beklenirken gelen Tab'ı withTransition iletir.
  const revealResults = useCallback(() => {
    scrollToResults()
    return focusWhenScrollSettles(document.getElementById(RESULTS_HEADING_ID), lenis, {
      landOn: document.getElementById(RESULTS_ID),
    })
  }, [scrollToResults, lenis])
  const f = useCampaignFilters(model.live, now, {
    onScrollToResults: scrollToResults,
    onRevealResults: revealResults,
    onAfterReset: focusSearch,
  })
  const print = usePrintReport()

  // Başlık sayacı yalnız sayfanın GERÇEKTEN gösterebildiğini sayar: canlı
  // kampanyalar + Sosyal Nabız'ın çizdiği (derleme anına sabitli pencere) gönderiler.
  const shownPostCount = useMemo(
    () =>
      windowPosts(socialAccounts, INSURER_MAP, socialAnchorMs(socialMeta?.generatedAt, now.getTime()))
        .length,
    [now],
  )
  const selectableSlugs = useMemo(
    () => new Set(model.live.map((c) => c.insurerSlug).filter(Boolean)),
    [model.live],
  )
  const liveCount = model.live.length
  const aiText = freshness.canShowAiOverview ? overview : null

  const skipToResults = (e) => {
    e.preventDefault()
    revealResults()
  }

  return (
    <>
      <a className="skip-link" href="#kampanyalar" onClick={skipToResults}>
        Kampanya listesine atla
      </a>
      <Header
        isSampleData={isSampleData}
        freshness={freshness}
        generatedAt={generatedAt}
        signalCount={liveCount + shownPostCount}
        signalTitle={`${liveCount} kampanya · ${shownPostCount} sosyal gönderi`}
      />
      <main id="main">
        <h1 className="visually-hidden">
          Kampanya Radarı — BES ve hayat sigortası kampanyaları
        </h1>
        <CosmosBand
          live={model.live}
          onSelectInsurer={f.selectInsurerByName}
          selectedInsurer={f.insurer === 'all' ? null : f.insurer}
        />
        <Masthead
          stats={model.stats}
          isSampleData={isSampleData}
          freshness={freshness}
          generatedAt={generatedAt}
        />
        <OverviewSummary
          text={aiText}
          staleSince={!aiText && overview ? generatedAt : null}
          count={liveCount}
          facts={model.facts}
        />
        <CoverageNetwork campaigns={model.live} onSelectInsurer={f.selectInsurerBySlug} />
        <SosyalNabiz accounts={socialAccounts} meta={socialMeta} />
        <Toolbar
          categories={f.categories}
          insurers={f.insurers}
          types={f.typeOptions}
          filter={f.filter}
          onFilter={f.applyFilter}
          insurer={f.insurer}
          onInsurer={f.applyInsurer}
          type={f.type}
          onType={f.applyType}
          query={f.query}
          onQuery={f.setQuery}
          searchRef={searchRef}
          resultCount={f.visible.length}
          totalCount={f.insurerTotal}
          activeFilters={f.activeFilters}
          onReset={f.reset}
          onExport={print.exportPdf}
        />
        <CampaignGrid
          campaigns={f.visible}
          now={now}
          onReset={f.reset}
          hasFilters={f.hasFilters}
        />
        <PartnerStrip campaigns={model.live} />
        <ArchiveLedger items={model.archive} />
        {/* Resmî Sektör Verisi — sayfanın en altında (referans/derinlik katmanı). */}
        <ResmiVeri
          sector={officialSector}
          companies={licensedCompanies}
          companyStats={companyStats}
          funds={officialFunds}
          fundsAsOf={fundsAsOf}
          byInsurer={fundsByInsurer}
          fundsTotals={fundsTotals}
          companySource={companySource}
          selectableSlugs={selectableSlugs}
          onSelectInsurer={f.selectInsurerBySlug}
        />
      </main>
      <Footer lastUpdated={LAST_UPDATED} isSampleData={isSampleData} />
      {/* Filtreden bağımsız birleşik rapor — YALNIZ yazdırırken bağlanır (lazy
          chunk); print.css canlı uygulamayı gizleyip yalnız bunu basar. */}
      {print.mode === 'on' && print.Report && (
        <print.Report
          campaigns={model.live}
          facts={model.facts}
          now={now}
          generatedAt={generatedAt}
          overview={aiText}
          isSampleData={isSampleData}
        />
      )}
      {print.mode === 'pending' && <PrintPending />}
      <ScrollCinema />
      <CursorGlow />
    </>
  )
}
