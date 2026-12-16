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
      style={{ padding: 14, alignItems: 'center' }}>
      <Text style={{ color: dark ? '#FFFFFF' : colors.primary, fontWeight: '600', textDecorationLine: 'underline' }}>{t('starterPacks.guest.login')}</Text>
    </Pressable>
  )
}
