import { officialSector } from '../../data/official.js'
import { fundsAsOf } from '../../data/funds.js'
import { formatDate } from '../../lib/campaigns.js'
import {
  formatCountTR,
  formatPercentSigned,
  formatShareTR,
  formatTRYCompact,
} from '../../lib/official.js'
import { Kpi } from './ReportParts.jsx'
import { OFFICIAL_MODEL, TOP_FUNDS } from './report-model.js'

/** Önceki günden taşınan getiri işareti (dipnot: CarriedFootnote). */
function CarriedMark({ on }) {
  if (!on) return null
  return <span className="rep-carried">*</span>
}

/** Dipnot — yalnız tabloda gerçekten işaretli satır varsa basılır. */
function CarriedFootnote({ shown }) {
  const carried = OFFICIAL_MODEL.carriedReturns
  if (!shown || !carried) return null
  const day = carried.asOf ? formatDate(carried.asOf) : 'önceki gün'
  const asOf = fundsAsOf ? `${formatDate(fundsAsOf)} için` : 'o gün'
  return (
    <p className="rep-footnote">
      * Getiri, TEFAS {asOf} boş döndürdüğünden {day} verisidir (önceki günden taşındı).
    </p>
  )
}

/**
 * Şirket kırılımı — ekrandaki kırılım/tabloyla AYNI ölçü: "Fon büyüklüğü /
 * Sektör payı" = EGM gönüllü BES fonu (`voluntaryFund`/`voluntaryShare`; satırlar
 * mergeCompanyRows'ta buna göre sıralı). TEFAS toplamı (OKS dâhil tüm emeklilik
 * fonları) farklı bir ölçüdür → yalnız AYRI etiketli sütunda.
 */
function CompanyTable({ rows }) {
  return (
    <div className="rep-tablewrap">
      <h3 className="rep-h3">Şirket kırılımı (gönüllü BES fon büyüklüğüne göre)</h3>
      <p className="rep-sec__note">
        Katılımcı, fon büyüklüğü ve sektör payı: EGM gönüllü BES (OKS hariç). TEFAS fon
        toplamı: şirketin TEFAS’taki tüm emeklilik fonları (OKS dâhil); en iyi 1Y getiri
        TEFAS’tan.
      </p>
      <table className="rep-table">
        <thead>
          <tr>
            <th>Firma</th>
            <th className="tnum">Katılımcı</th>
            <th className="tnum">Fon büyüklüğü</th>
            <th className="tnum">Sektör payı</th>
            <th className="tnum">TEFAS fon toplamı</th>
            <th className="tnum">En iyi 1Y</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.slug}>
              <td>{r.short || r.name}</td>
              <td className="tnum">{formatCountTR(r.participants)}</td>
              <td className="tnum">{formatTRYCompact(r.voluntaryFund)}</td>
              <td className="tnum">{formatShareTR(r.voluntaryShare)}</td>
              <td className="tnum">{formatTRYCompact(r.fundSize)}</td>
              <td className="tnum">
                {formatPercentSigned(r.bestR1y)}
                <CarriedMark on={r.bestR1yCarried} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <CarriedFootnote shown={rows.some((r) => r.bestR1yCarried)} />
    </div>
  )
}

function FundTable({ funds, stats }) {
  return (
    <div className="rep-tablewrap">
      <h3 className="rep-h3">Fon performansı — en iyi {TOP_FUNDS} (1Y getiri)</h3>
      <p className="rep-sec__note tnum">
        {fundsAsOf ? `TEFAS, ${formatDate(fundsAsOf)} itibarıyla · ` : ''}Sektör 1Y: en iyi{' '}
        {formatPercentSigned(stats.r1y.best)} · medyan {formatPercentSigned(stats.r1y.median)} |
        3Y medyan {formatPercentSigned(stats.r3y.median)} | 5Y medyan{' '}
        {formatPercentSigned(stats.r5y.median)}
      </p>
      <table className="rep-table rep-table--compact">
        <thead>
          <tr>
            <th>Kod</th>
            <th>Fon</th>
            <th className="tnum">Fon büyüklüğü (TEFAS)</th>
            <th className="tnum">1Y</th>
          </tr>
        </thead>
        <tbody>
          {funds.map((f) => (
            <tr key={f.code}>
              <td>{f.code}</td>
              <td>{f.name}</td>
              <td className="tnum">{formatTRYCompact(f.fundSize)}</td>
              <td className="tnum">
                {formatPercentSigned(f.r1y)}
                <CarriedMark on={f.returnsCarried} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <CarriedFootnote shown={funds.some((f) => f.returnsCarried)} />
    </div>
  )
}

/** §3 Resmî & Finansal — EGM sektör + şirket kırılımı + TEFAS fon performansı. */
export default function OfficialSection() {
  const { companyRows, topFunds, stats } = OFFICIAL_MODEL
  return (
    <section className="rep-sec">
      <h2 className="rep-sec__title">3 · Resmî &amp; Finansal Veriler (EGM + TEFAS)</h2>

      {officialSector ? (
        <div className="rep-kpis rep-kpis--fin">
          <Kpi
            label="Toplam katılımcı"
            value={formatCountTR(officialSector.participants)}
            sub="BES + OKS"
          />
          <Kpi label="Toplam varlık" value={formatTRYCompact(officialSector.totalAssets)} />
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

      {companyRows.length > 0 ? <CompanyTable rows={companyRows} /> : null}
      {topFunds.length > 0 ? <FundTable funds={topFunds} stats={stats} /> : null}
    </section>
  )
}
