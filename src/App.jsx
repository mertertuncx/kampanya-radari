import { useMemo, useState } from 'react'
import {
  campaigns,
  generatedAt,
  isSampleData,
  overview,
  overviewFacts,
} from './data/campaigns.js'
import {
  TYPE_LABELS,
  endingSoonCount,
  filterByCategory,
  filterByInsurer,
  filterByType,
  insurersOf,
  isCurrent,
  searchCampaigns,
  sortCampaigns,
  topType,
  typesOf,
} from './lib/campaigns.js'
import { printToPdf, pdfFilename } from './lib/print.js'
import Header from './components/Header.jsx'
import PrintHeader from './components/PrintHeader.jsx'
import Masthead from './components/Masthead.jsx'
import OverviewSummary from './components/OverviewSummary.jsx'
import Toolbar from './components/Toolbar.jsx'
import CampaignGrid from './components/CampaignGrid.jsx'
import Footer from './components/Footer.jsx'

const DEFAULTS = { filter: 'all', query: '', insurer: 'all', type: 'all' }

export default function App() {
  const [filter, setFilter] = useState(DEFAULTS.filter)
  const [query, setQuery] = useState(DEFAULTS.query)
  const [insurer, setInsurer] = useState(DEFAULTS.insurer)
  const [type, setType] = useState(DEFAULTS.type)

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
  const visible = useMemo(
    () => sortCampaigns(typeScoped, 'urgency'),
    [typeScoped],
  )

  // Facet sayımları diğer aktif filtreleri yansıtır, ama kendini hariç tutar.
  const categories = useMemo(() => {
    const scope = filterByType(insurerScoped, effectiveType)
    return [
      { id: 'all', label: 'Tümü', count: scope.length },
      { id: 'bes', label: 'BES', count: filterByCategory(scope, 'bes').length },
      { id: 'hayat', label: 'Hayat', count: filterByCategory(scope, 'hayat').length },
    ]
  }, [insurerScoped, effectiveType])
  const insurers = useMemo(() => insurersOf(searchList), [searchList])

  // Pano KPI'ları — tüm veri üzerinden (filtreden bağımsız), yalnız gerçek sayılar.
  const stats = useMemo(() => {
    const ins = insurersOf(campaigns)
    const tIns =
      overviewFacts?.topInsurer ??
      [...ins].sort((a, b) => b.count - a.count)[0] ??
      null
    return {
      active: campaigns.filter((c) => isCurrent(c)).length,
      total: campaigns.length,
      endingSoon: endingSoonCount(campaigns),
      companies: ins.length,
      bes: filterByCategory(campaigns, 'bes').length,
      hayat: filterByCategory(campaigns, 'hayat').length,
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

  const hasFilters =
    filter !== DEFAULTS.filter ||
    query !== DEFAULTS.query ||
    insurer !== DEFAULTS.insurer ||
    effectiveType !== DEFAULTS.type
  const reset = () => {
    setFilter(DEFAULTS.filter)
    setQuery(DEFAULTS.query)
    setInsurer(DEFAULTS.insurer)
    setType(DEFAULTS.type)
  }

  // Mobil token şeridi için aktif facet listesi (arama hariç — input'un kendi
  // "temizle"si var). Tür kaldırma effectiveType üzerinden stale state'i de
  // temizler (setType('all')).
  const activeFilters = useMemo(() => {
    const list = []
    if (filter !== 'all')
      list.push({
        id: 'cat',
        label: filter === 'bes' ? 'BES' : 'Hayat Sigortası',
        onRemove: () => setFilter('all'),
      })
    if (insurer !== 'all')
      list.push({ id: 'insurer', label: insurer, onRemove: () => setInsurer('all') })
    if (effectiveType !== 'all')
      list.push({
        id: 'type',
        label: TYPE_LABELS[effectiveType],
        onRemove: () => setType('all'),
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
    }),
    [visible],
  )
  const filterNote = useMemo(() => {
    const parts = []
    if (filter === 'bes') parts.push('BES')
    else if (filter === 'hayat') parts.push('Hayat Sigortası')
    if (insurer !== 'all') parts.push(insurer)
    if (effectiveType !== 'all') parts.push(TYPE_LABELS[effectiveType])
    const q = query.trim()
    if (q) parts.push(`“${q}” araması`)
    return parts.join(' · ')
  }, [filter, insurer, effectiveType, query])

  const handleExport = () => printToPdf(pdfFilename())

  return (
    <>
      <Header isSampleData={isSampleData} />
      <main id="main">
        <PrintHeader
          count={printStats.count}
          companies={printStats.companies}
          bes={printStats.bes}
          hayat={printStats.hayat}
          filterNote={filterNote}
          isSampleData={isSampleData}
          lastUpdated={lastUpdated}
        />
        <Masthead
          stats={stats}
          isSampleData={isSampleData}
          lastUpdated={lastUpdated}
        />
        <OverviewSummary text={overview} count={stats.total} facts={overviewFacts} />
        <Toolbar
          categories={categories}
          insurers={insurers}
          types={typeOptions}
          filter={filter}
          onFilter={setFilter}
          insurer={insurer}
          onInsurer={setInsurer}
          type={effectiveType}
          onType={setType}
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
      </main>
      <Footer lastUpdated={lastUpdated} isSampleData={isSampleData} />
    </>
  )
}
