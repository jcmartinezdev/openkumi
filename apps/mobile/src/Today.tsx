// The top of the first screen (app/index.tsx): the day and a greeting where the title goes, the
// bots that wait for their owner, and the automations coming up. What the words are is worked out
// in @openkumi/client/today; here is how they are drawn.
// One or two bots that wait get a card each, and what a bot waits for a yes to is answered right
// on its card. More than that fold into one card, a line each, so the list of bots stays in reach.
import { useState } from 'react'
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Stack } from 'expo-router'
import type { Bot } from '@openkumi/shared'
import { yesLabel } from '@openkumi/client/actionCards'
import { answerApproval } from '@openkumi/client/approvals'
import { type AttentionMark, MARK_WORDS } from '@openkumi/client/attention'
import { type Coming, WHOLE_CARDS, type Waiting } from '@openkumi/client/today'
import { t } from '@openkumi/client/i18n'
import { AlphaBadge } from './Alpha'
import { Glyph } from './icons'
import { BotHead } from './Mascot'
import { type Theme, useTheme } from './theme'

/** The two marks said in words, in their colours: amber needs the owner, blue is to be read. */
export function MarkPill({ mark, theme, small = false }: { mark: 'needs' | 'read'; theme: Theme; small?: boolean }) {
  const needs = mark === 'needs'
  return (
    <View style={[styles.pill, small && styles.smallPill, { backgroundColor: needs ? theme.runTint : theme.freshTint }]}>
      <Text style={[styles.pillText, small && { fontSize: 11.5 }, { color: needs ? theme.runText : theme.freshText }]}>{MARK_WORDS[mark]}</Text>
    </View>
  )
}

/**
 * The day and the greeting, where the screen's title goes: on the left of the bar, beside its
 * buttons. That OpenKumi is an alpha is said beside the day. `buttons` is how many the bar has.
 */
