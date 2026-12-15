type Count = number | null
type Metric = { current: Count; previous: Count; series: Count[]; prior: Count[] }
type Channel = {
  key: string; current: Count; previous: Count; retained: Count; existing: Count; newcomers: Count; lost: Count
}
type Daily = { day: string; dau: Count; wau: Count; mau: Count }
type Cohort = { start: string; size: number; d1: number[]; d7: number[]; d30: number[] }
type Scope = Omit<Channel, 'key'> & {
  from: string | null; trend: Daily[]; today: Count; frequency: number[] | null; channels: Channel[]; cohorts: Cohort[]
}
type Activity = { broad: Scope; core: Scope; overlap?: { key: string; count: number }[] | null }
export type OpportunityGroup = 'unengaged' | 'paused' | 'absent'

const integer = (n: Count): n is number => n !== null && Number.isSafeInteger(n) && n >= 0
const nullable = (n: Count) => n === null || integer(n)
const sumCounts = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const dayShift = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
const sortedCounts = (small: Count, large: Count) => small == null || large == null || small <= large

// Only additive measures reconcile to a sum. A period distinct must be
// between the largest daily distinct and the sum of the daily counts.
export function metricIssue(product: string, metrics: Metric[], days: number) {
  if (metrics.length !== 3) return 'period'
  for (const field of ['current', 'previous'] as const) {
    const arrays = metrics.map(m => field === 'current' ? m.series : m.prior)
    for (const [index, values] of arrays.entries()) {
      const total = metrics[index][field]
      if (!nullable(total) || !Array.isArray(values) || values.length !== days || !values.every(nullable)) return 'period'
      if (!values.every(integer)) {
        if (total != null) return 'period'
        continue
      }
      if (total == null) return 'period'
      const sum = sumCounts(values)
      if (index === 0 || (index === 2 && product === 'cozvel')) {
        if (total !== sum) return index === 0 ? 'signups' : 'turns'
      } else if (total < Math.max(...values) || total > sum) return 'distinct'
    }
    const [smaller, larger] = product === 'cozvel' ? [1, 2] : [2, 1]
    if (!sortedCounts(metrics[smaller][field], metrics[larger][field]) ||
        arrays[smaller].some((n, i) => !sortedCounts(n, arrays[larger][i]))) return 'distinct'
  }
  return null
}

const flowFields = ['current', 'previous', 'retained', 'existing', 'newcomers', 'lost'] as const
const validFlow = (row: Omit<Channel, 'key'>) =>
  nullable(row.current) && (row.previous === null ? flowFields.slice(2).every(k => row[k] === null) :
    flowFields.every(k => integer(row[k])) && row.previous === row.retained! + row.lost! &&
      row.current === row.retained! + row.existing! + row.newcomers!)

export function activityIssue(product: string, h: Activity, end: string, days: number, metrics: Metric[]) {
  const keys = product === 'cozvel' ? ['social', 'share', 'onsite'] : ['ai', 'direct']
  keys.push('campaign', 'external', 'search', 'unknown')
  try {
    const registrations = [...metrics[0].prior, ...metrics[0].series]
    for (const scope of ['broad', 'core'] as const) {
      const a = h[scope]
      const m = scope === 'core' ? metrics[product === 'cozvel' ? 1 : 2] : product === 'reklue' ? metrics[1] : null
      if (!validFlow(a) || !nullable(a.today) || (a.from !== null &&
          (typeof a.from !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(a.from) || dayShift(a.from, 0) !== a.from))) return 'flow'
      if (m && (a.current !== m.current || a.previous !== m.previous)) return 'distinct'
      const counts = a.frequency
      if (a.current == null ? counts !== null : !Array.isArray(counts) || counts.length !== 4 ||
          !counts.every(integer) || sumCounts(counts) !== a.current) return 'flow'
      if (!Array.isArray(a.channels) || a.channels.length > keys.length ||
          new Set(a.channels.map(c => c.key)).size !== a.channels.length ||
          !a.channels.every(c => keys.includes(c.key) && validFlow(c) && c.current !== null &&
            (a.previous === null) === (c.previous === null)) ||
          flowFields.some(k => a[k] != null && a.channels.reduce((n, c) => n + c[k]!, 0) !== a[k])) return 'channels'
      if (!Array.isArray(a.cohorts) || a.cohorts.length !== 8 ||
          !a.cohorts.every((c, i) => c.start === dayShift(end, -6 - i * 7) && integer(c.size) &&
            (['d1', 'd7', 'd30'] as const).every(k => Array.isArray(c[k]) && c[k].length === 2 &&
              c[k].every(integer) && c[k][0] <= c[k][1] && c[k][1] <= c.size))) return 'cohort'
      for (const [i, cohort] of a.cohorts.entries()) {
        const hi = registrations.length - i * 7
        const week = hi >= 7 ? registrations.slice(hi - 7, hi) : []
        if ((week.length && week.every(integer) && sumCounts(week) !== cohort.size) ||
            (scope === 'core' && cohort.size !== h.broad.cohorts[i].size)) return 'cohort'
      }
      if (!Array.isArray(a.trend) || a.trend.length !== 60) return 'trend'
      const daily = m && [...m.prior, ...m.series]
      for (const [i, point] of a.trend.entries()) {
        const { day, dau, wau, mau } = point
        if (day !== dayShift(end, i - 59) || ![dau, wau, mau].every(nullable) ||
            !sortedCounts(dau, wau) || !sortedCounts(wau, mau) || !sortedCounts(dau, mau) ||
            (daily && daily.length + i >= 60 && daily[daily.length + i - 60] !== dau)) return 'trend'
        for (const [length, value] of [[7, wau], [30, mau]] as const) {
          if (value == null) continue
          const first = Math.max(0, i - length + 1)
          const window = a.trend.slice(first, i + 1).map(row => row.dau)
          if (window.some(n => !sortedCounts(n, value)) ||
              (window.length === length && window.every(integer) && value > sumCounts(window))) return 'trend'
        }
        if (scope === 'core' && (['dau', 'wau', 'mau'] as const).some(k =>
          !sortedCounts(point[k], h.broad.trend[i][k]))) return 'trend'
      }
      if (days === 7 || days === 30) {
        const k = days === 7 ? 'wau' : 'mau'
        if (a.trend[59][k] !== a.current || a.trend[59 - days][k] !== a.previous) return 'trend'
      }
    }
    if (!sortedCounts(h.core.today, h.broad.today) || !sortedCounts(h.core.current, h.broad.current) ||
        !sortedCounts(h.core.previous, h.broad.previous)) return 'distinct'
    if (h.broad.current != null && h.core.channels.some(c => {
      const b = h.broad.channels.find(row => row.key === c.key)
      return c.current! > (b?.current ?? 0) || (h.broad.previous != null &&
        ((c.previous ?? 0) > (b?.previous ?? 0) || (c.retained ?? 0) > (b?.retained ?? 0)))
    })) return 'channels'
    if (h.overlap != null && !growthGroups(h)) return 'overlap'
    return null
  } catch { return 'flow' }
}

