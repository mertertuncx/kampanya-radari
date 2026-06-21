import { useMemo, useState } from 'react'
import { TRACKED_INSURERS } from '../../data/insurers.js'
import { useInView } from '../../hooks/useInView.js'
import {
  insurerMapFrom,
  flattenPosts,
  rankPosts,
  themeFrequency,
  uniqueThemeCount,
  toneDistribution,
  filterPosts,
  synthesisFacts,
  synthesisSentence,
} from '../../lib/social.js'
import PulseBrief from './PulseBrief.jsx'
import PulseFilters from './PulseFilters.jsx'
import PulseCard from './PulseCard.jsx'
import './sosyal-nabiz.css'

// Reveal/skor için "şimdi" modül yükünde bir kez sabitlenir → render kararlılığı
// (tazelik skoru ve sayaçlar tek bir referans zamanına göre hesaplanır).
const NOW = Date.now()

/**
 * Sosyal Nabız — firmalar-arası, önem-sıralı Instagram akışı + üstte AI piyasa
 * brifingi. Veri yoksa kendini gizler (IntelDeck guard idiomu).
 * @param {{accounts:Array, meta?:object}} props
 */
export default function SosyalNabiz({ accounts = [], meta }) {
  const [ref, inView] = useInView()
  const [onlyCampaign, setOnlyCampaign] = useState(false)
  const [tone, setTone] = useState('all')
  const [theme, setTheme] = useState('all')

  const insurerMap = useMemo(() => insurerMapFrom(TRACKED_INSURERS), [])
  const allPosts = useMemo(() => flattenPosts(accounts, insurerMap), [accounts, insurerMap])
  const ranked = useMemo(() => rankPosts(allPosts, NOW), [allPosts])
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
  const facts = useMemo(() => synthesisFacts(allPosts, NOW), [allPosts])
  const sentence = useMemo(() => synthesisSentence(facts), [facts])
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
            Canlı Sinyal Akışı · Instagram Nabzı
          </h2>
          <span className="pulse__meta mono">● {accountCount} hesap izleniyor</span>
        </div>
        <p className="visually-hidden">
          {accountCount} firmanın son aktivitesi, {facts.campaignCount} kampanya gönderisi taranıyor.
        </p>

        <PulseBrief
          facts={facts}
          themes={themes}
          totalUnique={totalUnique}
          sentence={sentence}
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
          <div className="pulse__feed">
            {visible.map((post, i) => (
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
        )}

        <p className="pulse__foot mono">
          Kaynak: Instagram · AI analizi google/gemini-2.5-flash
        </p>
      </div>
    </section>
  )
}
