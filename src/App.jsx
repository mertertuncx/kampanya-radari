import { useCallback, useMemo, useRef } from 'react'
import { useNow } from './components/app/useNow.js'
import {
  revealAndFocus,
  scrollToId,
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
import { useCampaignFilters } from './components/app/useCampaignFilters.js'
import { usePrintReport } from './components/report/usePrintReport.js'
import PrintPending from './components/report/PrintPending.jsx'
import Header from './components/Header.jsx'
import Masthead from './components/Masthead.jsx'
import OverviewSummary from './components/OverviewSummary.jsx'
import InsurerTable from './components/InsurerTable.jsx'
import ResmiVeri from './components/resmi/ResmiVeri.jsx'
import SosyalNabiz from './components/sosyal-nabiz/SosyalNabiz.jsx'
import PartnerStrip from './components/PartnerStrip.jsx'
import Toolbar from './components/Toolbar.jsx'
import CampaignGrid from './components/CampaignGrid.jsx'
import ArchiveLedger from './components/ArchiveLedger.jsx'
import Footer from './components/Footer.jsx'

// Gerçek veride derlenme anı payload'ın generatedAt'ıdır; örnek veri kayıt-düzeyi
// fetchedAt'ten en yenisini alır.
const LAST_UPDATED =
  generatedAt ??
  campaigns.reduce((latest, c) => ((c.fetchedAt ?? '') > latest ? c.fetchedAt : latest), '')

const INSURER_MAP = insurerMapFrom(TRACKED_INSURERS)
const RESULTS_ID = 'kampanyalar'
const RESULTS_HEADING_ID = 'kampanyalar-baslik'

export default function App() {
  // Tek "şimdi": tüm bölümler aynı referans ana göre karar verir. TR günü
  // değişince (sekme dönüşü / gece yarısı / baskı öncesi) yenilenir — usePrintReport'tan
  // ÖNCE çağrılmalı (beforeprint dinleyicisi raporu bağlayandan önce koşsun).
  const now = useNow()
  useStickyChromeVars()
  useInitialHashScroll()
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
  const scrollToResults = useCallback(() => scrollToId(RESULTS_ID), [])
  const focusSearch = useCallback(() => searchRef.current?.focus({ preventScroll: true }), [])
  // "Kampanyalarını listele" / atlama bağlantısı: sonuca kaydır ve odağı sonuç
  // başlığına taşı (tetikleyici ekran dışında kalıp Tab geri zıplamasın).
  const revealResults = useCallback(() => revealAndFocus(RESULTS_ID, RESULTS_HEADING_ID), [])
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
        <Masthead
          stats={model.stats}
          isSampleData={isSampleData}
          freshness={freshness}
          generatedAt={generatedAt}
        />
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
        <OverviewSummary
          text={aiText}
          staleSince={!aiText && overview ? generatedAt : null}
          count={liveCount}
          facts={model.facts}
        />
        <InsurerTable
          campaigns={model.live}
          now={now}
          onSelectInsurer={f.selectInsurerBySlug}
          scannedAt={generatedAt}
        />
        <SosyalNabiz accounts={socialAccounts} meta={socialMeta} />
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
    </>
  )
}
