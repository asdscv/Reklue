import { useCallback, useContext, useEffect, useState } from 'react'
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackScreenProps } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { createGuestAllowance } from '@reklue/shared/lib/guest-study'
import { starterLanguage, starterPackLanguages, starterPackTitle, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { starterTrialRows, trialCopy, type TrialRow } from '@reklue/shared/lib/trial-study'
import { useDailyCards, useTrialRound } from '@reklue/shared/hooks/useTrialRound'
import type { PublicListingPreview } from '@reklue/shared/types/database'
import { getMobileSupabase } from '../adapters'
import { Button, Screen, ScreenHeader } from '../components/ui'
import { StarterPackPicker } from '../components/StarterPackPicker'
import type { RootStackParamList } from '../navigation/types'
import { GuestSelection } from '../navigation/guest-selection'
import { useTheme } from '../theme'
import { localPrefs } from '../utils/local-prefs'

const allowance = createGuestAllowance({
  read: localPrefs.getGuestStudy,
  write: localPrefs.setGuestStudy,
  listen(refresh) {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh()
    })
    return () => subscription.remove()
  },
})

function GamesButton() {
  const navigation = useNavigation()
  const { t } = useTranslation('common')
  const { colors } = useTheme()
  return <Button title={t('starterPacks.guest.play')} variant="outline" testID="guest-games"
    icon={<Feather name="grid" color={colors.primary} size={20} />}
    onPress={() => navigation.navigate('GuestGames')} />
}

export function GuestHomeScreen() {
  const { colors, isDark } = useTheme()
  const { t } = useTranslation('common')
  const navigation = useNavigation()
  const { remaining } = useDailyCards(allowance)
  return (
    <Screen scroll contentContainerStyle={styles.home} testID="guest-home">
      <View style={styles.header}>
        <Image source={require('../../assets/logo-icon.png')} style={{ width: 40, height: 40 }} resizeMode="contain" />
        <Image source={require('../../assets/logo-text.png')} style={[styles.logo, isDark && { tintColor: colors.text }]} resizeMode="contain" />
        <Button title={t('starterPacks.signIn')} fullWidth={false} size="sm" variant="ghost"
          testID="auth-guard-login" onPress={() => navigation.navigate('Auth')} />
      </View>
      <View style={styles.body}>
        {remaining > 0 ? (
          <View>
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>{t('starterPacks.title')}</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('starterPacks.guest.remaining', { left: remaining })}</Text>
            <StarterPackPicker userId={null} limit={remaining} busyId={null}
              onPick={pack => navigation.navigate('GuestStudy', { pack })} />
          </View>
        ) : <StudyEnd />}
        <GamesButton />
        <Text style={[styles.center, { color: colors.textSecondary }]}>{t('starterPacks.guest.records')}</Text>
      </View>
    </Screen>
  )
}

function StudyEnd({ pack, score }: { pack?: StarterPack; score?: string }) {
  const { colors } = useTheme()
  const { t } = useTranslation('common')
  const navigation = useNavigation()
  const { select } = useContext(GuestSelection)
  const { remaining } = useDailyCards(allowance)
  return (
    <View style={[styles.panel, { backgroundColor: colors.surface }]} testID="guest-done">
      <Feather name="check-circle" size={40} color={colors.primary} style={{ alignSelf: 'center' }} />
      <Text accessibilityRole="header" style={[styles.title, styles.center, { color: colors.text }]}>
        {score ?? t('starterPacks.guest.limit')}
      </Text>
      <Text style={[styles.center, { color: colors.textSecondary }]}>
        {remaining ? t('starterPacks.guest.remaining', { left: remaining }) : t('starterPacks.guest.tomorrow')}
      </Text>
      <Button title={t('starterPacks.guest.more')} testID="guest-continue" onPress={() => {
        select(pack ?? null)
        navigation.navigate('Auth')
      }} />
    </View>
  )
}

