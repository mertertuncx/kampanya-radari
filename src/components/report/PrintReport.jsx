/**
 * PrintReport — FİLTREDEN BAĞIMSIZ birleşik sektör raporu (yalnız baskı).
 *
 * Lazy chunk'tır ve YALNIZ yazdırırken bağlanır (usePrintReport): ekranda yoktur,
 * `@media print`'te print.css canlı uygulamayı gizleyip yalnız `.print-report`'u
 * gösterir. App'in filtre state'ine dokunmaz. Kampanya kısmı BASKI anına göre
 * yeniden kurulur (report-live.js): kapaktaki "Rapor tarihi" ile canlı ayrım,
 * olgular, "(Ng)" etiketleri ve AI paragrafı kararı AYNI an'dır — sekme gece
 * yarısını geçip açık kalsa da dün biten kampanya "aktif" basılmaz.
 * Yapı: kapak → yönetici özeti → §1 Kampanyalar → §2 Sosyal Nabız (gönderi
 * varsa) → §3 Resmî & Finansal → metodoloji/kaynaklar/sorumluluk reddi.
 */
import { useState } from 'react'
import { overview as payloadOverview } from '../../data/campaigns.js'
import { officialSector, hasOfficialData } from '../../data/official.js'
import { fundsAsOf, fundsSource } from '../../data/funds.js'
import { formatDate, formatTRY } from '../../lib/campaigns.js'
import { topRewardLabel } from '../../lib/live-model.js'
import { WINDOW_DAYS } from '../../lib/social.js'
import { formatCountTR, formatTRYCompact } from '../../lib/official.js'
import { withAblative } from '../../lib/tr-suffix.js'
import { Kpi } from './ReportParts.jsx'
import CampaignSection from './CampaignSection.jsx'
import SocialSection from './SocialSection.jsx'
import OfficialSection from './OfficialSection.jsx'
import { OFFICIAL_MODEL, socialModel } from './report-model.js'
import { reportCampaignModel, reportStalenessNote } from './report-live.js'
import './print-report.css'

const DASH = '—'

function topInsurerLabel(topInsurer) {
  if (!topInsurer) return DASH
  const tied = topInsurer.tiedWith ?? []
  return tied.length ? `${topInsurer.insurer} (+${tied.length} eşit)` : topInsurer.insurer
}

function ReportCover({ printedAt, generatedAt, socialAt, isSampleData }) {
  return (
    <header className="rep-cover">
      <div className="rep-cover__brand">
        Kampanya<span>Radarı</span>
      </div>
      <h1 className="rep-cover__title">BES &amp; Hayat Sigortası Sektör Raporu</h1>
      <p className="rep-cover__meta tnum">
        Rapor tarihi: {formatDate(printedAt.toISOString())}
        {generatedAt ? ` · Kampanya verisi: ${formatDate(generatedAt)}` : ''}
        {socialAt ? ` · Sosyal: ${formatDate(socialAt)}` : ''}
        {officialSector?.asOf ? ` · Resmî: ${formatDate(officialSector.asOf)}` : ''}
        {fundsAsOf ? ` · Fonlar: ${formatDate(fundsAsOf)}` : ''}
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
  )
}

/** "Fonlar:" künyesine eklenen taşınan-veri notu (yoksa boş). */
function carriedNote(carried) {
  if (!carried) return ''
  const day = carried.asOf ? formatDate(carried.asOf) : 'önceki gün'
  return `; ${carried.count} fonun getirisi TEFAS'ta o gün boş geldiği için ${day} verisidir (tablolarda * ile işaretli)`
}

function ReportFooter({ generatedAt, socialAt }) {
  return (
    <footer className="rep-foot">
      <h3 className="rep-h3">Metodoloji &amp; Kaynaklar</h3>
      <ul className="rep-foot__sources">
        <li>
          <strong>Kampanyalar:</strong> ilgili sigorta/emeklilik şirketlerinin ve
          banka-partner kanallarının kendi kampanya sayfaları
          {generatedAt ? ` (derlenme: ${formatDate(generatedAt)})` : ''}. Kampanyalar
          bölümünde (1) süresi rapor tarihinden önce dolan kampanyalar listelenmez.
        </li>
        <li>
          {/* Bu kural §2'ye UYGULANMAZ: gönderilerin kampanya dönemi serbest metindir,
              güvenilir bitiş tarihi yoktur → bayat görüntüde §2 ayrıca uyarır. */}
          <strong>Sosyal Nabız:</strong> firmaların Instagram hesapları, derleme anından
          geriye son {WINDOW_DAYS} gün
          {socialAt ? ` (derlenme: ${formatDate(socialAt)})` : ''}. Gönderilerde duyurulan
          kampanyalar bitiş tarihine göre süzülmez; çekiliş ya da yarışmayla kazanılan
          teklifler Teklif sütununda belirtilir.
        </li>
        <li>
          {/* Raporun TÜM resmî sayıları (sektör KPI'ları + şirket kırılımı) EGM'den
              gelir; SEDDK yalnız ekrandaki lisanslı şirket listesini besler. */}
          <strong>Resmî:</strong>{' '}
          {officialSector?.sourceName || 'Emeklilik Gözetim Merkezi (EGM)'}
          {officialSector?.asOf ? `, ${formatDate(officialSector.asOf)} itibarıyla` : ''}.
        </li>
        <li>
          <strong>Fonlar:</strong> {fundsSource?.name || 'TEFAS — Takasbank'}
          {fundsAsOf ? ` (${formatDate(fundsAsOf)} itibarıyla)` : ''}
          {carriedNote(OFFICIAL_MODEL.carriedReturns)}.
        </li>
      </ul>
      <p className="rep-foot__disclaimer">
        Bu rapordaki bilgiler ilgili kaynaklardan derlenmiştir, bağlayıcı değildir ve
        yatırım tavsiyesi niteliği taşımaz. Güncel ve bağlayıcı koşullar için ilgili
        şirketin resmî kaynağına başvurun.
      </p>
    </footer>
  )
}

