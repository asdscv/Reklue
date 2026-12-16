import { GuestSelection } from '../navigation/guest-selection'
import { useState, useEffect, useCallback, useRef, useContext } from 'react'
import { Alert, View, Text, FlatList, TouchableOpacity, RefreshControl, StyleSheet, Platform } from 'react-native'
import { useNavigation, type NavigationProp } from '@react-navigation/native'
import type { NativeStackNavigationProp } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { Screen, ScreenHeader, EmptyState, StatGridSkeleton } from '../components/ui'
import { TimePeriodSelector, MiniHeatmap, BarChart } from '../components/charts'
import { LevelCard, StreakFreezeCard, DailyQuestsCard, NextGoalsCard, LevelUpCelebration } from '../components/dashboard'
import { useQuickRound } from '@reklue/shared/stores/use-quick-round'
import { hasReview } from '@reklue/shared/lib/quick-round'
import { STARTER_ROUND_SIZE } from '@reklue/shared/lib/starter-decks'
import { useStudyStore } from '@reklue/shared/stores/study-store'
import { useDashboardData } from '../hooks/useDashboardData'
import { useGamification } from '../hooks/useGamification'
import { useTheme, palette } from '../theme'
import type { HomeStackParamList, MainTabParamList } from '../navigation/types'
import type { TimePeriod } from '@reklue/shared/lib/time-period'
import { shouldShowHeatmap } from '@reklue/shared/lib/time-period'
import { OnboardingModal } from '../components/OnboardingModal'
import { ensureStarterSubscriptions, fetchStarterLanguages } from '@reklue/shared/stores/starter-decks'
import { useAuthState } from '../hooks/useAuthState'
import { CardUsageCard } from '../components/settings/CardUsageCard'
import { getMobileSupabase } from '../adapters'
import { formatCount } from '@reklue/shared/lib/format-number'

type Nav = NativeStackNavigationProp<HomeStackParamList>

