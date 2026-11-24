import { describe, it, expect } from 'vitest'
import { readSocialPulse } from '../src/components/hero/aurora-layers.js'
import { socialAccounts, socialGeneratedAt } from '../src/data/social.js'
import { TRACKED_INSURERS } from '../src/data/insurers.js'
import { insurerMapFrom, socialAnchorMs, windowPosts } from '../src/lib/social.js'

describe('readSocialPulse — hero pulse layer window', () => {
  it('counts the snapshot-window posts even when the visit is long after the snapshot', () => {
    const farFuture = Date.parse('2031-01-01T00:00:00Z')
    const expected = windowPosts(
      socialAccounts,
      insurerMapFrom(TRACKED_INSURERS),
      socialAnchorMs(socialGeneratedAt, farFuture),
    ).length
    const pulse = readSocialPulse(farFuture)
    expect(pulse.recentCount).toBe(expected)
    const { positive, neutral, campaign } = pulse.buckets
    expect(positive + neutral + campaign).toBe(expected)
  })

  it('keeps the engagement gain within 0..1', () => {
    const { engagementGain } = readSocialPulse()
    expect(engagementGain).toBeGreaterThanOrEqual(0)
    expect(engagementGain).toBeLessThanOrEqual(1)
  })
})
