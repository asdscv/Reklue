import { BusinessForecast } from './BusinessForecast'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { BusinessSummary } from '../../lib/business-summary'
import { compareChange, saveWeeklyPreferences, shiftDay, weeklyAnalysis, weeklyPreferences } from '../../lib/weekly-analysis'
import { useAuthStore } from '../../stores/auth-store'

const panel = 'min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5'
const row = 'flex flex-wrap items-center justify-between gap-2'
const small = 'text-xs leading-5 text-muted-foreground'
const field = 'h-9 rounded-lg border border-border bg-card px-2 text-sm text-foreground'
const button = field + ' cursor-pointer hover:bg-muted'
const primary = 'h-9 cursor-pointer rounded-lg bg-brand px-3 text-sm text-brand-foreground hover:bg-brand-hover'
const table = 'w-full text-end text-sm whitespace-nowrap [&_th]:font-medium [&_tr]:border-b [&_tr]:border-border [&_td]:p-2 [&_th]:p-2 [&_th]:text-end [&_th:first-child]:text-start'
const range = (a: string, b: string) => a.slice(5) + ' – ' + b.slice(5)

type WeeklyProps = {
  data: BusinessSummary; full: boolean; open: () => void; openDay: (day: string, scope: string) => void
}

export function WeeklyReview(props: WeeklyProps) {
  const userId = useAuthStore(s => s.user?.id)
  const storage = userId ? 'reklue.weekly.v1.' + userId : ''
  return <Review key={storage} storage={storage} {...props} />
}

