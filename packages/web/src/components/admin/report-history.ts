import { businessPeriods, type BusinessSummary, type WindowDays } from '../../lib/business-summary'

// Hold at most one finished snapshot per window, only while navigating the admin.
// A matching snapshot can fill the first frame. Every new mount still revalidates.
export function createReportHistory() {
  const reports = new Map<WindowDays, BusinessSummary>()
  return {
    remember(data: BusinessSummary) {
      reports.set(data.days, data)
    },
    read(days: WindowDays, now: Date) {
      const data = reports.get(days)
      if (!data || data.end !== businessPeriods(days, now).end) return null
      const age = now.getTime() - Date.parse(data.asOf)
      return age >= 0 && age < 30_000 ? data : null
    },
    clear() { reports.clear() },
  }
}

export type ReportHistory = ReturnType<typeof createReportHistory>
