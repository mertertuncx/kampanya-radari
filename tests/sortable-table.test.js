import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import SortableTable from '../src/components/resmi/SortableTable.jsx'

// Bileşen saf Node'da SSR ile çizilir (jsdom yok): mobil açıcının yeri, aria
// bağları ve kısa başlık parçaları işaretlemeden doğrulanır.
const COLS = [
  { key: 'short', label: 'Şirket', sticky: true, priority: true },
  { key: 'participants', label: 'Katılımcı', numeric: true, priority: true },
  {
    key: 'voluntaryFund',
    label: 'Gönüllü BES fonu (EGM)',
    shortLabel: 'BES fonu (EGM)',
    numeric: true,
    priority: true,
  },
  { key: 'voluntaryShare', label: 'Sektör payı (EGM)', shortLabel: 'payı (EGM)', numeric: true, priority: true },
  { key: 'retirees', label: 'Emekli', numeric: true },
  { key: 'contracts', label: 'Sözleşme', numeric: true },
  { key: 'note', label: 'Not', csvOnly: true },
]

const ROWS = [
  { _key: 'a', short: 'AgeSA', participants: 10, voluntaryFund: 5, voluntaryShare: 0.1, retirees: 1, contracts: 2 },
  { _key: 'b', short: 'Allianz', participants: 30, voluntaryFund: 7, voluntaryShare: 0.2, retirees: 3, contracts: 4 },
]

const render = (props) =>
  renderToStaticMarkup(createElement(SortableTable, { columns: COLS, rows: ROWS, label: 'Test tablosu', ...props }))

/** Etiketsiz düz metin (erişilebilir ad yaklaşığı: aria-hidden içerik hariç). */
const plain = (html) => html.replace(/<span[^>]*aria-hidden="true"[^>]*>.*?<\/span>/g, '').replace(/<[^>]+>/g, '')

describe('SortableTable — mobil açıcı baş (sticky) hücrede', () => {
  it('ayrı "Detay" başlık/sütunu çizmez; başlık sayısı = görünür kolon sayısı', () => {
    const html = render()
    const thead = html.match(/<thead>.*<\/thead>/s)[0]
    expect((thead.match(/<th[ >]/g) || []).length).toBe(6) // csvOnly hariç
    expect(html).not.toContain('Detay')
    expect(html).not.toContain('dtable__exp-h')
  })

  it('açıcı düğme her satırın baş hücresinde, aria-expanded/aria-controls ile', () => {
    const html = render()
    const bodyRows = html.match(/<tr>(?:(?!<\/tr>).)*<\/tr>/gs).filter((r) => r.includes('<td'))
    expect(bodyRows).toHaveLength(2)
    for (const tr of bodyRows) {
      const firstTd = tr.match(/<td[^>]*>.*?<\/td>/s)[0]
      expect(firstTd).toContain('data-sticky="true"')
      expect(firstTd).toMatch(/<button[^>]*class="dtable__exp-btn"/)
      expect(firstTd).toContain('aria-expanded="false"')
    }
    // aria-controls → var olan detay satırının id'si
    const ids = [...html.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1])
    expect(ids).toHaveLength(2)
    for (const id of ids) expect(html).toContain(`<tr id="${id}" class="dtable__detail"`)
  })

  it('düğme adı satırı ve gizli alan sayısını söyler (csvOnly sayılmaz)', () => {
    const html = render()
    expect(html).toContain('aria-label="Allianz — 2 alan daha"')
    expect(html).toContain('>+2</button>')
  })

  it('kapalı detay satırı içerik çizmez (399 fonluk sekmede gizli düğüm yükü yok)', () => {
    const html = render()
    expect(html).not.toContain('dtable__dl')
    expect(html).toMatch(/<tr id="[^"]+" class="dtable__detail"><\/tr>/)
  })

  it('öncelik şeması yoksa (Sektör) açıcı ve detay satırı çizilmez', () => {
    const cols = [
      { key: 'label', label: 'Gösterge', sticky: true },
      { key: 'value', label: 'Değer' },
    ]
    const html = renderToStaticMarkup(
      createElement(SortableTable, { columns: cols, rows: [{ _key: 's0', label: 'X', value: '1' }], label: 'S' }),
    )
    expect(html).not.toContain('dtable__exp-btn')
    expect(html).not.toContain('dtable__detail')
  })

  it('boş sonuç satırı tüm kolonları kaplar', () => {
    const html = render({ rows: [], emptyText: 'Yok.' })
    expect(html).toMatch(/<td class="dtable__empty" colSpan="6"/i)
  })
})

