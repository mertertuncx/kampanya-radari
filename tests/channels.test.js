import { describe, it, expect } from 'vitest'
import { bankChannelOf } from '../src/lib/channels.js'

describe('bankChannelOf — banka-kanalı tespiti (sourceName host)', () => {
  it('bilinen banka host\'unu banka adına çevirir', () => {
    expect(bankChannelOf({ sourceName: 'teb.com.tr' })).toBe('TEB')
    expect(bankChannelOf({ sourceName: 'vakifbank.com.tr' })).toBe('VakıfBank')
    expect(bankChannelOf({ sourceName: 'turkiyefinans.com.tr' })).toBe('Türkiye Finans')
    expect(bankChannelOf({ sourceName: 'akbank.com' })).toBe('Akbank')
    expect(bankChannelOf({ sourceName: 'isbank.com.tr' })).toBe('İş Bankası')
  })

  it('izleme kanalı bankalarını da tanır (ileride kampanya çıkınca çip hazır)', () => {
    expect(bankChannelOf({ sourceName: 'yapikredi.com.tr' })).toBe('Yapı Kredi')
    expect(bankChannelOf({ sourceName: 'ing.com.tr' })).toBe('ING')
    expect(bankChannelOf({ sourceName: 'kuveytturk.com.tr' })).toBe('Kuveyt Türk')
    expect(bankChannelOf({ sourceName: 'fibabanka.com.tr' })).toBe('Fibabanka')
    expect(bankChannelOf({ sourceName: 'ziraatbank.com.tr' })).toBe('Ziraat')
    expect(bankChannelOf({ sourceName: 'qnb.com.tr' })).toBe('QNB')
  })

  it('Paraf, Halkbank kanalı olarak gösterilir (kart markası)', () => {
    expect(bankChannelOf({ sourceName: 'paraf.com.tr' })).toBe('Halkbank')
    expect(bankChannelOf({ sourceName: 'www.paraf.com.tr' })).toBe('Halkbank')
  })

  it('www. öneki ve büyük/küçük harf farkını tolere eder', () => {
    expect(bankChannelOf({ sourceName: 'www.teb.com.tr' })).toBe('TEB')
    expect(bankChannelOf({ sourceName: 'TEB.COM.TR' })).toBe('TEB')
  })

  it('sigortacının kendi sayfası / bilinmeyen host → null', () => {
    expect(bankChannelOf({ sourceName: 'garantibbvaemeklilik.com.tr' })).toBeNull()
    expect(bankChannelOf({ sourceName: 'anadoluhayat.com.tr' })).toBeNull()
    expect(bankChannelOf({ sourceName: '' })).toBeNull()
    expect(bankChannelOf({})).toBeNull()
    expect(bankChannelOf(null)).toBeNull()
  })
})
