import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { scheduleWhenIdle } from '../../hooks/useIdleFlag.js'
import { useInView } from '../../hooks/useInView.js'
import { isRestoredNavigation } from '../app/page-scroll.js'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { computeCoverage } from '../../lib/official.js'
import { formatDate } from '../../lib/campaigns.js'
import ErrorBoundary from '../ErrorBoundary.jsx'
import SectionFallback from '../SectionFallback.jsx'
import CoverageGauge from './CoverageGauge.jsx'
import SectorReadouts from './SectorReadouts.jsx'
import OksSplit from './OksSplit.jsx'
import CompanyBreakdown from './CompanyBreakdown.jsx'
import FundPerformance from './FundPerformance.jsx'
import './resmi.css'

// Tüm resmî veri tablosu — ağır (399 fon + tüm alanlar) → lazy; yalnız açılınca yüklenir.
const DataTable = lazy(() => import('./DataTable.jsx'))

/** Yenileme / geri-ileri: gövde İLK çizimden gerçek boyuyla (CampaignGrid ile aynı
 *  gerekçe) — geri yüklenen dip konumu kısa belgeye kırpılmaz. */
const RESTORED_NAVIGATION = isRestoredNavigation()

/** Boşta zorla çizim, gövde görünüme bu kadar görünüm-boyu uzaktaysa yapılır (Chromium'un
 *  content-visibility yakınlık payı 1.5 görünüm-boyu: daha yakında tarayıcı kendisi çizer). */
const PRERENDER_MIN_DISTANCE_VIEWPORTS = 2

function farFromViewport(el) {
  const r = el.getBoundingClientRect()
  const margin = window.innerHeight * PRERENDER_MIN_DISTANCE_VIEWPORTS
  return r.top > window.innerHeight + margin || r.bottom < -margin
}

/**
 * İlk boşta gövdeyi gerçek boyuyla çizdirir (`data-prerendered`) — YALNIZ görünümden uzaktaysa
 * (büyüme kullanıcının ALTINDA kalır). Yakındaysa (kullanıcı dipte / dibe iniyor) tarayıcı onu
 * zaten çizer, gerçek boy `auto` ile hatırlanır ve stil DEĞİŞMEZ: değişseydi, aynı karede üstteki
 * ızgara da boşta açıldığında (dipte End'den hemen sonra: gövde görünümde ama henüz çizilmemiş)
 * çapanın content-visibility'si değiştiği için Chrome scroll anchoring'i bastırıyordu → görünüm
 * ~1.4k px sıçradı (scroll-anchoring.spec "dipteyken ızgara boşta açılır").
 */
function useIdlePrerender(ref) {
  const [prerendered, setPrerendered] = useState(RESTORED_NAVIGATION)
  useEffect(() => {
    if (prerendered) return undefined
    return scheduleWhenIdle(() => {
      if (!ref.current || farFromViewport(ref.current)) setPrerendered(true)
    })
  }, [prerendered, ref])
  return prerendered
}

/** "Tüm resmî veri" tablosu — aç/kapa düğmesi; tablo chunk'ı yalnız açılınca yüklenir. */
function ResmiTable() {
  const [open, setOpen] = useState(false)
  return (
    <div className="resmi__table">
      <button
        type="button"
        className="resmi__table-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? '▲ Tabloyu gizle' : '▼ Tüm resmî veriyi tablo olarak gör (şirket · fon · sektör)'}
      </button>
      {open && (
        <ErrorBoundary
          fallback={
            <SectionFallback title="Tablo yüklenemedi" reload compact>
              Bağlantınızı kontrol edip sayfayı yenileyin; özet veriler yukarıda.
            </SectionFallback>
          }
        >
          <Suspense fallback={<p className="resmi__table-loading mono">Tablo yükleniyor…</p>}>
            <DataTable />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}

/**
 * "Resmî Sektör Verisi" — EGM BES sektör nabzı + resmî şirket evreni kapsamı +
 * TEFAS emeklilik fonu getirileri. Tamamı resmî kamu verisinden; uydurma yok.
 * Veri yoksa kendini gizler (SosyalNabiz/IntelDeck guard idiomu). Görünür alana
 * girince kademeli belirir (RM'de anında — CSS data-reveal sözleşmesi).
 * @param {{
 *   sector: object|null,
 *   companies: Array<{name:string,slug?:string|null}>,
 *   funds: Array,
 *   fundsAsOf?: string|null,
 *   companySource?: {name?:string|null,url?:string|null},
 *   selectableSlugs?: Set<string>,
 *   onSelectInsurer: (slug:string)=>void,
 * }} props
 */
export default function ResmiVeri({
  sector = null,
  companies = [],
  companyStats = [],
  funds = [],
  fundsAsOf = null,
  byInsurer = {},
  fundsTotals = null,
  companySource,
  selectableSlugs,
  onSelectInsurer,
}) {
  const [ref, inView] = useInView()
  const bodyRef = useRef(null)
  const prerendered = useIdlePrerender(bodyRef)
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
              <time dateTime={sector.asOf}>{formatDate(sector.asOf)}</time> itibarıyla
            </span>
          )}
        </div>
        <p className="resmi__lede">
          BES sektörünün resmî nabzı: Emeklilik Gözetim Merkezi’nin yayımladığı toplam
          büyüklük, izlediğimiz şirketlerin resmî evrendeki kapsamı ve TEFAS’tan
          emeklilik fonu getirileri.
        </p>

        {/* Ertelenen çizim (content-visibility, base.css) YALNIZ gövdeye: başlık
            (bölge adı) ve giriş paragrafı erişilebilirlik ağacında kalır. Erteleme
            yalnız ilk yük içindir: ilk boşta (görünümden uzaktaysa) `data-prerendered` ile
            gerçek boyuyla çizilir — dipte (End) açılıp altbilgiyi kullanıcının altına itmesin. */}
        <div ref={bodyRef} className="resmi__body" data-prerendered={prerendered || undefined}>
          {hasOfficial && (
            <div className="resmi__top">
              {companies.length > 0 && <CoverageGauge coverage={coverage} />}
              <SectorReadouts sector={sector} />
            </div>
          )}

          <OksSplit sector={sector} />

          {hasCompanyData && (
            <CompanyBreakdown
              companyStats={companyStats}
              byInsurer={byInsurer}
              totalFundSize={fundsTotals?.fundSize ?? null}
              selectableSlugs={selectableSlugs}
              onSelectInsurer={onSelectInsurer}
            />
          )}

          {hasFunds && <FundPerformance funds={funds} asOf={fundsAsOf} />}

          {hasCompanyData && <ResmiTable />}

          <p className="resmi__foot mono">
            Kaynak: Emeklilik Gözetim Merkezi (EGM)
            {companySource?.name ? ` · ${companySource.name}` : ''}
            {hasFunds ? ' · TEFAS — Takasbank' : ''}. Resmî kamu verisi; bilgilendirme
            amaçlıdır, yatırım tavsiyesi değildir.
          </p>
        </div>
      </div>
    </section>
  )
}