export function DashboardScreen() {
  const theme = useTheme()
  const { t, i18n } = useTranslation('dashboard')
  const navigation = useNavigation<Nav>()
  const tabNav = navigation.getParent<NavigationProp<MainTabParamList>>()

  const [period, setPeriod] = useState<TimePeriod>('1m')
  const { user } = useAuthState()
  const userId = user?.id
  const { pack, select } = useContext(GuestSelection)
  const startedFromGuest = useRef(!!pack).current
  const [modal, setModal] = useState<'onboarding' | 'packs' | null>(null)
  const [showLevelUp, setShowLevelUp] = useState(false)

  // Data hooks
  const { decks, stats, totalCards, totalDue, streak, mastery, heatmap, dailyCounts, forecastData, loading, refresh } =
    useDashboardData(period)
  const { freezeInfo, quests, goals, levelInfo, achievements, checkAchievements, refresh: refreshGamification } = useGamification()

  useEffect(() => {
    if (!userId) return
    let active = true
    const setup = async () => {
      const { data } = await getMobileSupabase().rpc('get_onboarding_status')
      if (!active || !data) return
      if (!(data as { completed: boolean }).completed) {
        setModal('onboarding')
      } else if (!startedFromGuest && !(await fetchStarterLanguages(userId)) && active) {
        const added = await ensureStarterSubscriptions(i18n.resolvedLanguage || i18n.language)
        if (active && added > 0) void refresh()
      }
    }
    void setup().catch(() => {})
    return () => { active = false }
  }, [userId, i18n.language, i18n.resolvedLanguage, refresh, startedFromGuest])

  const round = useQuickRound(userId, decks, stats)
  const [starting, setStarting] = useState(false)
  const openSetup = () => tabNav?.navigate('StudyTab', { screen: 'StudySetup' } as never)

  async function studyNow() {
    if (starting || !tabNav) return
    if (!decks.length) return setModal('packs')
    if (!round) return openSetup()
    const store = useStudyStore.getState()
    if (store.phase === 'studying' || store.phase === 'loading') {
      tabNav.navigate('StudyTab', { screen: 'StudySession', initial: false } as never)
      return
    }
    setStarting(true)
    try {
      await store.initSession({
        mode: 'srs', deckId: round.deck_id,
        batchSize: STARTER_ROUND_SIZE, maxCards: STARTER_ROUND_SIZE,
      })
      if (!navigation.isFocused()) return
      const session = useStudyStore.getState()
      if (session.phase === 'idle') {
        Alert.alert(t('study:setup.alertErrorTitle'), t('study:setup.startFailed'))
      } else if (session.phase === 'completed' && !session.subscriptionLocked) {
        session.reset()
        openSetup()
      } else {
        tabNav.navigate('StudyTab', { screen: 'StudySession', initial: false } as never)
      }
    } catch {
      Alert.alert(t('study:setup.alertErrorTitle'), t('study:setup.startFailed'))
    } finally {
      setStarting(false)
    }
  }

  // Show level-up celebration only when level actually increases
  const prevLevelRef = useRef(0)
  useEffect(() => {
    if (levelInfo && levelInfo.level > 0) {
      const prevLevel = prevLevelRef.current
      prevLevelRef.current = levelInfo.level
      if (prevLevel > 0 && levelInfo.level > prevLevel) {
        setShowLevelUp(true)
      }
    }
  }, [levelInfo?.level])

  const handleRefresh = useCallback(async () => {
    refreshGamification()
    await refresh()
  }, [refresh, refreshGamification])

  return (
    <Screen safeArea padding={false} testID="dashboard-screen">
      {(modal || pack) && <OnboardingModal visible initialPack={pack} onDismiss={() => { setModal(null); select(null) }}
        standalone={modal !== 'onboarding'} />}
      {levelInfo && (
        <LevelUpCelebration
          level={levelInfo.level}
          visible={showLevelUp}
          onDismiss={() => setShowLevelUp(false)}
        />
      )}
      <ScreenHeader title={t('title')} mode="drawer" />

      {loading && decks.length === 0 ? (
        <StatGridSkeleton />
      ) : (
      <FlatList
        data={decks}
        keyExtractor={(item) => item.id}
        extraData={{ levelInfo, freezeInfo, quests, goals, heatmap, dailyCounts, forecastData, streak, mastery }}
        refreshControl={
          <RefreshControl
            refreshing={loading && decks.length > 0}
            onRefresh={handleRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ busy: starting, disabled: starting }}
              disabled={starting}
              onPress={studyNow}
              activeOpacity={0.8}
              style={styles.quickStudyCard}
              testID={decks.length ? 'dashboard-quick-study' : 'dashboard-starter-packs'}
            >
              <View style={styles.quickStudyContent}>
                <Text style={styles.quickStudyIcon}>⚡</Text>
                <View style={styles.quickStudyText}>
                  <Text style={styles.quickStudyTitle}>
                    {starting ? t('study:session.loading') : round
                      ? t(hasReview(round) ? 'common:quickRound.review' : 'common:quickRound.start')
                      : t(decks.length ? 'quickStudy.title' : 'common:starterPacks.title')}
                  </Text>
                  <Text style={styles.quickStudyDesc} numberOfLines={2}>
                    {round ? round.deck_name : !decks.length ? t('common:starterPacks.description')
                      : totalDue > 0 ? t('quickStudy.dueToday', { count: totalDue }) : t('quickStudy.startSession')}
                  </Text>
                </View>
                <Text style={styles.quickStudyArrow}>→</Text>
              </View>
            </TouchableOpacity>
            {decks.length > 0 && <View style={styles.studyOptions}>
              {round && <TouchableOpacity accessibilityRole="button" disabled={starting} onPress={openSetup} style={styles.starterLink}>
                <Text style={[theme.typography.body, { color: theme.colors.primary }]}>{t('common:quickRound.choose')}</Text>
              </TouchableOpacity>}
              <TouchableOpacity accessibilityRole="button" disabled={starting} onPress={() => setModal('packs')}
                style={styles.starterLink} testID="dashboard-starter-packs">
                <Text style={[theme.typography.body, { color: theme.colors.primary }]}>{t('common:starterPacks.title')}</Text>
              </TouchableOpacity>
            </View>}

            <TimePeriodSelector value={period} onChange={setPeriod} testID="dashboard-period" />
            {/* Stats Summary — 2x2 grid */}
            <View style={[styles.sectionCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}>
              <View style={styles.statsRow}>
                <View style={styles.statItem}>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>{t('stats.totalCards')}</Text>
                  {/* Raw JSX numbers — no i18next interpolation to group them, so format
                      explicitly (a 2,500-card account rendered "2500"). */}
                  <Text style={[styles.statValue, { color: theme.colors.text }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>{formatCount(totalCards)}</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>{t('stats.todayReview')}</Text>
                  <Text style={[styles.statValue, { color: palette.yellow[600] }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>{formatCount(totalDue)}</Text>
                </View>
              </View>
              <View style={styles.statsRow}>
                <View style={styles.statItem}>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>{t('stats.streak')}</Text>
                  <Text style={[styles.statValue, { color: palette.green[600] }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>{t('streakDays', { count: streak })}</Text>
                </View>
                <View style={styles.statItem}>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>{t('stats.masteryRate')}</Text>
                  <Text style={[styles.statValue, { color: palette.blue[600] }]} maxFontSizeMultiplier={1.4} numberOfLines={1}>{mastery}%</Text>
                </View>
              </View>
            </View>

            {/* Card-storage usage — at-a-glance meter → full detail modal */}
            <CardUsageCard />

            {/* Gamification widgets — modular components */}
            {levelInfo && (
              <LevelCard
                levelInfo={levelInfo}
                achievements={achievements}
                onPressAchievements={() => tabNav?.navigate('SettingsTab', { screen: 'Achievements' } as any)}
              />
            )}

            {freezeInfo && <StreakFreezeCard freezeInfo={freezeInfo} totalXp={levelInfo?.total_xp} />}

            <DailyQuestsCard quests={quests} />

            <NextGoalsCard goals={goals} />

            {/* Heatmap */}
            {shouldShowHeatmap(period) && heatmap.length > 0 && (
              <MiniHeatmap data={heatmap} testID="dashboard-heatmap" />
            )}

            {/* Forecast — amber bars */}
            {forecastData.length > 0 && forecastData.some((d) => d.count > 0) && (
              <BarChart data={forecastData} title={t('forecast.title')} barColor={palette.yellow[500]} maxBars={7} testID="dashboard-forecast" />
            )}

            {/* Daily Study Volume — show all days in period */}
            {dailyCounts.length > 0 && (
              <BarChart
                data={dailyCounts}
                title={t('dailyChart.title')}
                maxBars={dailyCounts.length}
                noDataMessage={t('dailyChart.noData')}
                testID="dashboard-barchart"
              />
            )}

            {/* Deck Status header */}
            <Text style={[theme.typography.label, { color: theme.colors.text }]}>{t('recentDecks.title')}</Text>
          </View>
        }
        renderItem={({ item }) => {
          const deckStats = stats.find((s) => s.deck_id === item.id)
          const total = deckStats?.total_cards ?? 0
          const newCards = deckStats?.new_cards ?? 0
          const review = (deckStats?.review_cards ?? 0) + (deckStats?.learning_cards ?? 0)

          return (
            <TouchableOpacity
              onPress={() => tabNav?.navigate('DecksTab')}
              activeOpacity={0.7}
              style={[styles.deckCard, { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border }]}
              testID={`dashboard-deck-${item.id}`}
            >
              <View style={[styles.deckColorBar, { backgroundColor: item.color || palette.blue[500] }]} />
              <View style={styles.deckBody}>
                <View style={styles.deckNameRow}>
                  <Text style={styles.deckEmoji}>{item.icon}</Text>
                  <View style={styles.deckNameCol}>
                    <Text style={[theme.typography.label, { color: theme.colors.text }]} numberOfLines={1}>{item.name}</Text>
                    <Text style={[theme.typography.caption, { color: theme.colors.textTertiary }]}>{t('recentDecks.cardCount', { count: total })}</Text>
                  </View>
                </View>
                <View style={styles.deckBottomRow}>
                  <View style={styles.deckBadges}>
                    {newCards > 0 && (
                      <View style={[styles.badge, { backgroundColor: theme.colors.primaryLight }]}>
                        <Text style={[styles.badgeText, { color: theme.colors.primary }]}>{t('recentDecks.newCards', { count: newCards })}</Text>
                      </View>
                    )}
                    {review > 0 && (
                      <View style={[styles.badge, { backgroundColor: theme.colors.surface }]}>
                        <Text style={[styles.badgeText, { color: theme.colors.warning }]}>{t('recentDecks.reviewCards', { count: review })}</Text>
                      </View>
                    )}
                  </View>
                  <TouchableOpacity
                    onPress={() => tabNav?.navigate('StudyTab')}
                    style={[styles.studyBtn, { backgroundColor: theme.colors.primary }]}
                  >
                    <Text style={[theme.typography.caption, { color: theme.colors.primaryText, fontWeight: '600' }]}>{t('recentDecks.study')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          )
        }}
        ListEmptyComponent={
          !loading ? (
            <EmptyState
              icon="\uD83D\uDCDA"
              title={t('recentDecks.noDecks')}
              actionTitle={t('decks:createFirst', { defaultValue: 'Create your first deck' })}
              onAction={() => tabNav?.navigate('DecksTab')}
            />
          ) : null
        }
      />
      )}
    </Screen>
  )
}

const styles = StyleSheet.create({
  studyOptions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12 },
  starterLink: { minHeight: 44, justifyContent: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  header: { gap: 14, paddingTop: 8, paddingBottom: 12 },
  // Stats
  sectionCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  statsRow: { flexDirection: 'row' },
  statItem: { flex: 1, paddingVertical: 8, paddingHorizontal: 4, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 28, fontWeight: '700' },
  // Quick Study
  quickStudyCard: {
    borderRadius: 14,
    backgroundColor: palette.blue[600],
    padding: 16,
    ...Platform.select({
      ios: { shadowColor: palette.blue[600], shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8 },
      android: { elevation: 6 },
    }),
  },
  quickStudyContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  quickStudyIcon: { fontSize: 28 },
  quickStudyText: { flex: 1, gap: 2 },
  quickStudyTitle: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  quickStudyDesc: { fontSize: 13, color: 'rgba(255,255,255,0.85)' },
  quickStudyArrow: { fontSize: 20, fontWeight: '600', color: 'rgba(255,255,255,0.9)' },
  // Deck cards
  deckCard: { borderRadius: 12, borderWidth: 1, overflow: 'hidden', flexDirection: 'row', marginBottom: 10 },
  deckColorBar: { width: 4 },
  deckBody: { flex: 1, padding: 12, gap: 8 },
  deckNameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deckEmoji: { fontSize: 24 },
  deckNameCol: { flex: 1, gap: 1 },
  deckBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  deckBadges: { flexDirection: 'row', gap: 6, flex: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12 },
  badgeText: { fontSize: 11, fontWeight: '500' },
  studyBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8 },
  // Empty
  emptyCard: { borderRadius: 12, borderWidth: 1, padding: 32, alignItems: 'center', gap: 12 },
  emptyEmoji: { fontSize: 40 },
})
