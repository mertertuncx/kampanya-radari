import { CATEGORY_LABELS, TYPE_LABELS, daysLeft, formatDate } from '../../lib/campaigns.js'
import { safeHttpUrl } from '../../lib/safe-url.js'
import { withAblative, withDative } from '../../lib/tr-suffix.js'
import { BarRow, Host } from './ReportParts.jsx'
import { CAT_ORDER, ENDING_SOON_DAYS } from './report-live.js'

const DASH = '—'
const CAT_ACCENT = {
  bes: 'var(--print-bes)',
  hayat: 'var(--print-hayat)',
  marka: 'var(--print-marka)',
}

function dateRange(c, upcomingIds) {
  const s = c.startDate ? formatDate(c.startDate) : null
  const e = c.endDate ? formatDate(c.endDate) : null
  const range =
    s && e ? `${s} – ${e}` : e ? `${withDative(e)} kadar` : s ? `${withAblative(s)} beri` : 'Güncel'
  return upcomingIds.has(c.id) ? `Yakında · ${range}` : range
}

/**
 * §1 Kampanyalar — canlı küme (süresi dolanlar hariç; yakında başlayacaklar
 * işaretli). Kategori/tür dağılımı + bitişe yakınlar + kategori tabloları.
 * @param {{ live: Array, model: ReturnType<import('./report-live.js').campaignModel>,
 *   companies: number, now: Date }} props
 */
export default function CampaignSection({ live, model, companies, now }) {
  const { active, upcoming, catCounts, typeRows, endingSoon } = model
  const typeMax = typeRows.reduce((m, r) => Math.max(m, r.count), 1)
  const catMax = catCounts.reduce((m, r) => Math.max(m, r.count), 1)
  const upcomingIds = new Set(upcoming.map((c) => c.id))

  return (
    <section className="rep-sec">
      <h2 className="rep-sec__title">1 · Kampanyalar</h2>
      <p className="rep-sec__note">
        {active.length} aktif kampanya
        {upcoming.length ? ` · ${upcoming.length} yakında başlıyor` : ''} · {companies} firma
      </p>

      <div className="rep-cols">
        <div className="rep-panel">
          <h3 className="rep-h3">Kategori dağılımı</h3>
          {catCounts.map((r) => (
            <BarRow key={r.id} label={r.label} count={r.count} max={catMax} accent={CAT_ACCENT[r.id]} />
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
            .map((c) => `${c.insurer} — ${c.name || c.title} (${daysLeft(c, now)}g)`)
            .join(' · ')}
        </p>
      ) : null}

      {CAT_ORDER.map((cat) => {
        const rows = live.filter((c) => c.category === cat)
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
                  <th className="tnum">Tarih</th>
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
                    <td className="tnum">{dateRange(c, upcomingIds)}</td>
                    <td className="rep-src">
                      <Host>{safeHttpUrl(c.sourceUrl) ?? c.sourceName ?? DASH}</Host>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      })}
    </section>
  )
}
