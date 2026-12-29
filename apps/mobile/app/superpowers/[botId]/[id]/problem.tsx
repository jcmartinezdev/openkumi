// Why a superpower's app could not be reached, in full: the error as the computer sent it, to read
// or copy, as a sheet over the superpower's page, which says it in a sentence.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { useBotId } from '@openkumi/client/bots'
import { useStore, useSuperpowers } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { useTheme } from '../../../../src/theme'
import { MONO } from '../../../../src/platform'

export default function Problem() {
  const theme = useTheme()
  const router = useRouter()
  const { botId: given, id } = useLocalSearchParams<{ botId: string; id: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  // Fetched if it is not held yet (this screen can be the first shown, from a link).
  useSuperpowers()
  const power = useStore((s) => s.superpowers.find((p) => p.id === id))
  const status = useStore((s) => s.superpowerStatus[botId]?.[id])
  if (!bot || !power) return null
  const text = status?.error ?? (status?.state === 'error' ? t('The computer did not say why.') : t('{name} works again.', { name: power.name }))
  const copy = () => void Clipboard.setStringAsync(text).then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.sheet}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{t('Couldn’t connect to {name}', { name: power.name })}</Text>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={copy}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>{t('Copy')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={() => router.back()}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>{t('Done')}</Text>
        </Pressable>
      </View>
      <Text selectable style={[styles.error, { color: theme.text }]}>{text}</Text>
      <Text style={[styles.note, { color: theme.muted }]}>{t('Try again on the page also retries {name}’s other connections that are down.', { name: bot.name })}</Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 34, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  error: { fontFamily: MONO, fontSize: 13.5, lineHeight: 20 },
  note: { fontSize: 13.5, lineHeight: 18 },
})
