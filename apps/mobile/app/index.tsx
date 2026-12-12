// The first screen: the owner's chats with their bots. On top, where a title would be, a greeting.
// Under it the bots that wait for their owner (src/Today.tsx), which come out of the list to stand
// there, and one strip for the automation that runs next, of those it names (watches and the like
// are only counted); holding it opens a menu to hide that one from here, open it, or open them all.
// Then the bots on the paired server. Each has one conversation, so a bot is a row, like a chat in
// Messages, which says the last thing the bot told its owner. Under them the channels this server's person is in, with the ones they are
// asked to join to answer there and the archived ones folded away. Settings is the gear.
// Their order is chosen in Settings (settings/order.tsx); in the owner's own order, a bot that is
// held can be dragged to its place. Holding a bot opens its menu: hide it from the list (or show
// it again), or its settings; in the owner's own order, when it is let go without being moved.
// The bots their owner hid, ones they use through their other bots, come last, under Hidden,
// folded away unless opened. One of them that waits for its owner is on top like any other.
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, type ViewInstance, useWindowDimensions } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Automation, Bot, Channel } from '@openkumi/shared'
import { authorName, decline, join, personName, rowMark, useChannels, useHasChannels, useMe, usePeople } from '@openkumi/client/channels'
import { boardName } from '@openkumi/client/dashboards'
import { api, mainThread, useStore } from '@openkumi/client/store'
import { type Attention, MARK_WORDS, attentionOf } from '@openkumi/client/attention'
import { useBotOrder } from '@openkumi/client/bots'
import { useSync } from '@openkumi/client/sync'
import { startingNote } from '@openkumi/client/serverUpdate'
import { type Waiting, greeting, greetingName, offHome, rowLine, upNext, waitingBots } from '@openkumi/client/today'
import { BriefingLink } from '../src/BriefingLink'
import { AppTitle } from '../src/Alpha'
import { Glyph } from '../src/icons'
import { setPref, usePrefs } from '../src/prefs'
import { forget, useSession } from '../src/session'
import { type RowHandle, SortableList } from '../src/SortableList'
import { SyncNote } from '../src/SyncNote'
import { useTheme } from '../src/theme'
import { BotHead } from '../src/Mascot'
import { MarkPill, NextStrip, TodayTitle, WaitingBots, dotColor } from '../src/Today'
import { HashTile } from '../src/Channels'
import { OlderServer } from '../src/OlderServer'
import { HELD_INSET, type HeldFrame, type HeldItem, HeldMenu } from '../src/HeldMenu'
import { t, tx } from '@openkumi/client/i18n'

/** A bot's row at the usual size of text: its name over two lines of what it last said. A channel's keeps one line. */
const ROW = 84
const CHANNEL_ROW = 66
/** How much larger than usual a row's words grow with the phone's text size; the row grows with them. */
const LARGEST = 1.6

function ago(time: number): string {
  const minutes = Math.floor((Date.now() - time) / 60_000)
  if (minutes < 1) return t('now')
  if (minutes < 60) return t('{minutes}m', { minutes })
  if (minutes < 60 * 24) return t('{hours}h', { hours: Math.floor(minutes / 60) })
  return t('{days}d', { days: Math.floor(minutes / (60 * 24)) })
}

