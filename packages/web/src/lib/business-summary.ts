import { activityIssue, metricIssue } from './business-audit'
import type { AdminBillingOverview } from '../stores/admin-store'
import type { ActivityFilters, ActivityReport } from './activity-analytics'

type Period = {
  summary: Pick<ActivityReport['summary'], 'signups' | 'active_users' | 'learners' | 'dormant_30d' | 'total_users'>
  daily: ActivityReport['daily']
  funnel: Pick<ActivityReport['funnel'], 'first_learning' | 'returned_later' | 'paid'> | null
}
type Flow = { previous: number; current: number; retained: number; newcomers: number; existing: number; lost: number }
type Pair = [number, number]
type Source = 'ai' | 'direct' | 'external' | 'search' | 'campaign' | 'unknown'
export type Engagement = Flow & {
  from: null; today: number; frequency: number[]
  trend: { day: string; dau: number; wau: number; mau: number }[]
  cohorts: { start: string; size: number; d1: Pair; d7: Pair; d30: Pair }[]
  channels: (Flow & { key: Source })[]
}
export type BusinessReport = {
  current: Period | null; previous: Period | null; engagement: (Record<'broad' | 'core', Engagement> & {
    overlap?: { key: string; count: number }[] | null
  }) | null
}

// A new RPC field must never silently appear in a downloaded report.
function snapshot(data: BusinessReport['engagement']): BusinessReport['engagement'] {
  if (!data) return null
  const flow = ({ previous, current, retained, newcomers, existing, lost }: Flow) =>
    ({ previous, current, retained, newcomers, existing, lost })
  const pair = ([returned, eligible]: Pair): Pair => [returned, eligible]
  const channels: Source[] = ['ai', 'direct', 'external', 'search', 'campaign', 'unknown']
  function pick(a: Engagement): Engagement {
    return {
      ...flow(a), from: null, today: a.today, frequency: a.frequency.slice(0, 4),
      trend: a.trend.map(({ day, dau, wau, mau }) => ({ day, dau, wau, mau })),
      cohorts: a.cohorts.map(({ start, size, d1, d7, d30 }) => ({ start, size, d1: pair(d1), d7: pair(d7), d30: pair(d30) })),
      channels: a.channels.map(c => ({ ...flow(c), key: channels.includes(c.key) ? c.key : 'unknown' })),
    }
  }
  return {
    broad: pick(data.broad), core: pick(data.core),
    overlap: data.overlap?.map(({ key, count }) => ({ key, count })) ?? null,
  }
}

export function weeklyActive(rows: Engagement['trend'], offset = 0) {
  const weeks = [21, 14, 7, 0].map(i => rows.at(-1 - i - offset)?.wau)
  if (!weeks.every((n): n is number => n != null && Number.isFinite(n)) || weeks.filter(n => n > 0).length < 2)
    return null
  return Math.round(weeks.reduce((a, v, i) => a + v * (i + 1), 0) / 10)
}
export type WindowDays = 7 | 30 | 90
type DailyMetric = 'signups' | 'active_users' | 'learners'
type Finance = Pick<AdminBillingOverview, 'active_subscriptions' | 'canceling' | 'past_due' | 'mrr_micro_usd' | 'paid_revenue_30d_micro' | 'refunds_30d'>
const day = 86_400_000

// Each boundary is midnight in Seoul. The RPC's end is exclusive.
export function businessPeriods(days: WindowDays, now: Date) {
  const midnight = Math.floor((now.getTime() + 9 * 3600_000) / day) * day
  const date = (n: number) => new Date(midnight + n * day).toISOString().slice(0, 10)
  const filters = (offset: number): ActivityFilters => ({
    start: date(offset - days) + 'T00:00:00+09:00',
    end: date(offset) + 'T00:00:00+09:00',
    timezone: 'Asia/Seoul', feature: 'all', sort: 'last_active', include_internal: false,
    search: '', offset: 0, limit: 1,
  })
  return { days, asOf: now.toISOString(), start: date(-days), end: date(-1), priorStart: date(-2 * days),
    priorEnd: date(-days - 1), futureStart: date(0), futureEnd: date(6),
    current: filters(0), previous: filters(-days) }
}

function aligned(data: Period | null, days: number, start: string) {
  if (!data?.summary || !Array.isArray(data.daily) || data.daily.length !== days ||
      !data.daily.every((row, i) => row?.date === new Date(Date.parse(start) + i * day).toISOString().slice(0, 10))) return null
  const measures = (['signups', 'active_users', 'learners'] as const).map(key => ({
    current: data.summary[key], previous: null, series: data.daily.map(r => r[key]), prior: Array(days).fill(null),
  }))
  return metricIssue('reklue', measures, days) ? null : data
}

