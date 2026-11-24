import { useEffect, useRef } from 'react'
import { useCountUp } from '../hooks/useCountUp.js'
import { useScramble } from '../hooks/useScramble.js'
import { useMotion } from '../motion/motion-context.js'
import { bindScrollExit, scrollExitMode } from '../motion/scroll-exit.js'
import { TRACKED_INSURERS } from '../data/insurers.js'
import { formatDate, formatTRY } from '../lib/campaigns.js'
import { ENDING_SOON_DAYS } from '../lib/card-status.js'
import { canCountRecentStarts, topRewardLabel } from '../lib/live-model.js'
import AuroraBackdrop from './hero/AuroraBackdrop.jsx'
import './Masthead.css'

/**
 * Tek readout hücresi — count'lu olduğunda görünür alanda 0→değer sayar
 * (tabular, CLS yok; reduced-motion'da anında). Saf sunum. Sayaç kopyası
 * aria-hidden; GERÇEK değer görünmez metin olarak hep DOM'dadır (ekran okuyucu
 * ve tarayıcı içi arama "0" ya da ara değer görmez).
 */
function Readout({ value, label, sub, tone = 'default', count = false }) {
  const isNum = typeof value === 'number'
  const animate = count && isNum
  const [ref, shown] = useCountUp(animate ? value : 0, { durationMs: 760 })
  return (
    <div className="readout" data-tone={tone}>
      {animate ? (
        <span className="readout__value tabular">
          <span ref={ref} aria-hidden="true">
            {shown}
          </span>
          <span className="visually-hidden">{value}</span>
        </span>
      ) : (
        <span className="readout__value tabular">{value}</span>
      )}
      <span className="readout__label label">{label}</span>
      {sub && <span className="readout__sub mono">{sub}</span>}
    </div>
  )
}

/**
 * "En yüksek ödül" readout'u — çekiliş ödülüyse etiket bunu söyler (topRewardLabel).
 */
function TopRewardReadout({ topReward }) {
  return (
    <Readout
      value={formatTRY(topReward.amount)}
      label={topRewardLabel(topReward)}
      sub={topReward.insurer}
      tone="amber"
    />
  )
}

/**
 * Pencere readout'u. Taze veride "bu ay başladı"; bayat veride bu sayı bilinemez
 * (derlemeden sonra başlayanlar veride yok → hep 0 çıkar) — yerine BİLİNEN bitiş
 * tarihlerinden sayılan "N gün içinde bitiyor" gösterilir.
 */
function WindowReadout({ stats, freshness }) {
  if (canCountRecentStarts(freshness)) {
    return <Readout value={stats.startedThisMonth} label="bu ay başladı" sub="yeni" count />
  }
  return (
    <Readout
      value={stats.endingSoon ?? 0}
      label={`${ENDING_SOON_DAYS} gün içinde bitiyor`}
      sub="bitişi bilinenlerden"
      count
    />
  )
}

/**
 * Hero — "Obsidian Aurora". Arkada irize aurora alanı (CSS poster + lazy WebGL,
 * Faz 2B), önde künye + başlık (gradient aksanlı) + dev aktif-kampanya sayacı
 * (RadarDial'dan taşındı; sayım tek sürücü = useCountUp) + gerçek-sayı readout
 * şeridi. Yalnız türetilebilir gerçek sayılar; uydurma yok.
 *
 * @param {{
 *   stats: { active:number,total:number,startedThisMonth:number,companies:number,
 *     bes:number,hayat:number,marka:number,topInsurer:object|null,
 *     topType:object|null,topReward:object|null },
 *   isSampleData: boolean,
 *   freshness?: { isStale:boolean, ageDays:number|null },
 *   generatedAt?: string|null,
 * }} props
 */
