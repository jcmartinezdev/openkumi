// A channel: a place on the computer where people and their bots post (@openkumi/client/channels).
// It has no model and is not a bot, so its composer has no model to choose. People post as
// themselves; bots post as cards that say whose they are and who asked. Mentioning a bot of one's
// own sets it to work; anyone else's is only named. Until its person has joined, it is an
// invitation; once it is archived, it is only read.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, AppState, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { LegendList, type LegendListRef } from '@legendapp/list/react-native'
import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TextInputWrapper } from 'expo-paste-input'
import type { ChannelFile, ChannelMention, ChannelMessage } from '@openkumi/shared'
import type { Picked } from '@openkumi/client/attachments'
import {
  type MentionChoice,
  addBot,
  completeMention,
  decline,
  join,
  keptMentions,
  loadOlderMessages,
  markSeen,
  mentionChoices,
  personName,
  post,
  setArchived,
  shareFile,
  typingMention,
  useChannel,
  useChannelMessages,
  useMe,
  useOlderMessages,
  usePeople,
} from '@openkumi/client/channels'
import { useStore } from '@openkumi/client/store'
import { locale, richText, t } from '@openkumi/client/i18n'
import { chooseFiles, pasteFiles } from '../../../src/Attachments'
import { BotPost, ChannelFileSheet, HashTile, MentionSheet, PersonAvatar, PersonPost, whoIsIn } from '../../../src/Channels'
import { Glyph } from '../../../src/icons'
import { Bobbing, BotHead } from '../../../src/Mascot'
import { useTextScale } from '../../../src/prefs'
import { ScreenTitle } from '../../../src/ScreenTitle'
import { type Theme, useTheme } from '../../../src/theme'

/** A file on its way into the channel's files from the composer, and what came of it. */
interface Going {
  key: string
  name: string
  file?: ChannelFile
  error?: string
}

/** Whether this screen is the one in front, in an app that is open: what is on it is then being read. */
function useInFront(): boolean {
  const focused = useIsFocused()
  const [active, setActive] = useState(AppState.currentState === 'active')
  useEffect(() => {
    const watching = AppState.addEventListener('change', (now) => setActive(now === 'active'))
    return () => watching.remove()
  }, [])
  return focused && active
}

/** Whether the keyboard is up, so the composer can drop the room it keeps for the home indicator. */
function useKeyboardUp() {
  const [up, setUp] = useState(false)
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardWillShow', () => setUp(true))
    const hidden = Keyboard.addListener('keyboardWillHide', () => setUp(false))
    return () => (shown.remove(), hidden.remove())
  }, [])
  return up
}

/** A day apart from the one before, said once above its first message. */
const dayOf = (at: number) => {
  const d = new Date(at)
  const today = new Date()
  const yesterday = new Date(Date.now() - 86_400_000)
  if (d.toDateString() === today.toDateString()) return t('Today')
  if (d.toDateString() === yesterday.toDateString()) return t('Yesterday')
  return d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })
}

type Row = { key: string; kind: 'day'; day: string } | { key: string; kind: 'message'; message: ChannelMessage }

