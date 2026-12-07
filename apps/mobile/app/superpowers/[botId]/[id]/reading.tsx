// The questions a service (Google) has for the owner before a bot may read what other people sent or
// made, put to them one at a time, each with the service's own words and choices: a sheet over the
// superpower's page. Answering "Always allow this tool" stops the service asking for 90 days.
import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { type ReadingQuestion, aboutReading } from '@openkumi/client/approvals'
import { useBotId } from '@openkumi/client/bots'
import { useStore, useSuperpowers } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { Glyph } from '../../../../src/icons'
import { Markdown } from '../../../../src/Markdown'
import { plainly } from '../../../../src/superpowers'
import { useTheme } from '../../../../src/theme'

/** The choice put forward, when the service offers it: the owner is not asked again for a while. */
const PREFER = 'ALLOW_TOOL_ALWAYS'

export default function Reading() {
  const theme = useTheme()
  const router = useRouter()
  const { botId: given, id } = useLocalSearchParams<{ botId: string; id: string }>()
  // Its id may change while this is open: the screen goes on with the bot.
  const botId = useBotId(given)
  const bot = useStore((s) => s.bots.find((b) => b.id === botId))
  // Fetched if it is not held yet (this screen can be the first shown, from a link).
  useSuperpowers()
  const power = useStore((s) => s.superpowers.find((p) => p.id === id))
  const [now, setNow] = useState<ReadingQuestion | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    aboutReading(botId, id).then(
      (next) => current && setNow(next),
      (e) => current && setError(plainly(e)),
    )
    return () => {
      current = false
    }
  }, [botId, id])
  if (!bot || !power) return null
  const by = power.signInWith?.name ?? power.name
  const question = now && !now.done ? now.question : undefined
  const settled = !!error || (!!now && !question)
  const answer = (option: string) => {
    if (!now?.token || busy) return
    setBusy(true)
    setError('')
    aboutReading(bot.id, power.id, { token: now.token, option })
      .then(setNow, (e) => setError(plainly(e)))
      .finally(() => setBusy(false))
  }
  // Its refusal last and plainest; the choice put forward first.
  const yes = question?.options.filter((o) => !o.no) ?? []
  const main = yes.find((o) => o.id === PREFER) ?? yes[0]
  const choices = question ? [main, ...yes.filter((o) => o !== main), ...question.options.filter((o) => o.no)].filter((o) => !!o) : []

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.sheet}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{t('{by}’s questions about reading', { by })}</Text>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={() => router.back()}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>{settled ? t('Done') : t('Not now')}</Text>
        </Pressable>
      </View>
      <Text style={[styles.note, { color: theme.muted }]}>
        {t('Pick “Always allow this tool” and {by} stops asking for 90 days, which {by} has no way to take back sooner. These are {by}’s words and {by}’s choices.', { by })}
      </Text>
      {error ? (
        <Text accessibilityRole="alert" style={[styles.note, { color: theme.err }]}>{error}</Text>
      ) : !now ? (
        <View style={styles.line}>
          <ActivityIndicator size="small" color={theme.muted} />
          <Text style={[styles.note, { color: theme.muted }]}>{t('Asking {by}…', { by })}</Text>
        </View>
      ) : !question ? (
        <View style={styles.line}>
          <Glyph name="check" size={17} color={theme.ok} weight={2.4} />
          <Text style={[styles.note, { flex: 1, color: theme.text }]}>{t('{by} has nothing more to ask about reading.', { by })}</Text>
        </View>
      ) : (
        <View accessibilityLabel={t('{by} asks: {question}', { by, question: question.title })} style={[styles.card, { backgroundColor: theme.runTint, borderColor: theme.border }]}>
          <Text style={[styles.eyebrow, { color: theme.runText }]} numberOfLines={1}>{t('{by} asks · {power}', { by, power: power.name })}</Text>
          <Text style={{ color: theme.text, fontSize: 16, lineHeight: 22, fontWeight: '600' }}>{question.title}</Text>
          {!!question.message && (
            <View style={[styles.says, { backgroundColor: theme.raised, borderColor: theme.border }]}>
              <Markdown text={question.message} />
            </View>
          )}
          <View style={{ gap: 8 }}>
            {choices.map((o) => {
              const first = o === main
              return (
                <Pressable
                  key={o.id}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy, busy: busy && first }}
                  disabled={busy}
                  style={({ pressed }) => [
                    styles.button,
                    first ? { backgroundColor: theme.primary } : o.no ? null : { borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth },
                    { opacity: busy ? 0.4 : pressed ? 0.7 : 1 },
                  ]}
                  onPress={() => answer(o.id)}
                >
                  <Text style={{ color: first ? theme.onPrimary : o.no ? theme.muted : theme.text, fontSize: 15.5, fontWeight: first ? '600' : '500' }}>{o.name}</Text>
                </Pressable>
              )
            })}
          </View>
        </View>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  sheet: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 34, gap: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  note: { fontSize: 14, lineHeight: 20 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  card: { gap: 10, padding: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 20 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase' },
  says: { paddingHorizontal: 12, paddingVertical: 4, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  button: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
