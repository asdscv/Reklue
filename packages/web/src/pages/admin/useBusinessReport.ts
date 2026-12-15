import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import type { ReportHistory } from '../../components/admin/report-history'
import { fetchActivity } from '../../lib/activity-analytics'
import { type BusinessReport, businessPeriods, summarize, type BusinessSummary, type WindowDays } from '../../lib/business-summary'
import { supabase } from '../../lib/supabase'
import type { AdminBillingOverview } from '../../stores/admin-store'

class TemporaryReportError extends Error {}

async function loadActivity(windows: ReturnType<typeof businessPeriods>, signal: AbortSignal): Promise<BusinessReport> {
  const { data, error, status } = await supabase.rpc('admin_business_report', { p_days: windows.days }).abortSignal(signal)
  if (!error) {
    if (data?.end && data.end !== windows.end) throw new Error('Report period changed')
    return data as BusinessReport
  }
  // The previous report remains usable while the database migration rolls out.
  if (!['PGRST202', '42883'].includes(error.code) || signal.aborted) {
    if (status >= 500 || status === 0) throw new TemporaryReportError()
    throw error
  }
  const [current, previous] = await Promise.allSettled([
    fetchActivity(windows.current, signal), fetchActivity(windows.previous, signal),
  ])
  return {
    current: current.status === 'fulfilled' ? current.value : null,
    previous: previous.status === 'fulfilled' ? previous.value : null,
    engagement: null,
  }
}

// Always display the dates, links and values of the same completed request.
export function useBusinessReport(days: WindowDays, revision: number) {
  const reports = useOutletContext<ReportHistory | null>()
  const [result, setResult] = useState<{
    days: WindowDays; revision: number; data: BusinessSummary | null; failed: boolean
  } | null>(() => {
    const data = reports?.read(days, new Date())
    // No request for this mount has completed, so keep pending true.
    return data ? { days, revision: -1, data, failed: false } : null
  })
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const windows = businessPeriods(days, new Date())
    async function load() {
      const [report, billing] = await Promise.allSettled([
        loadActivity(windows, signal),
        supabase.rpc('admin_billing_overview').abortSignal(signal),
      ])
      if (signal.aborted) return
      const detail = report.status === 'fulfilled' ? report.value : null
      const data = summarize(windows, detail?.current ?? null, detail?.previous ?? null,
        billing.status === 'fulfilled' && !billing.value.error ? billing.value.data as AdminBillingOverview | null : null,
        detail?.engagement ?? null)
      const transient = report.status === 'rejected' && report.reason instanceof TemporaryReportError
      const billingAllowed = billing.status === 'fulfilled' && !billing.value.error
      if (billingAllowed && data.engagement && data.metrics[0].current != null) reports?.remember(data)
      else reports?.clear()
      setResult(previous => transient && billingAllowed && previous?.data?.metrics[0].current != null
        ? { days, revision, data: previous.data, failed: true }
        : { days, revision, data, failed: false })
    }
    void load().catch(() => {
      if (signal.aborted) return
      reports?.clear()
      setResult({ days, revision, data: null, failed: true })
    })
    return () => controller.abort()
  }, [days, revision, reports])
  const pending = result?.days !== days || result.revision !== revision
  return { data: result?.data, pending, failed: !pending && result?.failed }
}
