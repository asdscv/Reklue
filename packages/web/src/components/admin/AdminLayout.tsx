import { Suspense, useDeferredValue, useState } from 'react'
import { createReportHistory } from './report-history'
import { AdminProgress } from './AdminProgress'
import { NavLink, useOutlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

const TABS = [
  { key: 'overview', path: '/admin', end: true },
  { key: 'business', path: '/admin/business', end: false },
  { key: 'users', path: '/admin/users', end: false },
  { key: 'activity', path: '/admin/activity', end: false },
  { key: 'study', path: '/admin/study', end: false },
  { key: 'market', path: '/admin/market', end: false },
  { key: 'official', path: '/admin/official', end: false },
  { key: 'contents', path: '/admin/contents', end: false },
  { key: 'system', path: '/admin/system', end: false },
  { key: 'billing', path: '/admin/billing', end: false },
  { key: 'audit', path: '/admin/audit', end: false },
] as const

export function AdminLayout() {
  const { t } = useTranslation('admin')
  // This layout is keyed by the signed-in admin. Nothing survives leaving /admin.
  const [reports] = useState(createReportHistory)
  const outlet = useOutlet(reports)
  const content = useDeferredValue(outlet)

  return (
    <div>
      <div className="mb-4 sm:mb-6">
        <h1 className="text-xl sm:text-2xl font-bold text-foreground mb-3">
          {t('title')}
        </h1>
        <nav className="flex gap-1 overflow-x-auto border-b border-border -mx-4 px-4 sm:mx-0 sm:px-0">
          {TABS.map(({ key, path, end }) => (
            <NavLink
              key={key}
              to={path}
              end={end}
              className={({ isActive }) =>
                `px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition no-underline ${
                  isActive
                    ? 'border-brand text-brand'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
                }`
              }
            >
              {t(`tabs.${key}`)}
            </NavLink>
          ))}
        </nav>
      </div>
      <AdminProgress busy={outlet !== content} />
      <Suspense fallback={<div className="min-h-64 p-4 text-sm text-muted-foreground" role="status">{t('loading')}</div>}>
        <div className="contents" inert={outlet !== content}>{content}</div>
      </Suspense>
    </div>
  )
}
