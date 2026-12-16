import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { SUPPORTED_LANGS, type LangCode } from '@reklue/shared/lib/deck-audience'
import { starterLanguageLabel, starterPackTitle, STARTER_ROUND_SIZE, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { useStarterPacks } from '@reklue/shared/stores/use-starter-packs'
import { useTheme } from '../theme'

export function StarterPackPicker({ userId, busyId, onPick, limit = STARTER_ROUND_SIZE }: {
  limit?: number
  userId: string | null
  busyId: string | null
  onPick: (pack: StarterPack) => void
}) {
  const theme = useTheme()
  const { t, i18n } = useTranslation('common')
  const locale = i18n.resolvedLanguage || i18n.language
  const picker = useStarterPacks(locale, userId)

  const { recommended, selected, expanded } = picker
  const showOptions = expanded || (!recommended && !picker.loading)

  function choice(language: LangCode, selected: boolean, onPress: () => void, testID: string) {
    return (
      <TouchableOpacity key={language} accessibilityRole="button" accessibilityState={{ selected }}
        disabled={!!busyId} onPress={onPress} testID={testID}
        style={[styles.choice, { borderColor: selected ? theme.colors.primary : theme.colors.border }]}>
        <Text style={{ color: selected ? theme.colors.primary : theme.colors.text }}>
          {starterLanguageLabel(language, locale)}
        </Text>
      </TouchableOpacity>
    )
  }

  return (
    <View style={styles.picker} testID="onboarding-starters">
      {picker.loading && <ActivityIndicator color={theme.colors.primary}
        accessibilityLabel={t('starterPacks.loading')} />}
      {picker.failed && (
        <TouchableOpacity accessibilityRole="button" onPress={picker.retry} style={styles.pack}>
          <Text style={{ color: theme.colors.error }}>{t('starterPacks.loadFailed')}</Text>
          <Text style={{ color: theme.colors.primary }}>{t('starterPacks.retry')}</Text>
        </TouchableOpacity>
      )}
      {!picker.loading && !picker.failed && !picker.selected && (
        <Text style={{ color: theme.colors.textSecondary }}>{t('starterPacks.empty')}</Text>
      )}

      {recommended && selected && !expanded && (
        <View style={[styles.recommendation, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
          <Text style={{ color: theme.colors.textSecondary }}>
            {t('starterPacks.pair', {
              learning: starterLanguageLabel(selected.language, locale),
              explanation: starterLanguageLabel(picker.explanation, locale),
            })}
          </Text>
          <Text style={[styles.title, { color: theme.colors.text }]}>{starterPackTitle(recommended, picker.explanation)}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !!busyId, busy: busyId === recommended.id }}
            disabled={!!busyId} onPress={() => onPick(recommended)} testID={'onboarding-starter-' + recommended.id}
            style={[styles.start, { backgroundColor: theme.colors.buttonPrimary }]}>
            {busyId === recommended.id && <ActivityIndicator color={theme.colors.primaryText} />}
            <Text style={[styles.startLabel, { color: theme.colors.primaryText }]}>
              {t('starterPacks.tryCount', { count: Math.min(recommended.card_count, limit) })}
            </Text>
          </TouchableOpacity>
        </View>
      )}
      {(recommended || expanded) && (
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: showOptions }}
          disabled={!!busyId} onPress={picker.toggleOptions} style={styles.options}>
          <Text style={[styles.label, { color: theme.colors.primary }]}>{t('starterPacks.change')} {showOptions ? '−' : '+'}</Text>
        </TouchableOpacity>
      )}
      {showOptions && <>
        <Text style={[styles.label, { color: theme.colors.text }]}>{t('starterPacks.explanation')}</Text>
        <View style={styles.choices}>
          {SUPPORTED_LANGS.map((language) => choice(language, picker.explanation === language,
            () => picker.setExplanation(language), 'starter-explanation-' + language))}
        </View>

        {selected && <>
          <Text style={[styles.label, { color: theme.colors.text }]}>{t('starterPacks.learning')}</Text>
          <View style={styles.choices}>
            {picker.groups.map(({ language }) => choice(language, selected.language === language,
              () => picker.setLearning(language), 'starter-learning-' + language))}
          </View>
          {selected.packs.map((pack) => (
            <TouchableOpacity key={pack.id} accessibilityRole="button" disabled={!!busyId} onPress={() => onPick(pack)}
              testID={'onboarding-starter-' + pack.id}
              style={[styles.pack, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
              <View style={styles.packText}>
                <Text style={[styles.label, { color: theme.colors.text }]}>
                  {starterPackTitle(pack, picker.explanation)}
                </Text>
                <Text style={{ color: theme.colors.textSecondary }}>
                  {t('starterPacks.tryCount', { count: Math.min(pack.card_count, limit) })}
                </Text>
              </View>
              {busyId === pack.id && <ActivityIndicator color={theme.colors.primary} />}
            </TouchableOpacity>
          ))}
        </>}
      </>}
    </View>
  )
}

const styles = StyleSheet.create({
  picker: { width: '100%', marginTop: 16, gap: 10 },
  recommendation: { gap: 12, padding: 16, borderRadius: 16, borderWidth: 1 },
  title: { fontSize: 19, fontWeight: '700' },
  start: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: 12, flexDirection: 'row', gap: 8 },
  startLabel: { fontSize: 16, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  options: { minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  label: { fontSize: 15, fontWeight: '600' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { borderWidth: 1, borderRadius: 16, minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  pack: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 12, padding: 12 },
  packText: { flex: 1, gap: 3 },
})
