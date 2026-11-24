import { describe, it, expect } from 'vitest'
import {
  focusLeftToolbar,
  isOutside,
  isStuck,
  scrollDismissStep,
  toolbarMetrics,
  PANEL_SCROLL_CLOSE_PX,
} from '../src/components/app/useFilterPanel.js'

// Basit DOM ağacı taklidi: kök yalnız kendi "çocuklarını" içerir.
const inside = { id: 'select' }
const outside = { id: 'card-link' }
const root = { contains: (n) => n === root || n === inside }

describe('focusLeftToolbar — focusout paneli kapatmalı mı', () => {
  it('odak çubuğun içindeki başka kontrole geçerse kapatmaz (Filtrele → select)', () => {
    expect(focusLeftToolbar({ next: inside, root, pressedInside: false, documentFocused: true })).toBe(false)
  })

  it('odak çubuğun dışına geçerse (Tab ile karta) kapatır — içeride basış olsa bile', () => {
    expect(focusLeftToolbar({ next: outside, root, pressedInside: false, documentFocused: true })).toBe(true)
    expect(focusLeftToolbar({ next: outside, root, pressedInside: true, documentFocused: true })).toBe(true)
  })

  it('panel içinde odaklanamaz yere basınca (alan etiketi / devre dışı çip) relatedTarget yok → kapatmaz', () => {
    expect(focusLeftToolbar({ next: null, root, pressedInside: true, documentFocused: true })).toBe(false)
  })

  it('çubuğun dışında odaklanamaz yere basınca relatedTarget yok → kapatır', () => {
    expect(focusLeftToolbar({ next: null, root, pressedInside: false, documentFocused: true })).toBe(true)
  })

  it('pencere odağını kaybedince (uygulama değiştirme) kapatmaz', () => {
    expect(focusLeftToolbar({ next: null, root, pressedInside: false, documentFocused: false })).toBe(false)
  })

  it('kök yoksa dışarı giden odak kapatır (güvenli varsayılan)', () => {
    expect(focusLeftToolbar({ next: outside, root: null, pressedInside: false, documentFocused: true })).toBe(true)
  })
})

describe('isOutside — dışarı tıklama', () => {
  it('çubuğun dışındaki hedef → true', () => {
    expect(isOutside(outside, root)).toBe(true)
  })

  it('çubuğun içindeki hedef (çip, etiket, Filtrele) → false', () => {
    expect(isOutside(inside, root)).toBe(false)
    expect(isOutside(root, root)).toBe(false)
  })

  it('hedef ya da kök yoksa → false (yanlış kapatma yok)', () => {
    expect(isOutside(null, root)).toBe(false)
    expect(isOutside(outside, null)).toBe(false)
  })
})

describe('isStuck / toolbarMetrics — yapışkan çubuk ölçümü', () => {
  it('kutu üstü sticky top\'a (1px tolerans) eşit ya da üstündeyse yapışık', () => {
    expect(isStuck(60, 60)).toBe(true)
    expect(isStuck(61, 60)).toBe(true)
    expect(isStuck(61.5, 60)).toBe(false)
    expect(isStuck(-400, 60)).toBe(true) // kapsayıcı bitti, çubuk yukarı itildi
  })

  it('sticky top sayı değilse (yapışkan değil) yapışık sayılmaz', () => {
    expect(isStuck(0, Number.NaN)).toBe(false)
    expect(toolbarMetrics({ scrollY: 500, rectTop: 0, stickyTop: Number.NaN })).toEqual({
      scrollY: 500,
      stuck: false,
      stickY: null,
    })
  })

  it('akıştayken yapışacağı scrollY = scrollY + kutu üstü − sticky top', () => {
    expect(toolbarMetrics({ scrollY: 6651, rectTop: 350, stickyTop: 60 })).toEqual({
      scrollY: 6651,
      stuck: false,
      stickY: 6941,
    })
  })

  it('yapışıkken akıştaki yer okunamaz → stickY null', () => {
    expect(toolbarMetrics({ scrollY: 7176, rectTop: 60, stickyTop: 60 })).toEqual({
      scrollY: 7176,
      stuck: true,
      stickY: null,
    })
  })
})

