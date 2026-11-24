import { useState } from 'react'
import { useCountUp } from '../hooks/useCountUp.js'
import { useInView } from '../hooks/useInView.js'
import { TYPE_LABELS, formatDate } from '../lib/campaigns.js'
import { canCountRecentStarts, freshnessOf } from '../lib/live-model.js'
import { generatedAt as PAYLOAD_GENERATED_AT } from '../data/campaigns.js'
import './OverviewSummary.css'

const RE_SPECIAL = /[.*+?^${}()|[\]\\]/g
const escapeRe = (s) => s.replace(RE_SPECIAL, '\\$&')

// AI paragrafını taranabilir kılar: sayıları (teal/tabular) ve VERİDEN gelen
// firma adlarını (koyu) vurgular. Yalnız SUNUM — metni değiştirmez, uydurmaz;
// eşleşmeyen ifade olduğu gibi kalır. Firma listesi facts.companyNames'ten gelir
// (hardcode yok). Sayı deseni Türkçe biçimi (binlik '.', ondalık ',') + opsiyonel
// birim (TL/₺/mil/puan/%) kapsar.
function emphasize(text, names) {
  const safeNames = [...(names || [])]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapeRe)
  const namePart = safeNames.length ? `(${safeNames.join('|')})` : ''
  // Birim olarak yalnız para (TL/₺) iliştirilir — Türkçe'de apostrofla ek alır
  // ("25.000 TL'ye"), bölünmez. "mil"/"puan" doğrudan ek aldığından ("mile",
  // "puanı") birim sayılmaz; sayı tek başına vurgulanır, kelime bütün kalır.
  const numPart = '(\\d[\\d.,]*(?:\\s?(?:TL|₺))?)'
  const re = new RegExp([namePart, numPart].filter(Boolean).join('|'), 'g')

  const parts = []
  let last = 0
  let key = 0
  let m
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index))
    if (namePart && m[1] !== undefined) {
      parts.push(
        <b key={key++} className="ai-overview__entity">
          {m[0]}
        </b>,
      )
    } else {
      parts.push(
        <span key={key++} className="ai-overview__num tabular">
          {m[0]}
        </span>,
      )
    }
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

// Tek künye — görünür alana girince 0→değer sayar (tabular, CLS yok;
// reduced-motion'da anında). Saf sunum (useCountUp gerçek değere oturur).
// Sayaç kopyası aria-hidden; gerçek değer görünmez metin olarak hep DOM'da.
function CountFact({ value, label, kind }) {
  const [ref, shown] = useCountUp(value, { durationMs: 760 })
  return (
    <li className="ai-overview__fact" data-kind={kind}>
      <strong className="tabular">
        <span ref={ref} aria-hidden="true">
          {shown}
        </span>
        <span className="visually-hidden">{value}</span>
      </strong>
      <span className="ai-overview__fact-label">{label}</span>
    </li>
  )
}

