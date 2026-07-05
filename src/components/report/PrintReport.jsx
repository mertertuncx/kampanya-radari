/**
 * PrintReport — FİLTREDEN BAĞIMSIZ birleşik sektör raporu (yalnız baskı).
 *
 * Ekranda gizli (`display:none`), `@media print`'te görünür (print-report.css).
 * App'in filtre state'ine (`visible`) HİÇ dokunmaz; tam veri setlerini + mevcut
 * pure yardımcıları doğrudan kullanır → yapısı gereği filtreden bağımsız.
 * Kapsam: AKTİF kampanyalar + Sosyal Nabız (45g) + Resmî/Finansal ÖZET.
 * Yapı (raporlama best-practice): kapak → yönetici özeti → §1 Kampanyalar →
 * §2 Sosyal Nabız → §3 Resmî & Finansal → metodoloji/kaynaklar/sorumluluk reddi.
 */
import {
  campaigns,
  overview,
  overviewFacts,
  generatedAt,
  isSampleData,
} from '../../data/campaigns.js'
import { socialAccounts, socialMeta, hasSocialData } from '../../data/social.js'
import {
  officialSector,
  companyStats,
  companySource,
  hasOfficialData,
} from '../../data/official.js'
import { fundsByInsurer, fundsTotals, fundsSource } from '../../data/funds.js'
import { allFunds } from '../../data/funds-table.js'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import {
  CATEGORY_LABELS,
  TYPE_LABELS,
  isCurrent,
  daysLeft,
  insurersOf,
  typesOf,
  formatTRY,
  formatDate,
} from '../../lib/campaigns.js'
import {
  flattenPosts,
  insurerMapFrom,
  filterByWindow,
  WINDOW_DAYS,
  themeFrequency,
  toneDistribution,
  allCampaignPosts,
  rankPosts,
  formatFollowers,
} from '../../lib/social.js'
import {
  mergeCompanyRows,
  bestFundReturn,
  medianReturn,
  sortFundsByReturn,
  formatCountTR,
  formatTRYCompact,
  formatPercentTR,
  formatPercentSigned,
} from '../../lib/official.js'
import './print-report.css'

const DASH = '—'
const CAT_ORDER = ['bes', 'hayat', 'marka']
const TOP_POSTS = 12
const TOP_FUNDS = 10
const ENDING_SOON_DAYS = 14

/* ---------- Model (statik veri → bir kez hesaplanır) ---------- */
const NOW = new Date()
const ACTIVE = campaigns.filter((c) => isCurrent(c, NOW))

const catCounts = CAT_ORDER.map((id) => ({
  id,
  label: CATEGORY_LABELS[id] || id,
  count: ACTIVE.filter((c) => c.category === id).length,
})).filter((r) => r.count > 0)

const typeRows = typesOf(ACTIVE)

const endingSoon = ACTIVE.filter((c) => {
  if (!c.endDate) return false
  const d = daysLeft(c, NOW)
  return d >= 0 && d <= ENDING_SOON_DAYS
}).sort((a, b) => daysLeft(a, NOW) - daysLeft(b, NOW))

const allPosts = flattenPosts(socialAccounts, insurerMapFrom(TRACKED_INSURERS))
const recentPosts = filterByWindow(allPosts, WINDOW_DAYS, NOW.getTime())
const themeRows = themeFrequency(recentPosts, 8)
const toneRows = toneDistribution(recentPosts)
const topPosts = rankPosts(allCampaignPosts(recentPosts)).slice(0, TOP_POSTS)
const socialByFollowers = [...socialAccounts]
  .filter((a) => a.posts?.length)
  .sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0))

const companyRows = mergeCompanyRows(
  companyStats,
  fundsByInsurer,
  TRACKED_INSURERS,
  fundsTotals?.fundSize ?? null,
).filter((r) => r.participants != null || r.fundSize != null)
const topFunds = sortFundsByReturn(allFunds, 'r1y').slice(0, TOP_FUNDS)
const fundStat = (period) => ({
  best: bestFundReturn(allFunds, period),
  median: medianReturn(allFunds, period),
})

/* ---------- Küçük render yardımcıları ---------- */
function BarRow({ label, count, max, accent }) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0
  return (
    <div className="rep-bar">
      <span className="rep-bar__label">{label}</span>
      <span className="rep-bar__track">
        <span
          className="rep-bar__fill"
          style={{ width: `${pct}%`, background: accent || undefined }}
        />
      </span>
      <span className="rep-bar__count tnum">{count}</span>
    </div>
  )
}

