import { describe, expect, it } from 'vitest'
import { businessPeriods, nextSteps, outlook, summarize } from '../business-summary'

const windows = businessPeriods(7, new Date('2026-12-14T15:00:00Z'))
const sample = {
  daily: Array.from({ length: 7 }, (_, i) => ({
    date: '2026-12-' + String(i + 8).padStart(2, '0'), signups: 2, active_users: 5, learners: 3,
  })),
  summary: { signups: 14, active_users: 18, learners: 8, activated: 9, learning_events: 31,
    avg_active_days: 2, total_users: 65, dormant_30d: 4 },
  funnel: { signed_up: 14, made_deck: 6, first_learning: 9, returned_later: 7, learned_after_7d: 0,
    checkout_started: 3, paid: 2, median_minutes_to_first_learning: 15 },
  users: [{ display_name: 'private' }], sources: [{ source: 'private' }],
}

describe('business dashboard', () => {
  it('uses contiguous complete Seoul calendar days at midnight, excluding staff', () => {
    expect(windows.current).toMatchObject({ start: '2026-12-08T00:00:00+09:00',
      end: '2026-12-15T00:00:00+09:00', include_internal: false })
    expect(windows.previous.end).toBe(windows.current.start)
    expect(windows.end).toBe('2026-12-14')
    expect(businessPeriods(7, new Date('2026-12-14T14:59:59Z')).end).toBe('2026-12-13')
  })
  it('keeps distinct period counts, isolates unavailable periods and exports only aggregates', () => {
    const data = summarize(windows, sample, sample, null)
    expect(data.metrics[2]).toMatchObject({ current: 8, previous: null, series: Array(7).fill(3) })
    expect(data.finance).toBeNull()
    expect(JSON.stringify(data)).not.toContain('private')
    expect(nextSteps(data)[0]).toEqual({ key: 'activate', count: 5 })
  })
  it('distinguishes unavailable activity from zero and keeps billing units and recovery actions', () => {
    const data = summarize(windows, null, null, {
      active_subscriptions: 5, past_due: 1, canceling: 0, mrr_micro_usd: 12_500_000,
      paid_revenue_30d_micro: 9_990_000, refunds_30d: 0,
    })
    expect(data.metrics[0].current).toBeNull()
    expect(data.finance).toMatchObject({ mrr: 12.5, paid30: 9.99, canceling: 0 })
    expect(nextSteps(data)).toEqual([{ key: 'recover', count: 1 }])
  })
  it('weights recent weeks and reports learners per day, without projecting missing or one-off weeks', () => {
    const series = [...Array(7).fill(1), ...Array(7).fill(4)]
    expect(outlook(series, false)).toMatchObject({ estimate: 21, low: 7, high: 28 })
    expect(outlook(series, true)).toMatchObject({ estimate: 3, low: 1, high: 4 })
    expect(outlook([...series, null], true)).toBeNull()
    expect(outlook([...Array(7).fill(0), ...Array(7).fill(2)], false)).toBeNull()
  })
})