/**
 * @param {{ campaigns: Array, generatedAt: string|null, overview: string|null,
 *   isSampleData: boolean }} props
 *   `campaigns`: App'in canlı kümesi (ya da tam liste) — baskı anında yeniden
 *   süzülür. `overview`: App'in gösterdiği AI paragrafı; baskı anında bayatlamışsa
 *   düşürülür. App'in geçtiği `now`/`facts` bilinçli olarak KULLANILMAZ (mount anı).
 */
export default function PrintReport({ campaigns, generatedAt, overview: shownOverview, isSampleData }) {
  // Rapor yalnız yazdırırken bağlanır → bu an BASKI anıdır (kapak + tüm model).
  const [printedAt] = useState(() => new Date())
  const camp = reportCampaignModel({ campaigns, generatedAt, overview: shownOverview }, printedAt)
  const social = socialModel(printedAt)

  return (
    <div className="print-report">
      <ReportCover
        printedAt={printedAt}
        generatedAt={generatedAt}
        socialAt={social.generatedAt}
        isSampleData={isSampleData}
      />
      <ExecSummary camp={camp} social={social} generatedAt={generatedAt} />
      <CampaignSection
        live={camp.live}
        model={camp}
        companies={camp.facts.companies}
        now={printedAt}
      />
      {social.hasData ? <SocialSection model={social} /> : null}
      {hasOfficialData || OFFICIAL_MODEL.companyRows.length > 0 ? <OfficialSection /> : null}
      <ReportFooter generatedAt={generatedAt} socialAt={social.generatedAt} />
    </div>
  )
}

/** "en yüksek ödül · çekiliş" → "En yüksek ödül · çekiliş" (diğer KPI etiketleriyle aynı). */
const capitalizeTR = (s) => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1)

/** Yönetici özeti — AI paragrafı (baskı anında taze ise) + tazelik notu + KPI karnesi. */
function ExecSummary({ camp, social, generatedAt }) {
  const { facts, overview, freshness } = camp
  const { topReward, topInsurer } = facts
  const staleNote = reportStalenessNote({
    generatedAt,
    freshness,
    hadOverview: Boolean(payloadOverview),
  })
  return (
    <section className="rep-sec rep-sec--exec">
      <h2 className="rep-sec__title">Yönetici Özeti</h2>
      {overview ? <p className="rep-lede">{overview}</p> : null}
      {staleNote ? <p className="rep-sec__note">{staleNote}</p> : null}
      <div className="rep-kpis">
        <Kpi label="Aktif kampanya" value={camp.active.length} />
        <Kpi label="Firma" value={facts.companies} />
        {/* Çekiliş ödülüyse etiket bunu söyler (Masthead ile aynı topRewardLabel) —
            yoksa ₺ tutar garantili kazanç gibi okunur. */}
        <Kpi
          label={capitalizeTR(topRewardLabel(topReward))}
          value={topReward ? formatTRY(topReward.amount) : DASH}
          sub={topReward?.insurer}
        />
        <Kpi
          label="En aktif firma"
          value={topInsurerLabel(topInsurer)}
          sub={topInsurer ? `${topInsurer.count} kampanya` : null}
        />
        <Kpi
          label={`Sosyal gönderi (${WINDOW_DAYS}g)`}
          value={social.posts.length}
          sub={
            social.generatedAt
              ? `${withAblative(formatDate(social.generatedAt))} geriye`
              : `${social.campaignPostCount} kampanya gönderisi`
          }
        />
        <Kpi label="En sık tema" value={social.themeRows[0]?.theme ?? DASH} />
        <Kpi
          label="Sektör katılımcı"
          value={formatCountTR(officialSector?.participants)}
          sub="BES + OKS"
        />
        <Kpi label="Sektör varlık" value={formatTRYCompact(officialSector?.totalAssets)} />
      </div>
    </section>
  )
}
