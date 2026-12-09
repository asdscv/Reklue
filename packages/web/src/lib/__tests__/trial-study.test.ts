import { describe, expect, it } from 'vitest'
import { drawTrial, trialCopy } from '@reklue/shared/lib/trial-study'

describe('trial study', () => {
  it('draws ten distinct rows', () => {
    const rows = Array.from({ length: 50 }, (_, i) => i)
    const drawn = drawTrial(rows)
    expect(drawn).toHaveLength(10)
    expect(new Set(drawn).size).toBe(10)
  })
  it('draws all rows when there are fewer than ten', () => {
    expect(drawTrial([1, 2, 3])).toHaveLength(3)
  })
  it('falls back to English copy for an unknown language', () => {
    expect(trialCopy('xx').reveal).toBe(trialCopy('en').reveal)
    expect(trialCopy('ko').doneTitle(7, 10)).toContain('7')
  })
})
