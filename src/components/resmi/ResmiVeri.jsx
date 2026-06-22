import { lazy, Suspense, useState } from 'react'
import { useInView } from '../../hooks/useInView.js'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { computeCoverage } from '../../lib/official.js'
import CoverageGauge from './CoverageGauge.jsx'
import SectorReadouts from './SectorReadouts.jsx'
import OksSplit from './OksSplit.jsx'
import CompanyUniverse from './CompanyUniverse.jsx'
import CompanyBreakdown from './CompanyBreakdown.jsx'
import FundPerformance from './FundPerformance.jsx'
import './resmi.css'

// Tüm resmî veri tablosu — ağır (399 fon + tüm alanlar) → lazy; yalnız açılınca yüklenir.
const DataTable = lazy(() => import('./DataTable.jsx'))

/**
 * "Resmî Sektör Verisi" — EGM BES sektör nabzı + resmî şirket evreni kapsamı +
 * TEFAS emeklilik fonu getirileri. Tamamı resmî kamu verisinden; uydurma yok.
 * Veri yoksa kendini gizler (SosyalNabiz/IntelDeck guard idiomu). Görünür alana
 * girince kademeli belirir (RM'de anında — CSS data-reveal sözleşmesi).
 * @param {{
 *   sector: object|null,
 *   companies: Array<{name:string,slug?:string|null}>,
 *   funds: Array,
 *   companySource?: {name?:string|null,url?:string|null},
 *   onSelectInsurer: (name:string)=>void,
 * }} props
 */
export default function ResmiVeri({
  sector = null,
  companies = [],
  companyStats = [],
  funds = [],
  byInsurer = {},
  fundsTotals = null,
  companySource,
  onSelectInsurer,
}) {
  const [ref, inView] = useInView()
  const [tableOpen, setTableOpen] = useState(false)
  const hasOfficial = Boolean(sector) || companies.length > 0
  const hasFunds = funds.length > 0
  const hasCompanyData = companyStats.length > 0 || Object.keys(byInsurer).length > 0
  // EGM sektör/şirket VE TEFAS fonu yoksa bölüm hiç çizilmez.
  if (!hasOfficial && !hasFunds) return null

  const coverage = computeCoverage(TRACKED_INSURERS, companies)

  return (
    <section
      className="resmi"
      id="resmi"
      aria-labelledby="resmi-kicker"
      ref={ref}
      data-reveal={inView}
    >
      <div className="container resmi__inner">
        <div className="resmi__kickrow">
          <h2 id="resmi-kicker" className="resmi__kicker label">
            Resmî Sektör Verisi · EGM &amp; TEFAS
          </h2>
          {sector?.asOf && (
            <span className="resmi__meta mono">
              <span className="resmi__meta-dot" aria-hidden="true">
                ●
              </span>{' '}
              {sector.asOf} itibarıyla
            </span>
          )}
        </div>
        <p className="resmi__lede">
          BES sektörünün resmî nabzı: Emeklilik Gözetim Merkezi’nin yayımladığı toplam
          büyüklük, izlediğimiz şirketlerin resmî evrendeki kapsamı ve TEFAS’tan
          emeklilik fonu getirileri.
        </p>

        {hasOfficial && (
          <div className="resmi__top">
            {companies.length > 0 && <CoverageGauge coverage={coverage} />}
            <SectorReadouts sector={sector} />
          </div>
        )}

        <OksSplit sector={sector} />

        {companies.length > 0 && (
          <CompanyUniverse companies={companies} onSelectInsurer={onSelectInsurer} />
        )}

        {hasCompanyData && (
          <CompanyBreakdown
            companyStats={companyStats}
            byInsurer={byInsurer}
            totalFundSize={fundsTotals?.fundSize ?? null}
            onSelectInsurer={onSelectInsurer}
          />
        )}

        {hasFunds && <FundPerformance funds={funds} />}

        {hasCompanyData && (
          <div className="resmi__table">
            <button
              type="button"
              className="resmi__table-toggle"
              aria-expanded={tableOpen}
              onClick={() => setTableOpen((v) => !v)}
            >
              {tableOpen
                ? '▲ Tabloyu gizle'
                : '▼ Tüm resmî veriyi tablo olarak gör (şirket · fon · sektör)'}
            </button>
            {tableOpen && (
              <Suspense
                fallback={<p className="resmi__table-loading mono">Tablo yükleniyor…</p>}
              >
                <DataTable />
              </Suspense>
            )}
          </div>
        )}

        <p className="resmi__foot mono">
          Kaynak: Emeklilik Gözetim Merkezi (EGM)
          {companySource?.name ? ` · ${companySource.name}` : ''}
          {hasFunds ? ' · TEFAS — Takasbank' : ''}. Resmî kamu verisi; bilgilendirme
          amaçlıdır, yatırım tavsiyesi değildir.
        </p>
      </div>
    </section>
  )
}
