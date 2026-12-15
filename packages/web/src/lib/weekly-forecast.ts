type Point = { day: string; wau: number | null }

function isWeeklyCount(value: number | null | undefined): value is number {
  return value != null && Number.isSafeInteger(value) && value >= 0
}

// Use the same cutoffs for a live estimate and for every historical replay.
export function weeklyActive(rows: Point[], offset = 0) {
  if (!Number.isInteger(offset) || offset < 0 || rows.length < 22 + offset) return null
  const weeks = [21, 14, 7, 0].map(i => rows.at(-1 - i - offset)?.wau)
  if (!weeks.every(isWeeklyCount) || weeks.filter(n => n > 0).length < 2) return null
  return Math.round(weeks.reduce((sum, n, i) => sum + n * (i + 1), 0) / 10)
}

export function forecastReview(rows: Point[]) {
  // Backtest four non-overlapping weeks. Both estimates use only earlier
  // observations. Score exactly the same closed weeks for both methods.
  const history = [0, 7, 14, 21].map(lag => {
    const actual = rows.at(-1 - lag)
    const predicted = weeklyActive(rows, lag + 7)
    const prior = rows.at(-1 - lag - 7)?.wau
    if (!actual || !isWeeklyCount(actual.wau) || predicted == null || !isWeeklyCount(prior)) return null
    return { day: actual.day, predicted, prior, actual: actual.wau,
      error: Math.abs(predicted - actual.wau), baselineError: Math.abs(prior - actual.wau) }
  })
  const tested = history.filter((r): r is NonNullable<typeof r> => r !== null)
  const count = tested.length
  const mean = (field: 'error' | 'baselineError') =>
    count ? tested.reduce((total, week) => total + week[field], 0) / count : null
  const error = mean('error')
  const baseline = mean('baselineError')
  const verdict = count < 4 || error == null || baseline == null ? 'waiting' :
    error < baseline ? 'weighted' : error > baseline ? 'previous' : 'equal'
  return { next: weeklyActive(rows), history, tested, count, error, baseline, verdict }
}
