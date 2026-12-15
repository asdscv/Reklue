import { ChartDate } from './ChartDate'
import { useChartDate } from './useChartDate'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, Download, RefreshCw } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fetchActivity } from '../../lib/activity-analytics'
import { BusinessGrowth } from './BusinessGrowth'
import { WeeklyReview } from './WeeklyReview'
import { BusinessEngagement } from './BusinessEngagement'
import { type BusinessReport, businessPeriods, nextSteps, outlook, summarize, type BusinessSummary, type WindowDays } from '../../lib/business-summary'
import { supabase } from '../../lib/supabase'
import type { AdminBillingOverview } from '../../stores/admin-store'

const panel = 'min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5'
const control = 'cursor-pointer rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent'
const small = 'text-xs leading-5 text-muted-foreground'
const labels = { signups: 'signups', active_users: 'activeUsers', learners: 'learners' } as const
const channels = { recover: 'billing', acquire: 'activity', activate: 'activity', engage: 'study', return: 'users', test: 'activity' } as const
const dates = (from: string, to: string) => from + ' – ' + to

function download(data: BusinessSummary) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.download = `reklue-${data.end}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function AdminBusinessPage() {
  const { t } = useTranslation(['admin', 'activity'])
  const [days, setDays] = useState<WindowDays>(30)
  const [selected, select] = useState(0)
  const [view, setView] = useState('summary')
  const [core, setCore] = useState(false)
  const [revision, refresh] = useState(0)
  const { data, pending, failed } = useBusinessReport(days, revision)
  const shown = data?.days ?? days
  return <section className="min-w-0 space-y-4 text-foreground tabular-nums">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">{t('tabs.business')}</h2>
      <div className="flex flex-wrap items-center gap-2">
        {([7, 30, 90] as const).map(n => <button key={n} aria-pressed={shown === n} aria-busy={pending && n === days}
          className={`${control} ${shown === n ? 'bg-brand text-brand-foreground hover:bg-brand-hover' : ''}`}
          onClick={() => failed && days === n ? refresh(x => x + 1) : setDays(n)}>{t('activity:days', { count: n })}</button>)}
        <button className={control} disabled={pending} onClick={() => refresh(x => x + 1)} aria-label={t('activity:refresh')}>
          <RefreshCw size={17} className={pending ? "motion-safe:animate-spin" : undefined} />
        </button>
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      {Object.entries({ summary: 'tabs.overview', activity: 'engagement.title', weekly: 'weekly.title', growth: 'growth.title' }).map(([value, label]) =>
        <button key={value} aria-pressed={view === value}
        className={control + (view === value ? ' bg-brand text-brand-foreground hover:bg-brand-hover' : '')}
        onClick={() => setView(value)}>{t(label)}</button>)}
    </div>
    {pending && data && <span className="sr-only" role="status">{t('activity:days', { count: days })} · {t('activity:loading')}</span>}
    {failed && <div role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
      {t('activity:days', { count: days })} · {t('activity:loadFailed')}{' '}
      <button className="cursor-pointer underline" onClick={() => refresh(x => x + 1)}>{t('activity:refresh')}</button>
    </div>}
    {!data && pending && <div className="h-64 rounded-2xl bg-muted p-5" role="status">{t('activity:loading')}</div>}
    {data && <Report selected={selected} select={select} view={view} setView={setView} core={core} setCore={setCore}
      data={data} pending={pending} retry={() => refresh(x => x + 1)} />}
  </section>
}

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
function useBusinessReport(days: WindowDays, revision: number) {
  const [result, setResult] = useState<{
    days: WindowDays; revision: number; data: BusinessSummary | null; failed: boolean
  } | null>(null)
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
      setResult(previous => transient && billingAllowed && previous?.data?.metrics[0].current != null
        ? { days, revision, data: previous.data, failed: true }
        : { days, revision, data, failed: false })
    }
    void load().catch(() => {
      if (!signal.aborted) setResult({ days, revision, data: null, failed: true })
    })
    return () => controller.abort()
  }, [days, revision])
  const pending = result?.days !== days || result.revision !== revision
  return { data: result?.data, pending, failed: !pending && result?.failed }
}

function Report({ data, pending, retry, view, setView, core, setCore, selected, select }: {
  selected: number; select: (value: number) => void
  data: BusinessSummary; pending: boolean; retry: () => void; view: string; setView: (key: string) => void; core: boolean; setCore: (value: boolean) => void
}) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const cursor = useChartDate(data.days)
  const { metrics, finance } = data
  const n = (v: number | null) => v == null ? '—' : v.toLocaleString(i18n.language, { maximumFractionDigits: 1 })
  const usd = (v: number) => v.toLocaleString(i18n.language, { style: 'currency', currency: 'USD' })
  const metric = metrics[selected]
  const label = (key: keyof typeof labels) => t('activity:summary.' + labels[key])
  const points = metric.series.map((current, i) => {
    const at = (date: string) => new Date(Date.parse(date) + i * 86_400_000).toISOString().slice(5, 10)
    return { date: at(data.start), previousDate: at(data.priorStart), current, previous: metric.prior[i] }
  })
  const currentDay = points[cursor.index]
  const diff = currentDay.current != null && currentDay.previous != null ? currentDay.current - currentDay.previous : null
  const forecasts = [metrics[0], metrics[2]].map(m => ({
    key: m.key, result: outlook([...m.prior, ...m.series], m.key === 'learners'),
  }))
  const steps = nextSteps(data)
  const signups = metrics[0].current
  const link = (page: string) => <Link className="inline-flex items-center gap-1 text-sm text-brand" to={'/admin/' + page + (page === 'activity' ? '?closedDays=' + data.days : '')}>
    {t('tabs.' + page)} <ArrowRight size={14} />
  </Link>
  const change = (v: number | null, p: number | null) => {
    if (v == null || p == null) return '—'
    if (v === p) return '0%'
    return <b className={v > p ? 'text-success' : 'text-destructive'}>
      {v > p ? '↑ ' : '↓ '}{p ? n(Math.abs(v - p) / p * 100) + '%' : '+' + n(v)}
    </b>
  }
  return <div className="space-y-4" aria-busy={pending}>
    <div className={small}>
      {dates(data.start, data.end)} / {t('business.previous')} {dates(data.priorStart, data.priorEnd)} · {t('business.scope')}
    </div>
    {(signups == null || metrics[0].previous == null || !finance) &&
      <div role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
        {[signups == null && t('business.current'), metrics[0].previous == null && t('business.previous'), !finance && t('tabs.billing')].filter(Boolean).join(' · ')}
        {' — '}{t('activity:loadFailed')} <button className="cursor-pointer underline" onClick={retry}>{t('activity:refresh')}</button>
      </div>}
    {data.integrity && <p className="text-sm text-destructive" role="alert">{t('growth.invalid')}</p>}
    {view === 'summary' && <BusinessGrowth data={data} open={() => setView('growth')} />}
    {view !== 'activity' && view !== 'growth' && <WeeklyReview data={data} full={view === 'weekly'} open={() => setView('weekly')} />}
    <div hidden={view !== 'growth'}><BusinessGrowth data={data} /></div>
    {view === 'growth' ? null : view === 'activity' ? <>
      {data.engagement ? <BusinessEngagement data={data.engagement} core={core} setCore={setCore} /> :
        <p className={panel} role="status">{t('engagement.unavailable')}</p>}
      {link('activity')}
    </> : view === 'weekly' ? link('activity') : <>
    <div className="grid grid-cols-3 gap-1.5 sm:gap-4">
      {metrics.map((m, index) => <button key={m.key} aria-pressed={selected === index} onClick={() => select(index)}
        className={`min-w-0 cursor-pointer rounded-xl border p-2 text-start transition-colors sm:p-5 ${selected === index ? 'border-brand bg-brand/5 ring-1 ring-brand' : 'border-border bg-card hover:bg-muted'}`}>
        <span className="text-xs font-medium sm:text-sm">{label(m.key)}</span>
        <strong className={`my-2 block text-lg tracking-tight wrap-anywhere sm:text-3xl ${selected === index ? 'text-brand' : ''}`}>{n(m.current)}</strong>
        <span className={small}>{change(m.current, m.previous)} <span className="block sm:ms-2 sm:inline">{t('business.previous')} {n(m.previous)}</span></span>
      </button>)}
    </div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(270px,1fr)]">
      <div className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{t('activity:daily.title')} · {label(metric.key)}</h3>{link('activity')}
        </div>
        <div className={`my-3 flex gap-4 ${small}`}>
          <span><span className="me-1 inline-block w-5 border-b-2 border-brand align-middle" />{t('business.current')}</span>
          <span><span className="me-1 inline-block w-5 border-b-2 border-content-tertiary border-dashed align-middle" />{t('business.previous')}</span>
        </div>
        <ResponsiveContainer width="100%" height={185}>
          <LineChart data={points} onClick={cursor.point} onMouseMove={cursor.point} margin={{ top: 6, right: 14, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={25} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={40} tickLine={false} axisLine={false} />
            <Tooltip contentStyle={{ background: 'var(--card)', borderRadius: 10, borderColor: 'var(--border)' }}
              labelFormatter={(date, payload) => date + ' / ' + (payload?.[0]?.payload?.previousDate ?? '')} />
            <Line dataKey="previous" name={t('business.previous')} stroke="var(--content-tertiary)" strokeWidth={2} strokeDasharray="5 5" dot={false} isAnimationActive={false} />
            <Line dataKey="current" name={t('business.current')} stroke="var(--brand)" strokeWidth={2.8} dot={false} isAnimationActive={false} />
            <ReferenceLine x={currentDay.date} stroke="var(--brand)" strokeDasharray="3 3" />
          </LineChart>
        </ResponsiveContainer>
        <ChartDate cursor={cursor} label={label(metric.key) + ' · ' + t('replay.cursor')} values={[
          currentDay.date + '  ' + n(currentDay.current), currentDay.previousDate + '  ' + n(currentDay.previous),
          'Δ ' + (diff != null && diff > 0 ? '+' : '') + n(diff),
        ]} />
        <details className="mt-3 text-sm"><summary className="cursor-pointer text-brand">{t('business.table')}</summary>
          <div className="max-h-64 overflow-auto" tabIndex={0} role="region" aria-label={t('business.table')}><table className="w-full text-start"><thead><tr>
            <th colSpan={2}>{t('business.current')}</th><th colSpan={2}>{t('business.previous')}</th>
          </tr></thead><tbody>{points.map(p => <tr key={p.date} className="border-t border-border text-center">
            <td>{p.date}</td><td>{n(p.current)}</td><td>{p.previousDate}</td><td>{n(p.previous)}</td>
          </tr>)}</tbody></table></div>
        </details>
      </div>
      <section className="rounded-2xl bg-[#13294c] p-5 text-white">
        <h3 className="font-semibold">{t('business.forecast')}</h3>
        <p className="mt-1 text-xs text-blue-100">{dates(data.futureStart, data.futureEnd)}</p>
        {forecasts.map(({ key, result }) => <div key={key} className="my-4 border-t border-white/20 pt-3">
          <div className="flex items-center justify-between gap-2 text-sm">{key === 'signups' ? label(key) : t('business.perDay')}
            <strong className="text-xl text-blue-200">{n(result?.estimate ?? null)}</strong>
          </div>
          <p className="text-xs text-blue-100">{result ? t('business.range', { weeks: result.weeks.length, low: n(result.low), high: n(result.high) }) : t('business.wait')}</p>
        </div>)}
        <p className="text-xs leading-5 text-blue-100">{t('business.method')}</p>
      </section>
    </div>
    {steps.length > 0 && <section className={panel}>
      <h3 className="font-semibold">{t('business.next')}</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
        {steps.map(({ key, count }) => <div key={key} className="border-s-2 border-brand/40 ps-3">
          <p className="mb-2 text-sm leading-6">{t('business.' + key, { value: n(count) })}</p>
          {link(channels[key])}
        </div>)}
      </div>
    </section>}
    <div className="grid gap-4 md:grid-cols-2">
      <section className={panel}>
        <h3 className="font-semibold">{t('activity:funnel.title')}</h3>
        <p className={small}>{t('activity:funnel.hint')} · {t('business.cohort')}</p>
        {([['first_learning', data.activation], ['returned_later', data.returning], ['paid', data.paid]] as const).map(([key, value]) =>
          <div key={key} className="mt-4">
            <div className="flex justify-between gap-2 text-sm"><span>{t('activity:funnel.' + key)} · {n(value)} / {n(signups)}</span>
              <strong>{signups && value != null ? n(100 * value / signups) + '%' : '—'}</strong>
            </div>
            {value != null && signups != null && signups > 0 && <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-brand" style={{ width: signups && value ? (value / signups * 100) + '%' : '0%' }} />
            </div>}
          </div>)}
      </section>
      <section className={panel}>
        <div className="flex items-center justify-between"><h3 className="font-semibold">{t('billing.title')}</h3>{link('billing')}</div>
        <p className={small}>{t('business.billingScope')}</p>
        {finance && <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {([['mrr', usd(finance.mrr)], ['revenue30d', usd(finance.paid30)], ['activeSubscriptions', n(finance.active)],
            ['pastDue', n(finance.pastDue)], ['canceling', n(finance.canceling)], ['refunds30d', n(finance.refunds)]] as const).map(([key, value]) =>
            <div key={key}><dt className={small}>{t('billing.overview.' + key)}</dt>
              <dd className="text-lg font-semibold wrap-anywhere">{value}</dd></div>)}
        </dl>}
      </section>
    </div>
    </>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className={small}>{new Date(data.asOf).toLocaleString(i18n.language)} · {t('business.privacy')}</span>
      <button className={`${control} inline-flex items-center gap-2`} disabled={pending} onClick={() => download(data)}>
        <Download size={16} />{t('business.export')}
      </button>
    </div>
  </div>
}
