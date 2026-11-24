import { formatDate } from '../../lib/campaigns.js'
import { WINDOW_DAYS, formatFollowers } from '../../lib/social.js'
import { BarRow } from './ReportParts.jsx'
import { offerCell } from './report-model.js'

const DASH = '—'

/**
 * Bayat sosyal görüntü uyarısı — ekrandaki Sosyal Nabız notuyla aynı iddia. Rapor
 * çoğu zaman sayfasız iletilir: §1'deki "süresi dolan listelenmez" kuralı
 * gönderilere UYGULANMAZ, okur bunu burada görür.
 * @param {{ stale: {ageDays:number, asOf:string}|null }} props
 */
function StaleSocialNote({ stale }) {
  if (!stale) return null
  return (
    <p className="rep-sec__note rep-sec__note--warn">
      <strong>Rapor tarihinden {stale.ageDays} gün önce derlenen görüntü:</strong> gönderiler
      ve sayılar {formatDate(stale.asOf)} itibarıyladır; gönderilerde duyurulan
      kampanyaların süresi dolmuş olabilir.
    </p>
  )
}

/**
 * §2 Sosyal Nabız — Sosyal Nabız bölümüyle AYNI pencere (derleme anına sabitli
 * son WINDOW_DAYS gün); anlık görüntü tarihi açıkça yazılır, bayatsa uyarılır.
 * @param {{ model: ReturnType<import('./report-model.js').socialModel> }} props
 */
export default function SocialSection({ model }) {
  const { posts, campaignPostCount, themeRows, toneRows, topPosts, byFollowers } = model
  const themeMax = themeRows[0]?.count ?? 1
  const toneMax = toneRows.reduce((m, r) => Math.max(m, r.count), 1)

  return (
    <section className="rep-sec">
      <h2 className="rep-sec__title">2 · Sosyal Nabız (Instagram)</h2>
      <p className="rep-sec__note">
        {model.accountCount} hesap · {posts.length} gönderi (son {WINDOW_DAYS} gün
        {model.generatedAt ? `, ${formatDate(model.generatedAt)} itibarıyla` : ''}) ·{' '}
        {campaignPostCount} kampanya gönderisi
      </p>
      <StaleSocialNote stale={model.stale} />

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
                <th className="tnum">Tarih</th>
              </tr>
            </thead>
            <tbody>
              {topPosts.map((p) => (
                <tr key={p.permalink || p.shortcode}>
                  <td>{p.short || p.insurer}</td>
                  <td>{p.analysis?.campaignSummary || p.analysis?.topic || DASH}</td>
                  <td>{offerCell(p.analysis) || DASH}</td>
                  <td className="tnum">{p.timestamp ? formatDate(p.timestamp) : DASH}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {byFollowers.length > 0 ? (
        <div className="rep-tablewrap">
          <h3 className="rep-h3">Firma başına sosyal varlık</h3>
          <table className="rep-table rep-table--compact">
            <thead>
              <tr>
                <th>Hesap</th>
                <th className="tnum">Takipçi</th>
                <th className="tnum">Gönderi ({WINDOW_DAYS} gün)</th>
              </tr>
            </thead>
            <tbody>
              {byFollowers.map((a) => (
                <tr key={a.slug}>
                  <td lang="en">@{a.instagram}</td>
                  <td className="tnum">{formatFollowers(a.followers)}</td>
                  {/* Başlıktaki pencereli toplamla AYNI küme (accountRows). */}
                  <td className="tnum">{a.windowPostCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}
