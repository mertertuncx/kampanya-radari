import { useMemo } from 'react'
import { useInView } from '../hooks/useInView.js'
import { partnersOf } from '../lib/partners.js'
import { safeHttpUrl } from '../lib/safe-url.js'
import './PartnerStrip.css'

/**
 * İş birlikleri — kampanyalarda adı geçen partner firmalar (banka/platform/marka).
 * Küçük, kompakt bir çip şeridi: her çip gerçek bir kampanyaya dayanır ve o
 * kampanyanın kaynağına bağlanır (doğrulanabilir, uydurma yok). Partner yoksa
 * (ör. örnek veri) bölüm hiç çizilmez. Görünür alana girince kademeli belirir.
 * @param {{ campaigns: Array }} props
 */
export default function PartnerStrip({ campaigns }) {
  const [ref, inView] = useInView()
  const partners = useMemo(() => partnersOf(campaigns), [campaigns])
  if (partners.length === 0) return null

  return (
    <section
      className="partners"
      aria-labelledby="partners-title"
      ref={ref}
      data-reveal={inView}
    >
      <div className="container partners__inner">
        <header className="partners__head">
          <p className="partners__eyebrow label">İş birlikleri</p>
          <h2 id="partners-title" className="partners__title">
            Kampanya partnerleri
          </h2>
          <p className="partners__lede">
            Kampanyalarda iş birliği yapılan firmalar — her biri gerçek bir
            kampanyada adı geçtiği için listede.
          </p>
        </header>

        <ul className="partners__list">
          {partners.map((p, i) => {
            const via =
              p.insurers.length === 1 ? p.insurers[0] : `${p.insurers.length} şirket`
            const href = safeHttpUrl(p.sampleUrl)
            const body = (
              <>
                <span className="partner__kind">{p.kind}</span>
                <span className="partner__name">{p.name}</span>
                <span className="partner__via">{via}</span>
                {p.count > 1 && (
                  <span className="partner__n mono" aria-hidden="true">
                    ×{p.count}
                  </span>
                )}
              </>
            )
            return (
              <li
                className="partners__cell"
                key={p.slug}
                style={{ '--i': Math.min(i, 11) }}
              >
                {href ? (
                  <a className="partner" href={href} target="_blank" rel="noopener noreferrer">
                    {body}
                    <span className="visually-hidden"> — kampanya kaynağını aç (yeni sekme)</span>
                  </a>
                ) : (
                  <span className="partner">{body}</span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
