import { growthGroups } from './business-audit'
import { weeklyAnalysis, shiftDay } from './weekly-analysis'
import { forecastReview } from './weekly-forecast'
import type { BusinessSummary, Engagement } from './business-summary'

export type Objective = 'review' | 'retention' | 'acquisition' | 'forecast'
export type BriefOptions = { objective: Objective; daily: boolean; finance: boolean; request: string; language: string }

const rounded = (value: number) => Math.round(value * 100) / 100
const percentage = (part: number | null, total: number | null) =>
  part != null && total != null && total > 0 ? rounded(part * 100 / total) : null

function comparison(current: number | null, previous: number | null) {
  const delta = current == null || previous == null ? null : current - previous
  return { current, previous, delta, change_pct: percentage(delta, previous) }
}

function flow(a: Pick<Engagement, 'current' | 'previous' | 'retained' | 'newcomers' | 'existing' | 'lost'>) {
  return {
    ...comparison(a.current, a.previous), retained: a.retained, new_accounts: a.newcomers,
    existing_inflow: a.existing, not_returned: a.lost, retained_pct: percentage(a.retained, a.previous),
  }
}

function rolling(a: Engagement) {
  const compare = (key: 'dau' | 'wau' | 'mau', lag: number) =>
    comparison(a.trend.at(-1)?.[key] ?? null, a.trend.at(-1 - lag)?.[key] ?? null)
  return { dau: compare('dau', 1), wau: compare('wau', 7), mau: compare('mau', 30) }
}

function retention(a: Engagement) {
  const pair = ([returned, eligible]: number[]) => ({ returned, eligible, pct: percentage(returned, eligible) })
  return {
    activity_days_1_2to3_4to6_7plus: a.frequency?.map(n => n) ?? null,
    signup_weeks: a.cohorts.map(c => ({
      start: c.start, signups: c.size, d1: pair(c.d1), d7: pair(c.d7), d30: pair(c.d30),
    })),
  }
}

function projection(a: Engagement) {
  const review = forecastReview(a.trend)
  return {
    next_wau: review.next, last_wau: a.trend.at(-1)?.wau ?? null,
    replay_weeks: review.count, mean_abs_error: review.error, repeat_last_week_error: review.baseline,
    lower_error_method: review.verdict,
    checks: review.tested.map(w => ({ end: w.day, actual: w.actual, predicted: w.predicted, repeat: w.prior })),
  }
}

function daily(a: Engagement) {
  return a.trend.map(r => [r.day, r.dau, r.wau, r.mau])
}

