import type { ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated'
import { Feather } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { trialSwipeDistance, trialSwipeRating } from '@reklue/shared/lib/trial-swipe'
import type { TrialCopy } from '@reklue/shared/lib/trial-study'
import { useTheme } from '../theme'
import { haptics } from '../utils/haptics'

export function TrialSwipe({ children, copy, onAnswer }: {
  children: ReactNode; copy: TrialCopy; onAnswer: (known: boolean) => void
}) {
  const { colors } = useTheme()
  const { t } = useTranslation('common')
  const reduced = useReducedMotion()
  const width = useSharedValue(340)
  const progress = useSharedValue(0)
  const crossed = useSharedValue(false)
  const leaving = useSharedValue(false)
  const swipe = Gesture.Pan()
    .maxPointers(1)
    .activeOffsetX([-10, 10])
    .failOffsetY([-14, 14])
    .onUpdate(e => {
      if (leaving.value) return
      const dx = e.translationX
      const dy = e.translationY
      const rating = trialSwipeRating(dx, dy, width.value)
      const value = Math.abs(dx) < Math.abs(dy) * 1.4 ? 0 : dx / trialSwipeDistance(width.value)
      progress.value = Math.max(-1.4, Math.min(1.4, value))
      if (rating !== null && !crossed.value) runOnJS(haptics.selection)()
      crossed.value = rating !== null
    })
    .onFinalize((e, success) => {
      if (leaving.value) return
      crossed.value = false
      const rating = success ? trialSwipeRating(e.translationX, e.translationY, width.value) : null
      if (rating === null) {
        progress.value = withSpring(0, { damping: 20, stiffness: 270, overshootClamping: true })
        return
      }
      leaving.value = true
      progress.value = withTiming(rating ? 5 : -5, { duration: 155 }, finished => {
        if (finished) runOnJS(onAnswer)(rating)
      })
    })

  const motion = useAnimatedStyle(() => ({
    opacity: reduced ? 1 : Math.max(0, Math.min(1, (5 - Math.abs(progress.value)) / 3.6)),
    transform: [
      { translateX: reduced ? 0 : progress.value * 56 },
      { rotate: (reduced ? 0 : progress.value * 3) + 'deg' },
    ],
  }))
  const thumb = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.max(-1, Math.min(1, progress.value)) * 70 }],
    backgroundColor: progress.value >= 1 ? '#047857' : progress.value <= -1 ? '#b45309' : colors.surfaceElevated,
  }))
  const idle = useAnimatedStyle(() => ({ opacity: Math.abs(progress.value) <= 0.14 ? 1 : 0 }))
  const left = useAnimatedStyle(() => ({ opacity: progress.value < -0.14 ? 1 : 0 }))
  const right = useAnimatedStyle(() => ({ opacity: progress.value > 0.14 ? 1 : 0 }))
  const neutral = useAnimatedStyle(() => ({ opacity: Math.abs(progress.value) < 1 ? 1 : 0 }))
  const retryIcon = useAnimatedStyle(() => ({ opacity: progress.value <= -1 ? 1 : 0 }))
  const knownIcon = useAnimatedStyle(() => ({ opacity: progress.value >= 1 ? 1 : 0 }))
  const hint = t('cardGuide.swipe')
  return (
    <GestureDetector gesture={swipe}>
      <View style={styles.surface} testID="guest-swipe" onLayout={e => { width.value = e.nativeEvent.layout.width }}
        accessible accessibilityRole="adjustable" accessibilityHint={hint}
        accessibilityActions={[{ name: 'decrement', label: copy.unknown }, { name: 'increment', label: copy.known }]}
        onAccessibilityAction={e => {
          const action = e.nativeEvent.actionName
          if (action === 'increment' || action === 'decrement') onAnswer(action === 'increment')
        }}>
        <Animated.View testID="guest-card" style={[styles.face, motion]}>{children}</Animated.View>
        <View style={styles.hint} aria-hidden>
          <Animated.Text style={[styles.text, { color: colors.textSecondary }, idle]}>{hint}</Animated.Text>
          <Animated.Text style={[styles.label, { color: colors.text }, left]}>{copy.unknown}</Animated.Text>
          <Animated.Text style={[styles.label, { color: colors.text }, right]}>{copy.known}</Animated.Text>
        </View>
        <View style={styles.track} aria-hidden>
          <Feather name="chevron-left" color={colors.textSecondary} size={20} />
          <View style={{ height: 3, flex: 1, backgroundColor: colors.border }} />
          <Feather name="chevron-right" color={colors.textSecondary} size={20} />
          <Animated.View style={[styles.thumb, { borderColor: colors.border }, thumb]}>
            <Animated.View style={[styles.arrows, neutral]}>
              <Feather name="arrow-left" size={16} color={colors.primary} />
              <Feather name="arrow-right" size={16} color={colors.primary} />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, styles.center, retryIcon]}>
              <Feather name="rotate-ccw" size={21} color="white" />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, styles.center, knownIcon]}>
              <Feather name="check" size={21} color="white" />
            </Animated.View>
          </Animated.View>
        </View>
      </View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  surface: { flexGrow: 1, overflow: 'hidden' },
  face: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24 },
  arrows: { flexDirection: 'row' },
  center: { justifyContent: 'center', alignItems: 'center' },
  hint: { justifyContent: 'center', alignItems: 'center', marginTop: 12, marginBottom: 12 },
  text: { textAlign: 'center', fontSize: 14, lineHeight: 21 },
  label: { position: 'absolute', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  // Leave room for Android's bottom-edge app switching gesture even on scaled displays.
  track: { width: '100%', maxWidth: 224, height: 52, marginBottom: Platform.OS === 'android' ? 48 : 6,
    flexDirection: 'row', alignSelf: 'center', alignItems: 'center' },
  thumb: { position: 'absolute', left: '50%', marginLeft: -24, borderWidth: 1, borderRadius: 24,
    width: 48, height: 48, alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 13px #12358a19' },
})
