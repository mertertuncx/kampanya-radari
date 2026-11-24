/* ============================================================
   Kampanya Evreni — kare kipi (saf karar, DOM/three.js yok → birim testli).
   Üç yol:
     animasyonlu (donanım GPU, hareket serbest) — her kare zaman ilerler,
       geçişler yumuşak; döngü süreklidir (dönüş değeri önemsiz). DEĞİŞMEDİ.
     reduced-motion — zaman donuk, intro yok, geçişler tek karede hedefe.
     statik (yazılım rasterleştirici: SwiftShader/WARP/llvmpipe, hareket
       serbest) — İLK kare animasyonlu yolun ilk karesiyle AYNI; intro uçuşu
       sınırlı süre (≈2.2 s duvar saati) oynar, bitince zaman donar, geçişler
       tek karede oturur ve döngü park eder (render-loop: `true` = bir kare daha).
   ============================================================ */

/** Animasyonlu karede dt tavanı (sekme dönüşünde sıçrama yok). */
export const FRAME_MAX_DT = 0.05
/** Statik yolda intro karesi dt tavanı: yavaş rasterleştiricide (1–10 kare/s)
 *  intro kare sayısına değil duvar saatine bağlı kalsın (≤ ~9 kare, ~2.2 s). */
export const SETTLE_MAX_DT = 0.25

/**
 * @param {{ reduced: boolean, still: boolean, intro: number, drawn: boolean }} s
 *   still = sürekli döngü YOK (reduced ya da yazılım GPU); intro = 0..1 ilerleme;
 *   drawn = bu sahne en az bir kare çizdi mi
 * @returns {{ live: boolean, snap: boolean, again: boolean, maxDt: number }}
 *   live = zaman/kamera ilerler; snap = yumuşak geçişler tek karede hedefe;
 *   again = döngüden bir kare daha iste (statik yolda intro sürüyor);
 *   maxDt = bu karenin dt tavanı (ilk kare her yolda FRAME_MAX_DT → aynı görüntü)
 */
export function frameMode({ reduced, still, intro, drawn }) {
  const live = !reduced && (!still || intro < 1)
  return {
    live,
    snap: !live,
    again: still && live,
    maxDt: still && drawn ? SETTLE_MAX_DT : FRAME_MAX_DT,
  }
}
