import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, RefreshCw } from 'lucide-react'
import { weeklyActive, type BusinessSummary, type Engagement } from '../../lib/business-summary'
import { growthGroups } from '../../lib/business-audit'
import { WeekdayStrip } from './WeekdayComparison'
import { ActivitySourceWarning } from './ActivitySourceWarning'
import { AdminProgress } from '../../components/admin/AdminProgress'

const series = [['dau', 1, '#079573'], ['wau', 7, '#376fda'], ['mau', 30, '#865bcf']] as const
const card = 'min-w-0 rounded-xl border border-border bg-card p-3 text-start hover:border-brand focus-visible:outline-brand sm:p-4'
const muted = 'text-xs leading-5 text-muted-foreground'
const amount = 'block text-lg font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-2xl'

function Trend({ values, color }: { values: number[]; color: string }) {
  const known = values.filter(Number.isFinite)
  const min = Math.min(...known)
  const range = Math.max(...known) - min
  const path = values.map((value, i) => !Number.isFinite(value) ? '' :
    (Number.isFinite(values[i - 1]) ? 'L' : 'M') + i * 4 + ' ' + (range ? 28 - 25 * (value - min) / range : 15)).join(' ')
  return <svg className="mt-2 h-7 w-full" aria-hidden="true" viewBox="0 0 116 32" preserveAspectRatio="none">
    <path d={path} stroke={color} fill="none" strokeWidth={1.8} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
  </svg>
}

function ActivityBridge({ activity, href, explore }: { activity: Engagement; href: string; explore?: string }) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const { current, previous, newcomers, existing, lost, retained } = activity
  if (current == null || previous == null) return null
  const number = (n: number) => n.toLocaleString(i18n.language)
  const signed = (n: number) => (n > 0 ? '+' : '') + number(n || 0)
  const mix = [
    { key: 'retained', value: retained, color: 'bg-[#574486]' },
    { key: 'newcomers', value: newcomers, color: 'bg-[#178171]' },
    { key: 'existing', value: existing, color: 'bg-[#5896dc]' },
  ]
  const figures = [
    ['newcomers', signed(newcomers), 'text-success'],
    ['existing', signed(existing), 'text-success'],
    ['lost', signed(-lost), 'text-destructive'],
    ['rate', previous ? (retained / previous).toLocaleString(i18n.language, { style: 'percent', maximumFractionDigits: 1 }) : '—', ''],
  ]
  return <div className={card + ' space-y-2'}>
    <Link className="block space-y-2" to={href}>
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span className="text-sm font-semibold">{t('activity:days', { count: 30 })} · {t('engagement.net')}{' '}
        <b className={current < previous ? 'text-destructive' : current > previous ? 'text-success' : ''}>{signed(current - previous)}</b>
      </span>
      <span className={muted + ' flex items-center gap-1'}>{t('business.previous')} {number(previous)} → {number(current)} <ArrowUpRight size={14} aria-hidden /></span>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {figures.map(([key, value, color]) => <div key={key} className="min-w-0">
        <span className={muted}>{t('engagement.' + key)}</span>
        <strong className={'block text-lg [overflow-wrap:anywhere] ' + color}>{value}</strong>
      </div>)}
    </div>
    <div aria-hidden className="flex h-1.5 overflow-hidden rounded-full bg-muted">
      {mix.map(row => <span key={row.key} className={row.color} style={{ width: (current ? 100 * row.value / current : 0) + '%' }} />)}
    </div>
    <div className={muted + ' flex flex-wrap gap-x-3'}>
      {mix.map(row => <span key={row.key}>
        <span className={'me-1 inline-block size-2 rounded-full ' + row.color} />{t('engagement.' + row.key)} {number(row.value)}
      </span>)}
    </div>
    </Link>
    <ActivitySourceWarning channels={activity.channels} explore={explore} />
  </div>
}