export function TodayTitle({ day, greeting, buttons }: { day: string; greeting: string; buttons: number }) {
  const theme = useTheme()
  const { width } = useWindowDimensions()
  return (
    <>
      {/* Nothing is drawn where a title goes; the menu of the back button still names the screen (headerBackTitle, in app/_layout.tsx). */}
      <Stack.Screen options={{ title: '', headerTitle: () => null }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View hidesSharedBackground>
          <View accessible accessibilityRole="header" accessibilityLabel={`${greeting}. ${day}. ${t('OpenKumi, alpha')}`} style={[styles.title, { maxWidth: width - 48 - 44 * buttons }]}>
            <View style={styles.dayLine}>
              <Text style={[styles.day, { color: theme.faint }]} numberOfLines={1}>{day}</Text>
              <AlphaBadge />
            </View>
            <Text style={[styles.greeting, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{greeting}</Text>
          </View>
        </Stack.Toolbar.View>
      </Stack.Toolbar>
    </>
  )
}

/** A tint of one of the app's colours, which are written "#rrggbb": the wash of a card. */
const wash = (color: string, light: string) => (/^#[0-9a-f]{6}$/i.test(color) ? `${color}${light}` : 'transparent')

/** A bot that waits, as a card of its own: who, the mark, what it is about, and the answer when it is one yes away. */
function WaitingCard({ waiting, label, connected, open }: { waiting: Waiting; label: string; connected: boolean; open: () => void }) {
  const theme = useTheme()
  const [busy, setBusy] = useState(false)
  const { bot, attention, thread, approval } = waiting
  const mark = attention.mark as 'needs' | 'read'
  const ready = connected && !busy
  const yes = () => {
    if (!approval || !ready) return
    setBusy(true)
    // Once it is answered the card goes by itself: the bot waits for nothing any more. A yes that
    // could not be carried out is answered too, so it is said here; the conversation has it as well.
    answerApproval(thread, approval, 'allow')
      .then(({ answer, outcome }) => answer === 'failed' && Alert.alert(t('That did not work'), outcome))
      .catch((e) => Alert.alert(t('That did not work'), (e as Error).message))
      .finally(() => setBusy(false))
  }
  return (
    <View style={[styles.card, { backgroundColor: mark === 'needs' ? wash(theme.run, '14') : wash(theme.fresh, '12') }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={open} style={({ pressed }) => pressed && { opacity: 0.6 }}>
        <View style={styles.cardTop}>
          <BotHead bot={bot} size={32} />
          <Text style={[styles.cardName, { color: theme.text }]} numberOfLines={1}>{bot.name}</Text>
          <MarkPill mark={mark} theme={theme} />
        </View>
        {!!attention.reason && <Text style={[styles.cardWhy, { color: theme.text }]} numberOfLines={3}>{attention.reason}</Text>}
      </Pressable>
      {approval && (
        <View style={styles.buttons}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready, busy }} disabled={!ready} onPress={yes} style={({ pressed }) => [styles.button, { backgroundColor: theme.primary, opacity: !ready ? 0.4 : pressed ? 0.75 : 1 }]}>
            {busy ? <ActivityIndicator size="small" color={theme.onPrimary} /> : <Text style={[styles.buttonText, { color: theme.onPrimary }]} numberOfLines={1}>{yesLabel(approval.card)}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityHint={t('Opens the conversation, where it is shown whole')} onPress={open} style={({ pressed }) => [styles.button, { backgroundColor: theme.card, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, opacity: pressed ? 0.6 : 1 }]}>
            <Text style={[styles.buttonText, { color: theme.text }]} numberOfLines={1}>{t('Look first')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

/**
 * The bots that wait for their owner, over the list of bots. `label` is what a bot's row would be
 * read out as, and `open` opens its conversation.
 */
export function WaitingBots({ waiting, connected, label, open }: { waiting: Waiting[]; connected: boolean; label: (waiting: Waiting) => string; open: (bot: Bot) => void }) {
  const theme = useTheme()
  if (!waiting.length) {
    return (
      <View style={styles.quiet} accessible accessibilityRole="text">
        <Glyph name="check" size={16} color={theme.faint} weight={2.2} />
        <Text style={{ color: theme.muted, fontSize: 15 }}>{t('Nothing is waiting for you')}</Text>
      </View>
    )
  }
  if (waiting.length <= WHOLE_CARDS) {
    return <View style={styles.cards}>{waiting.map((w) => <WaitingCard key={w.bot.id} waiting={w} label={label(w)} connected={connected} open={() => open(w.bot)} />)}</View>
  }
  return (
    <>
      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.muted }]}>
          {t('Waiting for you')} <Text style={{ color: theme.faint, fontWeight: '500' }}>{waiting.length}</Text>
        </Text>
      </View>
      <View style={[styles.group, { backgroundColor: theme.side }]}>
        {waiting.map((w, i) => (
          <Pressable key={w.bot.id} accessibilityRole="button" accessibilityLabel={label(w)} onPress={() => open(w.bot)} style={({ pressed }) => [styles.groupRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }, pressed && { opacity: 0.6 }]}>
            <BotHead bot={w.bot} size={36} />
            <View style={styles.groupWords}>
              <View style={styles.groupTop}>
                <Text style={[styles.groupName, { color: theme.text }]} numberOfLines={1}>{w.bot.name}</Text>
                <MarkPill mark={w.attention.mark as 'needs' | 'read'} theme={theme} small />
              </View>
              {!!w.attention.reason && <Text style={{ color: theme.text, fontSize: 14, lineHeight: 18 }} numberOfLines={1}>{w.attention.reason}</Text>}
            </View>
          </Pressable>
        ))}
      </View>
    </>
  )
}

/**
 * The automations that are running or run next, each a tile to its page, and the way to all of
 * them. With none to come it says so, and is still the way there.
 */
export function UpNext({ coming, bots, open }: { coming: Coming[]; bots: Bot[]; open: (automationId?: string) => void }) {
  const theme = useTheme()
  return (
    <>
      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.muted }]}>{t('Up next')}</Text>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={() => open()} style={styles.more}>
          <Text style={{ color: theme.faint, fontSize: 13, fontWeight: '500' }}>{t('All automations')}</Text>
          <Glyph name="chevron" size={12} color={theme.faint} weight={2.2} />
        </Pressable>
      </View>
      {coming.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {coming.map(({ automation, running, when }) => {
            const bot = bots.find((b) => b.id === automation.botId)
            return (
              <Pressable
                key={automation.id}
                accessibilityRole="button"
                accessibilityLabel={t('{when}: {automation}, {bot}', { when, automation: automation.title, bot: bot?.name ?? '' })}
                onPress={() => open(automation.id)}
                style={({ pressed }) => [styles.chip, { borderColor: theme.border }, pressed && { backgroundColor: theme.side }]}
              >
                <View style={styles.chipWhen}>
                  {running && <ActivityIndicator size="small" color={theme.muted} style={styles.spinner} />}
                  <Text style={[styles.chipTime, { color: theme.text }]} numberOfLines={1}>{when}</Text>
                </View>
                <View style={styles.chipWhat}>
                  <BotHead bot={bot} size={18} sign={false} />
                  <Text style={{ color: theme.muted, fontSize: 13, maxWidth: 170 }} numberOfLines={1}>{automation.title}</Text>
                </View>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => open()} style={({ pressed }) => [styles.none, { backgroundColor: theme.side }, pressed && { opacity: 0.6 }]}>
          <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>{t('Nothing scheduled')}</Text>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{t('Ask a bot to do something every day')}</Text>
        </Pressable>
      )}
    </>
  )
}

/** The colour of the dot before a row's time, for the marks that have one. */
export const dotColor = (mark: AttentionMark | null, theme: Theme) => (mark === 'needs' ? theme.run : mark === 'read' || mark === 'new' ? theme.fresh : mark === 'failed' ? theme.err : null)

export const styles = StyleSheet.create({
  title: { justifyContent: 'center', paddingHorizontal: 4 },
  dayLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  day: { fontSize: 12.5, lineHeight: 16, fontWeight: '600', flexShrink: 1 },
  greeting: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.3 },
  pill: { height: 24, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  smallPill: { height: 20, paddingHorizontal: 8, borderRadius: 10 },
  pillText: { fontSize: 12.5, fontWeight: '600' },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 16, paddingTop: 2, paddingBottom: 4 },
  cards: { gap: 10, paddingHorizontal: 16, paddingTop: 4 },
  card: { borderRadius: 20, paddingLeft: 12, paddingRight: 14, paddingTop: 12, paddingBottom: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  cardName: { flex: 1, fontSize: 15.5, fontWeight: '600' },
  cardWhy: { fontSize: 15, lineHeight: 20, marginTop: 8, marginLeft: 2 },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 12, marginLeft: 2 },
  button: { flex: 1, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  buttonText: { fontSize: 14.5, fontWeight: '600' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '600' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  group: { marginHorizontal: 16, borderRadius: 20, paddingLeft: 10, paddingRight: 12, paddingVertical: 3 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 58 },
  groupWords: { flex: 1, gap: 1 },
  groupTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  groupName: { flex: 1, fontSize: 15.5, fontWeight: '600' },
  chips: { gap: 8, paddingHorizontal: 16 },
  chip: { minWidth: 124, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 11, paddingRight: 13, paddingVertical: 9, gap: 4 },
  chipWhen: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  chipTime: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  chipWhat: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  // The small spinner is 20 points across; a little smaller sits better beside the words.
  spinner: { transform: [{ scale: 0.7 }], marginLeft: -3 },
  none: { marginHorizontal: 16, borderRadius: 15, paddingHorizontal: 13, paddingVertical: 10, gap: 2 },
})
