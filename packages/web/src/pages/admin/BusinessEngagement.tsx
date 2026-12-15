import { useLayoutEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { growthGroups } from '../../lib/business-audit'
import { ActivitySourceWarning } from './ActivitySourceWarning'
import { ChartDate } from './ChartDate'
import { WeekdayDetail } from './WeekdayComparison'
import type { useChartDate } from './useChartDate'
import { BusinessForecast } from './BusinessForecast'
import { useTranslation } from 'react-i18next'
import { CartesianGrid, DefaultTooltipContent, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { weeklyActive, type Engagement } from '../../lib/business-summary'

const panel = 'min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5'
const small = 'text-xs leading-5 text-muted-foreground'
const chartKeys = ['dau', 'wau', 'mau'] as const
const lags = { dau: 1, wau: 7, mau: 30 }
const colors = ['#0c9479', '#3675dd', '#925ecc']
const heat = ['bg-brand/5', 'bg-brand/10', 'bg-brand/20', 'bg-brand/30', 'bg-brand/40']
const flow = ['previous', 'retained', 'newcomers', 'existing', 'lost', 'current'] as const
const table = 'w-full text-end text-sm whitespace-nowrap [&_th]:font-medium [&_th]:text-muted-foreground [&_tr]:border-b [&_tr]:border-border [&_td]:p-2 [&_th]:p-2 [&_th]:text-end [&_td:first-child]:text-start [&_th:first-child]:text-start'

export function BusinessEngagement({ data, core, setCore, cursor }: {
  cursor: ReturnType<typeof useChartDate>
  data: Record<'broad' | 'core', Engagement>; core: boolean; setCore: (value: boolean) => void
}) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const a = core ? data.core : data.broad
  const [params, setParams] = useSearchParams()
  const chart = useRef<HTMLElement>(null)
  const requestedDay = params.get('day')
  useLayoutEffect(() => {
    // A link from a row at the bottom of the weekly report must land on the chart.
    if (!requestedDay || !chart.current) return
    chart.current.querySelector<HTMLInputElement>('[data-chart-date]')?.focus({ preventScroll: true })
    chart.current.scrollIntoView({ block: 'nearest' })
  }, [requestedDay])
  const focus = chartKeys.find(k => k === params.get('focus'))
  function chooseSeries(key: string) {
    if ((focus ?? 'all') === key) return
    const next = new URLSearchParams(params)
    next.set('focus', key)
    setParams(next, { replace: true, preventScrollReset: true })
  }
  const recent = a.trend.slice(-30).map((row, i) => {
    const prior = focus ? a.trend[a.trend.length - 30 + i - lags[focus]] : undefined
    return { ...row, previous: focus && prior ? prior[focus] : null, priorDay: prior?.day }
  })
  const point = recent[cursor.index]
  // Crossing the chart to reach a date button must not move its starting day.
  const [preview, setPreview] = useState<string | null>(null)
  const last = a.trend.at(-1)!
  const estimate = weeklyActive(a.trend)
  const predicted = weeklyActive(a.trend, 7)
  const n = (v: number | null) => v == null ? '—' : v.toLocaleString(i18n.language, { maximumFractionDigits: 1 })
  const rate = (x: number, y: number) => y ? n(100 * x / y) + '%' : '—'
  const badge = (v: number) => <b className={v < 0 ? 'text-destructive' : v > 0 ? 'text-success' : ''}>{v > 0 ? '+' : ''}{n(v)}</b>
  const delta = focus && point[focus] != null && point.previous != null ? point[focus] - point.previous : null
  const signed = (value: number | null) => (value != null && value > 0 ? '+' : '') + n(value)
  const percent = delta != null && point.previous ? ' (' + signed(100 * delta / point.previous) + '%)' : ''
  const lines = chartKeys.map((k, i) => ({ key: k as string, label: k.toUpperCase(), color: colors[i], dash: '' }))
  const shown = focus ? [
    lines[chartKeys.indexOf(focus)],
    { key: 'previous', label: t('activity:daysAgo', { count: lags[focus] }), color: '#78859e', dash: '5 4' },
  ] : lines
  const growth = new URLSearchParams(params)
  growth.delete('channel')
  growth.set('tab', 'growth')
  const sources = [...a.channels].sort((p, q) => p.current - p.previous - (q.current - q.previous))
  const source = (key: string) => t('activity:sourceKinds.' + (key === 'campaign' ? 'utm' : key === 'external' ? 'referral' : key))
  const label = (key: typeof flow[number]) => t((key === 'previous' || key === 'current' ? 'business.' : 'engagement.') + key)
  return <div className="flex min-w-0 flex-col gap-4">
    <div className="order-first flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="font-semibold">{t('engagement.title')}</h3>
        <p className={small}>{t(core ? 'activity:summary.learnersHint' : 'activity:summary.activeUsersHint')} · {t('engagement.unique')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {[false, true].map(value => <button key={String(value)} aria-pressed={core === value}
          className={'cursor-pointer rounded-lg border border-border px-3 py-2 text-sm ' + (core === value ? 'bg-brand text-brand-foreground' : 'bg-card')}
          onClick={() => setCore(value)}>{t(value ? 'tabs.study' : 'engagement.all')}</button>)}
      </div>
    </div>
    <div className="order-first flex flex-wrap gap-1.5" role="group" aria-label={t('activity:daily.title')}>
      {['all', ...chartKeys].map(key => <button key={key} type="button" data-series={key}
        aria-pressed={(focus ?? 'all') === key} onClick={() => chooseSeries(key)}
        className="min-h-10 cursor-pointer rounded-lg border border-border px-2 text-xs font-semibold hover:border-brand aria-pressed:bg-brand aria-pressed:text-brand-foreground sm:px-4">
        {key === 'all' ? t('weekly.all') : key.toUpperCase()}
      </button>)}
    </div>
    <div className={panel + ' grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 [&_strong]:block [&_strong]:text-2xl'}>
      {chartKeys.map(key => {
        const lag = lags[key]
        const prev = a.trend.at(-1 - lag)![key]
        return <div key={key}><span className={small}>{key.toUpperCase()} · {t('activity:days', { count: lag })}</span>
          <strong>{n(last[key])}</strong><span className={small}>{last[key] == null || prev == null ? '—' : badge(last[key] - prev)} · {t('activity:daysAgo', { count: lag })} {n(prev)}</span></div>
      })}
      <div><span className={small}>DAU / MAU</span><strong>{rate(last.dau, last.mau)}</strong></div>
      <div><span className={small}>{t('activity:today')} · {t('engagement.partial')}</span><strong>{n(a.today)}</strong></div>
    </div>
    <div className="contents gap-4 sm:grid lg:grid-cols-[minmax(0,2fr)_minmax(270px,1fr)]">
      <section ref={chart} className={panel + ' max-sm:order-first'}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{t('activity:daily.title')} · {t('activity:days', { count: 30 })}</h3>
          <div className="flex gap-3 text-xs">{shown.map(line => <span key={line.key}>
            <span className="me-1 inline-block w-4 border-b-2 align-middle" style={{ borderColor: line.color, borderStyle: line.dash ? 'dashed' : 'solid' }} />{line.label}</span>)}</div>
        </div>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={recent} onClick={cursor.point}
            onMouseMove={state => setPreview(recent[Number(state.activeTooltipIndex)]?.day ?? null)}
            onMouseLeave={() => setPreview(null)} margin={{ right: 16, top: 5 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="day" tickFormatter={s => s.slice(5)} tick={{ fontSize: 11 }} minTickGap={24} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={44} />
            <Tooltip cursor={false} content={props => props.label === preview ? <DefaultTooltipContent {...props} /> : null}
              contentStyle={{ background: 'var(--card)', borderRadius: 10, borderColor: 'var(--border)' }} />
            {shown.map(line => <Line key={line.key} dataKey={line.key} name={line.label} stroke={line.color} strokeDasharray={line.dash}
              strokeWidth={2.4} dot={false} isAnimationActive={false} />)}
            <ReferenceLine x={point.day} stroke="var(--brand)" strokeDasharray="3 3" />
          </LineChart>
        </ResponsiveContainer>
        <ChartDate cursor={cursor} label={t('replay.cursor')}
          values={focus ? [
            point.day.slice(5) + ' · ' + n(point[focus]),
            point.priorDay?.slice(5) + ' · ' + n(point.previous),
            'Δ ' + signed(delta) + percent,
          ] : [point.day.slice(5), ...chartKeys.map(k => k.toUpperCase() + ' ' + n(point[k]))]} />
        {focus === 'dau' && <WeekdayDetail trend={a.trend} cursor={cursor} />}
        <details className="text-sm"><summary className="cursor-pointer text-brand">{t('business.table')} · {t('activity:days', { count: 60 })}</summary>
          <div className="max-h-64 overflow-auto" tabIndex={0} role="region" aria-label={t('business.table')}><table className={table}><thead><tr>
            <th>{t('activity:daily.title')}</th><th>DAU</th><th>WAU</th><th>MAU</th>
          </tr></thead><tbody>{[...a.trend].reverse().map(r => <tr key={r.day}>
            <td>{r.day}</td>{chartKeys.map(k => <td key={k}>{n(r[k])}</td>)}
          </tr>)}</tbody></table></div>
        </details>
      </section>
      <section className="space-y-3 rounded-2xl bg-[#13294c] p-5 text-white">
        <h3 className="font-semibold">WAU · {t('business.forecast')}</h3>
        <strong className="block text-3xl text-blue-200">{n(estimate)}</strong>
        <p className="border-t border-white/20 pt-3 text-sm">{t('engagement.backtest', {
          predicted: n(predicted), actual: n(last.wau), error: n(predicted == null ? null : Math.abs(predicted - last.wau)),
        })}</p>
        <p className="text-xs leading-5 text-blue-100">{t('engagement.model')}</p>
      </section>
    </div>
    <BusinessForecast trend={a.trend} />
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t('engagement.net')} {badge(a.current - a.previous)}</h3>
        <span className="text-sm">{t('engagement.rate')} <strong>{rate(a.retained, a.previous)}</strong></span>
      </div>
      <div className="my-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {flow.map(k => <div key={k} className="rounded-lg bg-muted p-3"><div className={small}>{label(k)}</div><strong className="text-xl">{n(a[k])}</strong></div>)}
      </div>
      <p className={small}>{t('engagement.flow')}</p>
    </section>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(270px,1fr)]">
      <section className={panel}>
        <h3 className="font-semibold">{t('activity:sources.source')} · {t('engagement.net')}</h3>
        <div className="my-2 overflow-x-auto" tabIndex={0} role="region" aria-label={t('activity:sources.source')}><table className={table}><thead><tr>
          <th>{t('activity:sources.source')}</th><th>{label('previous')}</th><th>{label('current')}</th><th>Δ</th>
          <th>{label('newcomers')}</th><th>{label('lost')}</th><th>{t('engagement.rate')}</th>
        </tr></thead><tbody>{sources.map(c => <tr key={c.key}>
          <td>{source(c.key)}</td><td>{n(c.previous)}</td><td>{n(c.current)}</td><td>{badge(c.current - c.previous)}</td>
          <td>{n(c.newcomers)}</td><td>{n(c.lost)}</td><td>{rate(c.retained, c.previous)}</td>
        </tr>)}</tbody></table></div>
        {!sources.length && <p className={small}>{t('activity:empty')}</p>}
        <ActivitySourceWarning channels={sources} explore={growthGroups(data) ? '?' + growth : undefined} />
      </section>
      <section className={panel}>
        <h3 className="font-semibold">{t('engagement.frequency')}</h3>
        {a.frequency.map((value, i) => <div className="mt-4 flex items-center gap-2 text-sm" key={i}>
          <span className="w-11">{['1', '2–3', '4–6', '7+'][i]}</span>
          <progress aria-label={t('engagement.frequency') + ' · ' + ['1', '2–3', '4–6', '7+'][i]} className="h-2 min-w-0 flex-1 accent-brand" max={a.current || 1} value={value} />
          <b>{n(value)}</b><span className="w-14 text-end">{rate(value, a.current)}</span>
        </div>)}
      </section>
    </div>
    <section className={panel}>
      <h3 className="font-semibold">{t('activity:cohorts.title')}</h3>
      <p className={small}>{t('engagement.cohorts')}</p>
      <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label={t('activity:cohorts.title')}><table className={table}><thead><tr>
        <th>{t('activity:cohorts.week')}</th><th>{t('activity:cohorts.size')}</th><th>D1</th><th>D7</th><th>D30</th>
      </tr></thead><tbody>{a.cohorts.map(c => <tr key={c.start}>
        <td>{c.start.slice(5)} – {new Date(Date.parse(c.start) + 6 * 86400000).toISOString().slice(5, 10)}</td><td>{n(c.size)}</td>
        {(['d1', 'd7', 'd30'] as const).map(k => {
          const [returned, eligible] = c[k]
          return <td key={k} className={eligible ? heat[Math.min(4, Math.floor(returned * 10 / eligible))] : ''}>
            {rate(returned, eligible)} {eligible > 0 && <small className="ms-1 block sm:inline">{n(returned)} / {n(eligible)}</small>}
          </td>
        })}
      </tr>)}</tbody></table></div>
    </section>
  </div>
}
