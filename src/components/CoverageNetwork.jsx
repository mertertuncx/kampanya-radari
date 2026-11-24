import { useMemo } from 'react'
import { useInView } from '../hooks/useInView.js'
import { formatDate, insurersOf } from '../lib/campaigns.js'
import { TRACKED_INSURERS, hasCampaignPage, isLifePension } from '../data/insurers.js'
import { generatedAt as PAYLOAD_GENERATED_AT } from '../data/campaigns.js'
import { withPossessive } from '../lib/tr-suffix.js'
import './CoverageNetwork.css'

// Kapsam sayıları kayıt defterinden türetilir (resmî listeye testle kilitli):
// hayat & emeklilik şirketleri ayrı, hayat dışı kanal(lar) ayrı sayılır.
const LIFE_PENSION_COUNT = TRACKED_INSURERS.filter(isLifePension).length
const CHANNEL_NAMES = TRACKED_INSURERS.filter((i) => !isLifePension(i)).map((i) => i.name)
const SCANNED_COUNT = TRACKED_INSURERS.filter(hasCampaignPage).length
const NO_PAGE_COUNT = TRACKED_INSURERS.length - SCANNED_COUNT

/** "QNB Sigorta kanalını" / "A, B kanallarını" — ad eksiz kalır (özel ad + ek riski yok). */
function channelPhrase(names) {
  if (names.length === 0) return null
  return names.length === 1 ? `${names[0]} kanalını` : `${names.join(', ')} kanallarını`
}

// Kısa addan iki harfli monogram (radar düğümü rozeti) — tek tip görsel sistem.
// Çok kelimeli ad → ilk iki kelimenin baş harfi; tek kelime → ilk iki harf.
function monogram(short) {
  const words = short.trim().split(/\s+/)
  const letters =
    words.length >= 2 ? words[0][0] + words[1][0] : short.slice(0, 2)
  return letters.toLocaleUpperCase('tr')
}

/**
 * Kapsam ağı — radarın izlediği firmalar: resmî hayat & emeklilik şirketleri +
 * hayat dışı kanal(lar). Her şirket bir monogram düğümü: CANLI kampanyalı olanlar
 * neon teal + gerçek kampanya sayısı; taranıp kampanyası olmayanlar "izlemede",
 * herkese açık kampanya sayfası olmayanlar "kampanya sayfası yok" (sönük,
 * etkileşimsiz). Tarama sürekli DEĞİL (derleme anı) → metin son tarama tarihini
 * söyler (`scannedAt`, varsayılan payload generatedAt). Sayılar yalnız gerçek veriden (insurersOf →
 * slug). Aktif düğüm tıklanınca SLUG ile seçilir (onSelectInsurer(slug)) — App
 * slug'ı kampanyadaki şirket adına çevirir (kayıt-defteri adı "Allianz Yaşam ve
 * Emeklilik" ≠ kampanya adı "Allianz Türkiye"). Görünür alana girince kademeli
 * belirir, reduced-motion'da anında.
 * @param {{ campaigns: Array, onSelectInsurer?: (slug:string)=>void, scannedAt?: string|null }} props
 */
