// Something a bot keeps an eye on, in full: when it is due, when the bot looks again, where it was
// noted, what the bot knows of it, the message it comes from, and Stop following. Opened from its
// row under Keeping an eye on.
import { useEffect } from 'react'
import { StyleSheet, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useBotId } from '@openkumi/client/bots'
import { mainThread, useStore } from '@openkumi/client/store'
import { THINGS, thingFacts, useProactive } from '@openkumi/client/proactive'
import { t } from '@openkumi/client/i18n'
import { Note, Row, Section, SettingsPage } from '../../../../src/SettingsUi'
import { useTheme } from '../../../../src/theme'
import { askToStop } from '../../../../src/things'

export default function Thing() {
  const theme = useTheme()
  const router = useRouter()
  const params = useLocalSearchParams<{ botId: string; id: string }>()
  const botId = useBotId(params.botId)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const threads = useStore((s) => s.threads)
  const { data, error } = useProactive(botId)
  const thing = data?.things.find((t) => t.id === params.id)
  // Stopped, here or elsewhere: there is nothing left to show.
  const gone = !!data && !thing
  useEffect(() => {
    if (gone && router.canGoBack()) router.back()
  }, [gone])
  if (!bot) return null
  // Fetched as the page opens, or could not be.
  if (!thing) {
    return (
      <SettingsPage title={THINGS} subtitle={bot.name}>
        {error ? <Note tone="error">{error}</Note> : <Section><Row label={t('Loading…')} /></Section>}
      </SettingsPage>
    )
  }
  const facts = thingFacts(thing)
  const [itemId] = thing.because
  // The message it comes from, shown in the conversation it is in: the bot's own is opened as that (a server before 0.0.18 does not say which).
  const go = thing.threadId && itemId
    ? () => router.push({ pathname: '/chat/[id]', params: { id: mainThread(threads, bot.id)?.id === thing.threadId ? `bot:${bot.id}` : thing.threadId!, item: String(itemId) } })
    : undefined
  return (
    <SettingsPage title={thing.title} subtitle={THINGS}>
      <Section>
        {!!facts.due && <Row label={t('Due')} trailing={<Text style={[styles.value, { color: facts.soon ? theme.runText : theme.faint }]} numberOfLines={1}>{facts.due}</Text>} />}
        {!!facts.again && <Row label={t('Looks again')} value={facts.again} />}
        <Row label={t('Noted')} value={facts.noted} />
      </Section>
      {(!!thing.note || go) && (
        <Section title={t('What {name} knows', { name: bot.name })}>
          {!!thing.note && <Text style={[styles.note, { color: theme.text }]}>{thing.note}</Text>}
          {go && <Row label={t('Go to the message')} tone="action" opens onPress={go} />}
        </Section>
      )}
      <Section footer={t('{name} will not raise it again.', { name: bot.name })}>
        <Row label={t('Stop following')} tone="destructive" onPress={() => askToStop(bot, thing)} />
      </Section>
    </SettingsPage>
  )
}

const styles = StyleSheet.create({
  value: { flexShrink: 1, maxWidth: '60%', fontSize: 16, textAlign: 'right' },
  note: { paddingHorizontal: 16, paddingVertical: 13, fontSize: 16, lineHeight: 22 },
})
