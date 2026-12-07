// The bots on the paired server. Each has one conversation, so a bot is a row, like a contact.
// Under them the channels this server's person is in, with the ones they are asked to join to
// answer there and the archived ones folded away; then, as at the bottom of the computer's sidebar,
// the automations. Settings is the gear.
// Their order is chosen from the arrows in the top bar; in the owner's own order, a bot that is
// held can be dragged to its place. Holding a bot opens its menu: hide it from the list (or show
// it again), or its settings; in the owner's own order, when it is let go without being moved.
// The bots their owner hid, ones they use through their other bots, are pinned at the foot of the
// screen under Hidden, folded away unless opened.
import { useRef, useState } from 'react'
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, type ViewInstance } from 'react-native'
import { Stack, useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Bot, BotSort, Channel } from '@openkumi/shared'
import { authorName, decline, join, personName, rowMark, useChannels, useHasChannels, useMe, usePeople } from '@openkumi/client/channels'
import { mainThread, useStore } from '@openkumi/client/store'
import { type Attention, MARK_WORDS, attentionOf } from '@openkumi/client/attention'
import { moment } from '@openkumi/client/automations'
import { BOT_SORTS, useBotOrder } from '@openkumi/client/bots'
import { useSync } from '@openkumi/client/sync'
import { Glyph } from '../src/icons'
import { setPref, usePrefs } from '../src/prefs'
import { forget, useSession } from '../src/session'
import { type RowHandle, SortableList } from '../src/SortableList'
import { SyncNote } from '../src/SyncNote'
import { type Theme, useTheme } from '../src/theme'
import { BotHead } from '../src/Mascot'
import { HashTile } from '../src/Channels'
import { type HeldFrame, type HeldItem, HeldMenu } from '../src/HeldMenu'
import { t, tx } from '@openkumi/client/i18n'

const ROW = 60
/** What each order of the bots does, said under its name where it is chosen. */
const SORT_HINTS: Record<BotSort, string> = {
  created: t('The oldest bot first'),
  recent: t('The one you last talked with first'),
  manual: t('Hold a bot, then drag it into place'),
}

function ago(time: number): string {
  const minutes = Math.floor((Date.now() - time) / 60_000)
  if (minutes < 1) return t('now')
  if (minutes < 60) return t('{minutes}m', { minutes })
  if (minutes < 60 * 24) return t('{hours}h', { hours: Math.floor(minutes / 60) })
  return t('{days}d', { days: Math.floor(minutes / (60 * 24)) })
}

/**
 * What a bot has for its owner, at the end of its row (@openkumi/client/attention): that it needs
 * them or has something to be read now, in words; that it is at work or failed; or when something
 * last happened in its conversation, with a dot before it when that is still to be read.
 */
function BotMark({ attention, at, theme }: { attention: Attention; at?: number; theme: Theme }) {
  switch (attention.mark) {
    case 'needs':
      return <View style={[styles.pill, { backgroundColor: theme.runTint }]}><Text style={[styles.pillText, { color: theme.runText }]}>{MARK_WORDS.needs}</Text></View>
    case 'read':
      return <View style={[styles.pill, { backgroundColor: theme.freshTint }]}><Text style={[styles.pillText, { color: theme.freshText }]}>{MARK_WORDS.read}</Text></View>
    case 'working':
      // Not in the colour of "needs you": at work is nothing to act on.
      return <ActivityIndicator size="small" color={theme.muted} />
    case 'failed':
      return <View style={[styles.dot, { backgroundColor: theme.err }]} />
    default:
      return at === undefined ? null : (
        <View style={styles.when}>
          {attention.mark === 'new' && <View style={[styles.dot, { backgroundColor: theme.fresh }]} />}
          <Text style={{ color: theme.faint, fontSize: 13 }}>{ago(at)}</Text>
        </View>
      )
  }
}