// Intersection counts are calculated on the server, never inferred from
// marginals. The three audiences are disjoint within this pair of periods.
export function growthGroups(h: Activity | null) {
  if (!h || !Array.isArray(h.overlap) || h.broad.current == null || h.core.previous == null ||
      h.core.current == null || h.core.lost == null) return null
  const keys = new Set([...h.broad.channels, ...h.core.channels].map(c => c.key))
  const returned = new Map<string, number>()
  for (const row of h.overlap) {
    if (!keys.has(row.key) || !integer(row.count) || returned.has(row.key)) return null
    returned.set(row.key, row.count)
  }
  const rows = []
  for (const key of keys) {
    const broad = h.broad.channels.find(c => c.key === key)
    const core = h.core.channels.find(c => c.key === key)
    const active = broad?.current ?? 0
    const engaged = core?.current ?? 0
    const paused = returned.get(key) ?? 0
    const absent = (core?.lost ?? 0) - paused
    const unengaged = active - engaged - paused
    if (absent < 0 || unengaged < 0 || !sortedCounts(absent, broad?.lost ?? null) ||
        !sortedCounts((core?.retained ?? 0) + paused, broad?.retained ?? null)) return null
    // A missing source means zero only when that period was observed.
    const previousActive = h.broad.previous == null ? null : broad?.previous ?? 0
    const previousCore = core?.previous ?? 0
    rows.push({ key, active, engaged, previousActive, previousCore, unengaged, paused, absent, total: unengaged + paused + absent })
  }
  const totals = {
    unengaged: sumCounts(rows.map(c => c.unengaged)),
    paused: sumCounts(rows.map(c => c.paused)),
    absent: sumCounts(rows.map(c => c.absent)),
  }
  if (totals.paused + totals.absent !== h.core.lost ||
    totals.unengaged + totals.paused + h.core.current !== h.broad.current) return null
  rows.sort((a, b) => b.total - a.total || a.key.localeCompare(b.key))
  const groups: OpportunityGroup[] = ['unengaged', 'paused', 'absent']
  const largest = groups.reduce((best, k) => totals[k] > totals[best] ? k : best)
  return { rows, totals, groups, largest, size: sumCounts(Object.values(totals)), active: h.broad.current, core: h.core.current,
    previousActive: h.broad.previous, previousCore: h.core.previous }
}

export function growthForSource(all: NonNullable<ReturnType<typeof growthGroups>>, source: string) {
  const row = all.rows.find(c => c.key === source)
  if (!row) return all
  const { unengaged, paused, absent, total, engaged, active } = row
  const totals = { unengaged, paused, absent }
  const largest = all.groups.reduce((best, k) => totals[k] > totals[best] ? k : best)
  return { ...all, totals, largest, size: total, active, core: engaged,
    previousActive: row.previousActive, previousCore: row.previousCore }
}

// Apply the same whole percentage to each disjoint group. Round the
// percentage up so the unrounded projection also covers the shortfall.
export function recoveryRate(a: NonNullable<ReturnType<typeof growthGroups>>) {
  const gap = a.previousCore - a.core
  return gap > 0 && gap <= a.size ? Math.ceil(gap * 100 / a.size) : null
}

export function projectGrowth(a: NonNullable<ReturnType<typeof growthGroups>>, rates: Record<OpportunityGroup, number>) {
  const extra = Math.round(a.groups.reduce((n, k) => n + a.totals[k] * Math.min(100, Math.max(0, rates[k])), 0) / 100)
  return { extra, result: a.core + extra }
}
