import { growthGroups, projectGrowth } from '../business-audit'
import { describe, expect, it } from 'vitest'
import { businessPeriods, nextSteps, outlook, summarize, weeklyActive } from '../business-summary'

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
  it('exports fixed activity buckets only, with partial or inconsistent reports isolated', () => {
    const previous = { ...sample, daily: sample.daily.map((row, i) => ({ ...row, date: '2026-12-0' + (i + 1) })) }
    const counts = { previous: 8, current: 8, retained: 5, newcomers: 2, existing: 1, lost: 3 }
    const scope = {
      ...counts, from: null, today: 1, frequency: [2, 3, 2, 1], user: 'sensitive',
      cohorts: Array.from({ length: 8 }, (_, i) => ({
        start: new Date(Date.parse(windows.end) - (6 + 7 * i) * 86400000).toISOString().slice(0, 10),
        size: 14, d1: [0, 0] as [number, number], d7: [0, 0] as [number, number], d30: [0, 0] as [number, number],
      })),
      trend: Array.from({ length: 60 }, (_, i) => ({
        day: new Date(Date.parse(windows.end) + (i - 59) * 86400000).toISOString().slice(0, 10),
        dau: 3, wau: 8, mau: 40, private: 'sensitive',
      })),
      channels: [{ ...counts, key: 'direct' as const, other: 'sensitive' }],
    }
    const all = { previous: 18, current: 18, retained: 11, newcomers: 5, existing: 2, lost: 7 }
    const broad = { ...scope, ...all, frequency: [9, 5, 3, 1],
      trend: scope.trend.map(day => ({ ...day, dau: 5, wau: 18 })),
      channels: [{ ...all, key: 'direct' as const }] }
    const input = { broad, core: scope, overlap: [{ key: 'direct', count: 2, user: 'sensitive' }] }
    const data = summarize(windows, sample, previous, null, input)
    const groups = growthGroups(data.engagement)!
    expect(groups.totals).toEqual({ unengaged: 8, paused: 2, absent: 1 })
    expect(groups.size).toBe(11)
    expect(growthGroups({ broad, core: scope })).toBeNull()
    expect(projectGrowth(groups, { unengaged: 100, paused: 100, absent: 100 })).toEqual({ extra: 11, result: 19 })
    expect(projectGrowth(groups, { unengaged: 5, paused: 20, absent: 40 })).toEqual({ extra: 1, result: 9 })
    const oneEach = { ...groups, totals: { unengaged: 1, paused: 1, absent: 1 } }
    expect(projectGrowth(oneEach, { unengaged: 3, paused: 29, absent: 18 }).extra).toBe(1)
    expect(data.engagement?.core.current).toBe(8)
    expect(data.engagement?.overlap).toEqual([{ key: 'direct', count: 2 }])
    expect(JSON.stringify(data)).not.toContain('sensitive')
    for (const bad of [
      { ...input, core: { ...scope, lost: 4 } },
      { ...input, overlap: [{ key: 'direct', count: 4 }] },
      { ...input, core: { ...scope, trend: scope.trend.map(v => ({ ...v, mau: 1 })) } },
    ]) {
      const checked = summarize(windows, sample, previous, null, bad)
      expect(checked.engagement).toBeNull()
      expect(checked.integrity).toBeTruthy()
      expect(checked.metrics[0].current).toBe(14)
    }
  })
  it('rejects contradictory totals, invalid conversions and broken billing independently', () => {
    const bad = { ...sample, summary: { ...sample.summary, signups: 15 } }
    expect(summarize(windows, bad, null, null).metrics[0].current).toBeNull()
    const data = summarize(windows, { ...sample, funnel: { ...sample.funnel, paid: 15 } }, null, {
      active_subscriptions: 0, canceling: 0, past_due: 0, mrr_micro_usd: NaN,
      paid_revenue_30d_micro: 0, refunds_30d: 0,
    })
    expect(data.finance).toBeNull()
    expect(data.paid).toBeNull()
    expect(data.metrics[1].current).toBe(18)
  })
  it('uses disjoint weekly distinct counts and holds the target week out of the backtest', () => {
    const rows = Array.from({ length: 29 }, (_, i) => ({ day: String(i), dau: 2, wau: i + 1, mau: 98 }))
    expect(weeklyActive(rows)).toBe(22)
    expect(weeklyActive(rows, 7)).toBe(15)
    expect(weeklyActive(rows.slice(-21))).toBeNull()
  })
  it('weights recent weeks and reports learners per day, without projecting missing or one-off weeks', () => {
    const series = [...Array(7).fill(1), ...Array(7).fill(4)]
    expect(outlook(series, false)).toMatchObject({ estimate: 21, low: 7, high: 28 })
    expect(outlook(series, true)).toMatchObject({ estimate: 3, low: 1, high: 4 })
    expect(outlook([...series, null], true)).toBeNull()
    expect(outlook([...Array(7).fill(0), ...Array(7).fill(2)], false)).toBeNull()
  })
})
