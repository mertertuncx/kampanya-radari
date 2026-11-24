import { useMemo } from 'react'
import { TRACKED_INSURERS, hasCampaignPage, isLifePension } from '../data/insurers.js'
import { companyStats } from '../data/official.js'
import { fundsByInsurer } from '../data/funds.js'
import { socialAccounts, socialMeta } from '../data/social.js'
import { formatDate } from '../lib/campaigns.js'
import { formatCountTR, formatShareTR, formatTRYCompact, mergeCompanyRows } from '../lib/official.js'
import { countPostsBySlug, insurerMapFrom, socialAnchorMs, windowPosts, WINDOW_DAYS } from '../lib/social.js'
import { buildInsurerRows } from '../lib/insurer-summary.js'
import './InsurerTable.css'

const LIFE_PENSION_COUNT = TRACKED_INSURERS.filter(isLifePension).length
const CHANNEL_NAMES = TRACKED_INSURERS.filter((i) => !isLifePension(i)).map((i) => i.name)
const SCANNED_COUNT = TRACKED_INSURERS.filter(hasCampaignPage).length
const INSURER_MAP = insurerMapFrom(TRACKED_INSURERS)
// Resmî satırlar build anında sabit veriden gelir → modül düzeyinde bir kez.
const COMPANY_ROWS = mergeCompanyRows(companyStats, fundsByInsurer, TRACKED_INSURERS, null)

function CampaignCell({ row, onSelectInsurer }) {
  if (row.count > 0 && onSelectInsurer) {
    return (
      <button
        type="button"
        className="insurers__pick tabular"
        onClick={() => onSelectInsurer(row.slug)}
        aria-label={`${row.name}: ${row.count} kampanya — kampanyalarını listele`}
      >
        {row.count}
      </button>
    )
  }
  if (row.count > 0) return <span className="tabular">{row.count}</span>
  return <span className="insurers__idle">{row.hasPage ? 'yok' : 'sayfa yok'}</span>
}

/**
 * Şirket özeti — izlenen her şirket tek satır: aktif kampanya, EGM gönüllü BES fon
 * büyüklüğü (+ sektör payı), katılımcı ve son {WINDOW_DAYS} gün Instagram gönderisi.
 * Kampanya sayısı düğmedir: o şirketin kampanyalarını listeler.
 * @param {{ campaigns: Array, now: Date, onSelectInsurer?: (slug: string) => void,
 *   scannedAt?: string|null }} props
 */
export default function InsurerTable({ campaigns, now, onSelectInsurer, scannedAt = null }) {
  const rows = useMemo(() => {
    const anchor = socialAnchorMs(socialMeta?.generatedAt, now.getTime())
    const posts = windowPosts(socialAccounts, INSURER_MAP, anchor)
    return buildInsurerRows({
      campaigns,
      tracked: TRACKED_INSURERS,
      companyRows: COMPANY_ROWS,
      postsBySlug: countPostsBySlug(posts),
    })
  }, [campaigns, now])
  const activeCount = rows.filter((r) => r.count > 0).length

  return (
    <section className="insurers" id="sirketler" aria-labelledby="insurers-title">
      <div className="container">
        <header className="section-head">
          <h2 id="insurers-title" className="section-head__title">
            Şirketler
          </h2>
          <p className="section-head__lede">
            {LIFE_PENSION_COUNT} hayat ve emeklilik şirketi
            {CHANNEL_NAMES.length > 0 && ` ve ${CHANNEL_NAMES.join(', ')} kanalı`} izleniyor;
            şu an <strong>{activeCount}</strong> şirketin aktif kampanyası var.
          </p>
        </header>

        <div className="insurers__scroll" role="region" aria-labelledby="insurers-title" tabIndex={0}>
          <table className="insurers__table" aria-labelledby="insurers-title">
            <thead>
              <tr>
                <th scope="col">Şirket</th>
                <th scope="col" className="num">Aktif kampanya</th>
                <th scope="col" className="num">BES fon büyüklüğü</th>
                <th scope="col" className="num">Sektör payı</th>
                <th scope="col" className="num">Katılımcı</th>
                <th scope="col" className="num">IG gönderisi ({WINDOW_DAYS} gün)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.slug} data-active={row.count > 0 || undefined}>
                  <th scope="row">{row.name}</th>
                  <td className="num">
                    <CampaignCell row={row} onSelectInsurer={onSelectInsurer} />
                  </td>
                  <td className="num tabular">{formatTRYCompact(row.voluntaryFund)}</td>
                  <td className="num tabular">{formatShareTR(row.voluntaryShare)}</td>
                  <td className="num tabular">{formatCountTR(row.participants)}</td>
                  <td className="num tabular">{row.posts > 0 ? row.posts : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="insurers__foot">
          Kaynak: EGM (fon büyüklüğü, sektör payı ve katılımcı gönüllü BES içindir), şirketlerin
          Instagram hesapları. {SCANNED_COUNT} şirketin kampanya sayfası taranır
          {scannedAt && (
            <>
              ; son tarama <time dateTime={scannedAt}>{formatDate(scannedAt)}</time>
            </>
          )}
          . “sayfa yok”: herkese açık kampanya sayfası bulunmuyor.
        </p>
      </div>
    </section>
  )
}
