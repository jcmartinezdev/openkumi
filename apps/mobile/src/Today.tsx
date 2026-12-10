// The top of the first screen (app/index.tsx): a greeting where the title goes, the bots that wait
// for their owner, and one strip for the automation that runs next. What the words are is worked
// out in @openkumi/client/today; here is how they are drawn.
// One or two bots that wait get a card each, and what a bot waits for a yes to is answered right
// on its card. More than that fold into one card, a line each, so the list of bots stays in reach.
// With none that waits nothing stands there: the screen is the list of bots.
import { type Ref, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, type ViewInstance, useWindowDimensions } from 'react-native'
import { Stack } from 'expo-router'
import type { Bot } from '@openkumi/shared'
import { yesLabel } from '@openkumi/client/actionCards'
import { answerApproval } from '@openkumi/client/approvals'
import { type AttentionMark, MARK_WORDS } from '@openkumi/client/attention'
import { type Coming, WHOLE_CARDS, type Waiting } from '@openkumi/client/today'
import { t, tx } from '@openkumi/client/i18n'
import { AlphaBadge } from './Alpha'
import { HELD_INSET } from './HeldMenu'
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
 * The greeting, where the screen's title goes: on the left of the bar, beside its one button. That
 * OpenKumi is an alpha is said beside it.
 */
