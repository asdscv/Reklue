import { AdminProgress } from '../../components/admin/AdminProgress'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { businessPeriods, type WindowDays } from '../../lib/business-summary'
import { useTranslation } from 'react-i18next'
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AdminStatCard } from '../../components/admin/AdminStatCard'
import { calendarRange } from '../../lib/traffic-analytics'
import {
  ACTIVITY_FEATURES, daysSince, fetchActivity, fetchUserActivity, percent, splitSource,
  type ActivityFeature, type ActivityFilters, type ActivityReport, type ActivitySort, type UserActivity,
} from '../../lib/activity-analytics'

const PAGE = 50
const control = 'rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground min-w-0'
const button = `${control} cursor-pointer disabled:opacity-50 disabled:cursor-default hover:bg-accent`
const card = 'rounded-xl border border-border bg-card p-4'
const FEATURE_COLORS: Record<ActivityFeature, string> = {
  flashcard: 'bg-brand/10 text-brand', quiz: 'bg-purple-500/10 text-purple-600', brain: 'bg-teal-500/10 text-teal-600',
  ai_generate: 'bg-pink-500/10 text-pink-600', learning: 'bg-success/10 text-success', deck_created: 'bg-orange-500/10 text-orange-600',
  content_read: 'bg-warning/10 text-warning', visit: 'bg-muted text-muted-foreground',
}

