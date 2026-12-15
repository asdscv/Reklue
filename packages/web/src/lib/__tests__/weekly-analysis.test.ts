import { describe, expect, it } from 'vitest'
import { compareChange, saveWeeklyPreferences, shiftDay, weekdayPoint, weeklyAnalysis, weeklyPreferences } from '../weekly-analysis'

const end = '2026-12-14'

it('uses earlier matching weekdays, including real zeros and excluding missing and future observations', () => {
  const trend = history().core.trend.map(row => ({ ...row, dau: null as number | null }))
  for (const [week, count] of [0, 2, 4, 9].entries()) trend[49 - week * 7].dau = count
  trend[55].dau = 1000
  trend[56].dau = 42
  trend[57].dau = 2000
  expect(weekdayPoint(trend, 56)).toMatchObject({ baseline: 3, difference: 39, observations: 4, unusual: true })
  expect(weekdayPoint(trend, 49)).toBeNull()
  trend[49].dau = null
  expect(weekdayPoint(trend, 56)).toBeNull()
})

it('keeps the daily signal consistent with the weekly alert and ignores a missing day', () => {
  const data = history()
  data.core.trend[59].dau = 500
  const point = weekdayPoint(data.core.trend, 59)!
  expect(point.observations).toBe(8)
  expect(point.unusual).toBe(true)
  expect(weeklyAnalysis(data, end)?.alerts.find(a => a.scope === 'core' && a.day === end)?.baseline).toBe(point.baseline)
  expect(weekdayPoint(data.core.trend, -1)).toBeNull()
})

function history() {
  const build = (n: number, latest: number) => ({
    trend: Array.from({ length: 60 }, (_, i) => ({
      day: shiftDay(end, i - 59), dau: n / 5, wau: i < 53 ? n : latest,
    })),
  })
  return { core: build(50, 55), broad: build(100, 125) }
}

describe('weekly diagnostics', () => {
  it('uses disjoint weeks and explains the net change even when the two factors disagree', () => {
    const r = weeklyAnalysis(history(), end)!
    expect(r.split).toMatchObject({ reach: 12, participation: -7 })
    expect(r.action).toBe('participation')
    expect(r.split!.reach + r.split!.participation).toBe(r.delta)
    expect(r.weeks).toHaveLength(8)
    expect(r.forecast).toBe(52)
  })
  it('uses prior matching weekdays only and ignores noise and incomplete histories', () => {
    const h = history()
    h.core.trend[59].dau = 15
    h.broad.trend[58].dau = 16
    const r = weeklyAnalysis(h, end)!
    expect(r.tested).toBe(56)
    expect(r.alerts).toEqual([{ day: end, scope: 'core', actual: 15, baseline: 10, observations: 8, threshold: 5 }])
    h.broad.trend[58].day = end
    expect(weeklyAnalysis(h, end)).toBeNull()
    expect(weeklyAnalysis(null, end)).toBeNull()
  })
  it('does not manufacture ratio changes when the base is zero or unavailable', () => {
    const h = history()
    h.broad.trend[52].wau = 0
    expect(weeklyAnalysis(h, end)?.split).toBeNull()
    const core = { trend: h.core.trend.map(row => ({ ...row, dau: null, wau: null })) }
    const r = weeklyAnalysis({ broad: core, core }, end)!
    expect(r).toMatchObject({ delta: null, tested: 0, forecast: null, action: 'wait', alerts: [] })
  })
  it('keeps the first full day and averages multi-week distinct counts', () => {
    const h = history()
    expect(compareChange(h, shiftDay(end, -6), 7)).toMatchObject({
      current: 55, previous: 50, before: 100, after: 125, rate: 44, priorRate: 50,
    })
    expect(compareChange(h, shiftDay(end, -13), 14)).toMatchObject({ previous: 50, current: 52.5 })
    expect(compareChange(h, shiftDay(end, -27), 28)).toMatchObject({ previous: 50, current: 51.25 })
    expect(compareChange(h, end, 7)).toMatchObject({ state: 'pending', last: shiftDay(end, 6) })
    expect(compareChange(h, shiftDay(end, -53), 7).state).toBe('expired')
    expect(compareChange(h, '2026-02-30', 14).state).toBe('invalid')
  })
  it('keeps only numeric preferences and dates, scoped by account', () => {
    const data = { target: 300, start: end, span: 7, name: 'private' }
    expect(saveWeeklyPreferences('weekly-u1', data)).toBe(true)
    expect(weeklyPreferences('weekly-u1', end)).toEqual({ target: 300, start: end, span: 7 })
    expect(weeklyPreferences('weekly-u2', end).target).toBeNull()
    expect(saveWeeklyPreferences('weekly-u1', { ...data, target: -5 })).toBe(false)
    expect(localStorage.getItem('weekly-u1')).not.toContain('private')
    localStorage.removeItem('weekly-u1')
  })
})