export default function Home() {
  const theme = useTheme()
  const router = useRouter()
  const { server } = useSession()
  const { bots, listed, hidden, sort, hidable, move, hide } = useBotOrder()
  // The main assistant, which is always listed.
  const mainId = useStore((s) => s.bots[0]?.id)
  const { hiddenOpen } = usePrefs()
  const insets = useSafeAreaInsets()
  // A row is as high as its words need at the phone's text size, up to the largest they grow to.
  const rowHeight = Math.round(ROW + 60 * (Math.min(Math.max(useWindowDimensions().fontScale, 1), LARGEST) - 1))
  const connected = useStore((s) => s.connected)
  // The greeting and what runs next go by the clock, which nothing else on the screen follows.
  const [, tick] = useState(0)
  useEffect(() => {
    const each = setInterval(() => tick((n) => n + 1), 60_000)
    return () => clearInterval(each)
  }, [])
  const threads = useStore((s) => s.threads)
  const browsers = useStore((s) => s.browsers)
  const queue = useStore((s) => s.queue)
  const loaded = useStore((s) => s.loaded)
  // Reconnecting, or catching up on what changed while the phone was away (at its owner's computer, say).
  const sync = useSync()
  const refused = useStore((s) => s.refused)
  const outdated = useStore((s) => s.outdated)
  const serverStarting = useStore((s) => s.serverStarting)
  const newer = useStore((s) => s.newer)
  const failures = useStore((s) => s.failures)
  const boards = useStore(s => s.dashboards)
  const automations = useStore((s) => s.automations)
  const channels = useChannels()
  const people = usePeople()
  const meName = useMe()
  const hasChannels = useHasChannels()
  const [archivedOpen, setArchivedOpen] = useState(false)
  // The bot whose menu is open, and where its row is; each row's view, to find where it is.
  const [held, setHeld] = useState<{ id: string; frame: HeldFrame } | null>(null)
  const rows = useRef(new Map<string, ViewInstance>()).current
  // The automation whose menu is open from the strip over the list, and where the strip is; the strip's view, to find where it is.
  const [heldStrip, setHeldStrip] = useState<{ id: string; frame: HeldFrame } | null>(null)
  const strip = useRef<ViewInstance>(null)

  const unpair = () => Alert.alert(t('Unpair this phone?'), t('The phone forgets the server. To use it again, pair it again.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Unpair'), style: 'destructive', onPress: () => void forget() }])
  const notSaved = (e: Error) => Alert.alert(t('Not saved'), e.message)
  const manual = sort === 'manual'
  const header = (
    <Stack.Toolbar placement="right">
      <Stack.Toolbar.Button icon="gearshape" accessibilityLabel={t('Settings')} onPress={() => router.push('/settings')}>{t('Settings')}</Stack.Toolbar.Button>
    </Stack.Toolbar>
  )
  // ---- channels: shown where someone else has bots on this computer too, or once there is one
  const showChannels = hasChannels && (people.length > 1 || channels.length > 0)
  const invitations = channels.filter((c) => c.me === 'invited')
  const open = channels.filter((c) => c.me === 'joined' && !c.archivedAt)
  const archived = channels.filter((c) => c.me === 'joined' && !!c.archivedAt)
  const channelRow = (c: Channel) => {
    const mark = rowMark(c)
    const preview = c.last ? `${authorName(c, c.last.author, meName, people)}: ${c.last.text.replace(/\s+/g, ' ')}` : c.purpose
    const unread = mark.kind === 'count' || mark.kind === 'mention'
    return (
      <Pressable
        key={c.id}
        accessibilityRole="button"
        accessibilityLabel={t('Channel {name}{mark, select, mention {, mentions you} count {, {count} unread} other {}}', { name: c.name, mark: mark.kind === 'mention' ? 'mention' : mark.count ? 'count' : 'none', count: mark.count })}
        style={({ pressed }) => [styles.channel, pressed && { backgroundColor: theme.side }]}
        onPress={() => router.push({ pathname: '/channel/[id]', params: { id: c.id } })}
      >
        <HashTile size={40} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.botName, { color: c.archivedAt ? theme.muted : theme.text }, !unread && styles.tuckedName]} numberOfLines={1}>{c.name}</Text>
          {!!preview && <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 17 }} numberOfLines={1}>{preview}</Text>}
        </View>
        {mark.kind === 'mention' ? (
          <View style={[styles.badge, { backgroundColor: theme.fresh }]}><Text style={styles.badgeText}>@</Text></View>
        ) : mark.kind === 'count' ? (
          <View style={[styles.badge, { backgroundColor: theme.fresh }]}><Text style={styles.badgeText}>{mark.count > 99 ? '99+' : mark.count}</Text></View>
        ) : (
          !!c.last && <Text style={{ color: theme.faint, fontSize: 13 }}>{ago(c.last.at)}</Text>
        )}
      </Pressable>
    )
  }
  const answer = (doing: Promise<unknown>) => void doing.catch((e) => Alert.alert(t('That did not work'), (e as Error).message))
  const channelSection = showChannels && (
    <View style={styles.channels}>
      <View style={styles.sectionHead}>
        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.muted }]}>{t('Channels')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('New channel')} hitSlop={10} onPress={() => router.push('/channel/new')}>
          <Glyph name="plus" size={18} color={theme.muted} weight={2} />
        </Pressable>
      </View>
      {invitations.map((c) => {
        const by = c.people.find((p) => p.person === meName)?.invitedBy
        return (
          <View key={c.id} style={[styles.invite, { borderColor: theme.border }]}>
            <Pressable accessibilityRole="button" accessibilityHint={t('Shows who is in it')} style={styles.inviteHead} onPress={() => router.push({ pathname: '/channel/[id]', params: { id: c.id } })}>
              <HashTile size={32} />
              <Text style={{ color: theme.text, fontSize: 16.5, fontWeight: '600', flex: 1 }} numberOfLines={1}>{c.name}</Text>
            </Pressable>
            <Text style={{ color: theme.muted, fontSize: 13.5, lineHeight: 18 }} numberOfLines={2}>{[by ? t('{name} invited you', { name: personName(people, by) }) : t('You are invited'), c.purpose].filter(Boolean).join(' · ')}</Text>
            <View style={styles.inviteButtons}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Join {name}', { name: c.name })} style={[styles.inviteButton, { backgroundColor: theme.primary }]} onPress={() => answer(join(c.id))}>
                <Text style={{ color: theme.onPrimary, fontSize: 15, fontWeight: '600' }}>{t('Join')}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Decline {name}', { name: c.name })} style={[styles.inviteButton, { borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth }]} onPress={() => answer(decline(c.id))}>
                <Text style={{ color: theme.text, fontSize: 15, fontWeight: '500' }}>{t('Decline')}</Text>
              </Pressable>
            </View>
          </View>
        )
      })}
      {open.map(channelRow)}
      {!open.length && !invitations.length && <Text style={[styles.none, { color: theme.faint }]}>{t('None yet. A channel is a place to post with the others on this computer, and with your bots.')}</Text>}
      {archived.length > 0 && (
        <>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: archivedOpen }} style={styles.hiddenHead} onPress={() => setArchivedOpen(!archivedOpen)}>
            <View style={{ transform: [{ rotate: archivedOpen ? '90deg' : '0deg' }] }}>
              <Glyph name="chevron" size={14} color={theme.muted} weight={2} />
            </View>
            <Text style={[styles.hiddenTitle, { color: theme.muted }]}>{tx('archived channels', 'Archived')}</Text>
            <Text style={[styles.hiddenCount, { color: theme.faint }]}>{archived.length}</Text>
          </Pressable>
          {archivedOpen && archived.map(channelRow)}
        </>
      )}
    </View>
  )

  if (!loaded || outdated || newer) {
    // Nothing to show: the server has not answered, no longer lets this phone in, or runs a
    // version this app cannot work with, whatever the phone still holds from before.
    const name = server?.name ?? t('The server')
    const lead = refused
      ? t('{name} no longer lets this phone in. Unpair it, then pair again with a new code.', { name })
      : outdated
        ? t('{name} runs an older OpenKumi than this app can work with. Update it there ({command}, or by updating the desktop app that runs it); the phone connects by itself once it is.', { name, command: '“openkumi update”' })
        : newer
          ? t('{name} runs a newer OpenKumi than this app can work with. Update the app on this phone.', { name })
          : // Asked to update from here, it is starting its new version: for a few minutes, not answering is that.
            serverStarting
            ? startingNote(name, serverStarting.version)
            : failures >= 2
            ? t('{name} cannot be reached. Check that this phone is on the same network, or, away from home, that it has an https address for it under Settings. Still trying…', { name })
            : t('Connecting…')
    return (
      <View style={styles.center}>
        {/* Back to the name and that it is an alpha, when the greeting stood here before (a server that was reached, then updated out of reach). */}
        <Stack.Screen options={{ title: 'OpenKumi', headerTitle: () => <AppTitle /> }} />
        {header}
        {/* One too old for this app can still be asked to update, from here. */}
        {outdated && !refused ? (
          <OlderServer name={name} lead={lead} />
        ) : (
          <>
            {!refused && <ActivityIndicator color={theme.muted} />}
            <Text accessibilityRole="alert" style={[styles.lead, { color: theme.muted }]}>{lead}</Text>
          </>
        )}
        {refused && (
          <Pressable accessibilityRole="button" style={[styles.unpair, { borderColor: theme.border }]} onPress={unpair}>
            <Text style={{ color: theme.err, fontSize: 16, fontWeight: '600' }}>{t('Unpair this phone')}</Text>
          </Pressable>
        )}
      </View>
    )
  }

  const standing = { threads, browsers, queue }
  /** What a bot's row is read out as: whose conversation it is, its mark, and what that is about. */
  const labelOf = (bot: Bot, attention: Attention, tucked: boolean) =>
    t('Conversation with {name}{hidden, select, true {, hidden} other {}}{marked, select, true {, {mark}} other {}}{why, select, true {: {reason}} other {}}', {
      name: bot.name,
      hidden: tucked,
      marked: !!attention.mark,
      mark: attention.mark ? MARK_WORDS[attention.mark].toLowerCase() : '',
      why: !!(attention.mark && attention.reason),
      reason: attention.reason ?? '',
    })
  const openBot = (bot: Bot) => router.push({ pathname: '/chat/[id]', params: { id: `bot:${bot.id}` } })

  /**
   * What a bot's row shows, like a chat in Messages: its head, its name and when something last
   * happened, and under the name two lines of the last thing it said. What it has for its owner
   * (@openkumi/client/attention) is said in colour: amber when the bot needs them, blue for
   * something to read, red when it failed. The time takes the colour, and a dot stands beside
   * what was said. With a server from before conversations said how they left off there is only
   * the name, and the dot stands before the time.
   */
  const rowBody = (bot: Bot, tucked: boolean) => {
    const attention = attentionOf(bot.id, standing)
    const thread = mainThread(threads, bot.id)
    // Why it needs its owner or what there is to read, in the bot's own few words; else how the last thing it said opens.
    const line = rowLine(attention, thread)
    const marked = dotColor(attention.mark, theme)
    const dot = marked && <View style={[styles.dot, { backgroundColor: marked }]} />
    return (
      <>
        <BotHead bot={bot} size={52} />
        <View style={[styles.words, !!line.text && styles.wordsFromTop, { borderBottomColor: theme.border }]}>
          <View style={styles.nameLine}>
            <Text maxFontSizeMultiplier={LARGEST} style={[styles.botName, styles.rowName, { color: tucked ? theme.muted : theme.text }, tucked && styles.tuckedName]} numberOfLines={1}>{bot.name}</Text>
            {!line.text && dot}
            {!!thread && <Text maxFontSizeMultiplier={LARGEST} style={[styles.time, { color: marked ?? theme.faint }, !!marked && styles.markedTime]}>{ago(thread.updatedAt)}</Text>}
          </View>
          {!!line.text && (
            <View style={styles.saidLine}>
              {/* Not in the colour of "needs you": at work is nothing to act on. */}
              {line.tone === 'working' && <ActivityIndicator size="small" color={theme.muted} style={styles.spinner} />}
              <Text maxFontSizeMultiplier={LARGEST} style={[styles.said, { color: line.tone === 'failed' ? theme.err : line.tone === 'new' && !tucked ? theme.text : theme.muted }]} numberOfLines={2}>{line.text}</Text>
              {dot && <View style={styles.saidDot}>{dot}</View>}
            </View>
          )}
        </View>
      </>
    )
  }

  /** Opens a bot's menu over its row. Held in the owner's own order, the row being picked up already said so. */
  const openMenu = (id: string, buzz: boolean) => {
    rows.get(id)?.measureInWindow((x, y, width, height) => {
      if (buzz) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      setHeld({ id, frame: { x, y, width, height } })
    })
  }
  const hideOrShow = (id: string, hiding: boolean) => void hide(id, hiding).catch(notSaved)
  /** What a bot's menu offers. The main assistant is always listed; a server from before bots could be hidden hides none. */
  const menuOf = (bot: Bot): HeldItem[] => {
    const tucked = hidden.some((b) => b.id === bot.id)
    const main = bot.id === mainId
    return [
      ...(!hidable
        ? []
        : tucked
          ? [{ label: t('Show in the list'), detail: t('Back among your bots, where it was'), icon: 'eye' as const, onPress: () => hideOrShow(bot.id, false) }]
          : [{ label: t('Hide from the list'), detail: main ? t('Your main assistant is always listed') : t('For a bot you use through your other bots'), icon: 'eyeOff' as const, disabled: main, onPress: () => hideOrShow(bot.id, true) }]),
      { label: t('Bot settings'), icon: 'sliders', onPress: () => router.push({ pathname: '/settings/bot/[botId]', params: { botId: bot.id } }) },
    ]
  }

  /** A bot's row. One that is hidden is not moved: it keeps its place among the rest for when it is listed again. */
  const botRow = (bot: Bot, row?: RowHandle) => {
    const place = listed.indexOf(bot)
    const tucked = !row
    // A bot alone in the list has nowhere to go: holding it only opens its menu.
    const sortable = manual && !tucked && listed.length > 1
    const attention = attentionOf(bot.id, standing)
    const line = rowLine(attention, mainThread(threads, bot.id))
    const said = line.tone === 'plain' || (line.tone === 'new' && !attention.reason) ? line.text : ''
    // For VoiceOver, which cannot drag: a place up or down; and what the menu would hide or show.
    const actions = [
      ...(sortable ? [...(place > 0 ? [{ name: 'up', label: t('Move up') }] : []), ...(place < listed.length - 1 ? [{ name: 'down', label: t('Move down') }] : [])] : []),
      ...(hidable && bot.id !== mainId ? [tucked ? { name: 'show', label: t('Show in the list') } : { name: 'hide', label: t('Hide from the list') }] : []),
    ]
    return (
      <Pressable
        ref={(view) => void (view ? rows.set(bot.id, view) : rows.delete(bot.id))}
        accessibilityRole="button"
        accessibilityLabel={labelOf(bot, attention, tucked)}
        // The last thing it said, read out after its name: the label has the rest (the mark, and what that is about).
        accessibilityValue={said ? { text: said } : undefined}
        accessibilityHint={sortable ? t('Hold, then drag, to move it in the list. Hold and let go for its menu') : t('Hold for its menu')}
        accessibilityActions={actions.length ? actions : undefined}
        onAccessibilityAction={(e) => {
          const name = e.nativeEvent.actionName
          if (name === 'hide' || name === 'show') hideOrShow(bot.id, name === 'hide')
          else if (name === 'up' || name === 'down') void move(bot.id, place + (name === 'up' ? -1 : 1)).catch(notSaved)
        }}
        style={({ pressed }) => [styles.bot, { height: rowHeight }, pressed && { backgroundColor: theme.side }]}
        onPress={() => openBot(bot)}
        delayLongPress={300}
        // In the owner's own order holding picks the row up; let go where it was, it opens the menu (onHeld).
        onLongPress={sortable ? row?.lift : () => openMenu(bot.id, true)}
        onPressOut={row?.release}
      >
        {rowBody(bot, tucked)}
      </Pressable>
    )
  }

  // Gone while its menu was open (deleted elsewhere, say): the menu goes with it.
  const heldBot = held && bots.find((b) => b.id === held.id)
  // Folded, Hidden says when one of its bots needs its owner or has something for them to read now.
  // What else a hidden bot says is mostly to the bots that use it.
  const calling = hidden
    .map((bot) => ({ bot, attention: attentionOf(bot.id, standing) }))
    .sort((a, b) => Number(b.attention.mark === 'needs') - Number(a.attention.mark === 'needs'))
    .find((h) => h.attention.mark === 'needs' || h.attention.mark === 'read')
  const hiddenSection = hidden.length > 0 && (
    <View style={[styles.hidden, { borderTopColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: hiddenOpen }}
        accessibilityLabel={t('Hidden, {count, plural, one {# bot} other {# bots}}{calling, select, true {, {name} {mark}} other {}}', {
          count: hidden.length,
          calling: !!calling,
          name: calling?.bot.name ?? '',
          mark: calling ? MARK_WORDS[calling.attention.mark!].toLowerCase() : '',
        })}
        accessibilityHint={t('Bots you use through your other bots')}
        style={styles.hiddenHead}
        onPress={() => setPref('hiddenOpen', !hiddenOpen)}
      >
        <View style={{ transform: [{ rotate: hiddenOpen ? '90deg' : '0deg' }] }}>
          <Glyph name="chevron" size={14} color={theme.muted} weight={2} />
        </View>
        <Text style={[styles.hiddenTitle, { color: theme.muted }]}>{tx('hidden bots', 'Hidden')}</Text>
        <Text style={[styles.hiddenCount, { color: theme.faint }]}>{hidden.length}</Text>
        <View style={{ flex: 1 }} />
        {!hiddenOpen && calling && <MarkPill mark={calling.attention.mark as 'needs' | 'read'} theme={theme} />}
      </Pressable>
      {hiddenOpen && hidden.map((bot) => <View key={bot.id} style={{ height: rowHeight }}>{botRow(bot)}</View>)}
    </View>
  )

  // ---- over the list: who waits, and what runs next
  const me = people.find((p) => p.name === meName)
  // The hidden bots too, after the listed ones: it is their owner they wait for.
  const waiting = waitingBots([...listed, ...hidden], standing)
  const waitingLabel = (w: Waiting) => labelOf(w.bot, w.attention, hidden.some((b) => b.id === w.bot.id))
  const main = bots.find((b) => b.id === mainId)
  const coming = upNext(automations)
  const quiet = offHome(automations)
  const named = coming[0]?.automation
  // A server from before the switch cannot keep an automation off the screen.
  const homeSwitch = (automation: Automation | undefined) => automation?.onHome !== undefined
  const hideFromHome = (automation: Automation) => void api('PATCH', `/api/automations/${automation.id}`, { onHome: false }).catch(notSaved)
  const holdStrip = () =>
    named &&
    strip.current?.measureInWindow((x, y, width, height) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      // The menu draws a row that much inside the box it lifts: given this much more, the box is the strip's own.
      setHeldStrip({ id: named.id, frame: { x: x - HELD_INSET, y, width: width + 2 * HELD_INSET, height } })
    })
  /** What the strip's menu offers, for the automation it names. Hidden, it still runs: it is only not named here. */
  const stripMenu = (automation: Automation): HeldItem[] => [
    ...(homeSwitch(automation) ? [{ label: t('Hide this automation'), detail: t('It keeps running. The next one takes its place here.'), icon: 'eyeOff' as const, onPress: () => hideFromHome(automation) }] : []),
    { label: t('Automation settings'), icon: 'sliders', onPress: () => router.push({ pathname: '/automations/[id]', params: { id: automation.id } }) },
    { label: t('All automations'), icon: 'clock', onPress: () => router.push('/automations') },
  ]
  // No longer the one the strip names while its menu is open (a run ended, or it was deleted): the menu goes.
  if (heldStrip && heldStrip.id !== named?.id) setHeldStrip(null)
  const heldAutomation = heldStrip && heldStrip.id === named?.id ? named : undefined
  const openAutomations = () => router.push('/automations')
  const top = bots.length > 0 && (
    <>
      <WaitingBots waiting={waiting} connected={connected} label={waitingLabel} open={openBot} />
      {main && <BriefingLink bot={main} open={() => router.push('/today')} />}
      {boards && <Pressable accessibilityRole="button" onPress={() => router.push('/dashboards')} style={{paddingHorizontal:20,paddingVertical:12}}>
        <Text style={{color:theme.accent,fontWeight:'600',fontSize:16}}>{boardName()} · {boards.filter(d => d.status !== 'archived').length}  ›</Text>
        {boards.filter(d => d.notice).map(d => <Text key={d.id} style={{color:theme.runText}}>{d.title} · {d.notice?.body}</Text>)}
      </Pressable>}
      <NextStrip ref={strip} coming={coming} quiet={quiet} bots={bots} open={openAutomations} hold={named ? holdStrip : undefined} hide={named && homeSwitch(named) ? () => hideFromHome(named) : undefined} />
    </>
  )
  // Alone, the main assistant says how the others come about: the screen is not all there is.
  const hint = bots.length === 1 && main && (
    <Pressable accessibilityRole="button" onPress={() => openBot(main)} style={({ pressed }) => [styles.hint, { borderColor: theme.border }, pressed && { backgroundColor: theme.side }]}>
      <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>{t('Want a bot for something?')}</Text>
      <Text style={{ color: theme.muted, fontSize: 14, lineHeight: 19 }}>{t('Ask {bot}, for example: “Make me a bot for my finances.”', { bot: main.name })}</Text>
    </Pressable>
  )

  return (
    <>
      {header}
      <TodayTitle greeting={greeting(greetingName(me?.display ?? '', meName))} />
      <SyncNote sync={sync} />
      <SortableList
        // The list places its rows by one height: at another text size it starts over with the new one.
        key={rowHeight}
        items={listed}
        rowHeight={rowHeight}
        sortable={manual}
        onMove={(id, to) => void move(id, to).catch(notSaved)}
        onHeld={(id) => openMenu(id, false)}
        liftedStyle={{ backgroundColor: theme.raised, borderRadius: 14 }}
        contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 28 }}
        renderRow={(bot, row) => botRow(bot, row)}
        empty={<Text style={[styles.lead, { color: theme.muted, padding: 24 }]}>{t('There are no bots on this server yet. Create one in the app on your computer.')}</Text>}
        header={top || undefined}
        footer={hint || channelSection || hiddenSection ? <>{hint}{channelSection}{hiddenSection}</> : undefined}
      />
      {heldBot && (
        <HeldMenu
          frame={held!.frame}
          label={heldBot.name}
          row={<View style={[styles.bot, { height: rowHeight }]}>{rowBody(heldBot, hidden.some((b) => b.id === heldBot.id))}</View>}
          items={menuOf(heldBot)}
          close={() => setHeld(null)}
        />
      )}
      {heldAutomation && (
        <HeldMenu
          frame={heldStrip!.frame}
          label={heldAutomation.title}
          row={<NextStrip coming={coming} quiet={quiet} bots={bots} open={openAutomations} lifted />}
          items={stripMenu(heldAutomation)}
          close={() => setHeldStrip(null)}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  lead: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  bot: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 13, paddingRight: 16, height: ROW, borderRadius: 14 },
  channel: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, height: CHANNEL_ROW, borderRadius: 14 },
  // As high as the row, so the line under it is the line between two rows.
  words: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  // With something said under them, the names stand at one height, whether that is one line or two.
  wordsFromTop: { justifyContent: 'flex-start', paddingTop: 11 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  botName: { fontSize: 17, fontWeight: '600' },
  rowName: { flex: 1 },
  tuckedName: { fontWeight: '500' },
  time: { fontSize: 13 },
  markedTime: { fontWeight: '600' },
  saidLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 2 },
  said: { flex: 1, fontSize: 14.5, lineHeight: 19 },
  // Beside the first of the two lines.
  saidDot: { height: 19, justifyContent: 'center', marginLeft: 8 },
  // The small spinner is 20 points across; a little smaller sits better beside the words.
  spinner: { transform: [{ scale: 0.7 }], marginLeft: -3 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  hint: { marginHorizontal: 16, marginTop: 12, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 14, gap: 3 },
  unpair: { height: 46, paddingHorizontal: 22, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  hidden: { marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  hiddenHead: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 48, paddingHorizontal: 16 },
  hiddenTitle: { fontSize: 15, fontWeight: '600' },
  hiddenCount: { fontSize: 15, fontWeight: '500' },
  channels: { marginTop: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  sectionTitle: { fontSize: 13, fontWeight: '600' },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  invite: { marginHorizontal: 12, marginVertical: 6, padding: 12, gap: 6, borderWidth: 1, borderStyle: 'dashed', borderRadius: 14 },
  inviteHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  inviteButtons: { flexDirection: 'row', gap: 8, marginTop: 4 },
  inviteButton: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  none: { fontSize: 13.5, lineHeight: 19, paddingHorizontal: 16, paddingVertical: 6 },
})