export default function Home() {
  const theme = useTheme()
  const router = useRouter()
  const { server } = useSession()
  const { bots, listed, hidden, sort, choosable, hidable, choose, move, hide } = useBotOrder()
  // The main assistant, which is always listed.
  const mainId = useStore((s) => s.bots[0]?.id)
  const { hiddenOpen } = usePrefs()
  const insets = useSafeAreaInsets()
  const threads = useStore((s) => s.threads)
  const browsers = useStore((s) => s.browsers)
  const queue = useStore((s) => s.queue)
  const loaded = useStore((s) => s.loaded)
  // Reconnecting, or catching up on what changed while the phone was away (at its owner's computer, say).
  const sync = useSync()
  const refused = useStore((s) => s.refused)
  const outdated = useStore((s) => s.outdated)
  const newer = useStore((s) => s.newer)
  const failures = useStore((s) => s.failures)
  const automations = useStore((s) => s.automations)
  const channels = useChannels()
  const people = usePeople()
  const me = useMe()
  const hasChannels = useHasChannels()
  const [archivedOpen, setArchivedOpen] = useState(false)
  // The bot whose menu is open, and where its row is; each row's view, to find where it is.
  const [held, setHeld] = useState<{ id: string; frame: HeldFrame } | null>(null)
  const rows = useRef(new Map<string, ViewInstance>()).current

  const unpair = () => Alert.alert(t('Unpair this phone?'), t('The phone forgets the server. To use it again, pair it again.'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Unpair'), style: 'destructive', onPress: () => void forget() }])
  const notSaved = (e: Error) => Alert.alert(t('Not saved'), e.message)
  const manual = sort === 'manual'
  const header = (
    <Stack.Toolbar placement="right">
      {loaded && !outdated && !newer && choosable && bots.length > 1 && (
        <Stack.Toolbar.Menu icon="arrow.up.arrow.down" title={t('Order of the bots')} accessibilityLabel={t('Order of the bots')}>
          {BOT_SORTS.map(([value, label]) => (
            <Stack.Toolbar.MenuAction key={value} isOn={sort === value} subtitle={SORT_HINTS[value]} onPress={() => void choose(value).catch(notSaved)}>
              {label}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
      )}
      <Stack.Toolbar.Button icon="gearshape" accessibilityLabel={t('Settings')} onPress={() => router.push('/settings')} />
    </Stack.Toolbar>
  )
  // The one that runs (or looks) soonest, for the line under Automations.
  const next = automations.reduce<number | null>((soonest, t) => (t.enabled && t.nextRunAt && (soonest === null || t.nextRunAt < soonest) ? t.nextRunAt : soonest), null)
  const scheduled = (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.bot, styles.automations, { borderTopColor: theme.border }, pressed && { backgroundColor: theme.side }]} onPress={() => router.push('/automations')}>
      <View style={styles.avatar}><Glyph name="clock" size={22} color={theme.muted} weight={1.7} /></View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: '500' }}>{t('Automations')}</Text>
        <Text style={{ color: theme.faint, fontSize: 13 }} numberOfLines={1}>{!automations.length ? t('None yet') : next ? t('Next {when}', { when: moment(next) }) : t('{count, plural, one {# paused or done} other {# paused or done}}', { count: automations.length })}</Text>
      </View>
      {automations.some((t) => t.lastStatus === 'running') && <ActivityIndicator size="small" color={theme.run} />}
    </Pressable>
  )

  // ---- channels: shown where someone else has bots on this computer too, or once there is one
  const showChannels = hasChannels && (people.length > 1 || channels.length > 0)
  const invitations = channels.filter((c) => c.me === 'invited')
  const open = channels.filter((c) => c.me === 'joined' && !c.archivedAt)
  const archived = channels.filter((c) => c.me === 'joined' && !!c.archivedAt)
  const channelRow = (c: Channel) => {
    const mark = rowMark(c)
    const preview = c.last ? `${authorName(c, c.last.author, me, people)}: ${c.last.text.replace(/\s+/g, ' ')}` : c.purpose
    const unread = mark.kind === 'count' || mark.kind === 'mention'
    return (
      <Pressable
        key={c.id}
        accessibilityRole="button"
        accessibilityLabel={t('Channel {name}{mark, select, mention {, mentions you} count {, {count} unread} other {}}', { name: c.name, mark: mark.kind === 'mention' ? 'mention' : mark.count ? 'count' : 'none', count: mark.count })}
        style={({ pressed }) => [styles.bot, pressed && { backgroundColor: theme.side }]}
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
        const by = c.people.find((p) => p.person === me)?.invitedBy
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
          : failures >= 2
            ? t('{name} cannot be reached. Check that this phone is on the same network, or, away from home, that it has an https address for it under Settings. Still trying…', { name })
            : t('Connecting…')
    return (
      <View style={styles.center}>
        {header}
        {!refused && <ActivityIndicator color={theme.muted} />}
        <Text accessibilityRole="alert" style={[styles.lead, { color: theme.muted }]}>{lead}</Text>
        {refused && (
          <Pressable accessibilityRole="button" style={[styles.unpair, { borderColor: theme.border }]} onPress={unpair}>
            <Text style={{ color: theme.err, fontSize: 16, fontWeight: '600' }}>{t('Unpair this phone')}</Text>
          </Pressable>
        )}
      </View>
    )
  }

  /** What a bot's row shows: its head, its name, why it needs its owner, and its mark. */
  const rowBody = (bot: Bot, tucked: boolean) => {
    const attention = attentionOf(bot.id, { threads, browsers, queue })
    return (
      <>
        <BotHead bot={bot} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.botName, { color: tucked ? theme.muted : theme.text }, tucked && styles.tuckedName]} numberOfLines={1}>{bot.name}</Text>
          {/* Why it needs its owner, or what there is to read, in the bot's own few words. */}
          {!!attention.reason && <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 17 }} numberOfLines={1}>{attention.reason}</Text>}
        </View>
        <BotMark attention={attention} at={mainThread(threads, bot.id)?.updatedAt} theme={theme} />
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
    const attention = attentionOf(bot.id, { threads, browsers, queue })
    // For VoiceOver, which cannot drag: a place up or down; and what the menu would hide or show.
    const actions = [
      ...(sortable ? [...(place > 0 ? [{ name: 'up', label: t('Move up') }] : []), ...(place < listed.length - 1 ? [{ name: 'down', label: t('Move down') }] : [])] : []),
      ...(hidable && bot.id !== mainId ? [tucked ? { name: 'show', label: t('Show in the list') } : { name: 'hide', label: t('Hide from the list') }] : []),
    ]
    return (
      <Pressable
        ref={(view) => void (view ? rows.set(bot.id, view) : rows.delete(bot.id))}
        accessibilityRole="button"
        accessibilityLabel={t('Conversation with {name}{hidden, select, true {, hidden} other {}}{marked, select, true {, {mark}} other {}}{why, select, true {: {reason}} other {}}', {
          name: bot.name,
          hidden: tucked,
          marked: !!attention.mark,
          mark: attention.mark ? MARK_WORDS[attention.mark].toLowerCase() : '',
          why: !!(attention.mark && attention.reason),
          reason: attention.reason ?? '',
        })}
        accessibilityHint={sortable ? t('Hold, then drag, to move it in the list. Hold and let go for its menu') : t('Hold for its menu')}
        accessibilityActions={actions.length ? actions : undefined}
        onAccessibilityAction={(e) => {
          const name = e.nativeEvent.actionName
          if (name === 'hide' || name === 'show') hideOrShow(bot.id, name === 'hide')
          else if (name === 'up' || name === 'down') void move(bot.id, place + (name === 'up' ? -1 : 1)).catch(notSaved)
        }}
        style={({ pressed }) => [styles.bot, pressed && { backgroundColor: theme.side }]}
        onPress={() => router.push({ pathname: '/chat/[id]', params: { id: `bot:${bot.id}` } })}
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
    .map((bot) => ({ bot, attention: attentionOf(bot.id, { threads, browsers, queue }) }))
    .sort((a, b) => Number(b.attention.mark === 'needs') - Number(a.attention.mark === 'needs'))
    .find((h) => h.attention.mark === 'needs' || h.attention.mark === 'read')
  const foot = hidden.length > 0 && (
    <View style={[styles.foot, { borderTopColor: theme.border, backgroundColor: theme.bg, paddingBottom: insets.bottom }]}>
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
        {!hiddenOpen && calling && <BotMark attention={calling.attention} theme={theme} />}
      </Pressable>
      {hiddenOpen && (
        // However many there are, the bots listed above keep their room.
        <ScrollView style={{ maxHeight: ROW * 3 }}>
          {hidden.map((bot) => <View key={bot.id} style={{ height: ROW }}>{botRow(bot)}</View>)}
        </ScrollView>
      )}
    </View>
  )

  return (
    <>
      {header}
      <SyncNote sync={sync} />
      <SortableList
        items={listed}
        rowHeight={ROW}
        sortable={manual}
        onMove={(id, to) => void move(id, to).catch(notSaved)}
        onHeld={(id) => openMenu(id, false)}
        liftedStyle={{ backgroundColor: theme.raised, borderRadius: 14 }}
        contentContainerStyle={{ paddingVertical: 8, paddingBottom: foot ? 16 : 40 }}
        renderRow={(bot, row) => botRow(bot, row)}
        empty={<Text style={[styles.lead, { color: theme.muted, padding: 24 }]}>{t('There are no bots on this server yet. Create one in the app on your computer.')}</Text>}
        footer={bots.length || channelSection ? <>{channelSection}{bots.length ? scheduled : null}</> : undefined}
      />
      {foot}
      {heldBot && (
        <HeldMenu
          frame={held!.frame}
          label={heldBot.name}
          row={<View style={styles.bot}>{rowBody(heldBot, hidden.some((b) => b.id === heldBot.id))}</View>}
          items={menuOf(heldBot)}
          close={() => setHeld(null)}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  lead: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  bot: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, height: ROW, borderRadius: 14 },
  avatar: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  botName: { fontSize: 17, fontWeight: '600' },
  tuckedName: { fontWeight: '500' },
  pill: { height: 24, paddingHorizontal: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontSize: 12.5, fontWeight: '600' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  when: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  automations: { height: 64, marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  unpair: { height: 46, paddingHorizontal: 22, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  foot: { borderTopWidth: StyleSheet.hairlineWidth },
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
