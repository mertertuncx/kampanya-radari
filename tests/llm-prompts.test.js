import { describe, it, expect } from 'vitest'
import { CLASSIFY_SYSTEM, ANALYZE_SYSTEM } from '../scripts/llm-prompts.mjs'

// CLAUDE.md §5 NEXUS sözleşmesi: tavsiye/referral kampanyası ASLA 'marka' değildir
// (getirilen kişi YENİ ürün alır → ürün bağı VAR); kategori ürünü izler, ürün
// belirsizse RECALL varsayılanı 'bes'. İstemler bu sözleşmeyle ÇELİŞMEMELİ (bulgu #23).

const REFERRAL = /referral|referans|arkadaşını getir|üye-getir/i

describe('istem sözleşmesi — referral asla "marka" örneği değildir', () => {
  it('CLASSIFY_SYSTEM: "marka" tanımında referral örneği yok', () => {
    const markaLine = CLASSIFY_SYSTEM.split('\n').find((l) => l.startsWith('- "marka"'))
    expect(markaLine).toBeTruthy()
    expect(markaLine).not.toMatch(REFERRAL)
  })
  it('CLASSIFY_SYSTEM: açık tavsiye kuralı — ASLA marka, belirsizse "bes"', () => {
    const rule = CLASSIFY_SYSTEM.split('\n').find((l) => /TAVSİYE/.test(l))
    expect(rule).toMatch(/ASLA "marka"/)
    expect(rule).toMatch(/"bes"/)
  })
  it('ANALYZE_SYSTEM: kategori alanı referral\'ı marka örneği saymaz, tavsiye istisnasını taşır', () => {
    const categoryLine = ANALYZE_SYSTEM.split('\n').find((l) => l.trimStart().startsWith('"category"'))
    expect(categoryLine).toBeTruthy()
    const markaDef = categoryLine.slice(categoryLine.indexOf('"marka"'), categoryLine.indexOf('"diger"'))
    expect(markaDef).not.toMatch(REFERRAL)
    expect(categoryLine).toMatch(/TAVSİYE İSTİSNASI/)
    // belirsiz başlık örneği olarak referral artık "yoksa marka"ya yönlendirilmez
    expect(categoryLine).not.toMatch(/"Arkadaşını Getir"[^.]*yoksa "marka"/)
  })
})