// Tür dağılımı — bu panelin TEKNİK katmanı: kampanya türlerinin payını KESİN
// sayılarla (facts.typeCounts) okunur kılan mini yatay bar listesi. 'diger'
// gizli (kart çipi kuralıyla aynı). Masthead yalnız tek "öne çıkan tür"ü
// gösterir; buradaki tam dağılım yinelenme değil, tamamlayıcı okuma katmanıdır.
// Bar derinliği scaleX ile (compositor-dostu) reveal'da büyür; etiket+sayı
// gerçek metindir (bar aria-hidden) → ekran okuyucu için tam erişilebilir.
function TypeDistribution({ typeCounts }) {
  const rows = Object.entries(typeCounts || {})
    .filter(([id]) => id !== 'diger')
    .map(([id, count]) => ({ id, label: TYPE_LABELS[id] || id, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'tr'))
  if (rows.length < 2) return null // tek tür "dağılım" sayılmaz
  const max = Math.max(...rows.map((r) => r.count))
  return (
    <div className="ai-overview__dist">
      <p className="ai-overview__dist-title label">Tür dağılımı</p>
      <ul className="ai-overview__dist-list">
        {rows.map((r) => (
          <li key={r.id} className="ai-overview__dist-row">
            <span className="ai-overview__dist-label">{r.label}</span>
            <span className="ai-overview__dist-track" aria-hidden="true">
              <span
                className="ai-overview__dist-bar"
                style={{ '--w': r.count / max }}
              />
            </span>
            <span className="ai-overview__dist-count tabular">{r.count}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Genel bakış paneli — editöryel tabela düzeni.
 * AI paragrafı (varsa VE veri tazeyse) lead'dir; sayıları + firma adları
 * otomatik vurgulanır. Altındaki tür dağılımı ve hareket künyeleri (bu ay
 * başlayan / bu hafta bitecek) RENDER anında canlı kümeden hesaplanır
 * (computeOverviewFacts(live, now)) — build anının donmuş sayıları değil.
 * AI paragrafı göreli iddialar taşıdığından bayat veride gizlenir ve yerine
 * dürüst bir not çıkar (`staleSince` = paragrafın dayandığı derleme anı).
 *
 * Bayat veride (freshness.isStale) "bu ay başladı" sayacı GÖSTERİLMEZ: derlemeden
 * sonra başlayan kampanyalar veride yoktur → sayı tanım gereği eksiktir. Künye
 * "Bu hafta" yerine derleme tarihini söyler; not yalnız gerçekten yeniden
 * hesaplananı (süresi dolanların ayıklanması) iddia eder. `freshness` /
 * `generatedAt` verilmezse payload'ın derleme anından türetilir.
 * @param {{ text?: string|null, staleSince?: string|null, count?: number,
 *   facts?: object|null, freshness?: {isStale:boolean}|null, generatedAt?: string|null }} props
 */
export default function OverviewSummary({
  text,
  staleSince = null,
  count = 0,
  facts = null,
  freshness = null,
  generatedAt = PAYLOAD_GENERATED_AT,
}) {
  const [ref, inView] = useInView()
  const [mountedAt] = useState(() => new Date())
  if (!text && !facts) return null
  const fresh = freshness ?? freshnessOf(generatedAt, mountedAt)
  const startsKnown = canCountRecentStarts(fresh)
  const snapshotDate = fresh.isStale && generatedAt ? formatDate(generatedAt) : null
  const eyebrow = snapshotDate ? `Son derleme · ${snapshotDate}` : 'Bu hafta'

  return (
    <section
      className="ai-overview"
      aria-labelledby="ai-overview-eyebrow"
      ref={ref}
      data-reveal={inView}
    >
      <div className="container">
        <div className="ai-overview__panel">
          {/* Tabela künyesi: AI özetiyle "Yapay zekâ özeti"; onsuz taze veride
              "Bu hafta", bayat veride derleme tarihi (bugüne ait iddia yok). */}
          <div className="ai-overview__head">
            <p id="ai-overview-eyebrow" className="ai-overview__eyebrow label">
              {text ? (
                <>
                  <span className="ai-overview__badge" aria-hidden="true">
                    AI
                  </span>
                  Yapay zekâ özeti
                </>
              ) : (
                eyebrow
              )}
            </p>
          </div>

          {/* Lead — AI paragrafı önde, sayı/firma vurgulu (yalnızca taze veride) */}
          {text && (
            <p className="ai-overview__text">
              {emphasize(text, facts?.companyNames)}
            </p>
          )}
          {!text && (staleSince || snapshotDate) && (
            <p className="ai-overview__stale">
              {staleSince &&
                `Yapay zekâ özeti ${formatDate(staleSince)} tarihli veriye dayanıyordu; veri yenilendiğinde güncellenecek. `}
              {snapshotDate
                ? `Aşağıdaki sayılar ${snapshotDate} derlemesindeki kampanyalardan, süresi bugün itibarıyla dolanlar çıkarılarak hesaplandı; derlemeden sonra başlayan kampanyalar bu veride yok.`
                : 'Aşağıdaki sayılar bugüne göre yeniden hesaplandı.'}
            </p>
          )}

          {/* Teknik katman — kampanya türlerinin tam dağılımı (deterministik) */}
          {facts?.typeCounts && <TypeDistribution typeCounts={facts.typeCounts} />}

          {/* Haftalık hareket — count-up künyeler. "Bitiyor" bilinen bitiş
              tarihlerinden sayılır (bayat veride de geçerli); "başladı" değil. */}
          {facts && (
            <ul className="ai-overview__facts">
              {startsKnown && (
                <CountFact value={facts.startedThisMonth ?? 0} label="bu ay başladı" />
              )}
              <CountFact
                value={facts.endingThisWeek ?? 0}
                label="bu hafta bitiyor"
                kind="ending"
              />
            </ul>
          )}

          {text && (
            <p className="ai-overview__note">
              {count > 0 ? `${count} ` : ''}devam eden kampanyanın yapay zekâ ile
              derlenmiş kısa değerlendirmesidir; bilgilendirme amaçlıdır, bağlayıcı
              değildir.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
