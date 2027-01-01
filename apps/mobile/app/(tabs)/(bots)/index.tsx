// The bots' tab, the first of the first screen's tabs (app/(tabs)): the owner's chats with their
// bots, and nothing over them. Each bot has one conversation, so a bot is a row, like a chat in
// Messages, which says the last thing the bot told its owner. What waits for its owner, what the
// day holds and which automations run today are on Today, the next tab; the artifacts on the last.
// Under the bots the channels this server's person is in, slighter than the bots: a # and a name.
// The ones they are asked to join are answered there, and the archived ones are folded away.
// Settings is the gear.
// Their order is chosen in Settings (settings/order.tsx); in the owner's own order, a bot that is
// held can be dragged to its place. Holding a bot opens its menu: hide it from the list (or show
// it again), or its settings; in the owner's own order, when it is let go without being moved.
// What their owner hid, bots they use through their other bots and channels their bots use between
// them, comes last, under Hidden, folded away unless opened. A channel is hidden from its menu too.
// A bot or channel in which something was written and not sent has a pencil, and its menu can delete it.
// One to which messages were sent that are not on the computer yet has a phone beside it with how many,
// and a red mark with those the computer said no to (src/NotSent.tsx).
import { useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View, type ViewInstance, useWindowDimensions } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Bot, Channel } from '@openkumi/shared'
import { decline, hideChannel, join, personName, rowMark, useChannelLists, useChannels, useHasChannels, useMe, usePeople } from '@openkumi/client/channels'
import { mainThread, useStore } from '@openkumi/client/store'
import { deleteDraft } from '@openkumi/client/attachments'
import { type Attention, MARK_WORDS, attentionOf } from '@openkumi/client/attention'
import { useBotOrder } from '@openkumi/client/bots'
import { draftWords, useUnsentPlaces } from '@openkumi/client/drafts'
import { useNotSent, useOutboxMarks } from '@openkumi/client/outbox'
import { useSync } from '@openkumi/client/sync'
import { botPlace, channelPlace } from '@openkumi/client/unsent'
import { startingNote } from '@openkumi/client/serverUpdate'
import { rowLine } from '@openkumi/client/today'
import { AppTitle } from '../../../src/Beta'
import { Glyph } from '../../../src/icons'
import { NotSentSign, StrandedCard, goesToo, withNotSent } from '../../../src/NotSent'
import { setPref, usePrefs } from '../../../src/prefs'
import { forget, useSession } from '../../../src/session'
import { type RowHandle, SortableList } from '../../../src/SortableList'
import { SyncNote } from '../../../src/SyncNote'
import { useTheme } from '../../../src/theme'
import { BotHead } from '../../../src/Mascot'
import { MarkPill, TabTitle, dotColor } from '../../../src/Today'
import { HashTile } from '../../../src/Channels'
import { OlderServer } from '../../../src/OlderServer'
import { type HeldFrame, type HeldItem, HeldMenu } from '../../../src/HeldMenu'
import { t, tx } from '@openkumi/client/i18n'
import { Toolbar } from '../../../src/Toolbar'

