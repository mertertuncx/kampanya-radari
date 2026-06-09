import { useMemo, useState } from 'react'
import { campaigns, isSampleData, overview, overviewFacts } from './data/campaigns.js'
import {
  endingSoonCount,
  filterByCategory,
  filterByInsurer,
  insurersOf,
  isCurrent,
  searchCampaigns,
  sortCampaigns,
} from './lib/campaigns.js'
import { printToPdf, pdfFilename } from './lib/print.js'
import Header from './components/Header.jsx'
import Hero from './components/Hero.jsx'
import OverviewSummary from './components/OverviewSummary.jsx'
import PrintHeader from './components/PrintHeader.jsx'
import Toolbar from './components/Toolbar.jsx'
import CampaignGrid from './components/CampaignGrid.jsx'
import Footer from './components/Footer.jsx'

const DEFAULTS = { filter: 'all', query: '', sort: 'urgency', insurer: 'all' }

export default function App() {
  const [filter, setFilter] = useState(DEFAULTS.filter)
  const [query, setQuery] = useState(DEFAULTS.query)
  const [sort, setSort] = useState(DEFAULTS.sort)
  const [insurer, setInsurer] = useState(DEFAULTS.insurer)

  // Arama → şirket → kategori → sıralama zinciri (her biri immutable).
  const searchList = useMemo(() => searchCampaigns(campaigns, query), [query])
  const insurerScoped = useMemo(
    () => filterByInsurer(searchList, insurer),
    [searchList, insurer],
  )
  const visible = useMemo(
    () => sortCampaigns(filterByCategory(insurerScoped, filter), sort),
    [insurerScoped, filter, sort],
  )

  const categories = useMemo(
    () => [
      { id: 'all', label: 'Tümü', count: insurerScoped.length },
      { id: 'bes', label: 'BES', count: filterByCategory(insurerScoped, 'bes').length },
      { id: 'hayat', label: 'Hayat', count: filterByCategory(insurerScoped, 'hayat').length },
    ],
    [insurerScoped],
  )
  const insurers = useMemo(() => insurersOf(searchList), [searchList])

  // Hero istatistikleri — tüm veri üzerinden (filtreden bağımsız).
  const stats = useMemo(
    () => ({
      active: campaigns.filter((c) => isCurrent(c)).length,
      total: campaigns.length,
      endingSoon: endingSoonCount(campaigns),
      bes: filterByCategory(campaigns, 'bes').length,
      hayat: filterByCategory(campaigns, 'hayat').length,
    }),
    [],
  )

  const lastUpdated = campaigns.reduce(
    (latest, c) => (c.fetchedAt > latest ? c.fetchedAt : latest),
    campaigns[0]?.fetchedAt ?? '',
  )

  const hasFilters =
    filter !== DEFAULTS.filter ||
    query !== DEFAULTS.query ||
    insurer !== DEFAULTS.insurer
  const reset = () => {
    setFilter(DEFAULTS.filter)
    setQuery(DEFAULTS.query)
    setSort(DEFAULTS.sort)
    setInsurer(DEFAULTS.insurer)
  }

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
    const q = query.trim()
    if (q) parts.push(`“${q}” araması`)
    return parts.join(' · ')
  }, [filter, insurer, query])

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
        <Hero
          active={stats.active}
          total={stats.total}
          endingSoon={stats.endingSoon}
          bes={stats.bes}
          hayat={stats.hayat}
          isSampleData={isSampleData}
        />
        <OverviewSummary
          text={overview}
          count={stats.total}
          bes={stats.bes}
          hayat={stats.hayat}
          facts={overviewFacts}
        />
        <Toolbar
          categories={categories}
          insurers={insurers}
          filter={filter}
          onFilter={setFilter}
          insurer={insurer}
          onInsurer={setInsurer}
          sort={sort}
          onSort={setSort}
          query={query}
          onQuery={setQuery}
          resultCount={visible.length}
          totalCount={searchList.length}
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
