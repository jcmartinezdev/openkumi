// A channel: a place on the computer where people and their bots post (@openkumi/client/channels).
// It has no model and is not a bot, so its composer has no model to choose. What
// people and bots post reads as one stream, and a message can say which one it answers. Mentioning a bot of one's
// own sets it to work; anyone else's is only named. Until its person has joined, it is an
// invitation; once it is archived, it is only read.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Alert, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native'
import { LegendList, type LegendListRef } from '@legendapp/list/react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TextInputWrapper } from 'expo-paste-input'
import type { ChannelFile, ChannelMessage } from '@openkumi/shared'
import { MAX, type Picked, addFiles, removeFile, sent, usePending } from '@openkumi/client/attachments'
import {
  type MentionChoice,
  type StreamRow,
  addBot,
  authorName,
  decline,
  fileName,
  inALine,
  join,
  loadBackTo,
  loadOlderMessages,
  markSeen,
  nameable,
  personName,
  replyMention,
  setArchived,
  sendingStarts,
  streamOf,
  useChannel,
  useChannelMessages,
  useMe,
  useMentionMenu,
  useNewFrom,
  useOlderMessages,
  usePeople,
} from '@openkumi/client/channels'
import { botById } from '@openkumi/client/bots'
import { useWriting, write, writingAt } from '@openkumi/client/drafts'
import { type Shown, beginChange, endChange, goingWith, keepToSend, saveChange, useOutbox } from '@openkumi/client/outbox'
import { changePlace, channelPlace } from '@openkumi/client/unsent'
import { type Draft, EMPTY, adopted, asSent, besideTag, brought, edited, leadWith, sameMention, tagged, inPieces, tagsOf, typedAt, unbegun, untagged } from '@openkumi/client/tags'
import { useStore } from '@openkumi/client/store'
import { locale, richText, t } from '@openkumi/client/i18n'
import { NotGoing, chooseFiles, pasteFiles } from '../../../src/Attachments'
import { useChatCamera } from '../../../src/ChatCamera'
import { ChannelFileSheet, ChannelPost, HashTile, MentionSheet, PersonAvatar, StreamLine, whoIsIn } from '../../../src/Channels'
import { ChangingHead, UnderKept } from '../../../src/NotSent'
import { Glyph } from '../../../src/icons'
import { Bobbing, BotHead } from '../../../src/Mascot'
import { useTextScale } from '../../../src/prefs'
import { ScreenTitle } from '../../../src/ScreenTitle'
import { type Theme, useTheme } from '../../../src/theme'
import { useInFront } from '../../../src/useInFront'
import { Toolbar } from '../../../src/Toolbar'
import { ANDROID, BAR, useKeyboardUp } from '../../../src/platform'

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
  // What is written here stays until it is sent, also when this is left, or the app closed: with who it
  // names, the message it answers, and the files that go with it, in the channel's files as they are picked.
  const home = channelPlace(id)
  // What was sent from here and is not in the channel yet. One of them can be changed: meanwhile the composer is
  // that message's, and what else was being written here is back after it.
  const notSent = useOutbox(home)
  const changing = notSent.some((s) => s.changing)
  const place = changing ? changePlace(home) : home
  const kept = useWriting(place)
  const { reply } = kept
  const going = usePending(place)
  const [error, setError] = useState('')
  const [shown, setShown] = useState<ChannelFile | null>(null)
  const [busy, setBusy] = useState(false)

  // Read while it is in front: the server is told how far, so the mark goes on every device.
  const inFront = useInFront()
  const [newFrom, clearNew] = useNewFrom(channel, inFront && connected)
  const last = messages?.at(-1)?.id ?? 0
  useEffect(() => {
    if (!channel || channel.me !== 'joined' || !inFront || !connected || !last) return
    if (last > channel.readTo || channel.unread) void markSeen(channel.id, last)
  }, [channel?.id, channel?.readTo, channel?.unread, inFront, connected, last])

  // What is not sent stands after all that was posted, whenever it was written.
  const rows = useMemo(() => {
    const posted = messages ?? []
    const from = posted.at(-1)?.at ?? 0
    return streamOf([...posted, ...notSent.map((s, i) => asPost(s, i, id, me, from))], { newFrom, older })
  }, [messages, newFrom, older, notSent, id, me])
  /** The long posts opened whole, kept here since a post scrolled away is taken down. */
  const [whole, setWhole] = useState<ReadonlySet<number>>(new Set())

  // Work the reader asked of their own bots here that is still going on.
  const working = threads.filter((t) => t.kind === 'channel' && t.channelId === id && t.status === 'running' && bots.some((b) => b.id === t.botId))

  // The message another one answers, brought into view and marked for a moment, fetched first when it is older than what is held.
  const [sought, setSought] = useState<{ id: number } | null>(null)
  const [found, setFound] = useState(0)
  useEffect(() => {
    if (!sought) return
    const at = rows.findIndex((row) => row.kind === 'message' && row.message.id === sought.id)
    if (at < 0) return
    void list.current?.scrollToIndex({ index: at, animated: true, viewPosition: 0.3 })
    setFound(sought.id)
    setSought(null)
  }, [sought, rows])
  useEffect(() => {
    if (!found) return
    const fade = setTimeout(() => setFound(0), 2400)
    return () => clearTimeout(fade)
  }, [found])
  const jump = (to: number) => {
    setSought({ id: to })
    loadBackTo(id, to).catch((e) => (setSought(null), setError((e as Error).message)))
  }

  // Who can be named here, and who is: by a tag, or by a whole name written by hand.
  const who = useMemo(() => (channel ? nameable(channel, me, people) : []), [channel, me, people])
  // In one from before, those it names are looked up again: a bot may have left the channel since.
  const draft = useMemo<Draft>(() => (kept.before && who.length ? brought(kept, who, (id) => botById(bots, id)?.id ?? id) : kept), [kept, who, bots])
  const { text } = draft
  const tags = useMemo(() => tagsOf(draft, who), [draft, who])
  /** The draft as it is by now, for what waits on the server before it changes it. */
  const latest = useRef(draft)
  latest.current = draft
  const setDraft = ({ text, tags }: Draft) => {
    latest.current = { text, tags }
    write(place, { text, tags, before: false })
  }
  // The @ sheet: open for the @ being written, wherever in the text it is; or from its button, to pick several.
  const [caret, setCaretState] = useState<number | null>(text ? null : 0)
  const cursor = useRef(caret)
  const setCaret = (at: number | null) => {
    cursor.current = at
    setCaretState(at)
  }
  const [several, setSeveral] = useState(false)
  /** The text field is being given other text than was typed in it: where its cursor says it is until then is not where it will be. */
  const settling = useRef(false)
  const { writing, groups, close } = useMentionMenu({ channel, me, people, ownBots: bots, draft, caret, several })
  const input = useRef<TextInputInstance>(null)
  /** Where the text field's cursor goes once it holds the text it was given: left to itself it keeps its distance from the end. */
  const goTo = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (goTo.current !== null) input.current?.setSelection(goTo.current, goTo.current)
    goTo.current = null
  }, [draft])
  const put = ({ caret: at, ...next }: Draft & { caret: number }) => {
    setDraft(next)
    setCaret(at)
    goTo.current = at
  }
  // What is being answered. One of the reader's own bots works only when it is named, so the draft starts with its name,
  // there to be taken out. It goes again with the answer, and the name of whoever is answered instead takes its place.
  const answer = (message: ChannelMessage | null) => {
    if (!channel) return
    const next = leadWith(latest.current, writingAt(place).led, message && replyMention(channel, me, people, message))
    write(place, { reply: message, led: next.led })
    put({ ...next.draft, caret: next.draft.text.length })
    if (message) input.current?.focus()
  }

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

  // Left in the middle of changing one that is not sent: it is as it was.
  useEffect(() => () => endChange(home), [home])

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

  // ---- the @ sheet
  const isTagged = (choice: MentionChoice) => tags.some((tag) => sameMention(tag.named.mention, choice.mention))
  const name = (choice: MentionChoice) => {
    const at = cursor.current ?? latest.current.text.length
    put(tagged(latest.current, (writing && typedAt(latest.current, at)?.from) ?? at, at, choice))
  }
  const pick = async (choice: MentionChoice) => {
    if (several && !writing?.typed && isTagged(choice)) return put(untagged({ ...latest.current, tags }, choice.mention, cursor.current ?? text.length))
    if (choice.off) return Alert.alert(t('Only {person} can ask {name}', { person: personName(people, choice.mention.kind === 'bot' ? choice.mention.owner : me), name: choice.label }), t('You can name it, and it reads the channel, but it works only when its owner asks.'), [{ text: t('Name it anyway'), onPress: () => name(choice) }, { text: t('Cancel'), style: 'cancel' }])
    if (choice.adds && choice.mention.kind === 'bot') {
      try {
        await addBot(channel.id, choice.mention.botId)
      } catch (e) {
        return setError((e as Error).message)
      }
    }
    name(choice)
  }
  /** Closes the sheet; an @ written for it, and nobody was picked for, goes when several were being picked. */
  const done = () => {
    close()
    if (several) put(unbegun(latest.current, cursor.current))
    setSeveral(false)
  }

  const addPicked = (picked: Picked[]) => addFiles(place, '', picked)
  // A photo is taken over the lower half of the channel, in the composer's place.
  const camera = useChatCamera(addPicked, () => input.current?.focus())
  // For any time: what cannot go yet is kept, and goes later.
  const canSend = !!text.trim() || goingWith(going).length > 0

  const send = () => {
    const was = writingAt(place)
    const { text: words, tags: named, mentions } = asSent(several ? unbegun(latest.current, cursor.current) : latest.current, who)
    const files = goingWith(was.files)
    if (!words && !files.length) return
    setError('')
    const message = { text: words, tags: named, mentions, files, reply: was.reply, led: was.led }
    setCaret(0)
    setSeveral(false)
    // Kept on the phone first, and only then out of the composer: nothing can come between that loses it.
    if (changing) return saveChange(home, message)
    keepToSend(home, channel.name, message)
    write(place, { reply: null, led: '' })
    // Emptied in the field as well: on the iPhone it otherwise stays as tall as the message was.
    input.current?.clear()
    setDraft(EMPTY)
    sent(place, files.map((f) => f.id))
    clearNew()
    setTimeout(() => void list.current?.scrollToEnd({ animated: true }), 50)
  }
  /** Takes one that is not sent back into the composer. */
  const change = (messageId: string) => {
    if (!beginChange(home, messageId)) return
    setSeveral(false)
    setCaret(null)
  }
  /** What the going of those that wait sets off: the reader's own bots they name start on it then. */
  const wakes = sendingStarts(notSent.filter((s) => s.standing !== 'refused').flatMap((s) => s.message.tags ?? []), people, 1)?.bots.map((n) => n.label) ?? []
  const then = wakes.length ? t('{count, plural, one {{name} starts on it then.} other {# bots start on it then.}}', { count: wakes.length, name: wakes[0] }) : undefined
  const keptOf = (row: StreamRow): Shown | undefined => (row.kind === 'message' && row.message.id < 0 ? notSent[-1 - row.message.id] : undefined)

  // Room for one name; more are counted.
  const starts = sendingStarts(tags, people, 1)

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
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={ANDROID ? undefined : 'padding'} keyboardVerticalOffset={insets.top + BAR}>
      <ScreenTitle title={`# ${channel.name}`} subtitle={archived ? t('Archived') : whoIsIn(channel, me, people)} buttons={2} />
      <Toolbar placement="right">
        <Toolbar.Button icon="folder" accessibilityLabel={t('Files')} onPress={() => router.push({ pathname: '/channel/[id]/files', params: { id: channel.id } })}>{t('Files')}</Toolbar.Button>
        <Toolbar.Button icon="person.2" accessibilityLabel={t('Members')} onPress={() => router.push({ pathname: '/channel/[id]/members', params: { id: channel.id } })}>{t('Members')}</Toolbar.Button>
      </Toolbar>
      {!messages && !notSent.length ? (
        <View style={styles.center}><ActivityIndicator color={theme.muted} /></View>
      ) : !messages?.length && !notSent.length ? (
        <View style={[styles.center, { gap: 8 }]}>
          <HashTile size={56} />
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '600' }}>#{channel.name}</Text>
          {!!channel.purpose && <Text style={[styles.lead, { color: theme.text }]}>{channel.purpose}</Text>}
          <Text style={[styles.lead, { color: theme.muted }]}>{t('Nothing posted yet. Mention one of your bots to have it do something here.')}</Text>
        </View>
      ) : (
        <LegendList
          ref={list}
          {...camera.behind}
          // The room the composer leaves, whatever it holds: only then does the @ sheet keep its height until there is none.
          style={{ flexBasis: 0 }}
          data={rows}
          // One that is not sent goes by its own name: its place among the others changes as they go.
          keyExtractor={(row) => keptOf(row)?.message.id ?? row.key}
          renderItem={({ item }) => {
            const kept = keptOf(item)
            return item.kind === 'message' ? (
              <ChannelPost
                channel={channel}
                message={item.message}
                first={item.first}
                kept={kept}
                foot={
                  kept && (
                    <UnderKept
                      place={home}
                      shown={kept}
                      among={notSent}
                      then={then}
                      why={archived ? (channel.archivedBy && channel.archivedBy !== me ? t('{person} archived this channel.', { person: personName(people, channel.archivedBy) }) : t('This channel is archived.')) : undefined}
                      change={archived ? undefined : () => change(kept.message.id)}
                    />
                  )
                }
                found={found === item.message.id}
                people={people}
                me={me}
                scale={scale}
                whole={whole.has(item.message.id)}
                setWhole={(on) => setWhole((had) => new Set(on ? [...had, item.message.id] : [...had].filter((x) => x !== item.message.id)))}
                open={setShown}
                openChat={openChat}
                answer={archived || !channel.replies || kept ? undefined : answer}
                jump={jump}
              />
            ) : (
              <StreamLine row={item} />
            )
          }}
          extraData={`${theme.bg}-${scale}-${channel.bots.length}-${people.length}-${found}-${[...whole].join()}-${archived}-${!!channel.replies}`}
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
          // With the keyboard up, a tap on what is under a message counts the first time.
          keyboardShouldPersistTaps="handled"
        />
      )}
      {!messages?.length && !notSent.length && tail}
      <View style={[styles.dock, { paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 10) }, camera.up && { display: 'none' }]}>
        {groups.length > 0 && !archived && <MentionSheet groups={groups} pick={(choice) => void pick(choice)} close={done} several={several} isTagged={isTagged} me={me} people={people} />}
        {archived ? (
          <Archived channelId={channel.id} by={channel.archivedBy && channel.archivedBy !== me ? personName(people, channel.archivedBy) : ''} byMe={!!channel.archivedBy && channel.archivedBy === me} at={channel.archivedAt!} theme={theme} onError={setError} />
        ) : (
          <View style={[styles.composer, { backgroundColor: theme.raised, borderColor: theme.border }]}>
            {changing && <ChangingHead leave={() => (endChange(home), setCaret(null))} />}
            {reply && (
              <View style={styles.answering}>
                <Glyph name="undo" size={13} color={theme.muted} weight={2} />
                <Text style={{ color: theme.muted, fontSize: 13.5, flex: 1 }} numberOfLines={1}>
                  {richText('Replying to <b>{name}</b>', { name: authorName(channel, reply.author, me, people), b: (s) => <Text style={{ color: theme.text, fontWeight: '600' }}>{s}</Text> })} {inALine(reply.text) || fileName(reply.files[0]?.path ?? '')}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel={t('Do not reply to it')} hitSlop={10} onPress={() => answer(null)}>
                  <Glyph name="x" size={14} color={theme.muted} weight={2} />
                </Pressable>
              </View>
            )}
            {going.length > 0 && (
              <View style={styles.going}>
                {going.map((g) => (
                  <View key={g.id} style={[styles.goingChip, { backgroundColor: theme.bubble }]}>
                    {!g.staged && !g.error && connected && <ActivityIndicator size="small" color={theme.muted} />}
                    <Text style={{ color: g.error ? theme.err : theme.text, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{g.error ? `${g.name}: ${g.error}` : g.name}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel={t('Leave {name} out', { name: g.name })} hitSlop={8} onPress={() => removeFile(place, g.id)}>
                      <Glyph name="x" size={13} color={theme.muted} weight={2} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
            <NotGoing place={place} botId="" files={going} />
            {/* Pictures pasted (a screenshot, a photo copied in Photos) are shared with the message. */}
            <TextInputWrapper onPaste={(pasted) => pasted.type === 'images' && pasteFiles(MAX - going.length, pasted.uris, addPicked)}>
            <TextInput
              // Another field for a message that is changed: one that is given other words is not made as high as they need.
              key={changing ? 'changing' : 'message'}
              autoFocus={changing}
              ref={input}
              accessibilityLabel={t('Message')}
              style={[styles.input, { color: theme.text }]}
              onChangeText={(next) => {
                const { caret: at, ...after } = edited(latest.current, next)
                settling.current = after.text !== next
                setDraft(adopted(after, who, at))
                setCaret(at)
                // Writing on, but not after an @, is done with picking.
                if (several && !typedAt(after, at)) setSeveral(false)
              }}
              onSelectionChange={({ nativeEvent: { selection } }) => {
                if (settling.current) return void (settling.current = false)
                if (selection.start !== selection.end) return setCaret(null)
                const was = cursor.current
                const now = selection.end
                setDraft(adopted(latest.current, who, now))
                // A tap can't put the cursor within a name, where writing on would undo it. One moved there a letter at a time stays.
                const at = was !== null && Math.abs(now - was) > 1 ? besideTag(latest.current, now) : now
                if (at !== now) input.current?.setSelection(at, at)
                setCaret(at)
              }}
              placeholder={!connected ? t('Offline. You can still write here.') : t('Message #{channel}', { channel: channel.name })}
              placeholderTextColor={theme.faint}
              multiline
            >
              {/* The names in it are coloured. A text field holds no faces: those are beside the send button. */}
              {tags.length ? inPieces(text, tags).map(({ words, tag }, i) => (tag ? <Text key={i} style={{ color: tag.named.off ? theme.muted : theme.freshText, fontWeight: '600' }}>{words}</Text> : words)) : text}
            </TextInput>
            </TextInputWrapper>
            <View style={styles.bar}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Share photos and files')}
                hitSlop={6}
                style={({ pressed }) => [styles.round, { borderColor: theme.border }, pressed && { backgroundColor: theme.bubble }]}
                onPress={() => chooseFiles(MAX - going.length, addPicked, camera.open)}
              >
                <Glyph name="plus" size={18} color={theme.text} weight={2} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Mention someone')}
                accessibilityHint={t('Your own bots start working when you mention them')}
                hitSlop={6}
                style={({ pressed }) => [styles.round, { borderColor: theme.border }, pressed && { backgroundColor: theme.bubble }]}
                accessibilityState={{ expanded: several }}
                onPress={() => (several ? done() : setSeveral(true))}
              >
                <Text style={{ color: theme.text, fontSize: 18, fontWeight: '500', marginTop: -2 }}>@</Text>
              </Pressable>
              <View style={styles.starts} accessibilityLiveRegion="polite">
                {starts?.bots.slice(0, 3).map((n, i) => <View key={JSON.stringify(n.mention)} style={i > 0 && { marginLeft: -11 }}><BotHead bot={n.bot} size={20} sign={false} /></View>)}
                {starts && <Text style={{ color: theme.muted, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{starts.words}</Text>}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Send')}
                disabled={!canSend}
                style={[styles.send, { backgroundColor: theme.primary, opacity: canSend ? 1 : 0.35 }]}
                onPress={send}
              >
                <Glyph name="up" size={19} color={theme.onPrimary} weight={2.4} />
              </Pressable>
            </View>
          </View>
        )}
      </View>
      {shown && <ChannelFileSheet channel={channel} path={shown.path} version={shown.version} me={me} people={people} close={() => setShown(null)} />}
      {camera.view}
    </KeyboardAvoidingView>
  )
}

/**
 * One that is not sent, as a post of its writer's, to stand among the others: the `i`th of them has
 * the id -1 - i, which no post has. It is as late as the last one posted (`from`), or later, so that
 * it stands under the day it is now, whenever it was written.
 */
const asPost = ({ message: m }: Shown, i: number, channelId: string, me: string, from: number): ChannelMessage => ({
  id: -1 - i,
  channelId,
  at: Math.max(m.at, from),
  author: { kind: 'person', person: me },
  text: m.text,
  files: [],
  mentions: m.mentions ?? [],
  ...(m.reply && { reply: { id: m.reply.id, author: m.reply.author, text: inALine(m.reply.text) } }),
})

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
  older: { alignItems: 'center', justifyContent: 'center', minHeight: 32 },
  working: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  note: { fontSize: 13, lineHeight: 18, paddingVertical: 6 },
  dock: { flexShrink: 1, paddingHorizontal: 10, paddingTop: 6 },
  composer: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 26 },
  answering: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 18, paddingRight: 16, paddingTop: 12 },
  going: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12, paddingTop: 10 },
  goingChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, maxWidth: '100%' },
  input: { minHeight: 44, maxHeight: 160, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 4, fontSize: 17, lineHeight: 22 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8, paddingRight: 8, paddingBottom: 8 },
  starts: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  round: { width: 36, height: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  archived: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
  pill: { height: 32, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
})