export default function ChannelScreen() {
  const theme = useTheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const scale = useTextScale()
  const keyboard = useKeyboardUp()
  const { id } = useLocalSearchParams<{ id: string }>()
  const channel = useChannel(id)
  const messages = useChannelMessages(id)
  const older = useOlderMessages(id)
  const people = usePeople()
  const me = useMe()
  const bots = useStore((s) => s.bots)
  const threads = useStore((s) => s.threads)
  const loaded = useStore((s) => s.loaded)
  const connected = useStore((s) => s.connected)
  const list = useRef<LegendListRef>(null)
  const [text, setText] = useState('')
  const [mentions, setMentions] = useState<ChannelMention[]>([])
  const [going, setGoing] = useState<Going[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [sheet, setSheet] = useState(false)
  const [shown, setShown] = useState<ChannelFile | null>(null)
  const [busy, setBusy] = useState(false)

  // Read while it is in front: the server is told how far, so the mark goes on every device.
  const inFront = useInFront()
  const last = messages?.at(-1)?.id ?? 0
  useEffect(() => {
    if (!channel || channel.me !== 'joined' || !inFront || !connected || !last) return
    if (last > channel.readTo || channel.unread) void markSeen(channel.id, last)
  }, [channel?.id, channel?.readTo, channel?.unread, inFront, connected, last])

  const rows = useMemo(() => {
    const out: Row[] = []
    let day = ''
    for (const message of messages ?? []) {
      const d = dayOf(message.at)
      if (d !== day) out.push({ key: `day-${message.id}`, kind: 'day', day: (day = d) })
      out.push({ key: String(message.id), kind: 'message', message })
    }
    return out
  }, [messages])

  // Work the reader asked of their own bots here that is still going on.
  const working = threads.filter((t) => t.kind === 'channel' && t.channelId === id && t.status === 'running' && bots.some((b) => b.id === t.botId))

  const [fetchingOlder, setFetchingOlder] = useState(false)
  const fetching = useRef(false)
  const showOlder = () => {
    if (!older || fetching.current) return
    fetching.current = true
    setFetchingOlder(true)
    loadOlderMessages(id)
      .catch((e) => setError((e as Error).message))
      .finally(() => ((fetching.current = false), setFetchingOlder(false)))
  }

  if (!channel) {
    return (
      <View style={styles.center}>
        <ScreenTitle title={t('Channel')} />
        {loaded ? <Text style={[styles.lead, { color: theme.muted }]}>{t('This channel is no longer yours to see: you left it, or declined to join.')}</Text> : <ActivityIndicator color={theme.muted} />}
      </View>
    )
  }

  const act = (doing: Promise<unknown>) => {
    setBusy(true)
    doing.then(() => setError(''), (e) => setError((e as Error).message)).finally(() => setBusy(false))
  }

  // ---- an invitation: who asked, who is in it, and Join or Decline
  if (channel.me === 'invited') {
    const mine = channel.people.find((p) => p.person === me)
    return (
      <View style={[styles.center, { gap: 10 }]}>
        <ScreenTitle title={`# ${channel.name}`} subtitle={t('Invitation')} />
        <HashTile size={64} />
        <Text style={{ color: theme.text, fontSize: 24, fontWeight: '700' }}>{channel.name}</Text>
        {!!channel.purpose && <Text style={[styles.lead, { color: theme.muted }]}>{channel.purpose}</Text>}
        <View style={styles.chips}>
          {channel.people.filter((p) => p.state === 'joined').map((p) => (
            <View key={p.person} style={[styles.chip, { borderColor: theme.border }]}>
              <PersonAvatar person={p.person} people={people} size={20} />
              <Text style={{ color: theme.text, fontSize: 13.5 }}>{personName(people, p.person)}</Text>
            </View>
          ))}
          {channel.bots.filter((b) => !b.removedAt).map((b) => (
            <View key={`${b.owner}:${b.id}`} style={[styles.chip, { borderColor: theme.border }]}>
              <BotHead bot={b} size={20} />
              <Text style={{ color: theme.text, fontSize: 13.5 }}>{t('{bot}, {person}’s', { bot: b.name, person: personName(people, b.owner) })}</Text>
            </View>
          ))}
        </View>
        <View style={styles.answer}>
          <Pressable accessibilityRole="button" disabled={busy} style={[styles.big, { backgroundColor: theme.primary, opacity: busy ? 0.5 : 1 }]} onPress={() => act(join(channel.id))}>
            <Text style={{ color: theme.onPrimary, fontSize: 16, fontWeight: '600' }}>{t('Join #{channel}', { channel: channel.name })}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} style={[styles.big, { borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth }]} onPress={() => act(decline(channel.id).then(() => router.back()))}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '500' }}>{t('Decline')}</Text>
          </Pressable>
        </View>
        <Text style={[styles.small, { color: theme.faint }]}>
          {mine?.invitedBy
            ? t('{person} invited you. If you join, you see everything posted so far. Your bots join only when you add them.', { person: personName(people, mine.invitedBy) })
            : t('If you join, you see everything posted so far. Your bots join only when you add them.')}
        </Text>
        {!!error && <Text accessibilityRole="alert" style={[styles.small, { color: theme.err }]}>{error}</Text>}
      </View>
    )
  }

  // ---- the @ sheet: what is being typed after an @ narrows it
  const typed = typingMention(text)
  const groups = mentionChoices(channel, me, people, bots, typed ?? '')
  const pick = async (choice: MentionChoice) => {
    if (choice.off) return Alert.alert(t('Only {person} can ask {name}', { person: personName(people, choice.mention.kind === 'bot' ? choice.mention.owner : me), name: choice.label }), t('You can name it, and it reads the channel, but it works only when its owner asks.'), [{ text: t('Name it anyway'), onPress: () => put(choice) }, { text: t('Cancel'), style: 'cancel' }])
    if (choice.adds && choice.mention.kind === 'bot') {
      try {
        await addBot(channel.id, choice.mention.botId)
      } catch (e) {
        return setError((e as Error).message)
      }
    }
    put(choice)
  }
  const put = (choice: MentionChoice) => {
    setText((draft) => (typingMention(draft) !== null ? completeMention(draft, choice.label) : `${draft}${draft && !/\s$/.test(draft) ? ' ' : ''}@${choice.label} `))
    setMentions((had) => [...had.filter((m) => JSON.stringify(m) !== JSON.stringify(choice.mention)), choice.mention])
    setSheet(false)
  }

  // ---- files from the phone, into the channel's files as they are picked
  const addFiles = (picked: Picked[]) => {
    for (const file of picked) {
      const key = Math.random().toString(36).slice(2)
      setGoing((g) => [...g, { key, name: file.name }])
      void (async () => {
        try {
          const { body, name } = await file.read()
          const shared = await shareFile(channel.id, name, body)
          setGoing((g) => g.map((x) => (x.key === key ? { ...x, file: shared } : x)))
        } catch (e) {
          setGoing((g) => g.map((x) => (x.key === key ? { ...x, error: (e as Error).message } : x)))
        }
      })()
    }
  }
  const uploading = going.some((g) => !g.file && !g.error)
  const files = going.flatMap((g) => (g.file ? [g.file] : []))

  const send = async () => {
    const message = text.trim()
    if ((!message && !files.length) || uploading || !connected) return
    setSending(true)
    setError('')
    // Taken out of the composer at once, so whatever is typed while it goes stays. If it fails, it is put back in front of
    // whatever was written since, so neither is lost.
    const naming = keptMentions(channel, message, mentions, people)
    const wasGoing = going
    setText('')
    setMentions([])
    setGoing([])
    try {
      await post(channel.id, { text: message, mentions: naming, files })
      void list.current?.scrollToEnd({ animated: true })
    } catch (e) {
      setError((e as Error).message)
      setText((now) => (now ? `${text}\n\n${now}` : text))
      setMentions((now) => [...naming, ...now.filter((m) => !naming.some((n) => JSON.stringify(n) === JSON.stringify(m)))])
      setGoing((now) => [...wasGoing, ...now])
    }
    setSending(false)
  }

  const openChat = (botId: string) => router.push({ pathname: '/chat/[id]', params: { id: `bot:${botId}` } })
  const archived = !!channel.archivedAt

  const tail = (
    <View style={{ paddingBottom: 12 }}>
      {working.map((work) => {
        const bot = bots.find((b) => b.id === work.botId)
        return (
          <Pressable key={work.id} accessibilityRole="button" accessibilityHint={t('Opens the work in the bot’s chat')} style={styles.working} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: work.id } })}>
            <Bobbing><BotHead bot={bot} size={22} sign={false} /></Bobbing>
            <Text style={{ color: theme.muted, fontSize: 14, flexShrink: 1 }} numberOfLines={1}>
              {richText('<b>{name}</b> is working · asked by you', { name: bot?.name ?? t('Your bot'), b: (s) => <Text style={{ color: theme.text, fontWeight: '600' }}>{s}</Text> })}
            </Text>
          </Pressable>
        )
      })}
      {!!error && <Text accessibilityRole="alert" style={[styles.note, { color: theme.err }]}>{error}</Text>}
    </View>
  )

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
      <ScreenTitle title={`# ${channel.name}`} subtitle={archived ? t('Archived') : whoIsIn(channel, me, people)} buttons={2} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button icon="folder" accessibilityLabel={t('Files')} onPress={() => router.push({ pathname: '/channel/[id]/files', params: { id: channel.id } })}>{t('Files')}</Stack.Toolbar.Button>
        <Stack.Toolbar.Button icon="person.2" accessibilityLabel={t('Members')} onPress={() => router.push({ pathname: '/channel/[id]/members', params: { id: channel.id } })}>{t('Members')}</Stack.Toolbar.Button>
      </Stack.Toolbar>
      {!messages ? (
        <View style={styles.center}><ActivityIndicator color={theme.muted} /></View>
      ) : !messages.length ? (
        <View style={[styles.center, { gap: 8 }]}>
          <HashTile size={56} />
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '600' }}>#{channel.name}</Text>
          {!!channel.purpose && <Text style={[styles.lead, { color: theme.text }]}>{channel.purpose}</Text>}
          <Text style={[styles.lead, { color: theme.muted }]}>{t('Nothing posted yet. Mention one of your bots to have it do something here.')}</Text>
        </View>
      ) : (
        <LegendList
          ref={list}
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={({ item }) =>
            item.kind === 'day' ? (
              <Text style={[styles.day, { color: theme.faint }]}>{item.day}</Text>
            ) : item.message.author.kind === 'bot' ? (
              <BotPost channel={channel} message={item.message} people={people} me={me} scale={scale} open={setShown} openChat={openChat} />
            ) : (
              <PersonPost channel={channel} message={item.message} people={people} me={me} scale={scale} open={setShown} />
            )
          }
          extraData={`${theme.bg}-${scale}-${channel.bots.length}-${people.length}`}
          estimatedItemSize={72}
          recycleItems={false}
          initialScrollAtEnd
          maintainScrollAtEnd
          maintainVisibleContentPosition={{ data: true }}
          onStartReached={showOlder}
          ListHeaderComponent={
            older ? (
              <View style={styles.older}>
                {fetchingOlder ? <ActivityIndicator size="small" color={theme.muted} /> : <Pressable accessibilityRole="button" hitSlop={8} onPress={showOlder}><Text style={{ color: theme.faint, fontSize: 13 }}>{t('Show earlier messages')}</Text></Pressable>}
              </View>
            ) : undefined
          }
          ListFooterComponent={tail}
          contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 10 }}
          keyboardDismissMode="interactive"
        />
      )}
      {(!messages || !messages.length) && tail}
      <View style={[styles.dock, { paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 10) }]}>
        {sheet && !archived && <MentionSheet groups={groups} pick={(choice) => void pick(choice)} close={() => setSheet(false)} me={me} people={people} />}
        {archived ? (
          <Archived channelId={channel.id} by={channel.archivedBy && channel.archivedBy !== me ? personName(people, channel.archivedBy) : ''} byMe={!!channel.archivedBy && channel.archivedBy === me} at={channel.archivedAt!} theme={theme} onError={setError} />
        ) : (
          <View style={[styles.composer, { backgroundColor: theme.raised, borderColor: theme.border }]}>
            {going.length > 0 && (
              <View style={styles.going}>
                {going.map((g) => (
                  <View key={g.key} style={[styles.goingChip, { backgroundColor: theme.bubble }]}>
                    {!g.file && !g.error && <ActivityIndicator size="small" color={theme.muted} />}
                    <Text style={{ color: g.error ? theme.err : theme.text, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{g.error ? `${g.name}: ${g.error}` : g.name}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={t('Leave {name} out', { name: g.name })} hitSlop={8} onPress={() => setGoing((all) => all.filter((x) => x.key !== g.key))}>
                      <Glyph name="x" size={13} color={theme.muted} weight={2} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
            {/* Pictures pasted (a screenshot, a photo copied in Photos) are shared with the message. */}
            <TextInputWrapper onPaste={(pasted) => pasted.type === 'images' && pasteFiles(10 - going.length, pasted.uris, addFiles)}>
            <TextInput
              accessibilityLabel={t('Message')}
              style={[styles.input, { color: theme.text }]}
              value={text}
              onChangeText={(next) => {
                setText(next)
                // An @ typed opens the sheet; the word after it narrows it.
                if (typingMention(next) !== null && typingMention(text) === null) setSheet(true)
              }}
              placeholder={!connected ? t('Offline. You can send once the connection is back.') : t('Message #{channel}', { channel: channel.name })}
              placeholderTextColor={theme.faint}
              multiline
            />
            </TextInputWrapper>
            <View style={styles.bar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Share photos and files')}
                hitSlop={6}
                style={({ pressed }) => [styles.round, { borderColor: theme.border }, pressed && { backgroundColor: theme.bubble }]}
                onPress={() => chooseFiles(10 - going.length, addFiles)}
              >
                <Glyph name="plus" size={18} color={theme.text} weight={2} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Mention someone')}
                accessibilityHint={t('Your own bots start working when you mention them')}
                hitSlop={6}
                style={({ pressed }) => [styles.round, { borderColor: theme.border }, pressed && { backgroundColor: theme.bubble }]}
                onPress={() => setSheet(true)}
              >
                <Text style={{ color: theme.text, fontSize: 18, fontWeight: '500', marginTop: -2 }}>@</Text>
              </Pressable>
              <View style={{ flex: 1 }} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={!connected ? t('Send, once the connection is back') : uploading ? t('Send, once the files are shared') : t('Send')}
                disabled={sending || uploading || !connected || (!text.trim() && !files.length)}
                style={[styles.send, { backgroundColor: theme.primary, opacity: sending || uploading || !connected || (!text.trim() && !files.length) ? 0.35 : 1 }]}
                onPress={send}
              >
                <Glyph name="up" size={19} color={theme.onPrimary} weight={2.4} />
              </Pressable>
            </View>
          </View>
        )}
      </View>
      {shown && <ChannelFileSheet channel={channel} path={shown.path} version={shown.version} me={me} people={people} close={() => setShown(null)} />}
    </KeyboardAvoidingView>
  )
}

/** In place of the composer, once a channel is archived: who archived it (`byMe`: the reader), and a way to bring it back. */
function Archived({ channelId, by, byMe, at, theme, onError }: { channelId: string; by: string; byMe: boolean; at: number; theme: Theme; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false)
  const when = new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
  return (
    <View style={[styles.archived, { backgroundColor: theme.side, borderColor: theme.border }]}>
      <Glyph name="inbox" size={20} color={theme.muted} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 14.5, fontWeight: '600' }}>{byMe ? t('Archived by you on {when}', { when }) : by ? t('Archived by {person} on {when}', { person: by, when }) : t('Archived on {when}', { when })}</Text>
        <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 18 }}>{t('Messages and files stay. Nothing new can be posted.')}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        style={[styles.pill, { borderColor: theme.border, opacity: busy ? 0.5 : 1 }]}
        onPress={() => {
          setBusy(true)
          setArchived(channelId, false).catch((e) => onError((e as Error).message)).finally(() => setBusy(false))
        }}
      >
        <Text style={{ color: theme.text, fontSize: 13.5, fontWeight: '600' }}>{t('Unarchive')}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  lead: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  small: { fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginVertical: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 4, paddingRight: 10, paddingVertical: 3, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  answer: { alignSelf: 'stretch', gap: 10, marginTop: 6 },
  big: { height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  day: { alignSelf: 'center', fontSize: 12, paddingVertical: 6 },
  older: { alignItems: 'center', justifyContent: 'center', minHeight: 32 },
  working: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  note: { fontSize: 13, lineHeight: 18, paddingVertical: 6 },
  dock: { paddingHorizontal: 10, paddingTop: 6 },
  composer: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 26 },
  going: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12, paddingTop: 10 },
  goingChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, maxWidth: '100%' },
  input: { minHeight: 44, maxHeight: 160, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 4, fontSize: 17, lineHeight: 22 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 8, paddingBottom: 8 },
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  archived: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
  pill: { height: 32, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
})
