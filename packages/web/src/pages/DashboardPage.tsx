import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { hasReview } from '@reklue/shared/lib/quick-round'
import { useQuickRound } from '@reklue/shared/stores/use-quick-round'
import { STARTER_PACKS_PATH, starterStudyPath } from '../lib/starter-paths'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../stores/auth-store'
import { useDeckStore } from '../stores/deck-store'
import { supabase } from '../lib/supabase'
import { daysAgoUTC } from '../lib/date-utils'
import { fetchAllRows } from '@reklue/shared/lib/fetch-all-rows'
import {
  getForecastReviews,
  getHeatmapData,
  getDailyStudyCounts,
  getStreakDays,
  getMasteryRate,
  filterLogsByPeriod,
} from '../lib/stats'
import { periodToDays, shouldShowHeatmap } from '../lib/time-period'
import type { TimePeriod } from '../lib/time-period'
import type { Card, StudyLog } from '../types/database'
import { StatsSummaryCards } from '../components/dashboard/StatsSummaryCards'
import { StudyHeatmap } from '../components/dashboard/StudyHeatmap'
import { ForecastWidget } from '../components/dashboard/ForecastWidget'
import { DailyStudyChart } from '../components/dashboard/DailyStudyChart'
import { RecentDecks } from '../components/dashboard/RecentDecks'
import { CardUsageCard } from '../components/billing/CardUsageCard'
import { LearningPlanWidget } from '../components/dashboard/LearningPlanWidget'
import { AchievementsSummary } from '../components/dashboard/AchievementsSummary'
import { DailyQuestsWidget } from '../components/dashboard/DailyQuestsWidget'
import { StreakFreezeWidget } from '../components/dashboard/StreakFreezeWidget'
import { NextGoalsWidget } from '../components/dashboard/NextGoalsWidget'
import { TimePeriodTabs } from '../components/common/TimePeriodTabs'
import { GuideHelpLink } from '../components/common/GuideHelpLink'
import { DashboardSkeleton } from '../components/common/Skeleton'

