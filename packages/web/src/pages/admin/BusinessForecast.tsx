import { useTranslation } from 'react-i18next'
import { forecastReview } from '../../lib/weekly-forecast'
import type { Engagement } from '../../lib/business-summary'

const muted = 'text-xs leading-5 text-muted-foreground'
const cells = 'w-full text-end text-xs whitespace-nowrap [&_tr]:border-b [&_tr]:border-border [&_th]:bg-muted [&_th]:font-medium [&_th]:text-end [&_td]:p-2 [&_th]:p-2 [&_td:first-child]:text-start [&_th:first-child]:text-start'

export function BusinessForecast({ trend }: { trend: Engagement['trend'] }) {
  const { t, i18n } = useTranslation('admin')
  const review = forecastReview(trend)
  const n = (v?: number | null) => v == null ? '—' : v.toLocaleString(i18n.language, { maximumFractionDigits: 1 })
  return <section className="grid min-w-0 items-center gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5 lg:grid-cols-2">
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t('replay.title')}</h3>
        <span className={muted}>{t('replay.weeks', { value: review.count })}</span>
      </div>
      <p className={muted}>{t('replay.mae')}</p>
      <div className="my-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-brand/5 p-3 text-brand">
          {t('replay.average')}<strong className="block text-xl">{n(review.error)}</strong>
        </div>
        <div className="rounded-lg bg-muted p-3">
          {t('replay.flat')}<strong className="block text-xl">{n(review.baseline)}</strong>
        </div>
      </div>
      <b className="text-sm">{t('replay.' + review.verdict)}</b>
      <p className={muted}>{t('replay.hint')}</p>
    </div>
    <div className="overflow-x-auto" role="region" aria-label={t('replay.title')} tabIndex={0}>
      <table className={cells}>
        <thead><tr>
          <th>{t('replay.date')}</th><th>{t('business.previous')}</th><th>{t('replay.estimate')}</th>
          <th>{t('weekly.actual')}</th><th>{t('replay.delta')}</th>
        </tr></thead>
        <tbody>{review.history.map((week, i) => {
          const actual = trend.at(-1 - 7 * i)!
          return <tr key={actual.day}>
            <td>{actual.day.slice(5)}</td><td>{n(week?.prior)}</td><td>{n(week?.predicted)}</td>
            <td><b>{n(actual.wau)}</b></td>
            <td>{week ? (week.predicted > week.actual ? '+' : '') + n(week.predicted - week.actual) : '—'}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
  </section>
}
