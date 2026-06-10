import { useInView } from '../hooks/useInView.js'
import StatCard from './StatCard.jsx'
import './KpiBand.css'

/**
 * "Rakamlarla" ledger bandı — kutusuz, ince çizgiyle sınırlı, küçük-kapital
 * etiketli figür hücreleri. Yalnız gerçek, türetilebilir sayılar (uydurma
 * metrik / trend / sparkline YOK). Baş figür "Aktif kampanya" künyeye taşındı;
 * bu bant kalan beş gerçeği taşır. Hücreler indis numarasıyla (02–06) numaralı.
 * Tüm değerler App'te tüm kampanyalar üzerinden hesaplanıp `stats` ile gelir.
 * @param {{ stats: {
 *   active:number, total:number, endingSoon:number, companies:number,
 *   bes:number, hayat:number,
 *   topInsurer:{insurer:string,count:number}|null,
 *   topType:{label:string,count:number}|null,
 * } }} props
 */
export default function KpiBand({ stats }) {
  const {
    active,
    total,
    endingSoon,
    companies,
    bes,
    hayat,
    topInsurer,
    topType,
    scanned,
  } = stats

  // Count-up temposu hiyerarşiye eşlik eder: lider figür ağır (700ms,
  // tokens.css --dur-count), küçük figürler çevik (320ms, --dur-normal).
  const cells = [
    {
      key: 'aktif',
      kind: 'lead',
      countUp: true,
      countMs: 700,
      value: active,
      label: 'Aktif kampanya',
      sub: `/ ${total} toplam`,
    },
    {
      key: 'soon',
      tone: endingSoon > 0 ? 'gold' : 'muted',
      countUp: true,
      countMs: 320,
      value: endingSoon,
      label: 'Yakında bitiyor',
      sub: '14 gün içinde',
    },
    {
      key: 'firma',
      tone: 'neutral',
      countUp: true,
      countMs: 320,
      value: companies,
      label: 'Firma',
      sub: scanned ? `/ ${scanned} tarandı` : undefined,
    },
    {
      key: 'split',
      tone: 'neutral',
      kind: 'split',
      label: 'BES / Hayat',
      value: (
        <span
          className="kpi-split"
          aria-label={`${bes} BES, ${hayat} Hayat Sigortası`}
        >
          <span className="kpi-split__part" data-cat="bes">
            <i className="kpi-split__dot" data-cat="bes" aria-hidden="true" />
            {bes}
          </span>
          <span className="kpi-split__sep" aria-hidden="true">
            /
          </span>
          <span className="kpi-split__part" data-cat="hayat">
            <i className="kpi-split__dot" data-cat="hayat" aria-hidden="true" />
            {hayat}
          </span>
        </span>
      ),
    },
    topInsurer && {
      key: 'top-insurer',
      tone: 'neutral',
      kind: 'text',
      value: topInsurer.insurer,
      label: 'En çok kampanya',
      sub: `${topInsurer.count} kampanya`,
    },
    topType && {
      key: 'top-type',
      tone: 'teal',
      kind: 'text',
      value: topType.label,
      label: 'Öne çıkan tür',
      sub: `${topType.count} kampanya`,
    },
  ].filter(Boolean)

  const [ref, inView] = useInView()

  return (
    <section
      ref={ref}
      className="ledger"
      data-reveal={inView}
      aria-labelledby="ledger-kicker"
    >
      <h2 id="ledger-kicker" className="label ledger__kicker">
        Rakamlarla · bu derleme
      </h2>
      <div className="ledger__row">
        {cells.map((c, i) => (
          <StatCard
            key={c.key}
            index={String(i + 1).padStart(2, '0')}
            revealIndex={i}
            countUp={c.countUp}
            countMs={c.countMs}
            tone={c.tone}
            kind={c.kind}
            value={c.value}
            label={c.label}
            sub={c.sub}
          />
        ))}
      </div>
    </section>
  )
}