function dateInput(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function lastDays(days: number) {
  const end = new Date(), start = new Date()
  start.setDate(start.getDate() - days + 1)
  return calendarRange(dateInput(start), dateInput(end))
}
function initialFilters(): ActivityFilters {
  return { ...lastDays(30), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, include_internal: false,
    feature: 'all', search: '', sort: 'last_active', offset: 0, limit: PAGE }
}

export function AdminActivityPage() {
  const [params] = useSearchParams()
  const requested = Number(params.get('closedDays'))
  const closed = requested === 7 || requested === 30 || requested === 90 ? requested : null
  return <ActivityView key={closed ?? 'live'} closed={closed} />
}

function ActivityView({ closed }: { closed: WindowDays | null }) {
  const { t, i18n } = useTranslation('activity')
  const [filters, setFilters] = useState(() => closed
    ? { ...businessPeriods(closed, new Date()).current, limit: PAGE } : initialFilters())
  const [range, setRange] = useState<WindowDays>(closed ?? 30)
  const [searchInput, setSearchInput] = useState('')
  const [result, setResult] = useState<{ report: ActivityReport; filters: ActivityFilters; days: WindowDays } | null>(null)
  const report = result?.report
  const shown = result?.filters ?? filters
  const shownDays = result?.days ?? range
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const n = (v: number | null | undefined) => v == null ? '—' : v.toLocaleString(i18n.language)
  const pct = (v: number | null) => v == null ? '—' : `${v}%`
  const date = (v: string | null) => v ? new Date(v).toLocaleDateString(i18n.language, { timeZone: shown.timezone }) : '—'
  const ago = (v: string | null) => {
    const d = daysSince(v)
    return d == null ? t('never') : d === 0 ? t('today') : t('daysAgo', { count: d })
  }
  const sourceName = (source: string) => {
    const { kind, name } = splitSource(source)
    return name ? `${t(`sourceKinds.${kind}`, { defaultValue: kind })} · ${name}` : t(`sourceKinds.${kind}`, { defaultValue: kind })
  }
  const update = (patch: Partial<ActivityFilters>) => setFilters(f => ({ ...f, offset: 0, ...patch }))

  useEffect(() => {
    const timer = setTimeout(() => { if (searchInput !== filters.search) update({ search: searchInput }) }, 300)
    return () => clearTimeout(timer)
  }, [searchInput, filters.search])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setError('')
    fetchActivity(filters, controller.signal).then(
      data => { if (!controller.signal.aborted) setResult({ report: data, filters, days: range }) },
      e => { if (!controller.signal.aborted) { setResult(null); setError((e as { message?: string })?.message || t('loadFailed')) } },
    ).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, range, revision])

  const s = report?.summary
  const funnelSteps = useMemo(() => report ? ([
    ['signed_up', report.funnel.signed_up], ['made_deck', report.funnel.made_deck],
    ['first_learning', report.funnel.first_learning], ['returned_later', report.funnel.returned_later],
    ['learned_after_7d', report.funnel.learned_after_7d], ['checkout_started', report.funnel.checkout_started],
    ['paid', report.funnel.paid],
  ] as const) : [], [report])

  return <section className="space-y-5" aria-label={t('title')}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-xl font-semibold text-foreground">{t('title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('subtitle')}</p>
        {closed && <p className="text-xs text-muted-foreground">
          {date(shown.start)} – {date(new Date(Date.parse(shown.end) - 1).toISOString())} · KST
        </p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {([7, 30, 90] as const).map(days => <button key={days} type="button"
          aria-pressed={shownDays === days} aria-busy={loading && range === days}
          className={`${button} ${shownDays === days ? 'border-brand text-brand' : ''}`}
          onClick={() => {
            if (days === range && !error) return
            setRange(days)
            if (!closed) return update(lastDays(days))
            const { start, end } = businessPeriods(days, new Date()).current
            update({ start, end })
          }}>{t('days', { count: days })}</button>)}
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={filters.include_internal} onChange={e => update({ include_internal: e.target.checked })} />
          {t('includeInternal')}
        </label>
        <button type="button" className={button} disabled={loading} onClick={() => setRevision(v => v + 1)}>{t('refresh')}</button>
      </div>
    </div>

    <AdminProgress busy={loading} />
    {error && <div role="alert" className="rounded-lg bg-destructive/10 p-4 text-destructive">{t('loadFailed')} {error}</div>}
    {loading && !report && <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p>}

    {report && s && <div className="space-y-5" aria-busy={loading}>
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <AdminStatCard label={t('summary.activeUsers')} value={n(s.active_users)} subtitle={t('summary.activeUsersHint')} />
        <AdminStatCard label={t('summary.learners')} value={n(s.learners)} color="green" subtitle={t('summary.learnersHint')} />
        <AdminStatCard label={t('summary.signups')} value={n(s.signups)} color="purple" />
        <AdminStatCard label={t('summary.activation')} value={pct(percent(s.activated, s.signups))} color="teal"
          subtitle={t('summary.activationHint', { activated: n(s.activated), signups: n(s.signups) })} />
        <AdminStatCard label={t('summary.avgActiveDays')} value={s.avg_active_days == null ? '—' : String(s.avg_active_days)} color="orange" subtitle={t('summary.avgActiveDaysHint')} />
        <AdminStatCard label={t('summary.dormant')} value={n(s.dormant_30d)} color="red"
          subtitle={t('summary.dormantHint', { total: n(s.total_users) })} />
      </div>

      <div className={card}>
        <h3 className="text-sm font-medium text-foreground mb-3">{t('daily.title')}</h3>
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={report.daily}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border, #e5e7eb)" />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={32} />
            <Tooltip />
            <Legend />
            <Bar isAnimationActive={false} dataKey="signups" name={t('daily.signups')} fill="#a855f7" />
            <Line isAnimationActive={false} dataKey="active_users" name={t('daily.active')} stroke="#3b82f6" dot={false} strokeWidth={2} />
            <Line isAnimationActive={false} dataKey="learners" name={t('daily.learners')} stroke="#10b981" dot={false} strokeWidth={2} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className={card}>
          <h3 className="text-sm font-medium text-foreground">{t('funnel.title')}</h3>
          <p className="text-xs text-muted-foreground mb-3">{t('funnel.hint')}</p>
          <ol className="space-y-2">
            {funnelSteps.map(([key, value]) => {
              const share = percent(value, report.funnel.signed_up)
              return <li key={key} className="text-sm">
                <div className="flex justify-between gap-2"><span>{t(`funnel.${key}`)}</span>
                  <span className="tabular-nums text-muted-foreground">{n(value)} · {pct(share)}</span></div>
                <div className="mt-1 h-2 rounded bg-muted overflow-hidden"><div className="h-full bg-brand" style={{ width: `${share ?? 0}%` }} /></div>
              </li>
            })}
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">{t('funnel.median', {
            value: report.funnel.median_minutes_to_first_learning == null ? '—' : n(Math.round(report.funnel.median_minutes_to_first_learning)) })}</p>
        </div>

        <div className={card}>
          <h3 className="text-sm font-medium text-foreground mb-3">{t('features.title')}</h3>
          <Table head={[t('features.feature'), t('features.users'), t('features.events'), t('features.amount')]}>
            {report.features.map(f => <tr key={f.feature} className="hover:bg-muted cursor-pointer"
              onClick={() => update({ feature: f.feature })} title={t('features.filterHint')}>
              <td className="px-3 py-2"><FeatureBadge feature={f.feature} label={t(`feature.${f.feature}`)} /></td>
              <td className="px-3 py-2 tabular-nums">{n(f.users)} <span className="text-xs text-muted-foreground">{pct(percent(f.users, s.active_users))}</span></td>
              <td className="px-3 py-2 tabular-nums">{n(f.events)}</td>
              <td className="px-3 py-2 tabular-nums text-muted-foreground">{f.amount ? `${n(Math.round(f.amount))} ${t(`amountUnit.${f.feature}`, { defaultValue: '' })}` : '—'}</td>
            </tr>)}
            {!report.features.length && <Empty colSpan={4} text={t('empty')} />}
          </Table>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className={card}>
          <h3 className="text-sm font-medium text-foreground">{t('sources.title')}</h3>
          <p className="text-xs text-muted-foreground mb-3">{t('sources.hint')}</p>
          <Table head={[t('sources.source'), t('sources.signups'), t('sources.activated'), t('sources.returned'), t('sources.paid')]}>
            {report.sources.map(r => <tr key={r.source}>
              <td className="px-3 py-2 break-all">{sourceName(r.source)}</td>
              <td className="px-3 py-2 tabular-nums">{n(r.signups)}</td>
              <td className="px-3 py-2 tabular-nums">{n(r.activated)} <span className="text-xs text-muted-foreground">{pct(percent(r.activated, r.signups))}</span></td>
              <td className="px-3 py-2 tabular-nums">{n(r.returned)} <span className="text-xs text-muted-foreground">{pct(percent(r.returned, r.signups))}</span></td>
              <td className="px-3 py-2 tabular-nums">{n(r.paid)}</td>
            </tr>)}
            {!report.sources.length && <Empty colSpan={5} text={t('empty')} />}
          </Table>
          {report.landing_pages.length > 0 && <>
            <h4 className="mt-4 mb-2 text-xs font-medium text-muted-foreground">{t('sources.landing')}</h4>
            <ul className="space-y-1 text-sm">{report.landing_pages.map(l => <li key={l.path} className="flex justify-between gap-2">
              <span className="truncate font-mono text-xs">{l.path}</span><span className="tabular-nums">{n(l.signups)}</span></li>)}</ul>
          </>}
        </div>

        <div className={card}>
          <h3 className="text-sm font-medium text-foreground">{t('cohorts.title')}</h3>
          <p className="text-xs text-muted-foreground mb-3">{t('cohorts.hint')}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead><tr className="text-muted-foreground">
                <th className="px-2 py-1 text-left">{t('cohorts.week')}</th><th className="px-2 py-1 text-right">{t('cohorts.size')}</th>
                {Array.from({ length: 8 }, (_, i) => <th key={i} className="px-2 py-1 text-center">W{i}</th>)}
              </tr></thead>
              <tbody>{report.cohorts.map(c => <tr key={c.week}>
                <td className="px-2 py-1 whitespace-nowrap">{c.week}</td><td className="px-2 py-1 text-right">{n(c.size)}</td>
                {Array.from({ length: 8 }, (_, i) => {
                  const v = c.retention[i]
                  if (v == null) return <td key={i} />
                  const p = percent(v, c.size) ?? 0
                  return <td key={i} className="px-1 py-1 text-center">
                    <span className="block rounded px-1 py-0.5" style={{ background: `rgba(59,130,246,${Math.min(0.9, p / 100 + 0.05)})`, color: p > 45 ? 'white' : undefined }}>{p}%</span>
                  </td>
                })}
              </tr>)}
              {!report.cohorts.length && <tr><td colSpan={10} className="py-4 text-center text-muted-foreground">{t('empty')}</td></tr>}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <h3 className="text-sm font-medium text-foreground">{t('users.title', { count: report.users_total })}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <input className={`${control} w-44`} placeholder={t('users.search')} value={searchInput} maxLength={100}
              onChange={e => setSearchInput(e.target.value)} />
            <select className={control} value={filters.feature} onChange={e => update({ feature: e.target.value as ActivityFilters['feature'] })}>
              <option value="all">{t('users.allFeatures')}</option>
              {ACTIVITY_FEATURES.map(f => <option key={f} value={f}>{t(`feature.${f}`)}</option>)}
            </select>
            <select className={control} value={filters.sort} onChange={e => update({ sort: e.target.value as ActivitySort })}>
              {(['last_active', 'active_days', 'events', 'signup'] as const).map(k => <option key={k} value={k}>{t(`users.sort.${k}`)}</option>)}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-xs text-muted-foreground"><tr>
              {['name', 'joined', 'source', 'lastActive', 'activeDays', 'flashcard', 'quiz', 'brain', 'ai', 'visits'].map(k =>
                <th key={k} scope="col" className="px-3 py-2 text-left font-medium whitespace-nowrap">{t(`users.col.${k}`)}</th>)}
            </tr></thead>
            <tbody inert={loading} className="divide-y divide-border">
              {report.users.map(u => <tr key={u.id} className="hover:bg-muted cursor-pointer" onClick={() => setSelected(u.id)}>
                <td className="px-3 py-2">{u.display_name || u.id.slice(0, 8)}{u.is_internal && <span className="ml-1 text-xs text-purple-600">{t('internal')}</span>}</td>
                <td className="px-3 py-2 whitespace-nowrap">{date(u.created_at)}</td>
                <td className="px-3 py-2 text-xs break-all">{sourceName(u.source)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{ago(u.last_active_at)}</td>
                <td className="px-3 py-2 tabular-nums">{n(u.active_days)}</td>
                <td className="px-3 py-2 tabular-nums">{u.flashcard ? `${n(u.flashcard)} · ${n(u.cards_studied)}${t('cardsShort')}` : '—'}</td>
                <td className="px-3 py-2 tabular-nums">{u.quiz ? n(u.quiz) : '—'}</td>
                <td className="px-3 py-2 tabular-nums">{u.brain ? n(u.brain) : '—'}</td>
                <td className="px-3 py-2 tabular-nums">{u.ai_generate ? n(u.ai_generate) : '—'}</td>
                <td className="px-3 py-2 tabular-nums text-muted-foreground">{u.visits ? n(u.visits) : '—'}</td>
              </tr>)}
              {!report.users.length && <Empty colSpan={10} text={t('empty')} />}
            </tbody>
          </table>
        </div>
        {report.users_total > PAGE && <div className="flex items-center justify-between px-4 py-3 border-t border-border text-xs">
          <button className={button} disabled={filters.offset === 0} onClick={() => setFilters(f => ({ ...f, offset: Math.max(0, f.offset - PAGE) }))}>{t('prev')}</button>
          <span>{shown.offset / PAGE + 1} / {Math.ceil(report.users_total / PAGE)}</span>
          <button className={button} disabled={filters.offset + PAGE >= report.users_total} onClick={() => setFilters(f => ({ ...f, offset: f.offset + PAGE }))}>{t('next')}</button>
        </div>}
      </div>
    </div>}

    {selected && <UserPanel userId={selected} timezone={filters.timezone} onClose={() => setSelected(null)} sourceName={sourceName} />}
  </section>
}