describe('SortableTable — kısa başlık etiketi (WCAG 2.5.3)', () => {
  const headerButtons = (html) => html.match(/<button type="button" class="dtable__sort">.*?<\/button>/gs)

  it('erişilebilir ad TAM etiket; kısa kısım alt dize olarak görünür kalır', () => {
    const [, , fund, share] = headerButtons(render())
    expect(plain(fund)).toBe('Gönüllü BES fonu (EGM)')
    expect(plain(share)).toBe('Sektör payı (EGM)')
    // Düşen parçalar ayrı sınıfta (dar ekranda görsel gizlenir), kısa kısım düz metin.
    expect(fund).toContain('<span class="dtable__lbl-drop">Gönüllü </span>BES fonu (EGM)')
    expect(share).toContain('<span class="dtable__lbl-drop">Sektör </span>payı (EGM)')
  })

  it('kısa etiket tam etiketin alt dizesi değilse: tam ad okunur, kısa metin aria-hidden', () => {
    const cols = [{ key: 'x', label: 'Toplam fon büyüklüğü', shortLabel: 'Fon', sticky: true }]
    const html = renderToStaticMarkup(createElement(SortableTable, { columns: cols, rows: [], label: 'T' }))
    // "Fon" → "fon" alt dizesi bulunur (TR küçük harf duyarsız) → yedek DEĞİL;
    // ortadaki eşleşmede iki yan da düşen parça olur.
    expect(html).toContain(
      '<span class="dtable__lbl-drop">Toplam </span>fon<span class="dtable__lbl-drop"> büyüklüğü</span>',
    )
    expect(html).not.toContain('dtable__lbl-short')
    const cols2 = [{ key: 'x', label: 'Sektör payı', shortLabel: 'Pay %', sticky: true }]
    const html2 = renderToStaticMarkup(createElement(SortableTable, { columns: cols2, rows: [], label: 'T' }))
    expect(html2).toContain('<span class="dtable__lbl-full">Sektör payı</span>')
    expect(html2).toContain('<span class="dtable__lbl-short" aria-hidden="true">Pay %</span>')
    expect(plain(html2.match(/<button.*?<\/button>/s)[0])).toBe('Sektör payı')
  })

  it('TR büyük/küçük harf: "İ/ı" katlaması doğru eşleşir', () => {
    const cols = [{ key: 'x', label: 'EMEKLİ SAYISI', shortLabel: 'emekli', sticky: true }]
    const html = renderToStaticMarkup(createElement(SortableTable, { columns: cols, rows: [], label: 'T' }))
    expect(html).toContain('EMEKLİ<span class="dtable__lbl-drop"> SAYISI</span>')
  })

  it('shortLabel yoksa etiket tek parça', () => {
    const [first] = headerButtons(render())
    expect(first).toContain('<span class="dtable__lbl">Şirket</span>')
  })
})

describe('SortableTable — sıralama başlangıcı', () => {
  it('initialSort sayısal azalan: büyük katılımcı önce, aria-sort işaretli', () => {
    const html = render({ initialSort: { key: 'participants', dir: 'desc' } })
    expect(html.indexOf('Allianz')).toBeLessThan(html.indexOf('AgeSA'))
    expect(html).toMatch(/<th data-num="true" data-priority="1" aria-sort="descending">/)
  })

  it('metin kolonu artan: Türkçe harmanlama (C < Ç, I < İ, S < Ş), aria-sort="ascending"', () => {
    const names = ['Zurich', 'Şan', 'Sun', 'İz', 'Işık', 'Çağ', 'Cem']
    const rows = names.map((short, i) => ({ _key: `r${i}`, short, participants: i }))
    const html = render({ rows, initialSort: { key: 'short', dir: 'asc' } })
    const order = names
      .map((n) => [n, html.indexOf(`aria-label="${n} — `)])
      .sort((a, b) => a[1] - b[1])
      .map(([n]) => n)
    expect(order).toEqual(['Cem', 'Çağ', 'Işık', 'İz', 'Sun', 'Şan', 'Zurich'])
    expect(html).toMatch(/<th data-sticky="true" data-priority="1" aria-sort="ascending">/)
  })
})
