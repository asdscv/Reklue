import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { SUPPORTED_LANGS, type LangCode } from '@reklue/shared/lib/deck-audience'
import { starterLanguageLabel, starterPackTitle, STARTER_ROUND_SIZE, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { useStarterPacks } from '@reklue/shared/stores/use-starter-packs'
import { useTheme } from '../theme'

export function StarterPackPicker({ userId, busyId, onPick }: {
  userId: string | null
  busyId: string | null
  onPick: (pack: StarterPack) => void
}) {
  const theme = useTheme()
  const { t, i18n } = useTranslation('common')
  const locale = i18n.resolvedLanguage || i18n.language
  const picker = useStarterPacks(locale, userId)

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
      <Text style={[styles.label, { color: theme.colors.text }]}>{t('starterPacks.explanation')}</Text>
      <View style={styles.choices}>
        {SUPPORTED_LANGS.map((language) => choice(language, picker.explanation === language,
          () => picker.setExplanation(language), 'starter-explanation-' + language))}
      </View>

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

      {picker.selected && (
        <>
          <Text style={[styles.label, { color: theme.colors.text }]}>{t('starterPacks.learning')}</Text>
          <View style={styles.choices}>
            {picker.groups.map(({ language }) => choice(language, picker.selected?.language === language,
              () => picker.setLearning(language), 'starter-learning-' + language))}
          </View>
          {picker.selected.packs.map((pack) => (
            <TouchableOpacity key={pack.id} accessibilityRole="button" disabled={!!busyId} onPress={() => onPick(pack)}
              testID={'onboarding-starter-' + pack.id}
              style={[styles.pack, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}>
              <View style={styles.packText}>
                <Text style={[styles.label, { color: theme.colors.text }]}>
                  {starterPackTitle(pack, picker.explanation)}
                </Text>
                <Text style={{ color: theme.colors.textSecondary }}>
                  {t('starterPacks.tryCount', { count: Math.min(pack.card_count, STARTER_ROUND_SIZE) })}
                </Text>
              </View>
              {busyId === pack.id && <ActivityIndicator color={theme.colors.primary} />}
            </TouchableOpacity>
          ))}
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  picker: { width: '100%', marginTop: 16, gap: 10 },
  label: { fontSize: 15, fontWeight: '600' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: { borderWidth: 1, borderRadius: 16, minHeight: 40, justifyContent: 'center', paddingHorizontal: 10 },
  pack: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 12, padding: 12 },
  packText: { flex: 1, gap: 3 },
})
