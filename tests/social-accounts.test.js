import { describe, it, expect } from 'vitest'
import { SOCIAL_ACCOUNTS } from '../src/data/social-accounts.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'

const insurerSlugs = new Set(TRACKED_INSURERS.map((i) => i.slug))

describe('SOCIAL_ACCOUNTS — sosyal hesap kayıtları', () => {
  it('her kayıt TRACKED_INSURERS slug’ı ile eşleşir (yetim hesap yok)', () => {
    for (const acc of SOCIAL_ACCOUNTS) {
      expect(insurerSlugs.has(acc.slug), `bilinmeyen slug: ${acc.slug}`).toBe(true)
    }
  })

  it('izlenen her firmanın bir sosyal kaydı var (eksik firma yok)', () => {
    const accountSlugs = new Set(SOCIAL_ACCOUNTS.map((a) => a.slug))
    for (const ins of TRACKED_INSURERS) {
      expect(accountSlugs.has(ins.slug), `kayıt eksik: ${ins.slug}`).toBe(true)
    }
  })

  it('slug tekildir (çift kayıt yok)', () => {
    const slugs = SOCIAL_ACCOUNTS.map((a) => a.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
  })

  it('handle ya geçerli bir string ya da null’dır (’@’ veya boşluk içermez)', () => {
    for (const acc of SOCIAL_ACCOUNTS) {
      if (acc.instagram === null) {
        expect(acc.url).toBe(null)
        continue
      }
      expect(typeof acc.instagram).toBe('string')
      expect(acc.instagram.length).toBeGreaterThan(0)
      expect(acc.instagram).not.toContain('@')
      expect(acc.instagram).not.toMatch(/\s/)
      expect(acc.url).toContain(acc.instagram)
    }
  })

  it('confidence yalnız high|med, verified booleandır', () => {
    for (const acc of SOCIAL_ACCOUNTS) {
      expect(['high', 'med']).toContain(acc.confidence)
      expect(typeof acc.verified).toBe('boolean')
    }
  })
})
