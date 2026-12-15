import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Engagement } from '../../lib/business-summary'

export function ActivitySourceWarning({ channels, explore }: { channels: Engagement['channels']; explore?: string }) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const worst = channels.reduce<typeof channels[number] | undefined>((found, row) => {
    if (row.previous == null || row.current >= row.previous) return found
    return !found || row.previous - row.current > found.previous - found.current ? row : found
  }, undefined)
  if (!worst) return null
  const key = worst.key === 'campaign' ? 'utm' : worst.key === 'external' ? 'referral' : worst.key
  const style = 'block border-t border-border pt-2 text-xs leading-5 text-amber-800 dark:text-amber-300'
  const message = t('engagement.check', {
    source: t('activity:sourceKinds.' + key),
    value: (worst.previous - worst.current).toLocaleString(i18n.language),
  })
  return explore
    ? <Link className={style + ' hover:underline'} to={explore + '&channel=' + worst.key} data-source-alert={worst.key}>
        {message} <b>{t('growth.diagnosis')} →</b>
      </Link>
    : <p className={style}>{message}</p>
}
