import { weeklyActive } from './weekly-forecast'

type Point = { day: string; dau: number | null; wau: number | null }
type History = { broad: { trend: Point[] }; core: { trend: Point[] } }
type Scope = keyof History
type Alert = { day: string; scope: Scope; actual: number; baseline: number; observations: number; threshold: number }
type WeeklySettings = { target: number | null; start: string; span: number }

const ms = 86400000
const observed = (n: number | null | undefined): n is number => n != null && Number.isSafeInteger(n) && n >= 0
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length
export const shiftDay = (day: string, n: number) => new Date(Date.parse(day) + ms * n).toISOString().slice(0, 10)
export function validStart(value: string) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    shiftDay(value, 0) === value
}

function median(values: number[]) {
  const a = [...values].sort((x, y) => x - y)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}

// Only completed days before the selected date may influence its baseline.
// Use the most recent eight occurrences and never replace missing counts with zero.
export function weekdayPoint(series: Point[], index: number) {
  const row = series[index]
  if (!row || !observed(row.dau)) return null
  const past: number[] = []
  for (let offset = 7; offset <= 56 && offset <= index; offset += 7) {
    const point = series[index - offset]
    if (point.day !== shiftDay(row.day, -offset)) return null
    if (observed(point.dau)) past.push(point.dau)
  }
  if (past.length < 4) return null
  const baseline = median(past)
  const mad = median(past.map(n => Math.abs(n - baseline)))
  const threshold = Math.max(5, baseline * 0.2, 3 * 1.4826 * mad)
  const difference = row.dau - baseline
  return { day: row.day, actual: row.dau, baseline, observations: past.length, threshold,
    difference, unusual: Math.abs(difference) >= threshold }
}

function exceptions(h: History) {
  const alerts: Alert[] = []
  let tested = 0
  for (let i = 59; i >= 32; i--) {
    for (const scope of ['core', 'broad'] as const) {
      const point = weekdayPoint(h[scope].trend, i)
      if (!point) continue
      tested++
      const { day, actual, baseline, observations, threshold } = point
      if (point.unusual) alerts.push({ day, scope, actual, baseline, observations, threshold })
    }
  }
  return { alerts, tested }
}

// Decompose the change in core users = reach * participation symmetrically.
// Neither term is evidence of a causal effect.
export function drivers(previous: number | null, current: number | null, before: number | null, after: number | null) {
  if (!observed(previous) || !observed(current) || !observed(before) || !observed(after) ||
    !before || !after || previous > before || current > after) return null
  const reach = Math.round((after - before) * (current / after + previous / before) / 2)
  return { reach, participation: current - previous - reach, before: 100 * previous / before, after: 100 * current / after }
}

export function weeklyAnalysis(h: History | null, end: string) {
  if (!h || !validStart(end) || ![h.broad, h.core].every(s => s?.trend?.length === 60 &&
    s.trend.every((point, i) => point?.day === shiftDay(end, i - 59)))) return null
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const index = 10 + i * 7
    const c = h.core.trend[index], b = h.broad.trend[index]
    return { day: c.day, core: observed(c.wau) ? c.wau : null, broad: observed(b.wau) ? b.wau : null }
  })
  const { core: previous, broad: before } = weeks[6]
  const { core: current, broad: after } = weeks[7]
  const split = drivers(previous, current, before, after)
  const forecast = weeklyActive(h.core.trend)
  const delta = previous != null && current != null ? current - previous : null
  const action = !split ? 'wait' : split.participation < Math.min(0, split.reach) ? 'participation' :
    split.reach < 0 ? 'reach' : 'sustain'
  return { end, weeks, current, previous, before, after, delta, split, forecast, action, ...exceptions(h) } as const
}

// Windows start on the first full day of the change. Compare non-overlapping
// whole weeks so a person is counted once per week, never once per event.
export function compareChange(h: History, start: string, span: number) {
  if (!validStart(start) || ![7, 14, 28].includes(span)) return { state: 'invalid' } as const
  const end = h.core.trend.at(-1)!.day
  const first = shiftDay(start, -span), last = shiftDay(start, span - 1)
  const bounds = { first, priorEnd: shiftDay(start, -1), start, last }
  if (first < h.core.trend[0].day) return { state: 'expired', ...bounds } as const
  if (last > end) return { state: 'pending', ...bounds } as const
  function period(scope: Scope, from: string) {
    const rows = h[scope].trend.filter(row => row.day >= from).slice(0, span)
    const counts = rows.filter((_, i) => i % 7 === 6).map(r => r.wau)
    return rows.length === span && counts.every(observed) ? mean(counts) : null
  }
  const previous = period('core', first), current = period('core', start)
  const before = period('broad', first), after = period('broad', start)
  if (previous == null || current == null) return { state: 'missing', ...bounds } as const
  const share = (n: number, base: number | null) => base && base >= n ? n / base * 100 : null
  return { state: 'ready', ...bounds, previous, current, before, after,
    priorRate: share(previous, before), rate: share(current, after) } as const
}

export function weeklyPreferences(key: string, end: string, exampleTarget: number | null = null): WeeklySettings {
  const fallback = { target: exampleTarget, start: shiftDay(end, -6), span: 7 }
  if (!key) return fallback
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    const { target, start, span } = JSON.parse(raw)
    return {
      target: target === null || (observed(target) && target > 0 && target <= 999999999) ? target : fallback.target,
      start: validStart(start) ? start : fallback.start,
      span: [7, 14, 28].includes(span) ? span : 7,
    }
  } catch { return fallback }
}

export function saveWeeklyPreferences(key: string, settings: WeeklySettings) {
  const { target, start, span } = settings
  if (!key || (target !== null && (!observed(target) || !target || target > 999999999)) ||
      !validStart(start) || ![7, 14, 28].includes(span)) return false
  try {
    localStorage.setItem(key, JSON.stringify({ target, start, span }))
    return true
  } catch { return false }
}
