// The looks a bot took over its conversation and notes, by day, each with what came of it; then
// the last weekly review, and what it did to how often the bot looks. Opened from Recent looks,
// under a bot's Proactive updates.
import { useEffect, useState } from 'react'
import { Alert, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import type { ProactiveLook } from '@openkumi/shared'
import { useBotId } from '@openkumi/client/bots'
import { useStore } from '@openkumi/client/store'
import { ABOUT_AUTOMATIC, LOOKS, dayAgo, lookWords, looksByDay, olderLooks, reviewHeading, reviewed, useProactive, verdictWords } from '@openkumi/client/proactive'
import { clockOf } from '@openkumi/client/workspace'
import { t, tx } from '@openkumi/client/i18n'
import { Note, Row, Section, SettingsPage } from '../../../src/SettingsUi'
import { useTheme } from '../../../src/theme'

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export default function Looks() {
  const theme = useTheme()
  const params = useLocalSearchParams<{ botId: string }>()
  const botId = useBotId(params.botId)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  const { data, error } = useProactive(botId)
  // Looks from further back, fetched a page at a time, and whether there are more still.
  const [older, setOlder] = useState<{ looks: ProactiveLook[]; more: boolean } | null>(null)
  const [fetching, setFetching] = useState(false)
  useEffect(() => setOlder(null), [botId, data?.looks[0]?.id])
  if (!bot) return null
  const looks = [...(data?.looks ?? []), ...(older?.looks ?? [])]
  const more = older ? older.more : !!data?.more
  const showMore = () => {
    setFetching(true)
    olderLooks(bot.id, looks.at(-1)!.id)
      .then((next) => setOlder({ looks: [...(older?.looks ?? []), ...next.looks], more: next.more }), (e) => Alert.alert(t('Not fetched'), (e as Error).message))
      .finally(() => setFetching(false))
  }
  const days = looksByDay(looks)
  const heading = data && reviewHeading(data)
  const line = (text: string, color: string) => <Text style={{ fontSize: 13.5, lineHeight: 18, color }}>{text}</Text>
  return (
    <SettingsPage title={LOOKS} subtitle={bot.name}>
      {!!error && <Note tone="error">{error}</Note>}
      {days.map(({ day, looks: those }, i) => (
        <Section key={day} title={day} footer={i === days.length - 1 ? t('Most looks end with nothing to say.') : undefined}>
          {those.map((one) => {
            const words = lookWords(one)
            return (
              <Row
                key={one.id}
                leading={<Text style={[styles.when, { color: theme.faint }]}>{clockOf(one.at)}</Text>}
                label={words.line}
                detail={words.sub || undefined}
                tone={words.quiet ? 'quiet' : 'normal'}
              />
            )
          })}
          {i === days.length - 1 && more && <Row label={fetching ? t('Fetching…') : t('Show more')} tone="action" disabled={fetching} onPress={showMore} />}
        </Section>
      ))}
      {!days.length && (
        <Section>
          <Row label={data ? tx('no looks', 'None yet') : t('Loading…')} detail={data ? t('{name} has not looked yet.', { name: bot.name }) : undefined} />
        </Section>
      )}
      {data && (
        <Section title={t('Last weekly review')} footer={ABOUT_AUTOMATIC(bot.name)}>
          {heading ? (
            <>
              <Row label={heading.title} detail={heading.sub} />
              {data.review!.updates.map((update) => (
                <Row
                  key={update.itemId}
                  label={`“${update.text}”`}
                  detail={
                    <View style={styles.verdict}>
                      {line(verdictWords(update.verdict), update.verdict === 'taken_up' ? theme.okText : update.verdict === 'pushed_back' ? theme.err : theme.faint)}
                      {line(` · ${upper(dayAgo(update.at))}`, theme.faint)}
                    </View>
                  }
                />
              ))}
            </>
          ) : (
            <Row label={tx('no review', 'None yet')} detail={reviewed(data) || undefined} />
          )}
        </Section>
      )}
    </SettingsPage>
  )
}

const styles = StyleSheet.create({
  when: { width: 46, fontSize: 14, lineHeight: 21, fontVariant: ['tabular-nums'], alignSelf: 'flex-start' },
  verdict: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
})