// Compare complete weeks. The min/max are historical observations, not
// confidence bounds. A daily person count must not become a weekly distinct.
export function outlook(values: (number | null)[], dailyAverage: boolean) {
  const weeks: number[] = []
  for (let i = values.length; i >= 7 && weeks.length < 4; i -= 7) {
    const week = values.slice(i - 7, i)
    if (!week.every((v): v is number => v != null && Number.isFinite(v))) break
    weeks.unshift(week.reduce((sum, n) => sum + n, 0) / (dailyAverage ? 7 : 1))
  }
  if (weeks.filter(n => n > 0).length < 2) return null
  const weight = weeks.length * (weeks.length + 1) / 2
  const estimate = weeks.reduce((sum, n, i) => sum + n * (i + 1), 0) / weight
  return { weeks, estimate: dailyAverage ? estimate : Math.round(estimate), low: Math.min(...weeks), high: Math.max(...weeks) }
}

export function summarize(periods: ReturnType<typeof businessPeriods>, recent: Period | null,
  priorPeriod: Period | null, billing: Finance | null, engagement: BusinessReport['engagement'] = null) {
  const { days, start, end, priorStart, priorEnd, asOf, futureStart, futureEnd } = periods
  const current = aligned(recent, days, start)
  const previous = aligned(priorPeriod, days, priorStart)
  const metric = (key: DailyMetric) => {
    const series = (report: Period | null) => Array.from({ length: days }, (_, i) => report?.daily[i][key] ?? null)
    return { key, current: current?.summary[key] ?? null, previous: previous?.summary[key] ?? null,
      series: series(current), prior: series(previous) }
  }
  const metrics = [metric('signups'), metric('active_users'), metric('learners')]
  const issue = current && previous && engagement ? activityIssue('reklue', engagement, end, days, metrics) : null
  const valid = (n: number) => Number.isSafeInteger(n) && n >= 0
  const rawFunnel = current?.funnel
  const funnel = rawFunnel && [rawFunnel.first_learning, rawFunnel.returned_later, rawFunnel.paid].every(
    value => valid(value) && value <= current!.summary.signups) ? rawFunnel : null
  const finance = billing && [billing.active_subscriptions, billing.canceling, billing.past_due,
    billing.mrr_micro_usd, billing.paid_revenue_30d_micro, billing.refunds_30d].every(valid) ? billing : null
  // Keep independent sources usable. Only approved aggregates are exported.
  return {
    version: 1, product: 'reklue', days, start, end, priorStart, priorEnd, asOf, futureStart, futureEnd,
    engagement: current && previous && !issue ? snapshot(engagement) : null,
    integrity: issue ?? ((recent && !current) || (priorPeriod && !previous) ? 'period' :
      rawFunnel && !funnel ? 'funnel' : billing && !finance ? 'finance' : null),
    metrics,
    activation: funnel?.first_learning ?? null,
    returning: funnel?.returned_later ?? null, paid: funnel?.paid ?? null,
    dormant: current && valid(current.summary.dormant_30d) && current.summary.dormant_30d <= current.summary.total_users
      ? current.summary.dormant_30d : null,
    total: current && valid(current.summary.total_users) ? current.summary.total_users : null,
    finance: finance && {
      active: finance.active_subscriptions, canceling: finance.canceling, pastDue: finance.past_due,
      mrr: finance.mrr_micro_usd / 1e6, paid30: finance.paid_revenue_30d_micro / 1e6, refunds: finance.refunds_30d,
    },
  }
}

export type BusinessSummary = ReturnType<typeof summarize>

export function nextSteps(data: BusinessSummary) {
  const [signups, , learners] = data.metrics
  const steps: { key: 'recover' | 'acquire' | 'activate' | 'engage' | 'return' | 'test'; count: number }[] = []
  if (data.finance?.pastDue) steps.push({ key: 'recover', count: data.finance.pastDue })
  if (signups.current != null && signups.previous != null && signups.previous > signups.current)
    steps.push({ key: 'acquire', count: signups.previous - signups.current })
  if (data.activation != null && signups.current != null && signups.current > data.activation)
    steps.push({ key: 'activate', count: signups.current - data.activation })
  if (learners.current != null && learners.previous != null && learners.previous > learners.current)
    steps.push({ key: 'engage', count: learners.previous - learners.current })
  if (data.dormant) steps.push({ key: 'return', count: data.dormant })
  if (!steps.length && signups.current != null) steps.push({ key: 'test', count: signups.current })
  return steps.slice(0, 3)
}