// Only copy known aggregate fields. Never serialize the app state or a raw API response.
export function briefReport(d: BusinessSummary, options: BriefOptions) {
  const { objective, daily: withDaily, finance } = options
  const h = d.engagement
  const signup = d.metrics[0]
  const core = d.metrics[2]
  const active = d.metrics[1]
  const weekly = weeklyAnalysis(h, d.end)
  const groups = growthGroups(h)
  const participation = percentage(core.current, active.current)
  const previous = percentage(core.previous, active.previous)
  const source = h?.core.channels.map(row => {
    const total = h.broad.channels.find(x => x.key === row.key)
    return { key: row.key, ...flow(row), broad: total?.current ?? null, broad_previous: total?.previous ?? null }
  }).sort((a, b) => (a.delta ?? 0) - (b.delta ?? 0) || a.key.localeCompare(b.key))
  const loss = source?.find(c => c.delta != null && c.delta < 0)
  const f = finance ? d.finance : null
  return {
    product: 'reklue', observed_at: new Date(d.asOf).toISOString(),
    window: { days: d.days, start: d.start, end: d.end, previous_start: d.priorStart, previous_end: d.priorEnd },
    definitions: {
      broad: 'Signed-in activity including views, deck creation and learning; staff excluded.',
      core: 'Accounts with learning activity including flashcards, quizzes, brain games, study or AI generation.',
      activation: 'First learning by accounts signed up in this window, as counted in the signup funnel.',
    },
    quality: {
      integrity_check_flag: Boolean(d.integrity), missing_current: signup.current == null || core.current == null,
      missing_previous: signup.previous == null || core.previous == null, missing_activity_detail: !h,
      missing_broad: active.current == null || active.previous == null,
    },
    signups: comparison(signup.current, signup.previous),
    later_returning_signups: d.returning,
    activation: { accounts: d.activation, denominator: signup.current, pct: percentage(d.activation, signup.current) },
    broad: h ? flow(h.broad) : comparison(active.current, active.previous),
    core: h ? flow(h.core) : comparison(core.current, core.previous),
    core_share_pct: { current: participation, previous,
      change_pp: participation != null && previous != null ? rounded(participation - previous) : null },
    rolling: h ? { broad: rolling(h.broad), core: rolling(h.core) } : null,
    largest_core_source_decline: loss ?? null,
    next_7_days: {
      start: shiftDay(d.end, 1), end: shiftDay(d.end, 7), core_wau: weekly?.forecast ?? null,
      method: 'Last four complete non-overlapping weekly distinct counts, weights 1,2,3,4 oldest to newest.',
    },
    ...(objective === 'review' || objective === 'forecast' ? {
      weekly_counts: weekly?.weeks ?? null,
      unusual_dau_last_7_days: weekly?.alerts.filter(a => a.day >= shiftDay(d.end, -6)).map(a => ({
        day: a.day, scope: a.scope, actual: a.actual, weekday_median: a.baseline, observations: a.observations,
      })) ?? null,
    } : {}),
    ...(objective === 'retention' ? {
      retention: h ? { broad: retention(h.broad), core: retention(h.core) } : null,
    } : {}),
    ...(objective === 'acquisition' ? {
      core_by_signup_source: source ?? null,
      broad_by_signup_source: h?.broad.channels.map(c => ({ key: c.key, ...flow(c) })) ?? null,
      opportunities: groups?.rows.map(row => ({ key: row.key, active_without_core_in_either_window: row.unengaged,
        returned_without_core: row.paused, absent: row.absent })) ?? null,
    } : {}),
    ...(objective === 'forecast' ? { backtest: h ? { broad: projection(h.broad), core: projection(h.core) } : null } : {}),
    ...(withDaily ? {
      daily_columns: ['date', 'dau', 'wau', 'mau'],
      last_60_closed_days: h ? { broad: daily(h.broad), core: daily(h.core) } : null,
      daily_signups: { current: signup.series.map(n => n), previous: signup.prior.map(n => n) },
    } : {}),
    ...(f ? { finance: {
      currency: 'USD', scope: 'Snapshot at query time; paid and refunds use trailing 30 days regardless of selected window.',
      mrr: f.mrr, paid_30d: f.paid30, refunds_30d_count: f.refunds, active_subscriptions: f.active,
      past_due: f.pastDue, canceling: f.canceling,
    } } : {}),
  }
}

export function analysisBundle(data: BusinessSummary[], options: BriefOptions, example = false) {
  if (!data.length || data.some(d => d.days !== data[0].days || d.end !== data[0].end))
    throw new Error('Reports must cover the same closed dates')
  return {
    schema: 'business-analysis/v1', data_class: example ? 'example' : 'operating_aggregates',
    objective: options.objective, request: options.request, response_language: options.language,
    rules: [
      'Cite product, field and period for claims. Separate observations, hypotheses, tests and missing evidence.',
      'All windows are inclusive Korea dates (UTC+09:00); partial today is excluded. Null means unknown, not zero.',
      'Counts are distinct accounts per product and window unless labeled otherwise. Never sum daily uniques or combine products as unique people.',
      'Rolling DAU, WAU and MAU end on window.end and compare to 1, 7 and 30 days earlier, independent of window.days.',
      'Core share = core / broad. Retained rate = retained / previous. No rate when denominator is zero. Never treat correlation as a cause.',
      'Account definitions and signup funnels differ by product. Compare trends separately. Do not mix currencies or periods.',
      'D1/D7/D30 cohort rates only use eligible signups. Missing activity, source or cohort evidence cannot establish an absence of churn.',
      'Forecast is a baseline, not a target or guarantee. Check replay errors when supplied. Do not invent missing figures.',
    ],
    reports: data.map(d => briefReport(d, options)),
  }
}
