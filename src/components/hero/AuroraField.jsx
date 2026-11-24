import { useEffect, useRef } from 'react'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import { mountAurora } from './aurora-mount.js'
import './hero.css'

/**
 * Hero "Pulse Nebula" — gerçek 3D parçacık evreni (three.js Points). Seyrek+iri
 * parlak yıldız katmanı (ayrık orblar) + Sosyal Nabız'dan beslenen, tona göre
 * renklenen yörünge akış katmanı. Ortak nabız dalgası (uPulse) her iki katmanı
 * yarıçapa göre dışa titreşimle aydınlatır ("nabız" ritmi). Sürekli yavaş
 * otomatik dönüş (derinlik açığa çıkar) + pointer-parallax. Parçacık yoğunluğu
 * hem `intensity` hem gerçek sosyal gönderi sayısına bağlıdır. Sosyal veri yoksa
 * zarifçe kampanya-yalnız yıldız alanına düşer. (Katmanlar: aurora-layers.js;
 * shader'lar: aurora-shaders.js; renderer + döngü: aurora-mount.js.)
 *
 * LAZY yüklenir; yalnız AuroraBackdrop (reduced-motion DEĞİL + WebGL var +
 * ekran>480 + viewport-yakın + idle) mount eder. Canvas aria-hidden/odaklanamaz;
 * DPR≤2 (dokunmatikte ≤1.5); sekme gizliyken YA DA hero ekran dışındayken RAF
 * durur; WebGL bağlamı kaybolursa tuval söner (poster görünür); cleanup'ta
 * dispose + forceContextLoss. LCP ASLA canvas değil (poster LCP).
 * `animate` false (yazılım rasterleştirici): tek kare + park, paralaks yok.
 *
 * @param {{ intensity?: number, animate?: boolean }} props
 */
export default function AuroraField({ intensity = 0.6, animate = true }) {
  const mountRef = useRef(null)
  const coarse = useMediaQuery('(pointer: coarse)')

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return undefined
    return mountAurora(mount, { intensity: Math.min(1, Math.max(0, intensity)), coarse, animate })
  }, [intensity, coarse, animate])

  return <div className="aurora-mount" ref={mountRef} />
}
