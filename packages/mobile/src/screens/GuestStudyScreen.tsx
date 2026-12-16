import { useCallback, useContext, useEffect, useState } from 'react'
import { ActivityIndicator, AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack'
import { useTranslation } from 'react-i18next'
import { createGuestAllowance } from '@reklue/shared/lib/guest-study'
import { BRAIN_GAME_COUNT, GUEST_FIRST_GAME } from '@reklue/shared/lib/brain-games/game-count'
import { PACK_LETTER, starterLanguage, starterLanguageLabel, starterPackTitle, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { TRIAL_SIZE, starterTrialRows, trialCopy, type TrialRow } from '@reklue/shared/lib/trial-study'
import { useDailyCards, useTrialRound } from '@reklue/shared/hooks/useTrialRound'
import type { PublicListingPreview } from '@reklue/shared/types/database'
import { getMobileSupabase } from '../adapters'
import { Button, Screen } from '../components/ui'
import { GuestArt, GuestBar, GuestOption, focus } from '../components/GuestStart'
import { SUPPORTED_LANGS } from '@reklue/shared/lib/deck-audience'
import { useGuestPackFlow } from '@reklue/shared/stores/use-starter-packs'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'
import type { RootStackParamList } from '../navigation/types'
import { GuestSelection } from '../navigation/guest-selection'
import { useTheme } from '../theme'
import { localPrefs } from '../utils/local-prefs'

// Keep BrainHome under the demo so Other Games and Android back open the picker.
// React Navigation marks nested params consumed. Each visit needs its own object.
function firstGame() {
  return { screen: 'BrainPlay', params: { mode: GUEST_FIRST_GAME }, initial: false } as const
}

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

const enter = FadeInDown.duration(220).reduceMotion(ReduceMotion.System)

export function GuestHomeScreen() {
  const { colors, isDark } = useTheme()
  const { t } = useTranslation('common')
  const navigation = useNavigation()
  const { remaining } = useDailyCards(allowance)
  const cards = !remaining ? t('starterPacks.guest.complete') : remaining === TRIAL_SIZE
    ? t('starterPacks.guest.daily') : t('starterPacks.guest.left', { left: remaining })
  return (
    <Screen scroll padding={false} contentContainerStyle={focus.page} testID="guest-home">
      <View style={focus.bar}>
        <View style={styles.brand}>
          <Image source={require('../../assets/logo-icon.png')} style={styles.logo} resizeMode="contain" />
          <Image source={require('../../assets/logo-text.png')} style={[styles.wordmark, isDark && { tintColor: colors.text }]} resizeMode="contain" />
        </View>
        <Pressable accessibilityRole="button" testID="auth-guard-login" style={styles.login} onPress={() => navigation.navigate('Auth')}>
          <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>{t('starterPacks.signIn')}</Text>
        </Pressable>
      </View>
      <Animated.View entering={enter} style={[focus.center, { paddingBottom: 64 }]}>
        <GuestArt />
        <Text accessibilityRole="header" style={[focus.title, { color: colors.text }]}>{t('starterPacks.guest.welcome')}</Text>
        <View style={focus.choices}>
          <GuestOption title={t('starterPacks.guest.words')} note={cards} testID="guest-study-start" onPress={() => navigation.navigate('GuestPacks')}
            icon={<View style={[styles.icon, { backgroundColor: colors.primaryLight }]}><Feather name="layers" size={24} color={colors.primary} /></View>} />
          <GuestOption title={t('starterPacks.guest.brain')} note={t('starterPacks.guest.games', { total: BRAIN_GAME_COUNT })} testID="guest-games" onPress={() => navigation.navigate('GuestGames', firstGame())}
            icon={<View style={[styles.icon, { backgroundColor: '#eee9ff' }]}><Feather name="grid" size={24} color="#7043d7" /></View>} />
        </View>
      </Animated.View>
    </Screen>
  )
}

export function GuestPacksScreen() {
  const { remaining } = useDailyCards(allowance)
  const lastId = allowance.lastPackId()
  return !remaining ? <StudyEnd /> : <Picker key={lastId} remaining={remaining} resumeId={lastId} />
}

function Picker({ remaining, resumeId }: { remaining: number; resumeId?: string }) {
  const navigation = useNavigation()
  const { t, i18n } = useTranslation('common')
  const { colors } = useTheme()
  const locale = i18n.resolvedLanguage || i18n.language
  const picker = useGuestPackFlow(locale, resumeId)
  const { screen, selected, recommended, explanation } = picker
  const title = screen === 'learning' ? 'pickLanguage' : 'pickPack'
  const open = (pack: StarterPack) => navigation.navigate('GuestStudy', { pack })
  return (
    <Screen key={screen} scroll padding={false} contentContainerStyle={focus.page} testID="guest-packs">
      <GuestBar back={picker.back} />
      {screen === 'explanation' ? (
        <Animated.View entering={enter} style={focus.center}>
          <Text accessibilityRole="header" style={[focus.title, { color: colors.text }]}>{t('starterPacks.guest.pickExplanation')}</Text>
          <View style={focus.choices}>{SUPPORTED_LANGS.map(language => (
            <GuestOption key={language} testID={'starter-explanation-' + language} current={explanation === language}
              title={starterLanguageLabel(language, locale)} onPress={() => picker.explainIn(language)} />
          ))}</View>
        </Animated.View>
      ) : picker.loading ? (
        <ActivityIndicator style={focus.center} color={colors.primary} accessibilityLabel={t('starterPacks.loading')} />
      ) : picker.failed || !recommended || !selected ? (
        <View style={focus.center}>
          <Text style={{ color: colors.text }}>{t(picker.failed ? 'starterPacks.loadFailed' : 'starterPacks.empty')}</Text>
          {picker.failed && <Button title={t('starterPacks.retry')} onPress={picker.retry} />}
          <Button variant="ghost" title={t('starterPacks.change')} onPress={picker.change} />
        </View>
      ) : screen === 'suggestion' ? (
        <>
          <Animated.View entering={enter} style={focus.center}>
            <GuestArt letter={PACK_LETTER[selected.language]} />
            <Text style={{ color: colors.primary, fontWeight: '700', marginBottom: 12 }}>
              {t(picker.continuing ? 'starterPacks.guest.resume' : 'starterPacks.guest.recommended')}
            </Text>
            <Text accessibilityRole="header" style={[focus.title, { color: colors.text }]}>{starterPackTitle(recommended, explanation)}</Text>
            <Text style={[focus.note, { color: colors.textSecondary }]}>{t('starterPacks.pair', {
              learning: starterLanguageLabel(selected.language, locale), explanation: starterLanguageLabel(explanation, locale),
            })}</Text>
          </Animated.View>
          <View style={styles.actions}>
            <Button style={focus.button} textStyle={focus.buttonLabel} testID={'onboarding-starter-' + recommended.id}
              title={t('starterPacks.tryCount', { count: Math.min(remaining, recommended.card_count) })} onPress={() => open(recommended)} />
            <Button variant="ghost" testID="guest-change" title={t('starterPacks.change')} textStyle={{ ...styles.secondary, color: colors.textSecondary }}
              icon={<Feather name="sliders" size={16} color={colors.textSecondary} />} onPress={picker.change} />
          </View>
        </>
      ) : (
        <Animated.View entering={enter} style={focus.center}>
          <Text accessibilityRole="header" style={[focus.title, { color: colors.text }]}>{t('starterPacks.guest.' + title)}</Text>
          <View style={focus.choices}>
            {screen === 'learning' ? picker.groups.map(({ language }) => (
              <GuestOption key={language} testID={'starter-learning-' + language} current={selected.language === language}
                title={starterLanguageLabel(language, locale)} onPress={() => picker.learn(language)} />
            )) : selected.packs.map(pack => (
              <GuestOption key={pack.id} testID={'onboarding-starter-' + pack.id}
                title={starterPackTitle(pack, explanation)} onPress={() => open(pack)} />
            ))}
          </View>
        </Animated.View>
      )}
    </Screen>
  )
}

function StudyEnd({ pack, score, extra }: { pack?: StarterPack; score?: string; extra?: () => void }) {
  const { colors } = useTheme()
  const { t } = useTranslation('common')
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>()
  const { select } = useContext(GuestSelection)
  return (
    <Screen scroll padding={false} contentContainerStyle={focus.page} testID="guest-done">
      <GuestBar back={() => { navigation.popTo('GuestHome'); return true }} />
      <Animated.View entering={enter} style={focus.center}>
        <View style={styles.complete}><Feather name="check" size={36} color="#065f46" /></View>
        <Text accessibilityRole="header" style={[focus.title, { color: colors.text }]}>{score ?? t('starterPacks.guest.limit')}</Text>
        {!extra && <Text style={[focus.note, { color: colors.textSecondary }]}>{t('starterPacks.guest.refill')}</Text>}
      </Animated.View>
      <View style={styles.actions}>
        {extra && <Button style={focus.button} title={t('starterPacks.guest.resume')} onPress={extra} />}
        <Button variant={extra ? 'ghost' : 'primary'} style={focus.button} textStyle={focus.buttonLabel}
          title={t('starterPacks.guest.more')} testID="guest-continue" onPress={() => {
            select(pack ?? null)
            navigation.navigate('Auth')
          }} />
        {!extra && <Button variant="ghost" title={t('starterPacks.guest.play')} onPress={() => navigation.navigate('GuestGames', firstGame())} />}
      </View>
    </Screen>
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

  if (rows && rows.length >= 3) return <TrialCards rows={rows} pack={pack} />
  return (
    <Screen scroll padding={false} contentContainerStyle={focus.page}>
      <GuestBar />
      <View style={focus.center}>
        {!rows ? <ActivityIndicator color={colors.primary} /> : (
          <>
            <Text style={{ color: colors.error }}>{t('starterPacks.loadFailed')}</Text>
            <Button title={t('starterPacks.retry')} onPress={() => { setRows(null); setAttempt(a => a + 1) }} />
          </>
        )}
      </View>
    </Screen>
  )
}

function TrialCards({ rows, pack }: { rows: TrialRow[]; pack: StarterPack }) {
  const { colors } = useTheme()
  const { t, i18n } = useTranslation('common')
  const copy = trialCopy(starterLanguage(i18n.resolvedLanguage || i18n.language))
  const round = useTrialRound({ rows, listingId: pack.id, allowance, autoStart: true })
  const { blocked, done, remaining, card, total, step, steps, revealed } = round
  if (blocked || done) return <StudyEnd pack={pack} score={done ? copy.doneTitle(round.known, total) : undefined}
    extra={remaining ? round.start : undefined} />
  if (!card) return <ActivityIndicator color={colors.primary} />
  return (
    <Screen scroll testID="guest-study" padding={false} contentContainerStyle={focus.page}>
      <GuestBar>
        <View style={[styles.track, { backgroundColor: colors.border }]}>
          <View style={[styles.fill, { width: `${step / steps * 100}%`, backgroundColor: card.retry ? colors.success : colors.primary }]} />
        </View>
        <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>{card.retry ? t('status.review') + ' ' : ''}{copy.progress(step, steps)}</Text>
      </GuestBar>
      <Pressable accessibilityRole="button" testID="guest-card" onPress={() => void round.reveal()} disabled={revealed} style={focus.center}>
        <Animated.View key={round.index} entering={enter} style={{ width: '100%' }}>
          <Text style={[styles.term, { color: colors.text }]}>{card.term}</Text>
          {revealed && <Animated.View entering={enter} accessibilityLiveRegion="polite">
            <Text style={[styles.meaning, { color: colors.primary }]}>{card.meaning}</Text>
            {!!card.example && <Text style={[styles.example, { color: colors.textSecondary }]}>{card.example}</Text>}
            {!!card.exampleNote && <Text style={[focus.note, { color: colors.textSecondary, marginTop: 6 }]}>{card.exampleNote}</Text>}
          </Animated.View>}
        </Animated.View>
      </Pressable>
      <View style={styles.actions}>
        <Text style={{ color: colors.textSecondary, textAlign: 'center', paddingBottom: 8 }}>
          {revealed ? t(card.retry ? 'starterPacks.guest.recallAgain' : 'cardGuide.compare') : t('cardGuide.recall')}
        </Text>
        {revealed ? (
          <View style={styles.rating}>
            <Button style={styles.half} textStyle={focus.buttonLabel} fullWidth={false} variant="secondary" testID="guest-unknown"
              icon={<Feather name="rotate-ccw" size={16} color={colors.text} />} title={copy.unknown} onPress={() => round.answer(false)} />
            <Button style={styles.half} textStyle={focus.buttonLabel} fullWidth={false} testID="guest-known"
              icon={<Feather name="check" size={18} color={colors.primaryText} />} title={copy.known} onPress={() => round.answer(true)} />
          </View>
        ) : <Button style={focus.button} textStyle={focus.buttonLabel} title={copy.reveal} testID="guest-reveal" onPress={() => void round.reveal()} />}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  logo: { width: 32, height: 32 },
  wordmark: { width: 88, height: 24 },
  login: { justifyContent: 'center', minHeight: 48, flexShrink: 1 },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  actions: { gap: 10 },
  secondary: { fontWeight: '600', fontSize: 15, flexShrink: 1 },
  track: { height: 6, flex: 1, overflow: 'hidden', borderRadius: 3 },
  fill: { height: 6, borderRadius: 3 },
  complete: { alignItems: 'center', justifyContent: 'center', width: 80, height: 80, borderRadius: 40, backgroundColor: '#d1fae5', marginBottom: 32 },
  term: { fontSize: 40, fontWeight: '800', letterSpacing: -0.9, textAlign: 'center' },
  meaning: { fontSize: 26, fontWeight: '700', marginTop: 18, textAlign: 'center' },
  example: { fontSize: 18, marginTop: 28, textAlign: 'center' },
  rating: { flexDirection: 'row', gap: 12 },
  half: { flex: 1, paddingHorizontal: 8, minHeight: 58, borderRadius: 18 },
})
