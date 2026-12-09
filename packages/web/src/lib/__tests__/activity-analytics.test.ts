import { describe, expect, it } from 'vitest'
import { daysSince, percent, splitSource } from '../activity-analytics'

describe('activity analytics helpers', () => {
  it('percent is null when there is nothing to divide, rounded otherwise', () => {
    expect(percent(1, 0)).toBeNull()
    expect(percent(1, 3)).toBe(33)
    expect(percent(2, 2)).toBe(100)
  })
  it('splits a source into kind and name', () => {
    expect(splitSource('search:google.com')).toEqual({ kind: 'search', name: 'google.com' })
    expect(splitSource('utm:meta_ads')).toEqual({ kind: 'utm', name: 'meta_ads' })
    expect(splitSource('direct')).toEqual({ kind: 'direct', name: null })
  })
  it('counts whole days since a timestamp', () => {
    const now = Date.parse('2026-12-09T12:00:00Z')
    expect(daysSince(null, now)).toBeNull()
    expect(daysSince('2026-12-09T01:00:00Z', now)).toBe(0)
    expect(daysSince('2026-12-06T11:00:00Z', now)).toBe(3)
  })
})