export function GuestStudyScreen({ route }: NativeStackScreenProps<RootStackParamList, 'GuestStudy'>) {
  const { pack } = route.params
  const { colors } = useTheme()
  const { t } = useTranslation('common')
  const [rows, setRows] = useState<TrialRow[] | null>(null)
  const [attempt, setAttempt] = useState(0)
  const { select } = useContext(GuestSelection)
  useFocusEffect(useCallback(() => { select(null) }, [select]))
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const { data, error } = await getMobileSupabase().rpc('get_public_listing_preview', { p_listing_id: pack.id })
        if (error || !data) throw error
        if (active) setRows(starterTrialRows(data as PublicListingPreview))
      } catch {
        if (active) setRows([])
      }
    }
    void load()
    return () => { active = false }
  }, [pack.id, attempt])

  return (
    <Screen scroll testID="guest-study" padding={false}>
      <ScreenHeader mode="back" title={t('starterPacks.title')} />
      <View style={styles.content}>
        <Text style={[styles.title, { color: colors.text }]}>
          {starterPackTitle(pack, starterPackLanguages(pack)?.explanation ?? 'en')}
        </Text>
        {!rows ? <ActivityIndicator color={colors.primary} /> : rows.length < 3 ? (
          <>
            <Text style={{ color: colors.error }}>{t('starterPacks.loadFailed')}</Text>
            <Button title={t('starterPacks.retry')} onPress={() => { setRows(null); setAttempt(a => a + 1) }} />
          </>
        ) : <TrialCards rows={rows} pack={pack} />}
      </View>
    </Screen>
  )
}

function TrialCards({ rows, pack }: { rows: TrialRow[]; pack: StarterPack }) {
  const { colors } = useTheme()
  const { t, i18n } = useTranslation('common')
  const copy = trialCopy(starterLanguage(i18n.resolvedLanguage || i18n.language))
  const round = useTrialRound({ rows, listingId: pack.id, allowance, autoStart: true })
  const { blocked, done, remaining, card, total, index, revealed, queue } = round
  if (blocked || done) return (
    <>
      <StudyEnd pack={pack} score={done ? copy.doneTitle(round.known, total) : undefined} />
      {remaining > 0 && <Button variant="secondary" title={t('starterPacks.tryCount', { count: Math.min(remaining, rows.length) })} onPress={round.start} />}
      <GamesButton />
    </>
  )
  if (!card || !queue) return <ActivityIndicator color={colors.primary} />
  const progress = card.retry ? t('status.review') + ' ' + copy.progress(index - total + 1, queue.length - total)
    : copy.progress(index + 1, total)
  return (
    <>
      <View style={styles.header}>
        <Text style={{ color: colors.primary, fontWeight: '700' }}>{progress}</Text>
        <Text style={{ color: colors.textSecondary, flexShrink: 1 }}>{t('starterPacks.guest.remaining', { left: remaining })}</Text>
      </View>
      <Pressable accessibilityRole="button" testID="guest-card" onPress={() => void round.reveal()}
        disabled={revealed} style={[styles.panel, styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.heading, styles.center, { color: colors.text }]}>{card.term}</Text>
        {revealed && <>
          <Text style={[styles.title, styles.center, { color: colors.primary }]}>{card.meaning}</Text>
          {!!card.example && <Text style={[styles.center, { color: colors.text }]}>{card.example}</Text>}
          {!!card.exampleNote && <Text style={[styles.center, { color: colors.textSecondary }]}>{card.exampleNote}</Text>}
        </>}
      </Pressable>
      <Text style={[styles.center, { color: colors.textSecondary }]}>{t(revealed ? 'cardGuide.trial' : 'cardGuide.recall')}</Text>
      {revealed ? (
        <View style={styles.header}>
          <Button style={styles.half} fullWidth={false} variant="secondary" testID="guest-unknown"
            title={copy.unknown} onPress={() => round.answer(false)} />
          <Button style={styles.half} fullWidth={false} testID="guest-known" title={copy.known} onPress={() => round.answer(true)} />
        </View>
      ) : <Button title={copy.reveal} testID="guest-reveal" onPress={() => void round.reveal()} />}
    </>
  )
}

const styles = StyleSheet.create({
  home: { paddingVertical: 20, gap: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  logo: { height: 28, maxWidth: 140, flex: 1, marginRight: 'auto' },
  body: { flex: 1, gap: 16, justifyContent: 'center', paddingBottom: 28 },
  content: { padding: 20, gap: 18 },
  heading: { fontSize: 26, fontWeight: '800' },
  title: { fontSize: 21, fontWeight: '700' },
  subtitle: { fontSize: 15, marginTop: 8 },
  center: { textAlign: 'center' },
  panel: { borderRadius: 22, padding: 20, gap: 16 },
  card: { minHeight: 240, borderWidth: 1, justifyContent: 'center' },
  half: { flex: 1, paddingHorizontal: 8, minHeight: 52 },
})
