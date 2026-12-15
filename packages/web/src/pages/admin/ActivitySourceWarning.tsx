import { useTranslation } from 'react-i18next'
import type { Engagement } from '../../lib/business-summary'

export function ActivitySourceWarning({ channels }: { channels: Engagement['channels'] }) {
  const { t, i18n } = useTranslation(['admin', 'activity'])
  const worst = channels.reduce<typeof channels[number] | undefined>((found, row) => {
    if (row.previous == null || row.current >= row.previous) return found
    return !found || row.previous - row.current > found.previous - found.current ? row : found
  }, undefined)
  if (!worst) return null
  const key = worst.key === 'campaign' ? 'utm' : worst.key === 'external' ? 'referral' : worst.key
  return <p className="border-t border-border pt-2 text-xs leading-5 text-amber-800 dark:text-amber-300">
    {t('engagement.check', {
      source: t('activity:sourceKinds.' + key),
      value: (worst.previous - worst.current).toLocaleString(i18n.language),
    })}
  </p>
}
