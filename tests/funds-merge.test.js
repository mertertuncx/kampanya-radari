import { describe, it, expect } from 'vitest'
import {
  mergeFundRow,
  fallbackMeta,
  hasNoReturns,
  buildFundPayloads,
  applyMeta,
  carriedGate,
  buildRows,
  fundsPublishBlock,
  MAX_CARRIED_RATIO,
} from '../scripts/funds-merge.mjs'

const zeroReturns = { r1a: 0, r3a: 0, r6a: 0, ytd: 0, r1y: 0, r3y: 0, r5y: 0 }
const real = { r1a: 1.6, r3a: 19.6, r6a: 17.7, ytd: 17.9, r1y: 39.7, r3y: 190.8, r5y: 534.5 }
const row = (over = {}) => ({ code: 'ABE', slug: 'anadolu-hayat', fundSize: 1e10, investors: 215_681, ...real, ...over })

describe('mergeFundRow — TEFAS tümü-sıfır boşluğu', () => {
  it('tümü-sıfır getiri ve 0 yatırımcı önceki yayından taşınır, işaretlenir', () => {
    const { row: out, carried } = mergeFundRow(
      row({ ...zeroReturns, investors: 0 }),
      row(),
      { today: '2026-07-07', prevAsOf: '2026-07-06' },
    )
    expect(out.r1y).toBe(39.7)
    expect(out.investors).toBe(215_681)
    expect(carried).toEqual(['investors', 'returns'])
    expect(out.carriedAsOf).toBe('2026-07-06')
  })
  it('taşınamıyorsa (önceki yok/çok eski) getiri null olur — ASLA sahte 0', () => {
    const { row: out } = mergeFundRow(row({ ...zeroReturns, investors: 0 }), undefined, {
      today: '2026-07-07',
    })
    expect(out.r1y).toBeNull()
    expect(out.investors).toBeNull()
    const old = mergeFundRow(row({ ...zeroReturns }), row(), {
      today: '2026-09-30',
      prevAsOf: '2026-07-06',
    })
    expect(old.row.r1y).toBeNull()
  })
  it('zincirleme taşımada yaş ilk taşıma gününden ölçülür', () => {
    const prevCarried = row({ carried: ['returns'], carriedAsOf: '2026-06-01' })
    const { row: out } = mergeFundRow(row({ ...zeroReturns }), prevCarried, {
      today: '2026-07-07',
      prevAsOf: '2026-07-06',
    })
    expect(out.r1y).toBeNull()
  })
  it('sağlıklı satır olduğu gibi kalır; girdi değişmez', () => {
    const fresh = row()
    const { row: out, carried } = mergeFundRow(fresh, row({ r1y: 1 }), {
      today: '2026-07-07',
      prevAsOf: '2026-07-06',
    })
    expect(carried).toEqual([])
    expect(out.r1y).toBe(39.7)
    expect(out.carried).toBeUndefined()
    expect(out).not.toBe(fresh)
  })
  it('hasNoReturns', () => {
    expect(hasNoReturns(zeroReturns)).toBe(true)
    expect(hasNoReturns({ ...zeroReturns, r5y: 3 })).toBe(false)
  })
})

describe('fallbackMeta / buildFundPayloads', () => {
  it('EGM meta yoksa önceki kurucu eşlemesi korunur', () => {
    const out = fallbackMeta({ code: 'HHM', slug: 'katilim' }, { slug: 'qnb-emeklilik', founder: 'X A.Ş.' })
    expect(out.slug).toBe('qnb-emeklilik')
    expect(out.founder).toBe('X A.Ş.')
  })
  it('paketler deterministik ve taşınan sayısını raporlar', () => {
    const rows = [row({ code: 'B' }), row({ code: 'A', carried: ['returns'] })]
    const { payload, tablePayload } = buildFundPayloads(rows, {
      generatedAt: 'g',
      asOf: '2026-07-07',
      source: {},
    })
    expect(tablePayload.funds.map((f) => f.code)).toEqual(['A', 'B'])
    expect(payload.carriedCount).toBe(1)
    expect(payload.byInsurer['anadolu-hayat'].fundCount).toBe(2)
  })
})

