import { useTranslation } from 'react-i18next'

// Outside document flow so a refresh cannot shift table rows under the pointer.
export function AdminProgress({ busy }: { busy: boolean }) {
  const { t } = useTranslation('admin')
  return <div
    role="progressbar" aria-label={t('loading')} aria-hidden={!busy}
    className={'pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 bg-brand transition-opacity duration-100 ' +
      (busy ? 'delay-200 opacity-100' : 'opacity-0')}
  />
}
