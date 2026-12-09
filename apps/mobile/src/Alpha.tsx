// OpenKumi is an alpha, and the app says so beside its name: on the list of bots and on the welcome.
// Settings › About says what that means (ALPHA_NOTE); the computer's app does the same.
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from './theme'
import { t } from '@openkumi/client/i18n'

/** The word Alpha in a small capsule, in the colour of something to keep in mind. */
export function AlphaBadge() {
  const theme = useTheme()
  return (
    <View style={[styles.badge, { backgroundColor: `${theme.run}24` }]} accessible accessibilityLabel={t('Alpha')}>
      {/* The capsule is one height: the word grows with the phone's text size only as far as it fits. */}
      <Text maxFontSizeMultiplier={1.25} style={[styles.word, { color: theme.runText }]}>{t('ALPHA')}</Text>
    </View>
  )
}

/** The name at the top of the list of bots, with the badge beside it. */
export function AppTitle() {
  const theme = useTheme()
  return (
    <View style={styles.title} accessible accessibilityRole="header" accessibilityLabel={t('OpenKumi, alpha')}>
      <Text style={[styles.name, { color: theme.text }]}>OpenKumi</Text>
      <AlphaBadge />
    </View>
  )
}

const styles = StyleSheet.create({
  badge: { height: 18, paddingHorizontal: 7, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  word: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.5 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { fontSize: 17, fontWeight: '600' },
})
