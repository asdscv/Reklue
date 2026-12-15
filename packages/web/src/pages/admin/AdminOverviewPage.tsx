import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAdminStore } from '../../stores/admin-store'
import { AdminStatCard } from '../../components/admin/AdminStatCard'
import { AdminErrorState } from '../../components/admin/AdminErrorState'
import { RecentActivityChart } from '../../components/admin/RecentActivityChart'
import { formatTotalStudyTime, formatStatNumber } from '../../lib/admin-stats'
import { OverviewPulse } from './OverviewPulse'
import { useBusinessReport } from './useBusinessReport'

export function AdminOverviewPage() {
  const { t } = useTranslation('admin')
  const { overviewStats: stats, recentActivity, overviewLoading, overviewError, fetchOverview } = useAdminStore()
  const [revision, refresh] = useState(0)
  const report = useBusinessReport(30, revision)
  useEffect(() => { void fetchOverview() }, [fetchOverview])
  const reload = () => {
    refresh(n => n + 1)
    void fetchOverview(true)
  }

  return (
    <div className="min-w-0 space-y-6">
      <OverviewPulse {...report} pending={report.pending || overviewLoading} refresh={reload} />
      {overviewError ? <AdminErrorState error={overviewError} onRetry={() => fetchOverview(true)} /> :
        !stats ? <div className="h-32 rounded-xl bg-muted p-5 text-sm" role="status">{t('loading')}</div> :
        <section className="space-y-4">
          <h2 className="font-semibold">{t('overview.totals')}</h2>
          {/* Key metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <AdminStatCard icon="👥" label={t('overview.totalUsers')} value={stats.total_users} color="blue" />
            <AdminStatCard icon="📚" label={t('overview.totalDecks')} value={stats.total_decks} color="green" />
            <AdminStatCard icon="🃏" label={t('overview.totalCards')} value={stats.total_cards} color="purple" />
            <AdminStatCard icon="📝" label={t('overview.totalSessions')} value={stats.total_sessions} color="orange" />
            <AdminStatCard icon="⏱️" label={t('overview.totalStudyTime')} value={formatTotalStudyTime(stats.total_study_time_ms)} color="pink" />
          </div>

          {/* Secondary metrics + KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <AdminStatCard icon="🎓" label={t('overview.totalCardsStudied')} value={stats.total_cards_studied} color="blue" />
            <AdminStatCard icon="📋" label={t('overview.totalTemplates')} value={stats.total_templates} color="gray" />
            <AdminStatCard icon="🔗" label={t('overview.totalSharedDecks')} value={stats.total_shared_decks} color="green" />
            <AdminStatCard icon="🏪" label={t('overview.totalListings')} value={stats.total_marketplace_listings} color="purple" />
            <AdminStatCard
              icon="⏳"
              label={t('overview.avgSessionDuration')}
              value={stats.total_sessions > 0
                ? formatTotalStudyTime(Math.round(stats.total_study_time_ms / stats.total_sessions))
                : '-'}
              color="orange"
            />
            <AdminStatCard
              icon="📇"
              label={t('overview.avgCardsPerSession')}
              value={stats.total_sessions > 0
                ? formatStatNumber(Math.round(stats.total_cards_studied / stats.total_sessions))
                : '-'}
              color="pink"
            />
          </div>

          {/* Recent activity chart */}
          <RecentActivityChart data={recentActivity} />
        </section>}
    </div>
  )
}