describe('scrollDismissStep — kaydırma paneli ne zaman kapatır', () => {
  const armed = (startY, wasStuck, stickY = null) => ({ startY, wasStuck, stickY })

  it('kurulmadan önce (startY null) hiçbir kaydırma kapatmaz', () => {
    const r = scrollDismissStep(armed(null, false), { scrollY: 5000, stuck: true })
    expect(r.close).toBe(false)
    expect(r.startY).toBeNull()
  })

  it('çubuk yapışıkken eşiği aşan kaydırma kapatır', () => {
    expect(scrollDismissStep(armed(1000, true), { scrollY: 1000 + PANEL_SCROLL_CLOSE_PX + 1, stuck: true }).close).toBe(true)
    expect(scrollDismissStep(armed(1000, true), { scrollY: 1000 - PANEL_SCROLL_CLOSE_PX - 1, stuck: true }).close).toBe(true)
  })

  it('çubuk yapışıkken eşik içindeki kaydırma kapatmaz', () => {
    expect(scrollDismissStep(armed(1000, true), { scrollY: 1000 + PANEL_SCROLL_CLOSE_PX, stuck: true }).close).toBe(false)
  })

  it('çubuk akıştayken (yapışmamış) kaydırma kapatmaz, tabanı taşır ve yapışma noktasını saklar', () => {
    const r = scrollDismissStep(armed(100, false, 700), { scrollY: 400, stuck: false, stickY: 690 })
    expect(r).toEqual({ startY: 400, wasStuck: false, stickY: 690, close: false })
  })

  it('akıştan yapışığa TEK olayda eşiği aşan sıçrama (PageDown/End) aynı adımda kapatır', () => {
    expect(scrollDismissStep(armed(100, false, 200), { scrollY: 600, stuck: true }).close).toBe(true)
  })

  it('akıştan yapışığa geçişte yapışma noktasını eşik kadar aşmayan sıçrama kapatmaz; taban yapışma noktasıdır', () => {
    const stuckNow = scrollDismissStep(armed(100, false, 200), { scrollY: 260, stuck: true })
    expect(stuckNow).toEqual({ startY: 200, wasStuck: true, stickY: 200, close: false })
    expect(scrollDismissStep(stuckNow, { scrollY: 200 + PANEL_SCROLL_CLOSE_PX, stuck: true }).close).toBe(false)
    expect(scrollDismissStep(stuckNow, { scrollY: 200 + PANEL_SCROLL_CLOSE_PX + 1, stuck: true }).close).toBe(true)
  })

  it('gözden geçirme senaryosu: araç çubuğu üstü 350px\'teyken PageDown (6651 → 7176) kapatır', () => {
    const arm = toolbarMetrics({ scrollY: 6651, rectTop: 350, stickyTop: 60 })
    const s = armed(arm.scrollY, arm.stuck, arm.stickY)
    const jump = toolbarMetrics({ scrollY: 7176, rectTop: 60, stickyTop: 60 })
    expect(scrollDismissStep(s, jump).close).toBe(true) // 7176 − 6941 = 235px örtüldü
  })

  it('panel açıkken üstteki yerleşim kayarsa (font takası) akıştaki kaydırma olayı yapışma noktasını TAZELER', () => {
    // Canlı ölçüm (Pixel 7, çubuk akışta ortalı): takas çubuğu görünümde +32 px iter,
    // scroll anchoring scrollY'yi +17.6 öteler → TEK scroll olayı; yapışma noktası 6879 → 6929.
    const arm = toolbarMetrics({ scrollY: 6573, rectTop: 366, stickyTop: 60 })
    const swap = toolbarMetrics({ scrollY: 6590.6, rectTop: 398.4, stickyTop: 60 })
    const s = scrollDismissStep(armed(arm.scrollY, arm.stuck, arm.stickY), swap)
    expect(s.stickY).toBeCloseTo(6929, 5)
    // Yeni noktayı 110 px aşan sıçrama eşik içinde (eski taban 6879 olsaydı 160 → kapanırdı)
    expect(scrollDismissStep(s, { scrollY: 6929 + 110, stuck: true }).close).toBe(false)
    expect(scrollDismissStep(s, { scrollY: 6929 + PANEL_SCROLL_CLOSE_PX + 1, stuck: true }).close).toBe(true)
  })

  it('yapışma noktası bilinmiyorsa geçiş anındaki konum taban olur (kapatmaz)', () => {
    const r = scrollDismissStep(armed(100, false), { scrollY: 5000, stuck: true })
    expect(r).toEqual({ startY: 5000, wasStuck: true, stickY: null, close: false })
  })

  it('bayat yapışma noktası şimdiki konumu aşıyorsa şimdiki konum taban olur (kapatmaz)', () => {
    const r = scrollDismissStep(armed(100, false, 900), { scrollY: 600, stuck: true })
    expect(r).toEqual({ startY: 600, wasStuck: true, stickY: 900, close: false })
  })

  it('akıştan yapışığa odak kaydırması (Tab ile çipe) eşiği aşsa da kapatmaz; taban o andan ölçülür', () => {
    const stuckNow = scrollDismissStep(armed(100, false, 200), { scrollY: 600, stuck: true, focusScroll: true })
    expect(stuckNow).toEqual({ startY: 600, wasStuck: true, stickY: 200, close: false })
    expect(scrollDismissStep(stuckNow, { scrollY: 600 + PANEL_SCROLL_CLOSE_PX, stuck: true }).close).toBe(false)
    expect(scrollDismissStep(stuckNow, { scrollY: 600 + PANEL_SCROLL_CLOSE_PX + 1, stuck: true }).close).toBe(true)
  })

  it('yapışıkken odak kaydırması birikeni sayılmaz, tabanı taşır', () => {
    const r = scrollDismissStep(armed(1000, true), { scrollY: 1000 + 3 * PANEL_SCROLL_CLOSE_PX, stuck: true, focusScroll: true })
    expect(r).toEqual({ startY: 1000 + 3 * PANEL_SCROLL_CLOSE_PX, wasStuck: true, stickY: null, close: false })
  })

  it('yapışıktan akışa geri dönüş kapatmaz (panel artık içeriği örtmüyor)', () => {
    const r = scrollDismissStep(armed(1000, true), { scrollY: 0, stuck: false, stickY: 640 })
    expect(r).toEqual({ startY: 0, wasStuck: false, stickY: 640, close: false })
  })

  it('girdiyi değiştirmez (saf)', () => {
    const s = Object.freeze(armed(10, false, 200))
    expect(() => scrollDismissStep(s, { scrollY: 500, stuck: true })).not.toThrow()
    expect(() => scrollDismissStep(s, { scrollY: 150, stuck: false, stickY: 210 })).not.toThrow()
    expect(s).toEqual({ startY: 10, wasStuck: false, stickY: 200 })
  })
})
