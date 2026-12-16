import { useCallback, type ReactNode } from 'react'
import { BackHandler, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import { Feather } from '@expo/vector-icons'
import { useFocusEffect, useNavigation } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '../theme'

export function GuestBar({ back, children }: { back?: () => boolean; children?: ReactNode }) {
  const navigation = useNavigation()
  const { t } = useTranslation('common')
  const { colors } = useTheme()
  useFocusEffect(useCallback(() => {
    if (!back) return
    const sub = BackHandler.addEventListener('hardwareBackPress', back)
    return () => sub.remove()
  }, [back]))
  return (
    <View style={focus.bar}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('onboarding.back')} testID="guest-back"
        style={focus.iconButton} onPress={() => { if (!back?.()) navigation.goBack() }}>
        <Feather name="arrow-left" size={24} color={colors.textSecondary} />
      </Pressable>
      {children}
    </View>
  )
}

export function GuestArt({ letter }: { letter?: string }) {
  return (
    <View style={focus.art} aria-hidden>
      <View style={focus.dot} />
      <Feather name="star" color="#fbbf24" size={26} style={focus.star} />
      <View style={[focus.sheet, focus.behind]} />
      <View style={[focus.sheet, focus.front]}>
        {letter ? <Text style={focus.letter} allowFontScaling={false}>{letter}</Text>
          : <Image source={require('../../assets/logo-icon.png')} style={{ width: 64, height: 64 }} resizeMode="contain" />}
        <View style={focus.line} />
      </View>
      {!letter && <View style={focus.puzzle}>{[0, 1, 2, 3].map(i => <View key={i} style={[focus.square, i === 3 && focus.gold]} />)}</View>}
    </View>
  )
}

export function GuestOption({ title, note, icon, onPress, current, testID }: {
  title: string; note?: string; icon?: ReactNode; onPress: () => void; current?: boolean; testID: string
}) {
  const { colors } = useTheme()
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ selected: current }} onPress={onPress}
      style={({ pressed }) => [focus.option, { backgroundColor: pressed ? colors.primaryLight : colors.surfaceElevated,
        borderColor: current ? colors.primary : colors.border }]}>
      {icon}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ fontSize: note ? 18 : 16, color: current ? colors.primary : colors.text, fontWeight: '700' }}>{title}</Text>
        {!!note && <Text style={{ color: colors.textSecondary }}>{note}</Text>}
      </View>
      <Feather name={current ? 'check' : 'chevron-right'} color={current ? colors.primary : colors.textSecondary} size={20} />
    </Pressable>
  )
}

export const focus = StyleSheet.create({
  page: { maxWidth: 520, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingBottom: 16 },
  bar: { minHeight: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  iconButton: { marginLeft: -10, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 24 },
  title: { fontSize: 29, fontWeight: '800', letterSpacing: -0.7, textAlign: 'center' },
  note: { marginTop: 14, fontSize: 16, textAlign: 'center' },
  choices: { width: '100%', marginTop: 30, gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 14, paddingHorizontal: 16, minHeight: 60, borderWidth: 1, borderRadius: 18 },
  button: { minHeight: 58, borderRadius: 18 },
  buttonLabel: { fontWeight: '700', fontSize: 17, flexShrink: 1, textAlign: 'center' },
  art: { width: 180, height: 152, marginBottom: 32 },
  dot: { position: 'absolute', top: 44, left: -8, width: 10, height: 10, borderRadius: 5, backgroundColor: '#7dd3fc' },
  star: { position: 'absolute', right: 0, top: 0 },
  sheet: { position: 'absolute', top: 8, left: 40, width: 104, height: 128, borderRadius: 20, borderWidth: 2, borderColor: '#ffffffba', boxShadow: '0 14px 28px -8px #1444b946' },
  behind: { left: 20, top: 13, transform: [{ rotate: '-16deg' }], backgroundColor: '#79bfff' },
  front: { left: 51, transform: [{ rotate: '9deg' }], backgroundColor: '#eff5ff', alignItems: 'center', justifyContent: 'center' },
  line: { position: 'absolute', bottom: 14, width: 42, height: 4, borderRadius: 2, backgroundColor: '#a4bfff' },
  letter: { fontSize: 40, fontWeight: '900', color: '#2452d9' },
  puzzle: { position: 'absolute', bottom: 5, right: -5, width: 56, height: 56, flexDirection: 'row', flexWrap: 'wrap', padding: 12,
    gap: 4, transform: [{ rotate: '-9deg' }], backgroundColor: '#8760ee', borderRadius: 16, boxShadow: '0 8px 16px #4d2fb82e' },
  square: { width: 14, height: 14, backgroundColor: 'white', borderRadius: 4 },
  gold: { backgroundColor: '#ffdd76', borderRadius: 7 },
})