export function DashboardPage() {
  const { t } = useTranslation('dashboard')
  const { user } = useAuthStore()
  const { decks, stats, loading, fetchDecks, fetchStats } = useDeckStore()

  const round = useQuickRound(user?.id, decks, stats)

  const [allCards, setAllCards] = useState<Card[]>([])
  const [studyLogs, setStudyLogs] = useState<StudyLog[]>([])
  const [dataLoading, setDataLoading] = useState(true)
  const [period, setPeriod] = useState<TimePeriod>('1m')

  useEffect(() => {
    fetchDecks()
    if (user) fetchStats(user.id)
  }, [user, fetchDecks, fetchStats])

  // Fetch all cards + study logs for the current user
  useEffect(() => {
    if (!user) return
    let cancelled = false

    const fetchDashboardData = async () => {
      setDataLoading(true)

      // PostgREST caps EVERY response at max_rows=1000 and a client `.limit(5000)` does not
      // lift it, so both reads have to page — otherwise mastery rate and the review forecast
      // are computed from whichever 1000 rows arrived first (2,200 cards rendered 100%).
      // Cards had no ORDER BY, which paging needs to be stable: order by id.
      try {
        const [cards, logs] = await Promise.all([
          fetchAllRows<Card>(() =>
            supabase
              .from('cards')
              .select('id, deck_id, srs_status, ease_factor, interval_days, next_review_at')
              .eq('user_id', user.id)
              .order('id', { ascending: true })),
          fetchAllRows<StudyLog>(() =>
            supabase
              .from('study_logs')
              .select('id, card_id, deck_id, rating, studied_at')
              .eq('user_id', user.id)
              .gte('studied_at', daysAgoUTC(180))
              .order('studied_at', { ascending: false })
              .order('id', { ascending: true })),
        ])

        if (!cancelled) {
          setAllCards(cards)
          setStudyLogs(logs)
        }
      } catch (err) {
        console.warn('[DashboardPage] fetch error:', err)
      } finally {
        if (!cancelled) setDataLoading(false)
      }
    }

    fetchDashboardData()
    return () => { cancelled = true }
  }, [user])

  if (loading || (dataLoading && !decks.length)) return <DashboardSkeleton />

  // The learner can start as soon as their deck is ready, even if charts
  // are still paging through six months of study history.
  const totalCards = stats.reduce((sum, s) => sum + s.total_cards, 0)
  const dueToday = stats.reduce((sum, s) => sum + s.review_cards + s.learning_cards, 0)
  const header = (
    <>
      <div className="flex items-center gap-2">
        <h1 className="text-xl sm:text-2xl font-bold text-foreground">{t('title')}</h1>
        <GuideHelpLink section="getting-started" />
      </div>
      <div>
        <Link
          to={round ? starterStudyPath(round.deck_id) : decks.length ? '/quick-study' : STARTER_PACKS_PATH}
          data-testid={decks.length ? 'dashboard-quick-study' : 'dashboard-starter-packs'}
          className="flex items-center gap-3 rounded-xl bg-brand p-4 text-brand-foreground shadow-lg shadow-brand/20 transition hover:brightness-110 sm:p-5"
        >
          <span aria-hidden="true" className="text-2xl">⚡</span>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold">
              {round ? t(hasReview(round) ? 'common:quickRound.review' : 'common:quickRound.start')
                : t(decks.length ? 'common:nav.quickStudy' : 'common:starterPacks.title')}
            </p>
            <p className="truncate text-sm opacity-90">
              {round ? round.deck_name : !decks.length ? t('common:starterPacks.description')
                : dueToday > 0 ? t('quickStudy.dueCount', { count: dueToday }) : t('quickStudy.startSession')}
            </p>
          </div>
          <span className="text-xl" aria-hidden="true">→</span>
        </Link>
        {decks.length > 0 && <div className="flex flex-wrap justify-between gap-x-4 text-sm font-medium">
          {round && <Link to="/quick-study" className="inline-flex min-h-11 items-center text-brand hover:underline">
            {t('common:quickRound.choose')}
          </Link>}
          <Link to={STARTER_PACKS_PATH} className="inline-flex min-h-11 items-center text-brand hover:underline"
            data-testid="dashboard-starter-packs">
            {t('common:starterPacks.title')}
          </Link>
        </div>}
      </div>
      <TimePeriodTabs value={period} onChange={setPeriod} />
    </>
  )

  if (dataLoading) {
    return <div className="space-y-4 sm:space-y-6">{header}<DashboardSkeleton /></div>
  }

  const streak = getStreakDays(studyLogs)
  const masteryRate = getMasteryRate(allCards)

  // Filter logs by selected period for charts
  const days = periodToDays(period)
  const filteredLogs = filterLogsByPeriod(studyLogs, days)

  const forecastData = getForecastReviews(allCards)
  const dailyData = getDailyStudyCounts(filteredLogs, days)

  return (
    <div className="space-y-4 sm:space-y-6">
      {header}
      <StatsSummaryCards
        totalCards={totalCards}
        dueToday={dueToday}
        streak={streak}
        masteryRate={masteryRate}
      />

      {/* One line about the learning plan. Renders nothing when there is no plannable goal —
          a tile that exists only to advertise an unused feature is an ad. */}
      <LearningPlanWidget />

      {/* Card-storage usage — at-a-glance meter → full detail modal */}
      <CardUsageCard />

      {/* Achievements + Level */}
      <AchievementsSummary />

      {/* Gamification widgets — 3 column grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StreakFreezeWidget />
        <DailyQuestsWidget />
        <NextGoalsWidget />
      </div>

      {shouldShowHeatmap(period) && <StudyHeatmap data={getHeatmapData(studyLogs)} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <ForecastWidget data={forecastData} />
        <DailyStudyChart data={dailyData} />
      </div>

      <RecentDecks decks={decks} stats={stats} />
    </div>
  )
}