export function OverviewPulse({ data, pending, failed, refresh }: {
  data?: BusinessSummary | null; pending: boolean; failed?: boolean; refresh: () => void
}) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const [params, setParams] = useSearchParams()
  const scope = params.get('scope') === 'core' ? 'core' : 'broad'
  function setScope(key: string) {
    if (scope === key) return
    const next = new URLSearchParams(params)
    next.set('scope', key)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const engagement = data?.engagement
  const trend = engagement?.[scope].trend
  const activity = '/admin/business?days=30&tab=activity&scope=' + scope
  const n = (value?: number | null) => value == null ? '—' : value.toLocaleString(i18n.language)
  const money = (value?: number) => value == null ? '—' : value.toLocaleString(i18n.language, { style: 'currency', currency: 'USD' })
  const finance = data?.finance
  const signup = data?.metrics[0]
  const stat = (href: string, label: string, value: string, note: string) =>
    <Link to={href} className={card}>
      <span className="flex items-center justify-between gap-1 text-sm font-medium">{label}<ArrowUpRight size={15} aria-hidden /></span>
      <strong className={amount}>{value}</strong><span className={muted}>{note}</span>
    </Link>
  return <section className="space-y-3 tabular-nums" aria-busy={pending} aria-label={t('tabs.business')}>
    <AdminProgress busy={pending} />
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-base font-semibold">{t('activity:today')} · KST</h2>
        <Link data-ai-open to="/admin/business?days=30&tab=ai" className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-brand/10 px-3 text-sm font-semibold text-brand hover:underline">
          {t('aiBrief.title')} <ArrowUpRight size={15} aria-hidden />
        </Link>
      </div>
      <button type="button" className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-muted"
        disabled={pending} onClick={refresh}>
        {data && <time dateTime={data.asOf}>{new Date(data.asOf).toLocaleString(i18n.language, { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' })}</time>}
        <RefreshCw size={15} className={pending ? 'motion-safe:animate-spin' : ''} aria-hidden />{t('activity:refresh')}
      </button>
    </div>
    {(failed || (!pending && (!engagement || !finance))) && <p role="alert" className="text-sm text-destructive">
      {failed ? t('tabs.business') : [!engagement && t('engagement.title'), !finance && t('tabs.billing')].filter(Boolean).join(' · ')}
      {' · '}{t('activity:loadFailed')}
    </p>}
    <div className="grid grid-cols-2 items-center gap-3 rounded-xl bg-slate-900 p-4 text-white sm:grid-cols-[1fr_1fr_auto] sm:px-6">
      <div><span className="text-xs text-slate-200">{t('engagement.all')}</span><strong className={amount}>{n(engagement?.broad.today)}</strong></div>
      <div><span className="text-xs text-slate-200">{t('activity:summary.learners')}</span><strong className={amount}>{n(engagement?.core.today)}</strong></div>
      <Link to={activity} className="col-span-2 flex items-center gap-1 text-sm font-medium hover:underline sm:col-span-1">{t('engagement.title')} <ArrowUpRight size={16} /></Link>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={muted}>{data?.end} · {t('engagement.unique')} · KST</span>
      <div className="flex gap-1 rounded-xl bg-muted p-1">
        {(['broad', 'core'] as const).map(key => <button key={key} type="button" aria-pressed={scope === key}
          className="min-h-9 cursor-pointer rounded-lg px-3 text-xs font-medium aria-pressed:bg-card aria-pressed:text-brand aria-pressed:shadow-sm"
          onClick={() => setScope(key)}>{key === 'core' ? t('activity:summary.learners') : t('engagement.all')}</button>)}
      </div>
    </div>
    <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
      {series.map(([key, lag, color]) => {
        const current = trend?.at(-1)?.[key]
        const prior = trend?.at(-1 - lag)?.[key]
        const delta = current == null || prior == null ? null : current - prior
        return <Link key={key} to={activity + '&focus=' + key} className={card}>
          <span className="text-sm font-semibold">{key.toUpperCase()}</span>
          <strong className={amount}>{n(current)}</strong>
          <span className={muted}>{trend?.at(-1 - lag)?.day.slice(5)}{' '}
            <b className={!delta ? '' : delta > 0 ? 'text-success' : 'text-destructive'}>{delta != null && delta > 0 && '+'}{n(delta)}</b>
          </span>
          <Trend values={trend?.slice(-30).map(row => row[key]) ?? []} color={color} />
        </Link>
      })}
    </div>
    {trend?.length === 60 && <WeekdayStrip trend={trend} href={activity} />}
    {engagement && <ActivityBridge activity={engagement[scope]} href={activity + '&focus=mau'}
      explore={growthGroups(engagement) ? '/admin/business?days=30&tab=growth&scope=' + scope : undefined} />}
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      {stat('/admin/business?days=30&metric=signups', t('activity:summary.signups'), n(signup?.current), t('activity:days', { count: 30 }) + ' · ' + t('business.previous') + ' ' + n(signup?.previous))}
      {stat('/admin/business?tab=weekly', t('business.forecast'), n(engagement && weeklyActive(engagement.core.trend)), t('activity:summary.learners') + ' · ' + t('weekly.title'))}
      {stat('/admin/billing', t('billing.overview.mrr'), money(finance?.mrr), t('billing.overview.activeSubscriptions') + ' ' + n(finance?.active))}
      {stat('/admin/billing', t('billing.overview.revenue30d'), money(finance?.paid30), t('billing.overview.pastDue') + ' ' + n(finance?.pastDue))}
    </div>
  </section>
}