export default function Masthead({ stats, isSampleData, freshness = null, generatedAt = null }) {
  const {
    active,
    total,
    companies,
    bes,
    hayat,
    marka,
    topReward,
  } = stats
  // Marka/ayrıcalık 3. üst kategori — yalnız veride varsa şeride eklenir (örnek veride 0).
  const hasMarka = marka > 0
  // Dev hero sayacı: aktif kampanya sayısı (RadarDial merkezindeki readout'tu).
  // Scramble: rastgele rakamlar gerçek sayıya kilitlenir (dürüst son değer).
  const [pulseRef, shownActive] = useScramble(active, { durationMs: 1150 })
  // Bayat veride "CANLI" iddiası yok — künye derleme tarihini söyler.
  const isStale = Boolean(freshness?.isStale && generatedAt)
  const statusLabel = isSampleData
    ? 'ÖRNEK SİNYAL'
    : isStale
      ? `VERİ ${formatDate(generatedAt)}`
      : 'CANLI SİNYAL'
  // Aurora yoğunluğu gerçek veriye bağlı: aktif/toplam oranı (dürüst eşleme).
  const intensity = total > 0 ? Math.min(1, 0.4 + (active / total) * 0.6) : 0.55

  // Sinematik açılış + kaydırmaya bağlı çıkış — kütüphanesiz (gsap yok).
  // Açılış: CSS keyframe'leri (Masthead.css, data-intro); ilk render'da
  // öznitelikle gelir → ilk boyamada başlangıç karesi, FOUC yok. Çıkış: saf
  // CSS scroll-driven animation (data-exit="timeline", compositor) ya da
  // desteklemeyen tarayıcıda olay-güdümlü JS geri düşüşü (data-exit="js").
  // reduced-motion'da (OS ya da sayfa-içi duraklatma) öznitelik yok → doğal
  // son durum; tercih canlı değişirse anında söner/geri gelir. Sayı
  // animasyonu yalnız useCountUp/useScramble'dan sürülür.
  const rootRef = useRef(null)
  const { reduced } = useMotion()
  const exitMode = reduced ? null : scrollExitMode()
  useEffect(() => {
    if (exitMode !== 'js' || !rootRef.current) return undefined
    return bindScrollExit(rootRef.current)
  }, [exitMode])

  return (
    <section
      className="masthead"
      aria-labelledby="masthead-title"
      ref={rootRef}
      data-intro={reduced ? undefined : 'on'}
      data-exit={exitMode ?? undefined}
    >
      <AuroraBackdrop intensity={intensity} />

      <div className="container masthead__inner">
        <div className="masthead__head">
          {/* Satır içi akış: dar ekranda segmentler bütün kalır, kırılma ayırıcıda olur. */}
          <p className="masthead__status label">
            <span className="masthead__status-seg">
              <span
                className="masthead__status-dot"
                data-sample={isSampleData || isStale}
                aria-hidden="true"
              />
              {statusLabel}
            </span>{' '}
            <span className="masthead__status-sep" aria-hidden="true">
              ·
            </span>{' '}
            <span className="masthead__status-seg">
              {TRACKED_INSURERS.length} firma izleniyor
            </span>
          </p>
          {/* Sayfanın h1'i en üstte (App, görünmez); hero başlığı görsel olarak
              aynı, anlamsal olarak bölüm başlığıdır (h2) — taslak h1 ile başlar. */}
          <h2 id="masthead-title" className="masthead__title">
            BES &amp; Hayat Sigortası{' '}
            <span className="masthead__title-accent">Kampanya Radarı</span>
          </h2>
        </div>

        <div className="masthead__pulse">
          <span className="masthead__pulse-value tabular">
            <span ref={pulseRef} aria-hidden="true">
              {shownActive}
            </span>
            <span className="visually-hidden">{active}</span>
          </span>
          <span className="masthead__pulse-label label">
            şu an aktif kampanya
          </span>
        </div>

        <div className="masthead__readouts">
          <WindowReadout stats={stats} freshness={isStale ? freshness : null} />
          <Readout
            value={companies}
            label="aktif firma"
            sub={`${TRACKED_INSURERS.length} izleniyor`}
            count
          />
          {topReward && <TopRewardReadout topReward={topReward} />}
          <Readout
            value={
              <>
                <span className="readout__bes">{bes}</span>
                <span className="readout__split-sep"> / </span>
                <span className="readout__hayat">{hayat}</span>
                {hasMarka && (
                  <>
                    <span className="readout__split-sep"> / </span>
                    <span className="readout__marka">{marka}</span>
                  </>
                )}
              </>
            }
            label={hasMarka ? 'BES / Hayat / Ayrıcalık' : 'BES / Hayat'}
            tone="split"
          />
          {/* "en çok kampanya" + "öne çıkan tür" hero'dan KALDIRILDI — AI Özet'te
              zaten var (tekrar gideren). Hero yalnız hero-seviye 4 KPI taşır. */}
        </div>

        {isSampleData && (
          <p className="masthead__notice" role="status">
            <span className="masthead__notice-kicker label">NOT</span>
            Örnek veriler gösteriliyor. Gerçek kampanyalar, ilgili şirket
            sayfalarının bağlantıları eklenip <code>npm run fetch:campaigns</code>{' '}
            çalıştırıldığında otomatik yüklenecek.
          </p>
        )}
      </div>

      <div className="masthead__cue" aria-hidden="true">
        <span className="masthead__cue-text label">kaydır</span>
        <span className="masthead__cue-line" />
      </div>
    </section>
  )
}