export default function CoverageNetwork({
  campaigns,
  onSelectInsurer,
  scannedAt = PAYLOAD_GENERATED_AT,
}) {
  const [ref, inView] = useInView()

  // Aktif olanlar önce (kampanya sayısına göre), sonra izlemedekiler (ada göre).
  const nodes = useMemo(() => {
    const counts = new Map(insurersOf(campaigns).map((i) => [i.slug, i.count]))
    return TRACKED_INSURERS.map((f) => ({
      slug: f.slug,
      name: f.name,
      mono: monogram(f.short ?? f.name),
      count: counts.get(f.slug) ?? 0,
      hasPage: hasCampaignPage(f),
    })).sort((a, b) => {
      const aOn = a.count > 0
      const bOn = b.count > 0
      if (aOn !== bOn) return aOn ? -1 : 1
      if (aOn && a.count !== b.count) return b.count - a.count
      return a.name.localeCompare(b.name, 'tr')
    })
  }, [campaigns])

  const activeCount = nodes.filter((n) => n.count > 0).length
  const channels = channelPhrase(CHANNEL_NAMES)

  return (
    <section
      className="coverage"
      aria-labelledby="coverage-title"
      ref={ref}
      data-reveal={inView}
    >
      <div className="container coverage__inner">
        <header className="coverage__head">
          <p className="coverage__eyebrow label">Kapsam ağı</p>
          <h2 id="coverage-title" className="coverage__title">
            İzlenen sigorta şirketleri
          </h2>
          <p className="coverage__lede">
            Radar, Türkiye’nin{' '}
            <strong>{LIFE_PENSION_COUNT} hayat &amp; emeklilik şirketini</strong>
            {channels && (
              <>
                {' '}
                ve hayat dışı <strong>{channels}</strong>
              </>
            )}{' '}
            izler; şu an{' '}
            <strong className="coverage__lede-on">{withPossessive(activeCount)}</strong>{' '}
            aktif kampanyalı.
          </p>
          <p className="coverage__meta mono">
            {scannedAt && (
              <>
                Son tarama <time dateTime={scannedAt}>{formatDate(scannedAt)}</time> ·{' '}
              </>
            )}
            {SCANNED_COUNT} firmanın kampanya sayfası taranır
            {NO_PAGE_COUNT > 0 &&
              `; ${NO_PAGE_COUNT} firmanın herkese açık kampanya sayfası yok`}
            .
          </p>
        </header>

        <ul className="coverage__grid">
          {nodes.map((n, i) => {
            const active = n.count > 0
            const interactive = active && typeof onSelectInsurer === 'function'
            const Tag = interactive ? 'button' : 'div'
            return (
              <li
                className="coverage__cell"
                key={n.slug}
                style={{ '--i': Math.min(i, 11) }}
              >
                <Tag
                  className="node"
                  data-active={active || undefined}
                  type={interactive ? 'button' : undefined}
                  onClick={interactive ? () => onSelectInsurer(n.slug) : undefined}
                  data-nopage={n.hasPage ? undefined : true}
                  aria-label={
                    interactive
                      ? `${n.name}, ${n.count} kampanya — kampanyalarını listele`
                      : undefined
                  }
                >
                  <span className="node__mono mono" aria-hidden="true">
                    {n.mono}
                  </span>
                  {/* Açık boşluklar (flex'te görünmez): görünür metin "QNB Sigorta 4
                      kampanya" olarak okunur → aria-label ile birebir (WCAG 2.5.3). */}
                  <span className="node__body">
                    <span className="node__name">{n.name}</span>{' '}
                    <span className="node__status">
                      {active ? (
                        <>
                          <span className="node__count tabular">{n.count}</span>{' '}
                          <span className="node__count-label">kampanya</span>
                        </>
                      ) : (
                        <span className="node__idle">
                          {n.hasPage ? (
                            'izlemede'
                          ) : (
                            <>
                              {/* Dar hücrede (≤600px) kısa biçim; tanım dipnotta. */}
                              <span className="node__idle-long">kampanya sayfası yok</span>
                              <span className="node__idle-short">sayfa yok</span>
                            </>
                          )}
                        </span>
                      )}
                    </span>
                  </span>
                  <span
                    className="node__dot"
                    data-active={active || undefined}
                    aria-hidden="true"
                  />
                </Tag>
              </li>
            )
          })}
        </ul>

        <p className="coverage__foot mono">
          Kaynak: EGM hayat &amp; emeklilik şirketleri listesi
          {CHANNEL_NAMES.length > 0 && ` + ${CHANNEL_NAMES.join(', ')} (hayat dışı kanal)`} ·
          taranan ama şu an kampanyası olmayan firma “izlemede”, herkese açık kampanya
          sayfası bulunmayan firma “kampanya sayfası yok” (dar ekranda “sayfa yok”)
          olarak gösterilir.
        </p>
      </div>
    </section>
  )
}
