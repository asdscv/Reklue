import { useRef, useState } from 'react'
import { Clipboard, Download, FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { analysisBundle, type Objective } from '../../lib/analysis-brief'
import type { BusinessSummary } from '../../lib/business-summary'

const requests = {
  review: 'askReview', retention: 'askRetention', acquisition: 'askAcquisition', forecast: 'askForecast',
} as const
const action = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-medium disabled:cursor-default disabled:opacity-50'
const muted = 'text-xs leading-5 text-muted-foreground'

export function BusinessAiBrief({ data, busy }: { data: BusinessSummary; busy: boolean }) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const [objective, setObjective] = useState<Objective>('review')
  const [daily, setDaily] = useState(false)
  const [financialSnapshot, setFinancialSnapshot] = useState('')
  const [notice, setNotice] = useState({ key: '', message: '' })
  const preview = useRef<HTMLDetailsElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const finance = Boolean(data.finance && financialSnapshot === data.asOf)
  const language = i18n.resolvedLanguage || 'en'
  const request = t('aiBrief.' + requests[objective])
  const bundle = analysisBundle([data], { objective, finance, daily, language, request })
  const report = bundle.reports[0]
  const phrase = request + '\n\n' + JSON.stringify(bundle)
  const stamp = [data.asOf, objective, daily, finance, language].join('/')
  const disabled = busy || report.core.current == null
  const n = (v?: number | null) => v == null ? '—' : v.toLocaleString(language, { maximumFractionDigits: 1 })
  const pair = (v: { current: number | null; previous: number | null }) => n(v.previous) + ' → ' + n(v.current)
  const loss = report.largest_core_source_decline
  const source = loss?.key === 'campaign' ? 'utm' : loss?.key === 'external' ? 'referral' : loss?.key
  const facts = {
    review: [[t('activity:summary.signups'), pair(report.signups)], [t('activity:summary.learners'), pair(report.core)],
      [t('weekly.rate'), report.core_share_pct.current == null ? '—' : n(report.core_share_pct.current) + '%']],
    retention: [[t('engagement.retained'), n(data.engagement?.core.retained)], [t('engagement.lost'), n(data.engagement?.core.lost)],
      [t('engagement.rate'), data.engagement?.core.previous ? n(100 * data.engagement.core.retained / data.engagement.core.previous) + '%' : '—']],
    acquisition: [[t('aiBrief.decline'), source ? t('activity:sourceKinds.' + source) : '—'],
      [t('activity:summary.learners'), loss ? pair(loss) : '—'], [t('growth.absent'), n(report.opportunities?.find(r => r.key === loss?.key)?.absent)]],
    forecast: [['WAU · ' + t('activity:summary.learners'), n(report.backtest?.core.last_wau)],
      [t('business.forecast'), n(report.next_7_days.core_wau)], [t('replay.mae'), n(report.backtest?.core.mean_abs_error)]],
  }[objective]

  async function copy() {
    if (disabled) return
    try {
      await navigator.clipboard.writeText(phrase)
      setNotice({ key: stamp, message: t('aiBrief.copied') })
    } catch {
      if (text.current?.value !== phrase) return
      if (preview.current) preview.current.open = true
      text.current.select()
      setNotice({ key: stamp, message: t('aiBrief.manual') })
    }
  }
  function download() {
    if (disabled) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = ['reklue', 'ai', objective, data.end, data.days + 'd', finance ? 'finance' : 'activity'].join('-') + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section data-ai-brief className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="text-lg font-semibold">{t('aiBrief.heading')}</h2><p className={muted}>{t('aiBrief.note')}</p></div>
      <span className="rounded-lg bg-muted px-3 py-2 text-xs">Reklue · {t('activity:days', { count: data.days })} · {data.end}</span>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {(Object.keys(requests) as Objective[]).map(key => <button type="button" key={key} data-ai-objective={key}
        onClick={() => setObjective(key)} aria-pressed={key === objective}
        className={action + ' px-2 hover:border-brand aria-pressed:border-brand aria-pressed:bg-brand/10 aria-pressed:text-brand'}>
        {t('aiBrief.' + key)}
      </button>)}
    </div>
    <div className="grid gap-2 sm:grid-cols-3">
      {facts.map(([label, value], i) => <div key={i} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/60 p-3 sm:block">
        <span className={muted}>{label}</span><strong className="block text-lg tabular-nums wrap-anywhere sm:mt-1">{value}</strong>
      </div>)}
    </div>
    <p className="border-s-2 border-brand ps-3 text-sm leading-6">{request}</p>
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      <label className="flex min-h-10 cursor-pointer items-center gap-2"><input type="checkbox" data-ai-daily checked={daily}
        className="size-4 accent-brand" onChange={e => setDaily(e.target.checked)} />{t('aiBrief.daily')}</label>
      {data.finance && <label className="flex min-h-10 cursor-pointer items-center gap-2"><input type="checkbox" data-ai-finance checked={finance}
        className="size-4 accent-brand" onChange={e => setFinancialSnapshot(e.target.checked ? data.asOf : '')} />{t('aiBrief.finance')} · USD</label>}
    </div>
    {finance && <p className={muted}>{t('business.billingScope')}</p>}
    {Object.values(report.quality).some(Boolean) && <p role="status" className="text-sm text-amber-800 dark:text-amber-300">
      {t(report.core.current == null ? 'aiBrief.empty' : 'aiBrief.partial')}
    </p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={action + ' max-sm:grow bg-brand text-brand-foreground'} disabled={disabled} onClick={copy} data-ai-copy>
        <Clipboard size={16} />{t('aiBrief.copy')}</button>
      <button type="button" className={action + ' max-sm:grow hover:bg-muted'} disabled={disabled} onClick={download} data-ai-save>
        <Download size={16} />{t('aiBrief.save')}</button>
    </div>
    <p className={muted} role="status">{notice.key === stamp ? notice.message : t('business.privacy')}</p>
    <details ref={preview} className="min-w-0 border-t border-border pt-3">
      <summary className="cursor-pointer text-sm font-medium"><FileText className="inline" size={15} /> {t('aiBrief.preview')} · {n(new Blob([phrase]).size / 1024)} KB</summary>
      <textarea data-ai-preview ref={text} className="mt-3 h-56 w-full resize-y rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs"
        aria-label={t('aiBrief.preview')} value={disabled ? '' : phrase} readOnly />
    </details>
  </section>
}