function Kpi({ label, value, sub }) {
  return (
    <div className="rep-kpi">
      <span className="rep-kpi__label">{label}</span>
      <span className="rep-kpi__value tnum">{value}</span>
      {sub ? <span className="rep-kpi__sub">{sub}</span> : null}
    </div>
  )
}

function dateRange(c) {
  const s = c.startDate ? formatDate(c.startDate) : null
  const e = c.endDate ? formatDate(c.endDate) : null
  if (s && e) return `${s} – ${e}`
  if (e) return `${e}'e kadar`
  if (s) return `${s}'dan beri`
  return 'Güncel'
}

/* ---------- Bileşen ---------- */
export default function PrintReport() {
  const topReward = overviewFacts?.topReward
  const topInsurer = overviewFacts?.topInsurer
  const themeMax = themeRows[0]?.count ?? 1
  const toneMax = toneRows[0]?.count ?? 1
  const typeMax = typeRows[0]?.count ?? 1

  return (
    <div className="print-report" role="document">
      {/* ===== Kapak bandı ===== */}
      <header className="rep-cover">
        <div className="rep-cover__brand">
          Kampanya<span>Radarı</span>
        </div>
        <h1 className="rep-cover__title">BES &amp; Hayat Sigortası Sektör Raporu</h1>
        <p className="rep-cover__meta tnum">
          Rapor tarihi: {formatDate(NOW.toISOString())}
          {generatedAt ? ` · Kampanya verisi: ${formatDate(generatedAt)}` : ''}
          {socialMeta?.generatedAt ? ` · Sosyal: ${formatDate(socialMeta.generatedAt)}` : ''}
          {officialSector?.asOf ? ` · Resmî: ${formatDate(officialSector.asOf)}` : ''}
        </p>
        <p className="rep-cover__sources">
          Kaynaklar: sigorta/banka kampanya sayfaları · Instagram · EGM · TEFAS
        </p>
        {isSampleData ? (
          <p className="rep-cover__sample">
            ⚠ Bu rapor örnek (demo) veri içerir — bağlayıcı değildir.
          </p>
        ) : null}
      </header>

      {/* ===== Yönetici Özeti ===== */}
      <section className="rep-sec rep-sec--exec">
        <h2 className="rep-sec__title">Yönetici Özeti</h2>
        {overview ? <p className="rep-lede">{overview}</p> : null}
        <div className="rep-kpis">
          <Kpi label="Aktif kampanya" value={ACTIVE.length} />
          <Kpi
            label="Firma"
            value={overviewFacts?.companies ?? insurersOf(ACTIVE).length}
          />
          <Kpi
            label="En yüksek ödül"
            value={topReward ? formatTRY(topReward.amount) : DASH}
            sub={topReward?.insurer}
          />
          <Kpi
            label="En aktif firma"
            value={topInsurer?.insurer ?? DASH}
            sub={topInsurer ? `${topInsurer.count} kampanya` : null}
          />
          <Kpi
            label={`Sosyal gönderi (${WINDOW_DAYS}g)`}
            value={recentPosts.length}
            sub={`${allCampaignPosts(recentPosts).length} kampanya gönderisi`}
          />
          <Kpi label="En sık tema" value={themeRows[0]?.theme ?? DASH} />
          <Kpi
            label="Sektör katılımcı"
            value={formatCountTR(officialSector?.participants)}
            sub="BES + OKS"
          />
          <Kpi
            label="Sektör varlık"
            value={formatTRYCompact(officialSector?.totalAssets)}
          />
        </div>
      </section>

      {/* ===== §1 Kampanyalar ===== */}
      <section className="rep-sec">
        <h2 className="rep-sec__title">1 · Kampanyalar</h2>
        <p className="rep-sec__note">
          {ACTIVE.length} aktif kampanya · {insurersOf(ACTIVE).length} firma
        </p>

        <div className="rep-cols">
          <div className="rep-panel">
            <h3 className="rep-h3">Kategori dağılımı</h3>
            {catCounts.map((r) => (
              <BarRow
                key={r.id}
                label={r.label}
                count={r.count}
                max={catCounts[0]?.count ?? 1}
                accent={
                  r.id === 'bes' ? '#0a6b63' : r.id === 'hayat' ? '#b23a48' : '#6b4ea0'
                }
              />
            ))}
          </div>
          <div className="rep-panel">
            <h3 className="rep-h3">Tür dağılımı</h3>
            {typeRows.map((r) => (
              <BarRow key={r.id} label={r.label} count={r.count} max={typeMax} />
            ))}
          </div>
        </div>

        {endingSoon.length > 0 ? (
          <p className="rep-highlight">
            <strong>Bitişe yakın ({ENDING_SOON_DAYS} gün):</strong>{' '}
            {endingSoon
              .slice(0, 6)
              .map((c) => `${c.insurer} — ${c.name || c.title} (${daysLeft(c, NOW)}g)`)
              .join(' · ')}
          </p>
        ) : null}

        {CAT_ORDER.map((cat) => {
          const rows = ACTIVE.filter((c) => c.category === cat)
          if (rows.length === 0) return null
          return (
            <div key={cat} className="rep-tablewrap" data-category={cat}>
              <h3 className="rep-h3 rep-h3--cat" data-category={cat}>
                {CATEGORY_LABELS[cat] || cat} ({rows.length})
              </h3>
              <table className="rep-table">
                <thead>
                  <tr>
                    <th>Firma</th>
                    <th>Kampanya</th>
                    <th>Tür</th>
                    <th>Ödül</th>
                    <th>Tarih</th>
                    <th>Kaynak</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td>{c.insurer}</td>
                      <td>{c.name || c.title}</td>
                      <td>{(c.type && TYPE_LABELS[c.type]) || DASH}</td>
                      <td>{c.reward || DASH}</td>
                      <td className="tnum">{dateRange(c)}</td>
                      <td className="rep-src">{c.sourceName || DASH}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        })}
      </section>

      {/* ===== §2 Sosyal Nabız ===== */}
      {hasSocialData ? (
        <section className="rep-sec">
          <h2 className="rep-sec__title">2 · Sosyal Nabız (Instagram)</h2>
          <p className="rep-sec__note">
            {socialMeta?.accountCount ?? socialAccounts.length} hesap ·{' '}
            {recentPosts.length} gönderi (son {WINDOW_DAYS} gün) ·{' '}
            {allCampaignPosts(recentPosts).length} kampanya gönderisi
          </p>

          <div className="rep-cols">
            <div className="rep-panel">
              <h3 className="rep-h3">Tema dağılımı</h3>
              {themeRows.map((t) => (
                <BarRow key={t.theme} label={t.theme} count={t.count} max={themeMax} />
              ))}
            </div>
            <div className="rep-panel">
              <h3 className="rep-h3">Ton dağılımı</h3>
              {toneRows.map((t) => (
                <BarRow key={t.tone} label={t.label} count={t.count} max={toneMax} />
              ))}
            </div>
          </div>

          {topPosts.length > 0 ? (
            <div className="rep-tablewrap">
              <h3 className="rep-h3">Öne çıkan kampanya gönderileri</h3>
              <table className="rep-table">
                <thead>
                  <tr>
                    <th>Firma</th>
                    <th>Konu</th>
                    <th>Teklif</th>
                    <th>Tarih</th>
                  </tr>
                </thead>
                <tbody>
                  {topPosts.map((p) => (
                    <tr key={p.permalink || p.shortcode}>
                      <td>{p.short || p.insurer}</td>
                      <td>{p.analysis?.campaignSummary || p.analysis?.topic || DASH}</td>
                      <td>{p.analysis?.offerDetail || DASH}</td>
                      <td className="tnum">
                        {p.timestamp ? formatDate(p.timestamp) : DASH}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {socialByFollowers.length > 0 ? (
            <div className="rep-tablewrap">
              <h3 className="rep-h3">Firma başına sosyal varlık</h3>
              <table className="rep-table rep-table--compact">
                <thead>
                  <tr>
                    <th>Hesap</th>
                    <th>Takipçi</th>
                    <th>Gönderi</th>
                  </tr>
                </thead>
                <tbody>
                  {socialByFollowers.map((a) => (
                    <tr key={a.slug}>
                      <td>@{a.instagram}</td>
                      <td className="tnum">{formatFollowers(a.followers)}</td>
                      <td className="tnum">{a.posts?.length ?? 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ===== §3 Resmî & Finansal ===== */}
      {hasOfficialData || companyRows.length > 0 ? (
        <section className="rep-sec">
          <h2 className="rep-sec__title">3 · Resmî &amp; Finansal Veriler (EGM + TEFAS)</h2>

          {officialSector ? (
            <div className="rep-kpis rep-kpis--fin">
              <Kpi
                label="Toplam katılımcı"
                value={formatCountTR(officialSector.participants)}
                sub="BES + OKS"
              />
              <Kpi
                label="Toplam varlık"
                value={formatTRYCompact(officialSector.totalAssets)}
              />
              <Kpi
                label="Gönüllü BES"
                value={formatCountTR(officialSector.voluntaryParticipants)}
                sub={formatTRYCompact(officialSector.voluntaryAssets)}
              />
              <Kpi
                label="OKS"
                value={formatCountTR(officialSector.oksParticipants)}
                sub={formatTRYCompact(officialSector.oksAssets)}
              />
            </div>
          ) : null}

          {companyRows.length > 0 ? (
            <div className="rep-tablewrap">
              <h3 className="rep-h3">Şirket kırılımı (büyüklüğe göre)</h3>
              <table className="rep-table">
                <thead>
                  <tr>
                    <th>Firma</th>
                    <th>Katılımcı</th>
                    <th>Fon büyüklüğü</th>
                    <th>Sektör payı</th>
                    <th>En iyi 1Y</th>
                  </tr>
                </thead>
                <tbody>
                  {companyRows.map((r) => (
                    <tr key={r.slug}>
                      <td>{r.short || r.name}</td>
                      <td className="tnum">{formatCountTR(r.participants)}</td>
                      <td className="tnum">{formatTRYCompact(r.fundSize)}</td>
                      <td className="tnum">{formatPercentTR(r.share)}</td>
                      <td className="tnum">{formatPercentSigned(r.bestR1y)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {topFunds.length > 0 ? (
            <div className="rep-tablewrap">
              <h3 className="rep-h3">Fon performansı — en iyi {TOP_FUNDS} (1Y getiri)</h3>
              <p className="rep-sec__note tnum">
                Sektör 1Y: en iyi {formatPercentSigned(fundStat('r1y').best)} · medyan{' '}
                {formatPercentSigned(fundStat('r1y').median)} | 3Y medyan{' '}
                {formatPercentSigned(fundStat('r3y').median)} | 5Y medyan{' '}
                {formatPercentSigned(fundStat('r5y').median)}
              </p>
              <table className="rep-table rep-table--compact">
                <thead>
                  <tr>
                    <th>Kod</th>
                    <th>Fon</th>
                    <th>Büyüklük</th>
                    <th>1Y</th>
                  </tr>
                </thead>
                <tbody>
                  {topFunds.map((f) => (
                    <tr key={f.code}>
                      <td>{f.code}</td>
                      <td>{f.name}</td>
                      <td className="tnum">{formatTRYCompact(f.fundSize)}</td>
                      <td className="tnum">{formatPercentSigned(f.r1y)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* ===== Metodoloji & Kaynaklar ===== */}
      <footer className="rep-foot">
        <h3 className="rep-h3">Metodoloji &amp; Kaynaklar</h3>
        <ul className="rep-foot__sources">
          <li>
            <strong>Kampanyalar:</strong> ilgili sigorta/emeklilik şirketlerinin ve
            banka-partner kanallarının kendi kampanya sayfaları
            {generatedAt ? ` (derlenme: ${formatDate(generatedAt)})` : ''}.
          </li>
          <li>
            <strong>Sosyal Nabız:</strong> firmaların Instagram hesapları, son{' '}
            {WINDOW_DAYS} gün
            {socialMeta?.generatedAt ? ` (derlenme: ${formatDate(socialMeta.generatedAt)})` : ''}.
          </li>
          <li>
            <strong>Resmî:</strong> {companySource?.name || officialSector?.sourceName || 'EGM'}
            {officialSector?.asOf ? ` (${formatDate(officialSector.asOf)})` : ''}.
          </li>
          <li>
            <strong>Fonlar:</strong> {fundsSource?.name || 'TEFAS — Takasbank'}
            {fundsTotals?.asOf ? ` (${formatDate(fundsTotals.asOf)})` : ''}.
          </li>
        </ul>
        <p className="rep-foot__disclaimer">
          Bu rapordaki bilgiler ilgili kaynaklardan derlenmiştir, bağlayıcı değildir ve
          yatırım tavsiyesi niteliği taşımaz. Güncel ve bağlayıcı koşullar için ilgili
          şirketin resmî kaynağına başvurun.
        </p>
      </footer>
    </div>
  )
}