export function TodayTitle({ greeting }: { greeting: string }) {
  const theme = useTheme()
  const { width } = useWindowDimensions()
  return (
    <>
      {/* Nothing is drawn where a title goes; the menu of the back button still names the screen (headerBackTitle, in app/_layout.tsx). */}
      <Stack.Screen options={{ title: '', headerTitle: () => null }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View hidesSharedBackground>
          <View accessible accessibilityRole="header" accessibilityLabel={`${greeting}. ${t('OpenKumi, alpha')}`} style={[styles.title, { maxWidth: width - 48 - 44 }]}>
            {/* A bar is one line high: its words grow with the phone's text size only as far as they fit it. */}
            <Text maxFontSizeMultiplier={1.25} style={[styles.greeting, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{greeting}</Text>
            <AlphaBadge />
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
 * The bots that wait for their owner, over the list of bots; nothing when none does. `label` is
 * what a bot's row would be read out as, and `open` opens its conversation.
 */
export function WaitingBots({ waiting, connected, label, open }: { waiting: Waiting[]; connected: boolean; label: (waiting: Waiting) => string; open: (bot: Bot) => void }) {
  const theme = useTheme()
  if (!waiting.length) return null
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

/** How much larger than usual the strip's words grow with the phone's text size: as far as its one line has room for. */
const STRIP_LARGEST = 1.4

/**
 * The automations, as one strip over the list of bots: the one that is running or runs next, by
 * name, and how many more there are to come. The ones the screen does not name (watches, say) are
 * counted beside it with an eye, in place of the rest. It is the way to all of them, also when none
 * is scheduled. Held, it opens a menu (`hold`), drawn there again `lifted`; VoiceOver hides the
 * named one with an action of its own (`hide`).
 */
export function NextStrip({ coming, quiet, bots, open, hold, hide, lifted = false, ref }: { coming: Coming[]; quiet: number; bots: Bot[]; open: () => void; hold?: () => void; hide?: () => void; lifted?: boolean; ref?: Ref<ViewInstance> }) {
  const theme = useTheme()
  const first = coming[0]
  const more = coming.length - 1
  const bot = first && bots.find((b) => b.id === first.automation.botId)
  const said = first && { when: first.when, automation: first.automation.title, bot: bot?.name ?? '' }
  const label = !said
    ? quiet
      ? t('Automations. Not named here: {count}', { count: quiet })
      : `${t('Automations')}. ${t('Nothing scheduled')}`
    : quiet
      ? t('Automations. {when}: {automation}, {bot}. Not named here: {count} more', { ...said, count: quiet })
      : more > 0
        ? t('Automations. {when}: {automation}, {bot}, and {count} more', { ...said, count: more })
        : t('Automations. {when}: {automation}, {bot}', said)
  const eye = quiet > 0 && (
    <View style={[styles.stripQuiet, { borderLeftColor: theme.border }]}>
      <Glyph name="eye" size={15} color={theme.muted} weight={2} />
      <Text maxFontSizeMultiplier={1.2} style={{ color: theme.muted, fontSize: 12.5, fontWeight: '600' }}>{quiet}</Text>
    </View>
  )
  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={hide ? [{ name: 'hide', label: t('Hide this automation') }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'hide' && hide?.()}
      onPress={open}
      onLongPress={hold}
      disabled={lifted}
      style={({ pressed }) => [styles.strip, { backgroundColor: theme.side }, lifted && styles.stripLifted, pressed && { opacity: 0.6 }]}
    >
      {first ? (
        <>
          <Text maxFontSizeMultiplier={STRIP_LARGEST} style={[styles.stripLabel, { color: theme.faint }]} numberOfLines={1}>{first.running ? first.when : tx('the automation that runs next', 'Next')}</Text>
          {first.running ? <ActivityIndicator size="small" color={theme.muted} style={styles.spinner} /> : <Text maxFontSizeMultiplier={STRIP_LARGEST} style={[styles.stripTime, { color: theme.text }]} numberOfLines={1}>{first.when}</Text>}
          <BotHead bot={bot} size={18} sign={false} />
          <Text maxFontSizeMultiplier={STRIP_LARGEST} style={[styles.stripWhat, { color: theme.muted }]} numberOfLines={1}>{first.automation.title}</Text>
          {eye}
          {!eye && more > 0 && (
            <View style={[styles.stripMore, { backgroundColor: theme.border }]}>
              <Text maxFontSizeMultiplier={1.2} style={{ color: theme.muted, fontSize: 12, fontWeight: '600' }}>+{more}</Text>
            </View>
          )}
        </>
      ) : (
        <>
          <Text maxFontSizeMultiplier={STRIP_LARGEST} style={[styles.stripLabel, { color: theme.faint }]} numberOfLines={1}>{t('Automations')}</Text>
          {/* The ones that run without being named are the only ones there are: the count says so, without "Nothing scheduled". */}
          {eye ? <View style={{ flex: 1 }} /> : <Text maxFontSizeMultiplier={STRIP_LARGEST} style={[styles.stripWhat, { color: theme.muted }]} numberOfLines={1}>{t('Nothing scheduled')}</Text>}
          {eye}
        </>
      )}
      <Glyph name="chevron" size={13} color={theme.faint} weight={2.2} />
    </Pressable>
  )
}

/** The colour a row says its mark in (its dot, and its time), for the marks that have one. */
export const dotColor = (mark: AttentionMark | null, theme: Theme) => (mark === 'needs' ? theme.run : mark === 'read' || mark === 'new' ? theme.fresh : mark === 'failed' ? theme.err : null)

export const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  greeting: { fontSize: 22, lineHeight: 27, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  pill: { height: 24, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  smallPill: { height: 20, paddingHorizontal: 8, borderRadius: 10 },
  pillText: { fontSize: 12.5, fontWeight: '600' },
  cards: { gap: 10, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 4 },
  card: { borderRadius: 20, paddingLeft: 12, paddingRight: 14, paddingTop: 12, paddingBottom: 14 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  cardName: { flex: 1, fontSize: 15.5, fontWeight: '600' },
  cardWhy: { fontSize: 15, lineHeight: 20, marginTop: 8, marginLeft: 2 },
  buttons: { flexDirection: 'row', gap: 8, marginTop: 12, marginLeft: 2 },
  button: { flex: 1, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  buttonText: { fontSize: 14.5, fontWeight: '600' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '600' },
  group: { marginHorizontal: 16, marginBottom: 4, borderRadius: 20, paddingLeft: 10, paddingRight: 12, paddingVertical: 3 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 58 },
  groupWords: { flex: 1, gap: 1 },
  groupTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  groupName: { flex: 1, fontSize: 15.5, fontWeight: '600' },
  strip: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, marginHorizontal: 16, marginTop: 6, marginBottom: 6, paddingLeft: 14, paddingRight: 11, paddingVertical: 8, borderRadius: 15 },
  stripLabel: { fontSize: 13, fontWeight: '600' },
  // A long day ("Tomorrow 08:00", in large text) gives way before the automation's name does.
  stripTime: { flexShrink: 1, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'], marginRight: 1 },
  stripWhat: { flex: 1, minWidth: 96, fontSize: 14 },
  stripMore: { height: 20, minWidth: 28, paddingHorizontal: 7, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  // Set off from the name by a hairline: what the count is about is not the automation beside it.
  stripQuiet: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 20, paddingLeft: 8, marginLeft: 1, borderLeftWidth: StyleSheet.hairlineWidth },
  // Drawn again over the dimmed screen, inside the lifted box that holds it (HeldMenu), which has the margins and the colour.
  stripLifted: { marginHorizontal: HELD_INSET, marginTop: 0, marginBottom: 0, backgroundColor: 'transparent' },
  // The small spinner is 20 points across; a little smaller sits better beside the words.
  spinner: { transform: [{ scale: 0.7 }], marginLeft: -3 },
})
