import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'

// Izgaranın ALTINDAKİ bölümlerin (Resmî veri, partner şeridi) giriş animasyonu son
// karesini TUTMAMALI: `both`/`forwards` biten animasyonu transform tutan "geçerli"
// animasyon olarak bırakır, Chrome o bölümün içindeki her şey için scroll
// anchoring'i kapatır → dipten yukarı çıkarken ertelenmiş (content-visibility)
// kampanya ızgarası açılınca görünüm ~1.4k px sıçrar, klavye odağı ekran dışına
// itilir. Canlı davranış: tests/e2e/scroll-anchoring.spec.js.
// Yorumlar atılır: yorum içindeki `{ … }` örnekleri kural gövdesi sanılmasın.
const css = (path) =>
  readFileSync(new URL(`../src/components/${path}`, import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  )

/** `selector { … animation: … }` kuralının animation kısaltmasını döner. */
function revealAnimation(source, selector) {
  const start = source.indexOf(`${selector} {`)
  expect(start, `${selector} kuralı bulunamadı`).toBeGreaterThan(-1)
  const body = source.slice(start, source.indexOf('}', start))
  const m = /animation:\s*([^;]+);/.exec(body)
  expect(m, `${selector} animation tanımı yok`).not.toBeNull()
  return m[1]
}

describe('below-grid reveal animations do not hold their end state (scroll anchoring stays on)', () => {
  const cases = [
    ['resmi/resmi.css', ".resmi[data-reveal='true'] .resmi__inner"],
    ['PartnerStrip.css', ".partners[data-reveal='true'] .partner"],
  ]
  for (const [file, selector] of cases) {
    it(`${selector} uses fill "backwards" (not both/forwards)`, () => {
      const anim = revealAnimation(css(file), selector)
      expect(anim).toMatch(/\bbackwards\b/)
      expect(anim).not.toMatch(/\b(both|forwards)\b/)
    })
  }

  // Koşarken değişen transform da anchoring'i kapatır: dipte yenileyip ızgara
  // açılırken animasyon sürüyorsa sıçrama olurdu → sarmalayıcı yalnız opacity.
  it('the Resmî section wrapper (ancestor of all its content) animates opacity only', () => {
    const source = css('resmi/resmi.css')
    const name = revealAnimation(source, ".resmi[data-reveal='true'] .resmi__inner").split(/\s+/)[0]
    const start = source.indexOf(`@keyframes ${name} {`)
    expect(start).toBeGreaterThan(-1)
    const frames = source.slice(start, source.indexOf('\n}', start))
    expect(frames).toMatch(/opacity/)
    expect(frames).not.toMatch(/transform|translate|scale|rotate/)
    const hidden = source.slice(source.indexOf(".resmi[data-reveal='false'] .resmi__inner {"))
    expect(hidden.slice(0, hidden.indexOf('}'))).not.toMatch(/transform/)
  })
})

/** `@keyframes name { … }` gövdesi (üst düzey kapanışa kadar). */
function keyframesBody(source, name) {
  const start = source.indexOf(`@keyframes ${name} {`)
  expect(start, `@keyframes ${name} bulunamadı`).toBeGreaterThan(-1)
  return source.slice(start, source.indexOf('\n}', start))
}

/** Bir kuralın gövdesi (ilk `}`'e kadar). */
function ruleBody(source, selector) {
  const start = source.indexOf(`${selector} {`)
  expect(start, `${selector} kuralı bulunamadı`).toBeGreaterThan(-1)
  return source.slice(start, source.indexOf('}', start))
}

// Giriş animasyonu öğenin KENDİ stiline inmeli: `both` + açık `to {opacity:1;
// transform:none}` son kareyi süresiz tutar ve öğenin gerçek bildirimlerini ezer —
// izlemedeki kapsam düğümleri (opacity .72) hiç sönmüyor, hover kalkışı
// (translateY) ölüyordu. Doğru kalıp: fill `backwards` + yalnız `from` (bitiş karesi
// örtük = hesaplanan stil) → bitişte 1 → .72 sıçraması da olmaz.
describe('reveal animations end exactly on the element’s own computed style', () => {
  const cases = [
    ['CoverageNetwork.css', ".coverage[data-reveal='true'] .node"],
    ['OverviewSummary.css', ".ai-overview[data-reveal='true'] .ai-overview__panel"],
  ]
  for (const [file, selector] of cases) {
    it(`${selector}: fill "backwards", implicit end keyframe`, () => {
      const source = css(file)
      const anim = revealAnimation(source, selector)
      expect(anim).toMatch(/\bbackwards\b/)
      expect(anim).not.toMatch(/\b(both|forwards)\b/)
      const frames = keyframesBody(source, anim.trim().split(/\s+/)[0])
      expect(frames).toMatch(/\bfrom\s*\{|\b0%\s*\{/)
      expect(frames, 'açık bitiş karesi gerçek stili maskeler').not.toMatch(/\bto\s*\{|\b100%\s*\{/)
    })
  }

  it('the styles the coverage reveal must not mask still exist (dim + hover lift)', () => {
    const source = css('CoverageNetwork.css')
    const dim = /opacity:\s*([\d.]+)/.exec(ruleBody(source, '.node:not([data-active])'))
    expect(dim, 'izlemedeki düğüm opaklığı').not.toBeNull()
    expect(Number(dim[1])).toBeLessThan(1)
    expect(ruleBody(source, 'button.node:hover')).toMatch(/transform:\s*translateY/)
  })
})
