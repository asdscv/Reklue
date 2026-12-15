import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { growthForSource, growthGroups, projectGrowth, recoveryRate } from '../../lib/business-audit'
import { drivers } from '../../lib/weekly-analysis'
import type { BusinessSummary } from '../../lib/business-summary'

const panel = 'min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5'
const small = 'text-xs leading-5 text-muted-foreground'
const colors = { unengaged: '#3075cf', paused: '#0b9989', absent: '#d88a2f' }
const table = 'w-full text-end text-sm whitespace-nowrap [&_th]:font-medium [&_th]:text-muted-foreground [&_tr]:border-b [&_tr]:border-border [&_td]:p-2 [&_th]:p-2 [&_th]:text-end [&_td:first-child]:text-start [&_th:first-child]:text-start'

const action = 'cursor-pointer rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:border-brand'
const assumptions = (value: number) => ({ unengaged: value, paused: value, absent: value })

export function BusinessGrowth({ data, open, sourceKey, onSource }: {
  data: BusinessSummary; open?: () => void; sourceKey?: string; onSource?: (key: string) => void
}) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const [rates, setRates] = useState(assumptions(10))
  const selector = useRef<HTMLSelectElement>(null)
  const [localSource, setLocalSource] = useState('')
  const requested = sourceKey ?? localSource
  const setChannel = onSource ?? setLocalSource
  const all = growthGroups(data.engagement)
  const n = (v: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: 1 })
  const share = (x: number, base: number) => base ? n(x * 100 / base) + '%' : '—'
  const source = (k: string) => t('activity:sourceKinds.' + (k === 'campaign' ? 'utm' : k === 'external' ? 'referral' : k))
  if (open) return all ? <button type="button" className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-600/20 bg-emerald-500/5 px-4 py-3 text-start text-sm hover:bg-emerald-500/10" onClick={open}>
    <b>{t('growth.audience')} · {n(all.size)}</b><span>{t('growth.title')} →</span>
  </button> : null
  if (!all) return <div className={panel} role="status">{t('growth.missing')}</div>
  const channel = all.rows.some(row => row.key === requested) ? requested : ''
  const a = growthForSource(all, channel)
  const split = drivers(a.previousCore, a.core, a.previousActive, a.active)
  const recover = recoveryRate(a)
  const signed = (value: number) => (value > 0 ? '+' : '') + n(value || 0)
  const ratio = (part: number, base: number | null) => base && part <= base ? 100 * part / base : null
  function comparison(title: string, before: number | null, after: number | null, percent = false) {
    const value = (x: number | null) => x == null ? '—' : n(x) + (percent ? '%' : '')
    return <div className="grid grid-cols-[1fr_auto] items-center gap-1 rounded-xl bg-muted p-3 sm:block">
      <span className={small}>{title}</span>
      <strong className="col-span-2 row-start-2 block text-base [overflow-wrap:anywhere] sm:my-1 sm:text-lg">{value(before)} → {value(after)}</strong>
      <span className="text-sm font-medium">{before == null || after == null ? '—' : signed(after - before) + (percent ? (i18n.language.startsWith('ko') ? '%p' : ' pp') : '')}</span>
    </div>
  }
  const { largest, groups, totals } = a
  const top = [...a.rows].sort((x, y) => y[largest] - x[largest])[0]
  const peak = Math.max(1, ...a.rows.map(c => c.total))
  const { extra, result } = projectGrowth(a, rates)
  return <div className="space-y-4">
    <label className="flex flex-wrap items-center gap-3 text-sm font-medium">
      {t('activity:sources.source')} · {t('growth.audience')}
      <select ref={selector} data-growth-source className="max-w-full cursor-pointer rounded-lg border border-border bg-card px-3 py-2"
        value={channel} onChange={e => setChannel(e.target.value)}>
        <option value="">{t('weekly.all')} · {n(all.size)}</option>
        {all.rows.map(c => <option key={c.key} value={c.key}>{source(c.key)} · {n(c.total)}</option>)}
      </select>
    </label>
    {requested && !channel && <p role="status" className={small}>{t('growth.sourceMissing')}</p>}
    <section className={panel + ' space-y-3'} data-source-diagnosis={channel}>
      <h3 className="text-sm font-semibold">{channel ? source(channel) : t('weekly.all')} · {t('business.previous')} → {t('business.current')}</h3>
      <div className="grid gap-2 sm:grid-cols-3">
        {comparison(t('engagement.all'), a.previousActive, a.active)}
        {comparison(t('activity:summary.learners'), a.previousCore, a.core)}
        {comparison(t('weekly.rate'), ratio(a.previousCore, a.previousActive), ratio(a.core, a.active), true)}
      </div>
      {split && <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <span>{t('weekly.reach')} <b>{t('growth.learnersCount', { value: signed(split.reach) })}</b></span>
        <span>{t('growth.rateChange')} <b>{t('growth.learnersCount', { value: signed(split.participation) })}</b></span>
      </div>}
      <p className={small}>{t(split ? 'growth.decomposition' : 'growth.noBase')}</p>
    </section>
    <section className="grid items-center gap-5 rounded-2xl bg-linear-to-r from-[#0d3745] to-[#0b5157] p-5 text-white lg:grid-cols-3">
      <div>
        <h2 className="text-sm text-teal-100">{channel && source(channel) + ' · '}{t('growth.audience')} · {t('engagement.unique')}</h2>
        <strong className="text-4xl tracking-tight">{n(a.size)}</strong>
      </div>
      {a.size > 0 && <div className="space-y-2 lg:col-span-2 lg:border-s lg:border-white/25 lg:ps-6">
        <h3 className="font-semibold">{t('business.next')} · {t('growth.' + largest)} {n(totals[largest])}</h3>
        <p className="text-sm text-teal-50">{!channel && <>{t('growth.top')} · {source(top.key)} {n(top[largest])} · </>}{t('growth.' + largest + 'Action')}</p>
      </div>}
    </section>
    <div className="grid gap-3 lg:grid-cols-3">
      {groups.map(k => <section className={panel + ' flex flex-col gap-2'} key={k}>
        <h3 className="flex items-center gap-2 font-semibold">
          <svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="3" fill={colors[k]} /></svg>
          {t('growth.' + k)}
        </h3>
        <div><b className="text-2xl">{n(totals[k])}</b> <span className={small}>{share(totals[k], a.size)}</span></div>
        <p className={small}>{t('growth.' + k + 'Hint')}</p>
        <label className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-xs">
          {t('growth.assume')}
          <input type="range" data-growth-rate={k} className="h-6 min-w-16 flex-1 cursor-pointer accent-teal-600" min="0" max="100"
            aria-label={t('growth.' + k) + ' · ' + t('growth.assume')} disabled={!totals[k]}
            value={rates[k]} onChange={e => setRates({ ...rates, [k]: Number(e.target.value) })} />
          <output className="w-10 text-end text-sm font-semibold">{rates[k]}%</output>
        </label>
      </section>)}
    </div>
    <section className={panel + ' flex flex-wrap items-center justify-between gap-3'}>
      <div><h3 className="font-semibold">{t('growth.scenario')}{channel && ' · ' + source(channel)}</h3><p className={small}>{t('growth.note')} {recover != null && t('growth.recoverHint', { value: n(a.previousCore - a.core) })}</p></div>
      <div className="flex flex-wrap gap-2">
        {recover != null && <button type="button" data-gv-recover className={action + ' bg-teal-700 text-white'}
          onClick={() => setRates(assumptions(recover))}>{t('growth.recover', { value: recover })}</button>}
        <button type="button" data-gv-reset className={action} onClick={() => setRates(assumptions(10))}>{t('growth.reset')}</button>
      </div>
      <div className="flex flex-wrap items-baseline gap-2 text-xl font-bold" aria-live="polite">
        {n(a.core)} → {n(result)} <span className="text-success">+{n(extra)}</span>
        <span className={small + ' font-medium'}>{t('business.previous')} · Δ {signed(result - a.previousCore)}</span>
      </div>
    </section>
    <section className={panel}>
      <h3 className="font-semibold">{t('activity:sources.source')} · {t('growth.audience')}</h3>
      <div className="my-3 overflow-x-auto" tabIndex={0} role="region" aria-label={t('growth.audience')}>
        <table className={table}>
          <thead><tr><th>{t('activity:sources.source')}</th><th aria-hidden="true" />
            <th>{t('engagement.all')}</th><th>{t('weekly.rate')}</th>
            {groups.map(k => <th key={k}>{t('growth.' + k)}</th>)}<th>{t('growth.audience')}</th>
          </tr></thead>
          <tbody>{a.rows.map(c => <tr key={c.key} className={channel === c.key ? 'bg-brand/10' : ''}>
            <td><button type="button" className={action + ' aria-pressed:bg-brand aria-pressed:text-brand-foreground'}
              aria-pressed={channel === c.key} data-gv-pick={c.key} onClick={() => {
                setChannel(c.key)
                selector.current?.focus({ preventScroll: true })
                selector.current?.scrollIntoView?.({ block: 'center' })
              }}>{source(c.key)}</button></td>
            <td><svg width="124" height="10" aria-hidden="true">{groups.map((k, i) =>
              <rect key={k} x={groups.slice(0, i).reduce((v, p) => v + c[p], 0) * 124 / peak} height="10"
                width={c[k] * 124 / peak} fill={colors[k]} />)}</svg></td>
            <td>{n(c.active)}</td><td>{share(c.engaged, c.active)}</td>
            {groups.map(k => <td key={k}>{n(c[k])}</td>)}<td><b>{n(c.total)}</b></td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className={small}>{channel && source(channel) + ' · '}{t('engagement.all')} {n(a.active)} = {t('activity:summary.learners')} {n(a.core)} + {t('growth.unengaged')} {n(totals.unengaged)} + {t('growth.paused')} {n(totals.paused)}</p>
      <p className={small}>{t('engagement.lost')} {n(totals.paused + totals.absent)} = {t('growth.paused')} {n(totals.paused)} + {t('growth.absent')} {n(totals.absent)}</p>
    </section>
  </div>
}
