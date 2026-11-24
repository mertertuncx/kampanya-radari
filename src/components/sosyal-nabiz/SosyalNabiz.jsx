import { useMemo, useState } from 'react'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { formatDate } from '../../lib/campaigns.js'
import { freshnessOf } from '../../lib/live-model.js'
import { useInView } from '../../hooks/useInView.js'
import {
  insurerMapFrom,
  socialAnchorMs,
  windowPosts,
  sortByRecency,
  themeFrequency,
  uniqueThemeCount,
  toneDistribution,
  filterPosts,
  synthesisFacts,
  synthesisSentence,
  WINDOW_DAYS,
} from '../../lib/social.js'
import PulseBrief from './PulseBrief.jsx'
import PulseFilters from './PulseFilters.jsx'
import PulseCard from './PulseCard.jsx'
import './sosyal-nabiz.css'

// Daraltılmış akışta gösterilen kart sayısı (≈ masaüstü 4 sütun × 2 satır).
const FEED_COLLAPSED = 8

/**
 * Bölüm başlığındaki künye: taze veride "canlı" nokta + "hesap izleniyor";
 * BAYAT veride (derleme STALE_DATA_DAYS'ten eski) canlılık iddiası yok — amber
 * durağan nokta + "X tarihli görüntü" (başlıktaki kampanya bayatlık çipiyle aynı dil).
 */
function PulseMeta({ accountCount, generatedAt, freshness }) {
  const stale = Boolean(generatedAt) && freshness.isStale
  return (
    <span
      className="pulse__meta mono"
      data-tone={stale ? 'stale' : undefined}
      title={stale ? `Sosyal veri ${freshness.ageDays} gün önce derlendi` : undefined}
    >
      <span className="pulse__meta-dot" aria-hidden="true">
        {stale ? '○' : '●'}
      </span>{' '}
      {stale ? `${accountCount} hesap` : `${accountCount} hesap izleniyor`}
      {generatedAt && (
        <>
          {' · '}
          <time dateTime={generatedAt}>{formatDate(generatedAt)}</time>
          {stale ? ' tarihli görüntü' : ' itibarıyla'}
        </>
      )}
    </span>
  )
}

/**
 * Sosyal Nabız — firmalar-arası, önem-sıralı Instagram akışı + üstte AI piyasa
 * brifingi. Veri yoksa kendini gizler (IntelDeck guard idiomu).
 * @param {{accounts:Array, meta?:object}} props
 */
