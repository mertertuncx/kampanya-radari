import { useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion.js'
import { useMediaQuery } from '../../hooks/useMediaQuery.js'
import CosmosPlaceholder, { CosmosLegend } from './CosmosPlaceholder.jsx'
import { animates3D, webglSupported, webglTier } from './webgl-support.js'
import { mountCosmos } from './cosmos-mount.js'
import './campaign-cosmos.css'

/**
 * "Kampanya Evreni" — GERÇEK 3D konstelasyon (three.js + UnrealBloom). Sigortacı
 * HUB'ları (prosedürel gezegen shader'ları) bir küreye yayılır; boyut =
 * 0.5·katılımcı + 0.5·gönüllü BES fon büyüklüğü (ikisi de EGM — tooltip ve Resmî
 * Veri bölümüyle aynı temel). Kampanya UYDU'ları çevrelerine kümelenir
 * (boyut = ödül, renk = kategori). Sosyal nabız → genişleyen ping halkaları;
 * hub→uydu aurora bağlantı çizgileri boyunca ışık akar. Oto-döner; sürükle-yörünge;
 * işaretçi paralaksı. Hover → cam-tooltip (firma künyesi + 45g nabız sparkline +
 * tema barları / kampanya künyesi), daktilo alt-metni; tıkla → o sigortacıya
 * filtre + görsel odak (diğerleri soluklaşır). Odak UYGULAMANIN filtresini izler
 * (`selectedInsurer`): Toolbar/sıfırla/CoverageNetwork ile filtre değişince 3D
 * odak da değişir, sahne yeniden kurulmaz. DEKORATİF (aria-hidden) gösteri
 * katmanı — erişilebilir sigortacı seçimi CoverageNetwork/Toolbar'da kalır.
 * reduced-motion'da statik yerleşik görünüm (hover/tık çalışır). Yazılım
 * rasterleştiricide (SwiftShader/WARP/llvmpipe — webgl-support.js) aynı ucuz yol:
 * ilk kare + intro animasyonlu yolla aynı, sonra park eder; etkileşimde yeniden
 * çizer. Donanım GPU'da davranış değişmez. Veri yoksa gizlenir.
 *
 * Sağlamlık: render döngüsü yalnız tuval ekranda + sekme görünür + bağlam
 * sağlamken çalışır; WebGL yoksa / renderer kurulamazsa / bağlam geri gelmezse
 * aynı ölçüde statik poster (CosmosPlaceholder) gösterilir, ipucu gizlenir.
 * İmperatif sahne cosmos-mount.js'te (sahne/etkileşim/kare modülleri).
 *
 * @param {{ campaigns: Array, onSelectInsurer?: (insurer:string)=>void,
 *   selectedInsurer?: string|null }} props selectedInsurer = filtrelenen
 *   sigortacının görünen adı (null/'all' = filtre yok). Verilmezse (undefined)
 *   odak sahne-içi kalır (eski davranış: tıkla → odak, boşluğa tıkla → temizle).
 */
export default function CampaignCosmos({ campaigns, onSelectInsurer, selectedInsurer }) {
  const reduced = usePrefersReducedMotion()
  // Dokunmatik (kaba işaretçi): sürükle-yörünge + hover tooltip kapatılır,
  // oto-dönüş + dokun→seç açık kalır, parçacık yoğunluğu düşürülür (pil).
  const coarse = useMediaQuery('(pointer: coarse)')
  const [glFailed, setGlFailed] = useState(false)
  const showPoster = glFailed || !webglSupported()
  // Sürekli döngü yalnız hareket serbest + donanım GPU (oturum boyu sabit, bellekli).
  const animate = animates3D({ reduced, tier: webglTier() })
  const wrapRef = useRef(null)
  // onSelectInsurer'ı ref'te tut → callback kimliği değişince sahne yeniden
  // KURULMASIN (yalnız campaigns/reduced değişince kurulur). Ref commit'ten
  // sonra güncellenir (render sırasında ref'e dokunmak React kuralını çiğner).
  const onSelectRef = useRef(onSelectInsurer)
  // Odak: yeniden kurulumda (reduced/coarse değişimi) güncel filtreyle başlasın.
  const controlled = selectedInsurer !== undefined
  const focusName = selectedInsurer && selectedInsurer !== 'all' ? selectedInsurer : null
  const focusRef = useRef(focusName)
  const sceneRef = useRef(null)
  useEffect(() => {
    onSelectRef.current = onSelectInsurer
    focusRef.current = focusName
  })

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap || showPoster || campaigns.length === 0) return undefined
    const scene = mountCosmos(wrap, {
      campaigns,
      reduced,
      animate,
      coarse,
      onSelect: (name) => onSelectRef.current?.(name),
      onFail: () => setGlFailed(true),
      focus: { controlled, initial: focusRef.current },
    })
    sceneRef.current = scene
    return () => {
      sceneRef.current = null
      scene.dispose()
    }
  }, [campaigns, reduced, animate, coarse, showPoster, controlled])

  // Filtre değişti → yalnız odak güncellenir (sahne yeniden KURULMAZ).
  useEffect(() => {
    if (controlled) sceneRef.current?.setFocus(focusName)
  }, [controlled, focusName])

  if (campaigns.length === 0) return null
  if (showPoster) return <CosmosPlaceholder campaigns={campaigns} unavailable />

  return (
    <div className="cosmos" ref={wrapRef} aria-hidden="true">
      <CosmosLegend />
      {/* Dokunmatikte sürükle/hover kapalı → ipucu dokunuşu anlatır. */}
      <span className="cosmos__hint">
        {coarse ? 'DOKUN · KAMPANYALARINA İN' : 'SÜRÜKLE · ÜZERİNE GEL · TIKLA'}
      </span>
    </div>
  )
}