describe('büyüklük + yatırımcı aynı kuralla — asla 0 (bulgu #28)', () => {
  it('büyüklük 0 + yatırımcı 0 + taşınamaz → İKİSİ de null (biri null, diğeri 0 değil)', () => {
    const { row: out } = mergeFundRow(row({ ...zeroReturns, fundSize: 0, investors: 0 }), undefined, { today: '2026-07-07' })
    expect(out.fundSize).toBeNull()
    expect(out.investors).toBeNull()
  })
  it('önceki satır da sıfırsa (taşınacak değer yok) yine null', () => {
    const zero = row({ ...zeroReturns, fundSize: 0, investors: 0 })
    const { row: out, carried } = mergeFundRow(zero, zero, { today: '2026-07-07', prevAsOf: '2026-07-06' })
    expect([out.fundSize, out.investors, out.r1y]).toEqual([null, null, null])
    expect(carried).toEqual([])
  })
  it('büyüklük bilinmiyorken önceki pozitif yatırımcı taşınır', () => {
    const { row: out, carried } = mergeFundRow(row({ fundSize: 0, investors: 0 }), row(), {
      today: '2026-07-07',
      prevAsOf: '2026-07-06',
    })
    expect(out.fundSize).toBe(1e10)
    expect(out.investors).toBe(215_681)
    expect(carried).toEqual(['fundSize', 'investors'])
  })
})

describe('alan başına taşıma günü (bulgu #57)', () => {
  // 07-29 yayını: getiriler 07-01'den taşınmış, yatırımcı 07-29'da TAZE.
  const prev = row({ carried: ['returns'], carriedFrom: { returns: '2026-07-01' }, carriedAsOf: '2026-07-01' })
  it('yalnız yatırımcı eksikken yaşı KENDİ kaynak gününden ölçülür (3 gün → taşınır)', () => {
    const { row: out } = mergeFundRow(row({ investors: 0 }), prev, { today: '2026-08-01', prevAsOf: '2026-07-29' })
    expect(out.investors).toBe(215_681)
    expect(out.carriedFrom).toEqual({ investors: '2026-07-29' })
    expect(out.carriedAsOf).toBe('2026-07-29')
  })
  it('zincirdeki eski grup kendi ilk gününü korur; carriedAsOf en eski gün', () => {
    const { row: out } = mergeFundRow(row({ ...zeroReturns, investors: 0 }), prev, {
      today: '2026-07-30',
      prevAsOf: '2026-07-29',
    })
    expect(out.carriedFrom).toEqual({ investors: '2026-07-29', returns: '2026-07-01' })
    expect(out.carriedAsOf).toBe('2026-07-01')
    // 30 günü aşan grup taşınmaz, taze grup taşınır.
    const late = mergeFundRow(row({ ...zeroReturns, investors: 0 }), prev, { today: '2026-08-02', prevAsOf: '2026-07-29' })
    expect(late.row.r1y).toBeNull()
    expect(late.row.investors).toBe(215_681)
  })
  it('eski biçimli (tek carriedAsOf) satır geriye uyumlu okunur', () => {
    const legacy = row({ carried: ['returns'], carriedAsOf: '2026-06-01' })
    const { row: out } = mergeFundRow(row({ ...zeroReturns, investors: 0 }), legacy, {
      today: '2026-07-07',
      prevAsOf: '2026-07-06',
    })
    expect(out.r1y).toBeNull() // 06-01'den 36 gün
    expect(out.investors).toBe(215_681) // taze 07-06 değeri
  })
})

describe('applyMeta — gider oranı korunur (bulgu #56)', () => {
  const meta = new Map([['ABE', { founder: 'ANADOLU HAYAT EMEKLİLİK A.Ş.', portfolioManager: 'X', faiz: 'Faizli', segment: 'Gönüllü BES' }]])
  const prev = { code: 'ABE', expenseRatio: 6.05, slug: 'anadolu-hayat' }
  it('meta var ama FIGK raporu boş/null → önceki gider oranı', () => {
    const out = applyMeta({ code: 'ABE', slug: null }, { meta, figk: null }, prev)
    expect(out.expenseRatio).toBe(6.05)
    expect(out.founder).toBe('ANADOLU HAYAT EMEKLİLİK A.Ş.')
    expect(out.slug).toBe('anadolu-hayat')
  })
  it('FIGK fonu içermiyor ya da değer okunamadı (null) → önceki gider oranı', () => {
    expect(applyMeta({ code: 'ABE' }, { meta, figk: new Map() }, prev).expenseRatio).toBe(6.05)
    expect(applyMeta({ code: 'ABE' }, { meta, figk: new Map([['ABE', null]]) }, prev).expenseRatio).toBe(6.05)
  })
  it('taze FIGK değeri önceliklidir; önceki de yoksa alan eklenmez; girdi değişmez', () => {
    const input = { code: 'ABE' }
    expect(applyMeta(input, { meta, figk: new Map([['ABE', 5.5]]) }, prev).expenseRatio).toBe(5.5)
    expect('expenseRatio' in applyMeta(input, { meta, figk: null }, undefined)).toBe(false)
    expect(input).toEqual({ code: 'ABE' })
  })
  it('EGM tümden yoksa önceki kurucu eşlemesi + gider oranı', () => {
    const out = applyMeta({ code: 'ABE', slug: 'katilim' }, null, prev)
    expect(out.slug).toBe('anadolu-hayat')
    expect(out.expenseRatio).toBe(6.05)
  })
})

