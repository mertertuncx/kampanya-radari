import { describe, it, expect } from 'vitest'
import {
  AI_OVERVIEW_MAX_AGE_DAYS,
  STALE_DATA_DAYS,
  buildLiveModel,
  canCountRecentStarts,
  topRewardLabel,
  freshnessOf,
  insurerNameBySlug,
  liveFilterIndex,
  orderForGrid,
} from '../src/lib/live-model.js'
import { ENDING_SOON_DAYS } from '../src/lib/card-status.js'
import { safeHttpUrl } from '../src/lib/safe-url.js'
import { csvCell, buildCsv } from '../src/lib/csv.js'
import {
  withAblative,
  withDative,
  withPossessive,
  withPossessiveAccusative,
} from '../src/lib/tr-suffix.js'

// 2026-11-11 12:00 İstanbul
const NOW = new Date('2026-11-11T09:00:00Z')

const camp = (over = {}) => ({
  id: over.id ?? 'x',
  insurer: 'Test Hayat',
  insurerSlug: 'test',
  category: 'bes',
  title: 'Kampanya',
  sourceUrl: 'https://example.com/k',
  sourceName: 'example.com',
  ...over,
})

describe('freshnessOf — veri tazeliği', () => {
  it('eşikler adlandırılmış sabitlerdir', () => {
    expect(STALE_DATA_DAYS).toBe(2)
    expect(AI_OVERVIEW_MAX_AGE_DAYS).toBe(7)
  })
  it('127 gün önceki veri bayat; AI özeti gösterilmez', () => {
    const f = freshnessOf('2026-07-07T05:37:18.670Z', NOW)
    expect(f.ageDays).toBe(127)
    expect(f.isStale).toBe(true)
    expect(f.canShowAiOverview).toBe(false)
  })
  // Eşikler TR takvim günüyle: D günü derleme D+2 sonuna dek taze, D+3'te bayat;
  // AI paragrafı D+7 sonuna dek, D+8'de gizli. Sınır TR gece yarısı = 21:00Z.
  it('bayatlık sınırı TR gece yarısıdır (D+2 23:59 taze, D+3 00:01 bayat)', () => {
    const gen = '2026-11-08T20:00:00Z' // 8 Kas 23:00 TR
    expect(freshnessOf(gen, new Date('2026-11-10T20:59:00Z')).isStale).toBe(false) // 10 Kas 23:59
    const f = freshnessOf(gen, new Date('2026-11-10T21:01:00Z')) // 11 Kas 00:01 TR (49 sa geçti)
    expect(f).toEqual({ ageDays: 3, isStale: true, canShowAiOverview: true })
  })
  it('AI paragrafı D+7 sonuna dek görünür, D+8 TR gününde gizlenir', () => {
    const gen = '2026-11-01T05:00:00Z' // 1 Kas 08:00 TR
    expect(freshnessOf(gen, new Date('2026-11-08T20:59:00Z')).canShowAiOverview).toBe(true) // 8 Kas 23:59
    expect(freshnessOf(gen, new Date('2026-11-08T21:01:00Z')).canShowAiOverview).toBe(false) // 9 Kas 00:01
  })
  it('1 günlük veri taze; AI özeti gösterilir', () => {
    const f = freshnessOf('2026-11-10T08:00:00Z', NOW)
    expect(f).toEqual({ ageDays: 1, isStale: false, canShowAiOverview: true })
  })
  it('generatedAt yok (örnek veri) → yaş bilinmez, bayat sayılmaz, AI yok', () => {
    expect(freshnessOf(null, NOW)).toEqual({
      ageDays: null,
      isStale: false,
      canShowAiOverview: false,
    })
  })
})

