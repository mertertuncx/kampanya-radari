import { useRef } from 'react'
import { gsap } from 'gsap'
import { useGSAP } from '@gsap/react'
import { useCountUp } from '../hooks/useCountUp.js'
import { useScramble } from '../hooks/useScramble.js'
import { useMotion } from '../motion/motion-context.js'
import { TRACKED_INSURERS } from '../data/insurers.js'
import { formatTRY } from '../lib/campaigns.js'
import AuroraBackdrop from './hero/AuroraBackdrop.jsx'
import './Masthead.css'

/**
 * Tek readout hücresi — count'lu olduğunda görünür alanda 0→değer sayar
 * (tabular, CLS yok; reduced-motion'da anında). Saf sunum.
 */
function Readout({ value, label, sub, tone = 'default', count = false }) {
  const isNum = typeof value === 'number'
  const animate = count && isNum
  const [ref, shown] = useCountUp(animate ? value : 0, { durationMs: 760 })
  return (
    <div className="readout" data-tone={tone}>
      <span className="readout__value tabular" ref={animate ? ref : undefined}>
        {animate ? shown : value}
      </span>
      <span className="readout__label label">{label}</span>
      {sub && <span className="readout__sub mono">{sub}</span>}
    </div>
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
 * }} props
 */
export default function Masthead({ stats, isSampleData }) {
  const {
    active,
    total,
    startedThisMonth,
    companies,
    bes,
    hayat,
    marka,
    topInsurer,
    topType,
    topReward,
  } = stats
  // Marka/ayrıcalık 3. üst kategori — yalnız veride varsa şeride eklenir (örnek veride 0).
  const hasMarka = marka > 0
  // Dev hero sayacı: aktif kampanya sayısı (RadarDial merkezindeki readout'tu).
  // Scramble: rastgele rakamlar gerçek sayıya kilitlenir (dürüst son değer).
  const [pulseRef, shownActive] = useScramble(active, { durationMs: 1150 })
  // Aurora yoğunluğu gerçek veriye bağlı: aktif/toplam oranı (dürüst eşleme).
  const intensity = total > 0 ? Math.min(1, 0.4 + (active / total) * 0.6) : 0.55

  // Sinematik açılış (RM-gated). useGSAP layout-effect'te .from'u boyamadan önce
  // kurar → FOUC yok; reduced-motion'da hiç kurulmaz (doğal/son durum). Sayı
  // animasyonu yalnız useCountUp'tan sürülür (GSAP sayıya dokunmaz).
  const rootRef = useRef(null)
  const { reduced } = useMotion()
  useGSAP(
    () => {
      if (reduced) return
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } })
      tl.from('.masthead__status', { autoAlpha: 0, y: 12, duration: 0.5 })
        .from('.masthead__title', { autoAlpha: 0, y: 26, duration: 0.75 }, '-=0.25')
        .from(
          '.masthead__pulse',
          { autoAlpha: 0, scale: 0.9, duration: 0.7 },
          '-=0.4',
        )
        .from(
          '.masthead__readouts',
          { autoAlpha: 0, y: 22, duration: 0.6 },
          '-=0.4',
        )

      // Sinematik çıkış: hero'dan kaydırınca içerik yükselip soluklaşır,
      // aurora ters parallax + hafif büyür. scrub (Lenis'e bağlı). Her tween
      // kendi ScrollTrigger config'ini alır (paylaşılan obje yan etkisi olmasın).
      const root = rootRef.current
      gsap.to('.masthead__inner', {
        yPercent: -16,
        autoAlpha: 0.12,
        ease: 'none',
        scrollTrigger: { trigger: root, start: 'top top', end: 'bottom top', scrub: 0.5 },
      })
      gsap.to('.masthead__aurora', {
        yPercent: 18,
        scale: 1.08,
        ease: 'none',
        scrollTrigger: { trigger: root, start: 'top top', end: 'bottom top', scrub: 0.5 },
      })
    },
    { scope: rootRef, dependencies: [reduced] },
  )

  return (
    <section className="masthead" aria-labelledby="masthead-title" ref={rootRef}>
      <AuroraBackdrop intensity={intensity} />

      <div className="container masthead__inner">
        <div className="masthead__head">
          <p className="masthead__status label">
            <span
              className="masthead__status-dot"
              data-sample={isSampleData}
              aria-hidden="true"
            />
            {isSampleData ? 'ÖRNEK SİNYAL' : 'CANLI SİNYAL'}
            <span className="masthead__status-sep" aria-hidden="true">
              ·
            </span>
            {companies} firma izleniyor
          </p>
          <h1 id="masthead-title" className="masthead__title">
            BES &amp; Hayat Sigortası{' '}
            <span className="masthead__title-accent">Kampanya Radarı</span>
          </h1>
        </div>

        <div className="masthead__pulse">
          <span className="masthead__pulse-value tabular" ref={pulseRef}>
            {shownActive}
          </span>
          <span className="masthead__pulse-label label">
            şu an aktif kampanya
          </span>
        </div>

        <div className="masthead__readouts">
          <Readout value={startedThisMonth} label="bu ay başladı" sub="yeni" count />
          <Readout
            value={companies}
            label="aktif firma"
            sub={`${TRACKED_INSURERS.length} izleniyor`}
            count
          />
          {topReward && (
            <Readout
              value={formatTRY(topReward.amount)}
              label="en yüksek ödül"
              sub={topReward.insurer}
              tone="amber"
            />
          )}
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
          {topInsurer && (
            <Readout
              value={topInsurer.insurer}
              label="en çok kampanya"
              sub={`${topInsurer.count} sinyal`}
              tone="text"
            />
          )}
          {topType && (
            <Readout
              value={topType.label}
              label="öne çıkan tür"
              sub={`${topType.count} sinyal`}
              tone="text"
            />
          )}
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
