import { useState } from 'react'
import { useIdleFlag } from '../hooks/useIdleFlag.js'
import { bentoSpans } from '../lib/bento.js'
import { isRestoredNavigation } from './app/page-scroll.js'
import CampaignCard from './CampaignCard.jsx'
import EmptyState from './EmptyState.jsx'
import Magnetic from '../motion/Magnetic.jsx'
import Ripple from '../motion/Ripple.jsx'
import './CampaignGrid.css'

// Daraltılmış ızgarada gösterilen kart sayısı. 10 = bento ritminin TAM satırında
// biter (2 + 3 + 2 + 3); eskiden 11'di ve son geniş kart yarım satırda yalnız
// kalıyordu. Diğer sayılarda (filtre/genişletme) son satırı bentoSpans tamamlar.
const COLLAPSED = 10

/**
 * Yenileme / geri-ileri: kaydırma konumu İLK yerleşimlerde geri yüklenir — girdinin
 * kaydı varsa sayfanın KENDİSİ (page-scroll.js useRestoredScroll: belgeye henüz sığmayan
 * hedefte dipte kırpılmış iner, belge büyüdükçe izler), yoksa tarayıcı (o anki belge
 * boyuna KIRPAR). Ertelenmiş ızgara (600px tahmin → ~2.1k px gerçek) belgeyi kısa
 * tuttuğunda iniş, boşta önceden çizimin geri yüklemeden önce mi sonra mı geldiğine göre
 * değişiyordu (tarayıcı yolunda dipte F5 ~1.4k px yukarıda açılıyordu). Bu gezinmelerde
 * ızgara İLK çizimden gerçek boyuyla çizilir (tek seferlik yerleşim — boşta önceden
 * çizimin aynısı, yalnız daha erken) → hedef ilk yerleşimde sığar, iniş deterministik.
 */
const RESTORED_NAVIGATION = isRestoredNavigation()

/** Ekran okuyucu durumu GERÇEKTEN çizileni söyler (daraltılmışsa "ilk N"). */
function statusText(total, shown) {
  if (total === 0) return 'Eşleşen kampanya yok'
  if (shown < total) return `${total} kampanyadan ilk ${shown} tanesi gösteriliyor`
  return `${total} kampanya listeleniyor`
}

function MoreToggle({ expanded, hidden, onToggle }) {
  return (
    <div className="campaign-grid__more">
      <Magnetic strength={0.4}>
        <Ripple>
          <button
            type="button"
            className="campaign-grid__more-btn"
            onClick={onToggle}
            aria-expanded={expanded}
          >
            {expanded ? 'Daha az göster' : `Daha fazla göster (+${hidden})`}
            <span className="campaign-grid__more-arrow" aria-hidden="true">
              {expanded ? '↑' : '↓'}
            </span>
          </button>
        </Ripple>
      </Magnetic>
    </div>
  )
}

/**
 * Başlık + canlı durum bölümün DOĞRUDAN çocukları; kartlar `__cells` ızgarasında.
 * Ekran dışı çizim ertelemesi (content-visibility, base.css) YALNIZ `__cells`e
 * uygulanır: ertelenen alt ağaç erişilebilirlik ağacından düşer — başlık ve
 * bölge adı (aria-labelledby) orada kalsaydı ekran okuyucu başlık gezintisi
 * "Kampanyalar"ı yükte atlıyordu; durum duyurusu da ertelenen ağaçta kaybolurdu.
 * Erteleme yalnız İLK YÜK içindir: tarayıcı ilk boşta kalınca (yenileme / geri-ileri
 * gezinmesinde hemen) `data-prerendered` ile ızgara gerçek boyuyla çizilir. Yoksa
 * (~750 px tahmin → ~2.1k px gerçek) kullanıcı dipten yukarı kaydırırken açılıp
 * altındakileri itiyordu; WebKit
 * ızgarayı ancak görünüme girince çizdiği için çapa ızgaranın kendisi olur ve
 * scroll anchoring bunu telafi edemez.
 * @param {{ campaigns: Array, now: Date, onReset: () => void, hasFilters: boolean }} props
 */
export default function CampaignGrid({ campaigns, now, onReset, hasFilters }) {
  const [expanded, setExpanded] = useState(false)
  const idle = useIdleFlag()
  const prerendered = RESTORED_NAVIGATION || idle
  const shown = expanded ? campaigns : campaigns.slice(0, COLLAPSED)
  const spans = bentoSpans(shown.length)

  return (
    <section
      id="kampanyalar"
      className="container campaign-grid"
      aria-labelledby="kampanyalar-baslik"
    >
      {/* tabIndex -1: "Kampanya listesine atla" bağlantısı odağı buraya taşır */}
      <h2 id="kampanyalar-baslik" className="visually-hidden" tabIndex={-1}>
        Kampanyalar
      </h2>
      <p className="visually-hidden" role="status" aria-live="polite">
        {statusText(campaigns.length, shown.length)}
      </p>
      <div className="campaign-grid__cells" data-prerendered={prerendered || undefined}>
        {campaigns.length === 0 ? (
          <EmptyState onReset={onReset} hasFilters={hasFilters} />
        ) : (
          <>
            {shown.map((c, i) => (
              <CampaignCard
                key={c.id}
                campaign={c}
                index={i}
                now={now}
                featured={i === 0}
                span={spans[i]}
              />
            ))}
            {campaigns.length > COLLAPSED && (
              <MoreToggle
                expanded={expanded}
                hidden={campaigns.length - COLLAPSED}
                onToggle={() => setExpanded((v) => !v)}
              />
            )}
          </>
        )}
      </div>
    </section>
  )
}