describe('canCountRecentStarts — "bu ay başladı" yalnız taze anlık görüntüde bilinir', () => {
  it('bayat veri (Temmuz derlemesi, Kasım ziyareti) → başlangıç sayacı bilinemez', () => {
    expect(canCountRecentStarts(freshnessOf('2026-07-07T05:37:18.670Z', NOW))).toBe(false)
  })
  it('taze veri → sayılabilir', () => {
    expect(canCountRecentStarts(freshnessOf('2026-11-10T08:00:00Z', NOW))).toBe(true)
  })
  it('tazelik bilinmiyor (örnek veri / prop yok) → sayılabilir (bayat iddiası yok)', () => {
    expect(canCountRecentStarts(freshnessOf(null, NOW))).toBe(true)
    expect(canCountRecentStarts(null)).toBe(true)
  })
})

describe('computeStats — bitişi yakın sayacı kart eşiğiyle aynı', () => {
  it('endingSoon, kartın "N gün kaldı" eşiğini (ENDING_SOON_DAYS) kullanır', () => {
    const ends = (days) => {
      const d = new Date(NOW.getTime() + days * 86_400_000)
      return d.toISOString().slice(0, 10)
    }
    const live = [
      camp({ id: 'a', startDate: '2026-11-01', endDate: ends(ENDING_SOON_DAYS) }),
      camp({ id: 'b', startDate: '2026-11-01', endDate: ends(ENDING_SOON_DAYS + 1) }),
    ]
    expect(buildLiveModel({ campaigns: live }, NOW).stats.endingSoon).toBe(1)
  })
})

describe('buildLiveModel — render-anı süre ayrımı', () => {
  const campaigns = [
    camp({ id: 'gecmis', startDate: '2026-07-01', endDate: '2026-07-31', reward: '₺100.000 çekiliş' }),
    camp({ id: 'yalniz-bitis-gecmis', endDate: '2026-09-30', category: 'hayat' }),
    camp({ id: 'aktif', startDate: '2026-11-01', endDate: '2026-12-31', reward: '₺2.000 ek katkı' }),
    camp({ id: 'yakinda', startDate: '2026-12-01', endDate: '2027-01-31', insurer: 'Öbür AŞ', insurerSlug: 'obur' }),
    camp({ id: 'tarihsiz', category: 'marka' }),
  ]
  const archived = [camp({ id: 'eski-arsiv', endDate: '2026-05-01' })]
  const model = buildLiveModel({ campaigns, archived, payloadFacts: { totalSources: 22 } }, NOW)

  it('süresi dolanlar (yalnız bitişi bilinen dahil) canlı kümeden çıkar', () => {
    expect(model.live.map((c) => c.id)).toEqual(['aktif', 'yakinda', 'tarihsiz'])
    expect(model.expired.map((c) => c.id)).toEqual(['gecmis', 'yalniz-bitis-gecmis'])
  })
  it('arşiv = payload arşivi + şimdi dolanlar (bitiş azalan)', () => {
    expect(model.archive.map((c) => c.id)).toEqual(['yalniz-bitis-gecmis', 'gecmis', 'eski-arsiv'])
  })
  it('KPI\'lar canlı kümeden: aktif = başlamış ve dolmamış', () => {
    expect(model.stats.active).toBe(2) // aktif + tarihsiz (yakında sayılmaz)
    expect(model.stats.total).toBe(3)
    expect(model.stats.companies).toBe(2)
    expect(model.stats.hayat).toBe(0)
    expect(model.stats.marka).toBe(1)
    expect(model.stats.scanned).toBe(22)
  })
  it('en yüksek ₺ ödül süresi dolmuş kampanyadan gelmez', () => {
    expect(model.stats.topReward?.amount).toBe(2000)
  })
  it('girdiyi değiştirmez', () => {
    const snap = JSON.stringify(campaigns)
    buildLiveModel({ campaigns, archived }, NOW)
    expect(JSON.stringify(campaigns)).toBe(snap)
  })
})