export default function SosyalNabiz({ accounts = [], meta }) {
  const [ref, inView] = useInView()
  // Pencere ZİYARET anına değil verinin DERLEME anına sabitlenir: gönderiler
  // build'de çekilir; ziyaret anına göre kayan 45 günlük pencere birkaç hafta
  // sonra bölümü tamamen boşaltıyordu. Derleme anı yoksa mount anı kullanılır.
  const [mountMs] = useState(() => Date.now())
  const anchorMs = socialAnchorMs(meta?.generatedAt, mountMs)
  const [onlyCampaign, setOnlyCampaign] = useState(false)
  const [tone, setTone] = useState('all')
  const [theme, setTheme] = useState('all')
  const [feedExpanded, setFeedExpanded] = useState(false)

  const insurerMap = useMemo(() => insurerMapFrom(TRACKED_INSURERS), [])
  // SADECE son WINDOW_DAYS günün gönderileri — akış VE tüm istatistikler bu
  // pencereyi yansıtır (45 gün yalnız sosyala uygulanır).
  const allPosts = useMemo(
    () => windowPosts(accounts, insurerMap, anchorMs),
    [accounts, insurerMap, anchorMs],
  )
  // Pencerede gösterilen en eski gönderi tarihi ("xx tarihinden bu yana").
  const sinceDate = useMemo(() => {
    if (allPosts.length === 0) return null
    let min = Infinity
    for (const p of allPosts) {
      const t = Date.parse(p.timestamp || '')
      if (!Number.isNaN(t) && t < min) min = t
    }
    return Number.isFinite(min) ? formatDate(new Date(min).toISOString()) : null
  }, [allPosts])
  // Akış varsayılanı: en yeniden eskiye (gerçek "akış"). Kampanya önceliği
  // skorla en üste toplanırsa "Tümü" sadece kampanya gibi görünüyordu.
  const ranked = useMemo(() => sortByRecency(allPosts), [allPosts])
  const themes = useMemo(() => themeFrequency(allPosts, 6), [allPosts])
  const totalUnique = useMemo(() => uniqueThemeCount(allPosts), [allPosts])
  const tones = useMemo(() => toneDistribution(allPosts), [allPosts])
  // Tema <select> seçenekleri: ilk 20 + (kart çipinden seçilen tema top-20'de
  // değilse onu da ekle) → seçili değer her zaman geçerli bir <option>'a denk gelir.
  const themeOptions = useMemo(() => {
    const top = themeFrequency(allPosts, 20)
    if (theme !== 'all' && !top.some((t) => t.theme === theme)) {
      const extra = themeFrequency(allPosts, Infinity).find((t) => t.theme === theme)
      if (extra) return [...top, extra]
    }
    return top
  }, [allPosts, theme])
  const facts = useMemo(() => synthesisFacts(allPosts, anchorMs), [allPosts, anchorMs])
  // Sosyal verinin kendi tazeliği (kampanya verisinden bağımsız derlenir).
  const generatedAt = meta?.generatedAt ?? null
  const freshness = useMemo(
    () => freshnessOf(generatedAt, new Date(mountMs)),
    [generatedAt, mountMs],
  )
  const isStale = Boolean(generatedAt) && freshness.isStale
  const staleAsOf = isStale ? formatDate(generatedAt) : null
  const sentence = useMemo(
    () => synthesisSentence(facts, { asOf: staleAsOf }),
    [facts, staleAsOf],
  )
  const visible = useMemo(
    () => filterPosts(ranked, { onlyCampaign, tone, theme }),
    [ranked, onlyCampaign, tone, theme],
  )

  // Hesap yoksa VEYA hiç gönderi çekilememişse (ör. fetch oran-sınırına takıldı)
  // bölümü tamamen gizle — boş brief/sıfır göstergesi gösterme (IntelDeck guard idiomu).
  if (allPosts.length === 0) return null

  const accountCount = meta?.accountCount ?? accounts.length
  const hasFilters = onlyCampaign || tone !== 'all' || theme !== 'all'
  const reset = () => {
    setOnlyCampaign(false)
    setTone('all')
    setTheme('all')
  }
  // FEATURED: akıştaki ilk kart kampanya ise ve yeterli kart varsa span-2.
  const featuredOk = visible.length >= 3 && visible[0]?.analysis?.isCampaign

  return (
    <section
      className="pulse"
      id="nabiz"
      aria-labelledby="pulse-kicker"
      ref={ref}
      data-reveal={inView}
    >
      <div className="container pulse__inner">
        <div className="pulse__kickrow">
          <h2 id="pulse-kicker" className="pulse__kicker label">
            Sosyal Sinyal Akışı · Instagram Nabzı
          </h2>
          <PulseMeta
            accountCount={accountCount}
            generatedAt={generatedAt}
            freshness={freshness}
          />
        </div>
        {isStale ? (
          <p className="pulse__stale-note mono">
            <strong>{freshness.ageDays} gün önce derlenen görüntü:</strong> gönderiler ve
            sayılar {staleAsOf} itibarıyladır; gönderilerde duyurulan
            kampanyaların süresi dolmuş olabilir.
          </p>
        ) : (
          <p className="visually-hidden">
            {accountCount} firmanın son aktivitesi, {facts.campaignCount} kampanya gönderisi
            taranıyor.
          </p>
        )}

        <PulseBrief
          facts={facts}
          themes={themes}
          totalUnique={totalUnique}
          sentence={sentence}
          sinceDate={sinceDate}
          untilDate={generatedAt ? formatDate(generatedAt) : null}
          windowDays={WINDOW_DAYS}
          isStale={isStale}
        />

        <PulseFilters
          total={ranked.length}
          campaignCount={facts.campaignCount}
          resultCount={visible.length}
          hasFilters={hasFilters}
          onlyCampaign={onlyCampaign}
          onToggleCampaign={() => setOnlyCampaign((v) => !v)}
          onReset={reset}
          tone={tone}
          tones={tones}
          onTone={setTone}
          theme={theme}
          themeOptions={themeOptions}
          onTheme={setTheme}
        />

        {visible.length === 0 ? (
          <div className="pulse__empty">
            <p className="mono">Bu filtreyle sosyal sinyal yok.</p>
            <button type="button" className="pulse__chip" onClick={reset}>
              Filtreyi sıfırla
            </button>
          </div>
        ) : (
          <>
            <div className="pulse__feed">
              {(feedExpanded ? visible : visible.slice(0, FEED_COLLAPSED)).map((post, i) => (
                <PulseCard
                  key={`${post.slug}-${post.shortcode}`}
                  post={post}
                  index={i}
                  eager={i < 3}
                  featured={featuredOk && i === 0}
                  onTheme={setTheme}
                  activeTheme={theme}
                />
              ))}
            </div>
            {visible.length > FEED_COLLAPSED && (
              <div className="pulse__more">
                <button
                  type="button"
                  className="pulse__more-btn"
                  onClick={() => setFeedExpanded((v) => !v)}
                  aria-expanded={feedExpanded}
                >
                  {feedExpanded
                    ? 'Daha az göster'
                    : `Daha fazla göster (+${visible.length - FEED_COLLAPSED})`}
                  <span className="pulse__more-arrow" aria-hidden="true">
                    {feedExpanded ? '↑' : '↓'}
                  </span>
                </button>
              </div>
            )}
          </>
        )}

        <p className="pulse__foot mono">
          Kaynak: Instagram · AI analizi google/gemini-2.5-flash
        </p>
      </div>
    </section>
  )
}