function UserPanel({ userId, timezone, onClose, sourceName }: { userId: string; timezone: string; onClose: () => void; sourceName: (s: string) => string }) {
  const { t, i18n } = useTranslation('activity')
  const [data, setData] = useState<UserActivity | null>(null)
  const [error, setError] = useState('')
  const n = (v: number | null | undefined) => v == null ? '—' : v.toLocaleString(i18n.language)
  const stamp = (v: string) => new Date(v).toLocaleString(i18n.language, { timeZone: timezone })

  useEffect(() => {
    let active = true
    setData(null); setError('')
    fetchUserActivity(userId, timezone).then(d => { if (active) setData(d) }, e => { if (active) setError((e as { message?: string })?.message || t('loadFailed')) })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, timezone])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const maxDaily = Math.max(1, ...(data?.daily_90d.map(d => d.events) ?? [1]))
  return <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
    <aside role="dialog" aria-modal="true" aria-label={t('panel.title')}
      className="h-full w-full max-w-lg overflow-y-auto bg-background p-5 shadow-xl space-y-4" onClick={e => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-foreground">{data?.profile.display_name || userId.slice(0, 8)}</h3>
          {data && <p className="text-xs text-muted-foreground">{t('panel.joined', { date: stamp(data.profile.created_at) })} · {sourceName(data.profile.source)}</p>}
        </div>
        <button className={button} onClick={onClose}>{t('panel.close')}</button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p role="status" className="text-sm text-muted-foreground">{t('loading')}</p>}
      {data && <>
        <div className={card}>
          <p className="text-xs text-muted-foreground mb-2">{t('panel.last90', { count: data.active_days_90d })}</p>
          <div className="flex h-12 items-end gap-px">
            {data.daily_90d.map(d => <div key={d.date} title={`${d.date} · ${d.events}`} className={d.learning ? 'bg-success' : 'bg-muted-foreground/40'}
              style={{ height: `${Math.max(8, (d.events / maxDaily) * 100)}%`, flex: '1 1 0' }} />)}
          </div>
        </div>
        <div className={card}>
          <h4 className="text-sm font-medium mb-2">{t('panel.totals')}</h4>
          <ul className="space-y-1 text-sm">{data.totals.map(x => <li key={x.feature} className="flex items-center justify-between gap-2">
            <FeatureBadge feature={x.feature} label={t(`feature.${x.feature}`)} />
            <span className="tabular-nums text-xs text-muted-foreground">{n(x.events)}{x.amount ? ` · ${n(Math.round(x.amount))} ${t(`amountUnit.${x.feature}`, { defaultValue: '' })}` : ''} · {t('panel.lastAt', { date: stamp(x.last_at) })}</span>
          </li>)}</ul>
          {!data.totals.length && <p className="text-sm text-muted-foreground">{t('empty')}</p>}
        </div>
        {data.profile.attribution && <details className={card}>
          <summary className="text-sm font-medium cursor-pointer">{t('panel.attribution')}</summary>
          <pre className="mt-2 text-xs whitespace-pre-wrap break-all text-muted-foreground">{JSON.stringify(data.profile.attribution, null, 2)}</pre>
        </details>}
        <div className={card}>
          <h4 className="text-sm font-medium mb-2">{t('panel.timeline')}</h4>
          <ol className="space-y-1.5 text-sm">{data.timeline.map((e, i) => <li key={`${e.at}-${i}`} className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground tabular-nums w-36 shrink-0">{stamp(e.at)}</span>
            <FeatureBadge feature={e.feature} label={t(`feature.${e.feature}`)} />
            {e.detail && <span className="text-xs text-muted-foreground break-all">{e.detail}</span>}
            {e.amount != null && <span className="text-xs tabular-nums">{n(Math.round(e.amount))}</span>}
          </li>)}</ol>
          {!data.timeline.length && <p className="text-sm text-muted-foreground">{t('empty')}</p>}
        </div>
      </>}
    </aside>
  </div>
}

function FeatureBadge({ feature, label }: { feature: ActivityFeature; label: string }) {
  return <span className={`inline-block rounded px-1.5 py-0.5 text-xs ${FEATURE_COLORS[feature] ?? 'bg-muted'}`}>{label}</span>
}
function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead className="text-xs text-muted-foreground"><tr>{head.map(h => <th key={h} scope="col" className="px-3 py-1.5 text-left font-medium">{h}</th>)}</tr></thead>
    <tbody className="divide-y divide-border">{children}</tbody>
  </table></div>
}
function Empty({ colSpan, text }: { colSpan: number; text: string }) {
  return <tr><td colSpan={colSpan} className="py-6 text-center text-sm text-muted-foreground">{text}</td></tr>
}