describe('orderForGrid — ızgara sırası', () => {
  it('geçerli (yeni başlayan önce) → yakında (en yakın önce) → başlangıçsız', () => {
    const list = [
      camp({ id: 'tarihsiz' }),
      camp({ id: 'yakinda-gec', startDate: '2027-01-10', endDate: '2027-02-01' }),
      camp({ id: 'eski', startDate: '2026-01-01', endDate: '2026-12-31' }),
      camp({ id: 'yakinda-erken', startDate: '2026-12-01', endDate: '2027-02-01' }),
      camp({ id: 'yeni', startDate: '2026-11-05', endDate: '2026-12-31' }),
    ]
    expect(orderForGrid(list, NOW).map((c) => c.id)).toEqual([
      'yeni',
      'eski',
      'yakinda-erken',
      'yakinda-gec',
      'tarihsiz',
    ])
  })
})

describe('insurerNameBySlug / liveFilterIndex — slug tabanlı seçim', () => {
  it('kayıt-defteri adı ≠ kampanya adı: slug kampanyadaki ada çevrilir', () => {
    const map = insurerNameBySlug([camp({ insurer: 'Allianz Türkiye', insurerSlug: 'allianz' })])
    expect(map.get('allianz')).toBe('Allianz Türkiye')
    expect(map.has('axa')).toBe(false)
  })
  it('bir slug iki adla geçerse en çok kampanyalı ad seçilir', () => {
    const map = insurerNameBySlug([
      camp({ id: 'a', insurer: 'B Ad', insurerSlug: 's' }),
      camp({ id: 'b', insurer: 'A Ad', insurerSlug: 's' }),
      camp({ id: 'c', insurer: 'B Ad', insurerSlug: 's' }),
    ])
    expect(map.get('s')).toBe('B Ad')
  })
  it('dizin kategori/firma/tür kümelerini taşır ("diger" tür hariç)', () => {
    const idx = liveFilterIndex([camp({ type: 'diger' }), camp({ category: 'marka', type: 'indirim' })])
    expect([...idx.categories]).toEqual(['bes', 'marka'])
    expect([...idx.types]).toEqual(['indirim'])
    expect(idx.insurers.has('Test Hayat')).toBe(true)
  })
})

describe('safeHttpUrl — dış bağlantı kapısı', () => {
  it('http/https geçer', () => {
    expect(safeHttpUrl('https://a.com/x')).toBe('https://a.com/x')
    expect(safeHttpUrl('http://a.com')).toBe('http://a.com')
  })
  it('javascript:/data:/göreli/bozuk/boş → null', () => {
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull()
    expect(safeHttpUrl('data:text/html,<b>')).toBeNull()
    expect(safeHttpUrl('/kampanya')).toBeNull()
    expect(safeHttpUrl('ht!tp://')).toBeNull()
    expect(safeHttpUrl('')).toBeNull()
    expect(safeHttpUrl(null)).toBeNull()
    expect(safeHttpUrl(42)).toBeNull()
  })
})

