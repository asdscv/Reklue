import { Pressable, Text } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '../theme'

export function GuestGameLink({ dark = false }: { dark?: boolean }) {
  const navigation = useNavigation()
  const { t } = useTranslation('common')
  const { colors } = useTheme()
  return (
    <Pressable onPress={() => navigation.navigate('Auth')} accessibilityRole="button" testID="guest-game-login"
      style={{ padding: 16, gap: 6, borderRadius: 16, backgroundColor: dark ? '#FFFFFF1A' : colors.surface }}>
      <Text style={{ color: dark ? '#FFFFFFCC' : colors.textSecondary }}>{t('starterPacks.guest.records')}</Text>
      <Text style={{ color: dark ? '#FFFFFF' : colors.primary, fontWeight: '700' }}>{t('starterPacks.guest.login')}</Text>
    </Pressable>
  )
}
