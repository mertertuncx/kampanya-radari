import { describe, it, expect } from 'vitest'
import { newestCampaigns, findTopRewardCampaign, finalCallCampaigns } from '../src/lib/front-page.js'

const NOW = new Date('2026-11-29T12:00:00+03:00')
const c = (id, startDate, extra = {}) => ({ id, insurer: 'A', name: id, startDate, ...extra })

describe('newestCampaigns', () => {
  it('başlamış kampanyaları yeniden eskiye sıralar, limiti uygular', () => {
    const live = [c('a', '2026-11-01'), c('b', '2026-11-26'), c('d', '2026-11-20')]
    expect(newestCampaigns(live, 2, NOW).map((x) => x.id)).toEqual(['b', 'd'])
  })

  it('tarihsiz ve henüz başlamamış kampanyaları dışarıda bırakır', () => {
    const live = [c('tarihsiz', undefined), c('yakinda', '2026-12-05'), c('dun', '2026-11-28')]
    expect(newestCampaigns(live, 6, NOW).map((x) => x.id)).toEqual(['dun'])
  })

  it('girdiyi değiştirmez ve boş girdide boş döner', () => {
    const live = [c('a', '2026-11-01'), c('b', '2026-11-26')]
    const copy = [...live]
    newestCampaigns(live, 6, NOW)
    expect(live).toEqual(copy)
    expect(newestCampaigns(undefined, 6, NOW)).toEqual([])
  })
})

describe('newestCampaigns — zaman penceresi', () => {
  it('pencereden eski başlangıçlar "yeni" sayılmaz', () => {
    const live = [c('eski', '2026-08-01'), c('taze', '2026-11-20')]
    expect(newestCampaigns(live, 6, NOW).map((x) => x.id)).toEqual(['taze'])
    expect(newestCampaigns(live, 6, NOW, 365).map((x) => x.id)).toEqual(['taze', 'eski'])
  })
})

describe('findTopRewardCampaign', () => {
  it('aynı şirket + aynı adlı iki kayıtta ödül metniyle doğru kaydı seçer', () => {
    const live = [
      c('hayat', '2026-11-01', { insurer: 'HDI', name: 'Plan', reward: '₺500' }),
      c('bes', '2026-11-01', { insurer: 'HDI', name: 'Plan', reward: '₺100.000' }),
    ]
    expect(findTopRewardCampaign(live, { insurer: 'HDI', name: 'Plan', reward: '₺100.000' })?.id).toBe('bes')
  })

  it('şirket + ad eşleşmesiyle asıl kaydı bulur, yoksa null', () => {
    const live = [c('x', '2026-11-01', { insurer: 'HDI', name: 'Payfour' })]
    expect(findTopRewardCampaign(live, { insurer: 'HDI', name: 'Payfour' })?.id).toBe('x')
    expect(findTopRewardCampaign(live, { insurer: 'HDI', name: 'Yok' })).toBeNull()
    expect(findTopRewardCampaign(live, null)).toBeNull()
  })
})

describe('finalCallCampaigns', () => {
  it('lists started campaigns ending within the window, soonest first', () => {
    const live = [
      c('later', '2026-11-01', { endDate: '2026-12-10' }),
      c('today', '2026-11-01', { endDate: '2026-11-29' }),
      c('far', '2026-11-01', { endDate: '2027-03-01' }),
      c('soon', '2026-11-01', { endDate: '2026-12-02' }),
    ]
    expect(finalCallCampaigns(live, 6, NOW).map((x) => x.id)).toEqual(['today', 'soon', 'later'])
  })

  it('skips undated, upcoming and expired records and honours the limit', () => {
    const live = [
      c('nodate', '2026-11-01'),
      c('upcoming', '2026-12-05', { endDate: '2026-12-08' }),
      c('expired', '2026-11-01', { endDate: '2026-11-28' }),
      c('a', '2026-11-01', { endDate: '2026-12-01' }),
      c('b', '2026-11-01', { endDate: '2026-12-03' }),
    ]
    expect(finalCallCampaigns(live, 1, NOW).map((x) => x.id)).toEqual(['a'])
    expect(finalCallCampaigns(undefined, 6, NOW)).toEqual([])
  })

  it('breaks end-date ties by name so the board is stable', () => {
    const live = [
      c('zeta', '2026-11-01', { endDate: '2026-12-01' }),
      c('alfa', '2026-11-01', { endDate: '2026-12-01' }),
    ]
    expect(finalCallCampaigns(live, 6, NOW).map((x) => x.id)).toEqual(['alfa', 'zeta'])
  })
})