function Review({ storage, data, full, open, openDay }: WeeklyProps & { storage: string }) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const [prefs, setPrefs] = useState(() => weeklyPreferences(storage, data.end))
  const [start, setStart] = useState(prefs.start)
  const [span, setSpan] = useState(prefs.span)
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState('all')
  const target = useRef<HTMLInputElement>(null)
  const comparison = useRef<HTMLElement>(null)
  const r = weeklyAnalysis(data.engagement, data.end)
  if (!r || !data.engagement) return full ? <p className={panel}>{t('engagement.unavailable')}</p> : null
  const n = (v: number | null | undefined, unit = '') => v == null ? '—' :
    v.toLocaleString(i18n.language, { maximumFractionDigits: 1 }) + unit
  const delta = (v: number | null | undefined, unit = '') => <b className={v == null || v === 0 ? '' : v > 0 ? 'text-success' : 'text-destructive'}>
    {v != null && v > 0 ? '+' : ''}{n(v, unit)}
  </b>
  const first = shiftDay(r.end, -6)
  const falls = r.alerts.filter(a => a.actual < a.baseline)
  const declines = falls.filter(a => a.day >= first).length
  const percent = prefs.target && r.current != null ? 100 * r.current / prefs.target : null
  const core = t('activity:summary.learners')
  const weekend = t('weekly.falls') + ' ' + n(r.tested ? declines : null)
  if (!full) return <button type="button" onClick={open} className={row + ' w-full cursor-pointer rounded-xl border border-brand/20 bg-brand/5 px-4 py-3 text-sm hover:border-brand'}>
    <span><b>{core} WAU {n(r.current)}</b> · {t('business.previous')} {delta(r.delta)}</span>
    <span>{t('weekly.title')} {n(percent, '%')} · {weekend} →</span>
  </button>
  const save = (mode: 'target' | 'date', clear = false) => {
    const next = mode === 'date' ? { ...prefs, start, span } :
      { ...prefs, target: clear ? null : Number(target.current?.value) }
    if (clear && target.current) target.current.value = ''
    const saved = saveWeeklyPreferences(storage, next)
    setPrefs(next)
    setNotice(mode + (saved ? 'Saved' : 'Temporary'))
  }
  const status = (mode: string) => <span role="status">{notice.startsWith(mode) && t(notice.endsWith('Saved') ? 'weekly.saved' : 'weekly.temporary')}</span>
  const c = compareChange(data.engagement, start, span)
  const advice = {
    reach: t('weekly.action_reach'), participation: t('weekly.action_participation'),
    sustain: t('weekly.action_sustain'), wait: t('weekly.action_wait'),
  }
  const counts = { all: r.alerts.length, loss: falls.length, gain: r.alerts.length - falls.length }
  const alerts = r.alerts.filter(a => filter === 'all' || (filter === 'loss') === (a.actual < a.baseline))
  function preview(date: string) {
    setStart(date)
    setSpan(7)
    setNotice('')
    comparison.current?.querySelector('input')?.focus({ preventScroll: true })
    comparison.current?.scrollIntoView({ block: 'center' })
  }
  const changeRow = (name: string, a: number | null, b: number | null, unit = '') =>
    <tr><th>{name}</th><td>{n(a, unit)}</td><td>{n(b, unit)}</td>
      <td>{delta(a == null || b == null ? null : b - a, unit ? '%p' : '')}</td></tr>
  return <div className="space-y-4">
    <div className={row}>
      <h3 className="font-semibold">{t('weekly.title')}</h3>
      <span className={small}>{range(first, r.end)} / {t('business.previous')} {range(shiftDay(first, -7), shiftDay(first, -1))}</span>
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl bg-[#13294c] p-5 text-white [&_b.text-success]:text-emerald-200 [&_b.text-destructive]:text-orange-200">
        <div className={row}><h3 className="font-semibold">{core} WAU</h3><span className="text-xs text-blue-100">{weekend}</span></div>
        <div className="my-3"><strong className="me-2 text-3xl">{n(r.current)}</strong> {delta(r.delta)}</div>
        <div className="grid grid-cols-2 gap-3 border-y border-white/25 py-3 text-sm [&_b]:block [&_b]:text-xl">
          <div>{t('weekly.reach')} {delta(r.split?.reach)}<span className="text-xs">{n(r.before)} → {n(r.after)}</span></div>
          <div>{t('weekly.rate')} {delta(r.split?.participation)}
            <span className="text-xs">{n(r.split?.before, '%')} → {n(r.split?.after, '%')}</span></div>
        </div>
        <p className="mt-3 text-sm text-blue-100">{advice[r.action]}</p>
      </section>
      <section className={panel}>
        <div className={row}><h3 className="font-semibold">{t('weekly.weeks')}</h3>
          <span className={small}>{t('engagement.all')} / <b className="text-brand">{core}</b></span></div>
        <ResponsiveContainer width="100%" height={175}>
          <BarChart data={r.weeks} margin={{ top: 10, bottom: 0, left: 0, right: 5 }}>
            <XAxis dataKey="day" tickFormatter={v => v.slice(5)} tick={{ fontSize: 11 }} />
            <YAxis width={38} tick={{ fontSize: 11 }} allowDecimals={false} />
            <Tooltip contentStyle={{ background: 'var(--card)', borderColor: 'var(--border)', borderRadius: 10 }} />
            <Bar dataKey="broad" name={t('engagement.all')} fill="#a9c6ef" radius={[3,3,0,0]} isAnimationActive={false} />
            <Bar dataKey="core" name={core} fill="var(--brand)" radius={[3,3,0,0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
        <p className={small}>{t('weekly.method')}</p>
      </section>
    </div>
    <section className={panel + ' grid items-center gap-4 lg:grid-cols-2'}>
      <div>
        <div className={row}><h3 className="font-semibold">{t('weekly.goal')} · {n(prefs.target)}</h3><b className="text-xl text-brand">{n(percent, '%')}</b></div>
        {percent != null && <progress aria-label={t('weekly.goal')} value={Math.min(100, percent)} max="100" className="h-2 w-full" style={{ accentColor: 'var(--brand)' }} />}
        <div className={row + ' text-sm'}>
          <span>{t('weekly.gap')} {n(prefs.target && r.current != null ? Math.max(0, prefs.target - r.current) : null)}</span>
          <span>{t('business.forecast')} {n(r.forecast)} {prefs.target && r.forecast != null && <> ({delta(r.forecast - prefs.target)})</>}</span>
        </div>
      </div>
      <div>
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); save('target') }}>
          <input ref={target} aria-label={t('weekly.goal')} type="number" onChange={() => setNotice('')} min="1" max="999999999" step="1" required defaultValue={prefs.target ?? ''} className={field + ' w-32'} />
          <button className={primary}>{t('weekly.save')}</button>
          <button className={button} type="button" onClick={() => save('target', true)}>{t('weekly.clear')}</button>
        </form>
        <p className={small}>{t('weekly.local')} {status('target')}</p>
      </div>
    </section>
    <BusinessForecast trend={data.engagement.core.trend} />
    <section className={panel} ref={comparison}>
      <div className={row}>
        <h3 className="font-semibold">{t('weekly.compare')}</h3>
        <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); save('date') }}>
          <label className={small}>{t('weekly.start')}<input required type="date" value={start} className={field + ' block'} onChange={e => { setNotice(''); setStart(e.target.value) }} /></label>
          <select className={field} aria-label={t('weekly.compare')} value={span} onChange={e => { setNotice(''); setSpan(Number(e.target.value)) }}>
            {[7,14,28].map(count => <option key={count} value={count}>{t('activity:days', { count })}</option>)}
          </select>
          <button className={primary} disabled={c.state === 'invalid'}>{t('weekly.save')}</button>
          <button className={button} type="button" onClick={() => preview(first)}>{t('weekly.latest')}</button>
        </form>
      </div>
      {c.state === 'ready' ? <div className="my-3 overflow-x-auto" role="region" tabIndex={0} aria-label={t('weekly.compare')}><table className={table}><thead><tr>
        <th>WAU</th><th>{range(c.first, c.priorEnd)}</th><th>{range(c.start, c.last)}</th><th>Δ</th>
      </tr></thead><tbody>
        {changeRow(core, c.previous, c.current)}{changeRow(t('engagement.all'), c.before, c.after)}
        {changeRow(t('weekly.rate'), c.priorRate, c.rate, '%')}
      </tbody></table></div> : <p className="my-3 text-sm">
        {c.state === 'pending' ? t('weekly.pending', { date: c.last }) : t('weekly.missing')}
      </p>}
      <p className={small}>{t('weekly.hint')} {status('date')}</p>
    </section>
    <section className={panel}>
      <div className={row}><h3 className="font-semibold">{t('weekly.signals')} · {r.tested}/56</h3>
        <div className="flex flex-wrap gap-2">{Object.entries(counts).map(([key, count]) =>
          <button type="button" key={key} aria-pressed={key === filter} className={key === filter ? primary : button} onClick={() => setFilter(key)}>
            {t('weekly.' + key)} {count}
          </button>)}</div></div>
      <p className={small}>{t('weekly.threshold')}</p>
      {alerts.length ? <div className="mt-3 max-h-80 overflow-auto" role="region" tabIndex={0} aria-label={t('weekly.signals')}><table className={table}>
        <thead className="sticky top-0 bg-muted"><tr><th>{t('activity:daily.title')}</th><th>DAU</th>
          <th>{t('weekly.baseline')}</th><th>{t('weekly.actual')}</th><th>Δ</th><th>{t('weekly.compare')}</th></tr></thead>
        <tbody>{alerts.map(a => <tr key={a.day + a.scope}><th><button type="button" className="min-h-9 cursor-pointer text-brand underline underline-offset-2"
            data-week-jump={a.day} onClick={() => openDay(a.day, a.scope)}>{a.day} ↗</button></th>
          <td>{a.scope === 'core' ? core : t('engagement.all')}</td><td>{n(a.baseline)} (n={a.observations})</td>
          <td>{n(a.actual)}</td><td>{delta(a.actual - a.baseline)}</td>
          <td><button type="button" className={button} onClick={() => preview(a.day)}>{t('weekly.start')}</button></td>
        </tr>)}</tbody></table></div> : <p className="mt-3 text-sm">{t(r.tested ? 'weekly.quiet' : 'weekly.missing')}</p>}
    </section>
  </div>
}
