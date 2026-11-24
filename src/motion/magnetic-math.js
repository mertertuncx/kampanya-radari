/**
 * Çekim ofseti, öğenin DÖNÜŞÜMSÜZ merkezinden ölçülür. getBoundingClientRect
 * mevcut translate'i içerir; onu çıkarmazsak T(n+1) = k·(d − T(n)) geri
 * beslemesi oluşur (çekim k/(1+k)'ya düşer, buton salınır). `translate` =
 * şu an UYGULANAN (geçiş ortasında bile hesaplanmış) kayma.
 * @param {{x:number,y:number}} pointer istemci koordinatı
 * @param {{left:number,top:number,width:number,height:number}} rect dönüşümlü kutu
 * @param {{x:number,y:number}} translate uygulanan kayma
 * @param {number} strength
 * @returns {{x:number,y:number}} yeni kayma
 */
export function magneticOffset(pointer, rect, translate, strength) {
  const cx = rect.left + rect.width / 2 - translate.x
  const cy = rect.top + rect.height / 2 - translate.y
  return { x: (pointer.x - cx) * strength, y: (pointer.y - cy) * strength }
}