describe('taşıma oranı kapısı + oldestCarriedAsOf (bulgu #29)', () => {
  it('fonların %30’undan fazlası taşınacaksa yazılmaz; altı geçer', () => {
    expect(MAX_CARRIED_RATIO).toBe(0.3)
    expect(carriedGate({ count: 399, carriedCount: 399 })).toMatch(/399\/399/)
    expect(carriedGate({ count: 399, carriedCount: 81 })).toBeNull() // 2026-07-07 kesintisi (%20)
    expect(carriedGate({ count: 0, carriedCount: 0 })).toBeNull()
  })
  it('yayın paketleri en eski taşıma gününü üst seviyede taşır', () => {
    const rows = [
      row({ code: 'A', carried: ['returns'], carriedAsOf: '2026-07-01' }),
      row({ code: 'B', carried: ['investors'], carriedAsOf: '2026-07-05' }),
      row({ code: 'C' }),
    ]
    const { payload, tablePayload } = buildFundPayloads(rows, { generatedAt: 'g', asOf: '2026-07-07', source: {} })
    expect(payload.oldestCarriedAsOf).toBe('2026-07-01')
    expect(tablePayload.oldestCarriedAsOf).toBe('2026-07-01')
    expect(buildFundPayloads([row()], { generatedAt: 'g', asOf: 'x', source: {} }).payload.oldestCarriedAsOf).toBeNull()
  })
})

describe('fetch-funds bağlaması: buildRows → buildFundPayloads → fundsPublishBlock (inceleme #7)', () => {
  const today = '2026-07-07'
  const codes = Array.from({ length: 10 }, (_, i) => `F${i}`)
  const base = (zeroed) => codes.map((code, i) => ({ code, slug: 'anadolu-hayat', ...(i < zeroed ? zeroReturns : real) }))
  const details = (zeroed) => codes.map((_, i) => (i < zeroed ? { fundSize: 0, investors: 0, category: null } : { fundSize: 1e9, investors: 100, category: 'Hisse' }))
  const prevTable = { asOf: '2026-07-06', funds: codes.map((code) => row({ code })) }
  const publish = (zeroed, opts) => {
    const rows = buildRows(base(zeroed), details(zeroed), null, prevTable, today)
    const { tablePayload } = buildFundPayloads(rows, { generatedAt: 'g', asOf: today, source: {} })
    return { tablePayload, block: fundsPublishBlock(tablePayload, opts) }
  }

  it('TEFAS kesintisi (fonların %40’ı sıfır) → taşınır ve YAYIN ENGELLENİR', () => {
    const { tablePayload, block } = publish(4)
    expect(tablePayload).toMatchObject({ count: 10, carriedCount: 4, oldestCarriedAsOf: '2026-07-06' })
    expect(block).toMatch(/4\/10/)
  })
  it('--allow-partial bilinçli zorlama: engel yok', () => {
    expect(publish(4, { allowPartial: true }).block).toBeNull()
  })
  it('regresyon kilidi: sağlıklı koşu (%20 taşıma) yazılır', () => {
    expect(publish(2).block).toBeNull()
  })
  it('buildRows = satır başına mergeFundRow + applyMeta; hatalı detay boş sayılır, girdi değişmez', () => {
    const b = base(0)
    const det = details(0).map((d, i) => (i === 0 ? { error: 'HTTP 500' } : d))
    const before = JSON.stringify({ b, det, prevTable })
    const rows = buildRows(b, det, null, prevTable, today)
    const prevByCode = new Map(prevTable.funds.map((r) => [r.code, r]))
    const manual = b.map((f, i) => {
      const d = i === 0 ? {} : det[i]
      const fresh = { ...f, category: d.category || f.category, fundSize: d.fundSize ?? null, investors: d.investors ?? null }
      return applyMeta(mergeFundRow(fresh, prevByCode.get(f.code), { today, prevAsOf: prevTable.asOf }).row, null, prevByCode.get(f.code))
    })
    expect(rows).toEqual(manual)
    expect(rows[0]).toMatchObject({ fundSize: 1e10, investors: 215_681, carried: ['fundSize', 'investors'] })
    expect(JSON.stringify({ b, det, prevTable })).toBe(before)
  })
})