describe('csvCell — formül enjeksiyonu koruması', () => {
  it('= + - @ ile başlayan metin tek tırnakla nötrlenir', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+1')).toBe(`"'+1"`)
    expect(csvCell('-2+3')).toBe(`"'-2+3"`)
    expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`)
  })
  it('sayı tipindeki negatif değer formül sayılmaz (tırnaksız işaret korunur)', () => {
    expect(csvCell(-12.4)).toBe('"-12,4"')
  })
  it('null → boş; çift tırnak kaçışlanır', () => {
    expect(csvCell(null)).toBe('""')
    expect(csvCell('a"b')).toBe('"a""b"')
  })
  it('buildCsv başlık + satır; csv() dönüştürücüsü uygulanır', () => {
    const cols = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B', csv: (v) => v * 2 }]
    expect(buildCsv(cols, [{ a: '=x', b: 2 }])).toBe(`"A";"B"\n"'=x";"4"`)
  })
})

describe('buildCsv — Türkçe bölgesel ayarlı Excel (liste ayırıcı ";", ondalık ",")', () => {
  const cols = [
    { key: 'name', label: 'Şirket' },
    { key: 'share', label: 'Pay' },
  ]
  it('hücreleri ";" ile ayırır → TR Excel çift tıkta sütunlara böler', () => {
    const csv = buildCsv(cols, [{ name: 'AgeSA', share: 21.79820044398429 }])
    expect(csv.split('\n')[1]).toBe('"AgeSA";"21,79820044398429"')
  })
  it('ondalık ayırıcı virgüldür; binlik ayırıcı yazılmaz (1.234 → 1234 sanılmaz)', () => {
    expect(csvCell(52.42)).toBe('"52,42"')
    expect(csvCell(18080000)).toBe('"18080000"')
    expect(csvCell(2412861087217.2295)).toBe('"2412861087217,2295"')
    expect(csvCell(1e-7)).toBe('"0,0000001"')
  })
  it('metin hücresindeki nokta olduğu gibi kalır (yalnız sayı tipi çevrilir)', () => {
    expect(csvCell('2.33')).toBe('"2.33"')
  })
  it('sonlu olmayan sayı (NaN/Infinity) boş hücredir — "NaN" yazılmaz', () => {
    expect(csvCell(Number.NaN)).toBe('""')
    expect(csvCell(Number.POSITIVE_INFINITY)).toBe('""')
  })
  it('ayırıcı ve ondalık seçeneği açıkça verilebilir (ör. en-US)', () => {
    const csv = buildCsv(cols, [{ name: 'X', share: 1.5 }], { delimiter: ',', decimal: '.' })
    expect(csv).toBe('"Şirket","Pay"\n"X","1.5"')
  })
})

describe('tr-suffix — sayıdan sonra Türkçe ek', () => {
  it('iyelik eki okunuşun son sözcüğüne uyar', () => {
    expect(withPossessive(6)).toBe("6'sı")
    expect(withPossessive(8)).toBe("8'i")
    expect(withPossessive(2)).toBe("2'si")
    expect(withPossessive(10)).toBe("10'u")
    expect(withPossessive(14)).toBe("14'ü")
    expect(withPossessive(40)).toBe("40'ı")
    expect(withPossessive(100)).toBe("100'ü")
    expect(withPossessive(0)).toBe("0'ı")
  })
  it('yönelme / ayrılma ekleri metnin son sayısına uyar (tarih sonları)', () => {
    expect(withDative('31 Ara 2026')).toBe("31 Ara 2026'ya")
    expect(withDative('15 Eki 2025')).toBe("15 Eki 2025'e")
    expect(withDative('1 Oca 2030')).toBe("1 Oca 2030'a")
    expect(withAblative('1 Haz 2026')).toBe("1 Haz 2026'dan")
    expect(withAblative('3 Mar 2025')).toBe("3 Mar 2025'ten")
    expect(withAblative('9 Şub 2027')).toBe("9 Şub 2027'den")
    expect(withAblative('metin')).toBe('metin')
  })
  it('iyelik + belirtme', () => {
    expect(withPossessiveAccusative(14)).toBe("14'ünü")
    expect(withPossessiveAccusative(6)).toBe("6'sını")
    expect(withPossessiveAccusative(8)).toBe("8'ini")
  })
})

describe('topRewardLabel — çekiliş ödülü garantili kazanç gibi sunulmaz', () => {
  it('çekiliş türündeki en yüksek ₺ ödül etikette "çekiliş" der', () => {
    expect(topRewardLabel({ amount: 50000, type: 'cekilis' })).toBe('en yüksek ödül · çekiliş')
  })
  it('garantili türler (ek katkı/hediye/…) düz etiket', () => {
    expect(topRewardLabel({ amount: 3000, type: 'ek-katki' })).toBe('en yüksek ödül')
    expect(topRewardLabel({ amount: 3000 })).toBe('en yüksek ödül')
  })
})