/** A bot's row at the usual size of text: its name over two lines of what it last said. A channel's is its name alone. */
const ROW = 84
const CHANNEL_ROW = 44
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
  const channels = useChannels()
  const people = usePeople()
  const meName = useMe()
  const hasChannels = useHasChannels()
  const [archivedOpen, setArchivedOpen] = useState(false)
  // The bot or channel whose menu is open, and where its row is; each row's view, to find where it is: a bot's by its id, a channel's with a # before it.
  const [held, setHeld] = useState<{ id: string; frame: HeldFrame } | null>(null)
  const rows = useRef(new Map<string, ViewInstance>()).current

  const notSent = useNotSent()
  const unpair = () => Alert.alert(t('Unpair this phone?'), [t('The phone forgets the server. To use it again, pair it again.'), goesToo(notSent)].filter(Boolean).join(' '), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Unpair'), style: 'destructive', onPress: () => void forget() }])
  const notSaved = (e: Error) => Alert.alert(t('Not saved'), e.message)
  // ---- what was written and not sent: a pencil says so, in grey, as it is nothing to hurry for
  const unsent = useUnsentPlaces()
  const pencil = (place: string) => unsent.has(place) && <Glyph name="pencil" size={15} color={theme.muted} weight={2} />
  /** What a row's menu offers for it, with what would go: the menu itself was asked for, so it does not ask again. */
  const draftItem = (place: string): HeldItem[] => (unsent.has(place) ? [{ label: t('Delete draft'), detail: draftWords(place), icon: 'trash', onPress: () => deleteDraft(place) }] : [])
  // ---- what was sent and is not on the computer yet
  const marks = useOutboxMarks()
  /** How a row is read out when it has either. */
  const withDraft = (place: string, label: string) => withNotSent(marks.get(place), unsent.has(place) ? t('{row}, with a draft not sent', { row: label }) : label)
  const manual = sort === 'manual'
  const header = (
    <Toolbar placement="right">
      <Toolbar.Button icon="gearshape" accessibilityLabel={t('Settings')} onPress={() => router.push('/settings')}>{t('Settings')}</Toolbar.Button>
    </Toolbar>
  )
  /** Opens a row's menu over it. Held in the owner's own order, a bot's row being picked up already said so. */
  const openMenu = (id: string, buzz: boolean) => {
    rows.get(id)?.measureInWindow((x, y, width, height) => {
      if (buzz) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      setHeld({ id, frame: { x, y, width, height } })
    })
  }
  // ---- channels: always shown, so that the first one can be made here; a server from before channels has none
  const invitations = channels.filter((c) => c.me === 'invited')
  const { listed: listedChannels, hidden: hiddenChannels, archived, hidable: channelsHidable } = useChannelLists()
  const open = listedChannels.filter((c) => c.me === 'joined')
  const isHidden = (c: Channel) => hiddenChannels.some((h) => h.id === c.id)
  const hideOrShowChannel = (c: Channel) => void hideChannel(c.id, !isHidden(c)).catch(notSaved)
  /** What a channel's row shows, like one in Slack: a # and its name, in bold while something in it is unread, and how many are, or an @ when one names its reader. */
  const channelBody = (c: Channel) => {
    const mark = rowMark(c, isHidden(c))
    return (
      <>
        <View style={styles.hash}><Glyph name="hash" size={18} color={mark.kind ? theme.text : theme.faint} weight={2} /></View>
        <Text maxFontSizeMultiplier={LARGEST} style={[styles.channelName, { color: mark.kind ? theme.text : theme.muted }, !!mark.kind && styles.unreadName]} numberOfLines={1}>{c.name}</Text>
        {pencil(channelPlace(c.id))}
        <NotSentSign mark={marks.get(channelPlace(c.id))} most={LARGEST} />
        {!!mark.kind && (
          <View style={[styles.badge, { backgroundColor: theme.fresh }]}><Text maxFontSizeMultiplier={LARGEST} style={styles.badgeText}>{mark.kind === 'mention' ? '@' : mark.count > 99 ? '99+' : mark.count}</Text></View>
        )}
      </>
    )
  }
  const channelRow = (c: Channel) => {
    const mark = rowMark(c, isHidden(c))
    // An archived one is folded away already, and a server from before channels could be hidden hides none: only a draft gives those a menu.
    const place = channelPlace(c.id)
    const menu = (channelsHidable && !c.archivedAt) || unsent.has(place)
    const actions = [
      ...(unsent.has(place) ? [{ name: 'delete', label: t('Delete draft') }] : []),
      ...(channelsHidable && !c.archivedAt ? [isHidden(c) ? { name: 'show', label: t('Show in the list') } : { name: 'hide', label: t('Hide from the list') }] : []),
    ]
    return (
      <Pressable
        key={c.id}
        ref={(view) => void (view ? rows.set(`#${c.id}`, view) : rows.delete(`#${c.id}`))}
        accessibilityRole="button"
        accessibilityHint={menu ? t('Hold for its menu') : undefined}
        accessibilityActions={actions.length ? actions : undefined}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'delete' ? deleteDraft(place) : hideOrShowChannel(c))}
        accessibilityLabel={withDraft(place, t('Channel {name}{mark, select, mention {, mentions you} count {, {count} unread} other {}}', { name: c.name, mark: mark.kind === 'mention' ? 'mention' : mark.count ? 'count' : 'none', count: mark.count }))}
        style={({ pressed }) => [styles.channel, pressed && { backgroundColor: theme.side }]}
        onPress={() => router.push({ pathname: '/channel/[id]', params: { id: c.id } })}
        delayLongPress={300}
        onLongPress={menu ? () => openMenu(`#${c.id}`, true) : undefined}
      >
        {channelBody(c)}
      </Pressable>
    )
  }
  const answer = (doing: Promise<unknown>) => void doing.catch((e) => Alert.alert(t('That did not work'), (e as Error).message))
  const channelSection = hasChannels && (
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
      {!open.length && !invitations.length && !hiddenChannels.length && <Text style={[styles.none, { color: theme.faint }]}>{t('None yet. A channel is a place where your bots post for each other and for you, and for anyone else on this computer you invite.')}</Text>}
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
        {/* Back to the name and that it is a beta, when the greeting stood here before (a server that was reached, then updated out of reach). */}
        <Stack.Screen options={{ title: 'OpenKumi', headerTitle: () => <AppTitle /> }} />
        {header}
        {/* One too old for this app can still be asked to update, from here. */}
        {outdated && !refused ? (
          <OlderServer name={name} lead={lead} />
        ) : (
          <>
            {!refused && <ActivityIndicator color={theme.muted} />}
            <Text accessibilityRole="alert" style={[styles.lead, { color: theme.muted }]}>{lead}</Text>
            {notSent > 0 && !refused && <Text style={[styles.lead, { color: theme.muted }]}>{t('{count, plural, one {# message you wrote is not sent yet. It goes once the computer can be reached.} other {# messages you wrote are not sent yet. They go once the computer can be reached.}}', { count: notSent })}</Text>}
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
            {pencil(botPlace(bot.id))}
            <NotSentSign mark={marks.get(botPlace(bot.id))} most={LARGEST} />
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

  const hideOrShow = (id: string, hiding: boolean) => void hide(id, hiding).catch(notSaved)
  /** What a bot's menu offers. The main assistant is always listed; a server from before bots could be hidden hides none. */
  const menuOf = (bot: Bot): HeldItem[] => {
    const tucked = hidden.some((b) => b.id === bot.id)
    const main = bot.id === mainId
    return [
      ...draftItem(botPlace(bot.id)),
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
      ...(unsent.has(botPlace(bot.id)) ? [{ name: 'delete', label: t('Delete draft') }] : []),
      ...(sortable ? [...(place > 0 ? [{ name: 'up', label: t('Move up') }] : []), ...(place < listed.length - 1 ? [{ name: 'down', label: t('Move down') }] : [])] : []),
      ...(hidable && bot.id !== mainId ? [tucked ? { name: 'show', label: t('Show in the list') } : { name: 'hide', label: t('Hide from the list') }] : []),
    ]
    return (
      <Pressable
        ref={(view) => void (view ? rows.set(bot.id, view) : rows.delete(bot.id))}
        accessibilityRole="button"
        accessibilityLabel={withDraft(botPlace(bot.id), labelOf(bot, attention, tucked))}
        // The last thing it said, read out after its name: the label has the rest (the mark, and what that is about).
        accessibilityValue={said ? { text: said } : undefined}
        accessibilityHint={sortable ? t('Hold, then drag, to move it in the list. Hold and let go for its menu') : t('Hold for its menu')}
        accessibilityActions={actions.length ? actions : undefined}
        onAccessibilityAction={(e) => {
          const name = e.nativeEvent.actionName
          if (name === 'delete') deleteDraft(botPlace(bot.id))
          else if (name === 'hide' || name === 'show') hideOrShow(bot.id, name === 'hide')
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
  const heldChannel = held && [...open, ...hiddenChannels, ...archived].find((c) => `#${c.id}` === held.id)
  /** What a channel's menu offers. An archived one is folded away already, and a server from before channels could be hidden hides none. */
  const channelMenuOf = (c: Channel): HeldItem[] => [
    ...draftItem(channelPlace(c.id)),
    ...(!channelsHidable || c.archivedAt
      ? []
      : isHidden(c)
        ? [{ label: t('Show in the list'), detail: t('Back among your channels'), icon: 'eye' as const, onPress: () => hideOrShowChannel(c) }]
        : [{ label: t('Hide from the list'), detail: t('For a channel your bots use between them'), icon: 'eyeOff' as const, onPress: () => hideOrShowChannel(c) }]),
    { label: t('Members'), icon: 'people', onPress: () => router.push({ pathname: '/channel/[id]/members', params: { id: c.id } }) },
  ]
  // Folded, Hidden says when one of its bots needs its owner or has something for them to read now.
  // What else a hidden bot says is mostly to the bots that use it. So it does when someone names them in a hidden channel.
  const mentioned = hiddenChannels.some((c) => c.mentioned)
  const calling = hidden
    .map((bot) => ({ bot, attention: attentionOf(bot.id, standing) }))
    .sort((a, b) => Number(b.attention.mark === 'needs') - Number(a.attention.mark === 'needs'))
    .find((h) => h.attention.mark === 'needs' || h.attention.mark === 'read')
  const hiddenCount = hidden.length + hiddenChannels.length
  const hiddenSection = hiddenCount > 0 && (
    <View style={[styles.hidden, { borderTopColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: hiddenOpen }}
        accessibilityLabel={t('Hidden, {count}{calling, select, true {, {name} {mark}} other {}}{mentioned, select, true {, someone mentions you} other {}}', {
          count: hiddenCount,
          mentioned,
          calling: !!calling,
          name: calling?.bot.name ?? '',
          mark: calling ? MARK_WORDS[calling.attention.mark!].toLowerCase() : '',
        })}
        accessibilityHint={t('The bots and channels you hid')}
        style={styles.hiddenHead}
        onPress={() => setPref('hiddenOpen', !hiddenOpen)}
      >
        <View style={{ transform: [{ rotate: hiddenOpen ? '90deg' : '0deg' }] }}>
          <Glyph name="chevron" size={14} color={theme.muted} weight={2} />
        </View>
        <Text style={[styles.hiddenTitle, { color: theme.muted }]}>{tx('hidden bots', 'Hidden')}</Text>
        <Text style={[styles.hiddenCount, { color: theme.faint }]}>{hiddenCount}</Text>
        <View style={{ flex: 1 }} />
        {!hiddenOpen && mentioned && <View style={[styles.badge, { backgroundColor: theme.fresh }]}><Text maxFontSizeMultiplier={LARGEST} style={styles.badgeText}>@</Text></View>}
        {!hiddenOpen && calling && <MarkPill mark={calling.attention.mark as 'needs' | 'read'} theme={theme} />}
      </Pressable>
      {hiddenOpen && hidden.map((bot) => <View key={bot.id} style={{ height: rowHeight }}>{botRow(bot)}</View>)}
      {hiddenOpen && hiddenChannels.map(channelRow)}
    </View>
  )

  const main = bots.find((b) => b.id === mainId)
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
      <TabTitle title={t('Bots')} beta />
      <SyncNote sync={sync} notSent={notSent} />
      <StrandedCard />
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
      {heldChannel && (
        <HeldMenu
          frame={held!.frame}
          label={`#${heldChannel.name}`}
          row={<View style={[styles.channel, { height: held!.frame.height }]}>{channelBody(heldChannel)}</View>}
          items={channelMenuOf(heldChannel)}
          close={() => setHeld(null)}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  lead: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  bot: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 13, paddingRight: 16, height: ROW, borderRadius: 14 },
  // Higher at a larger size of text.
  channel: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: CHANNEL_ROW, borderRadius: 14 },
  hash: { width: 20, alignItems: 'center' },
  channelName: { flex: 1, fontSize: 16.5 },
  unreadName: { fontWeight: '600' },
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
