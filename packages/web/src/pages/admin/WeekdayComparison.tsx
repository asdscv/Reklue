import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Engagement } from '../../lib/business-summary'
import { weekdayPoint } from '../../lib/weekly-analysis'
import type { useChartDate } from './useChartDate'

type Trend = Engagement['trend']
const controls = 'min-h-9 cursor-pointer rounded-lg border border-border px-2 hover:bg-muted disabled:cursor-default disabled:opacity-40'

export function WeekdayStrip({ trend, href }: { trend: Trend; href: string }) {
  const { t, i18n } = useTranslation('admin')
  const delta = new Intl.NumberFormat(i18n.language, { signDisplay: 'exceptZero', maximumFractionDigits: 1 })
  const compact = new Intl.NumberFormat(i18n.language, { signDisplay: 'exceptZero', notation: 'compact', maximumFractionDigits: 1 })
  const dayName = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone: 'Asia/Seoul' })
  return <section data-weekday-strip className="min-w-0 rounded-xl border border-border bg-card p-2 sm:p-3">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 text-xs">
      <h3 className="font-semibold">{t('weekday.strip')}</h3>
      <span className="text-muted-foreground">{t('weekday.legend')}</span>
    </div>
    <div className="grid grid-cols-8 gap-1 min-[521px]:grid-cols-7 sm:gap-2">
      {trend.slice(-7).map(({ day }, i) => {
        const point = weekdayPoint(trend, trend.length - 7 + i)
        const text = point ? delta.format(point.difference) : '—'
        const detail = point ? t('weekly.baseline') + ' ' + point.baseline + ' → ' + point.actual + ' (' + text + ')' : t('weekday.missing')
        const label = day + ' · ' + dayName.format(new Date(day)) + ' · ' + detail +
          (point?.unusual ? ' · ' + t(point.difference < 0 ? 'weekly.loss' : 'weekly.gain') : '')
        const color = !point?.unusual ? 'bg-muted' : point.difference < 0 ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success'
        return <Link key={day} to={href + '&focus=dau&day=' + day} data-weekday={day} title={label} aria-label={label}
          className={color + ' col-span-2 flex min-h-12 min-w-0 flex-col items-center justify-center rounded-md py-1 text-center text-xs leading-4 hover:ring-1 hover:ring-brand max-[521px]:[&:nth-child(5)]:col-start-2 min-[521px]:col-span-1'}>
          <span>{day.slice(5).replace('-', '.')}</span>
          <b className="max-w-full wrap-anywhere">{point?.unusual && '●'}{point && text.length > 7 ? compact.format(point.difference) : text}</b>
        </Link>
      })}
    </div>
  </section>
}

export function WeekdayDetail({ trend, cursor }: { trend: Trend; cursor: ReturnType<typeof useChartDate> }) {
  const { t, i18n } = useTranslation('admin')
  const i = trend.length - cursor.length + cursor.index
  const point = weekdayPoint(trend, i)
  const n = (value: number) => value.toLocaleString(i18n.language)
  const move = (offset: number) => cursor.setIndex(cursor.index + offset)
  return <div data-weekday-detail={trend[i].day} className="mb-3 space-y-2 text-xs">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-muted/60 px-3 py-2">
      <b>{trend[i].day} · DAU</b>
      {point ? <>
        <span>{t('weekly.baseline')} ({t('weekday.history', { n: point.observations })})</span>
        <strong>{n(point.baseline)} → {n(point.actual)}</strong>
        <b className={point.difference < 0 ? 'text-destructive' : 'text-success'}>
          {point.unusual && t(point.difference < 0 ? 'weekly.loss' : 'weekly.gain') + ' '}
          {point.difference > 0 ? '+' : ''}{n(point.difference)}
        </b>
      </> : <span>{t('weekday.missing')}</span>}
    </div>
    <div className="flex flex-wrap gap-1">
      <button type="button" data-week-step="-7" className={controls} disabled={cursor.index < 7} onClick={() => move(-7)}>← {t('weekday.earlier')}</button>
      <button type="button" data-week-step="7" className={controls} disabled={cursor.index + 7 >= cursor.length} onClick={() => move(7)}>{t('weekday.later')} →</button>
      <button type="button" data-week-step="end" className={controls} disabled={cursor.index === cursor.length - 1}
        onClick={() => cursor.setIndex(cursor.length - 1)}>{t('weekday.latest')}</button>
    </div>
  </div>
}
