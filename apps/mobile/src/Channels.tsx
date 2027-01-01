// Channels on the phone (@openkumi/client/channels): the pieces the list of bots, a channel, its
// files and its members are drawn with. A channel is a place on the computer where people and
// their bots post; it has no model and is not a bot. People are a coloured circle with their
// initial, as on the computer; bots are their heads. What both post reads as one stream, as there
// (streamOf). Only a bot's owner can ask it, so the @ sheet greys everyone else's.
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Canvas, LinearGradient, Rect, vec } from '@shopify/react-native-skia'
import { Directory, File, Paths } from 'expo-file-system'
import type { Channel, ChannelFile, ChannelFileVersion, ChannelMessage, PersonCard } from '@openkumi/shared'
import { type MentionChoice, type StreamRow, askedWords, authorName, botOf, fileName, fileSource, fileText, fileVersions, inALine, lineWords, ownerWord, personName, readingMinutes, withMentions } from '@openkumi/client/channels'
import type { Shown } from '@openkumi/client/outbox'
import { serverOf, useServerFile } from '@openkumi/client/store'
import { type FileKind, kindOfFile } from '@openkumi/client/workspace'
import { cardTime } from '@openkumi/client/asks'
import { literalRanges, within } from '@openkumi/client/markdown'
import { KeptFiles, KeptWords } from './NotSent'
import { Glyph } from './icons'
import { BotHead, FaceHead } from './Mascot'
import { FileLinks, Markdown, type Mention, mentionLink } from './Markdown'
import { SelectableText } from './SelectableText'
import { LocalView, PhoneCard, PhoneTable } from './FilePreview'
import { Sheet } from './PageView'
import { type Theme, useTheme } from './theme'
import { t, tx } from '@openkumi/client/i18n'
import { DRAWS_DOCUMENTS, MONO } from './platform'

// ---- people and channels, as marks

/** A person's colour, from their name here, as the computer's switcher gives it. */
export function hueOf(name: string): number {
  let hue = 0
  for (const char of name) hue = (hue * 31 + char.charCodeAt(0)) % 360
  return hue
}

/** A person: a circle in their colour with the first letter of the name they are shown by. */
export function PersonAvatar({ person, people, size = 28 }: { person: string; people: PersonCard[]; size?: number }) {
  const shown = personName(people, person)
  return (
    <View accessible={false} style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: `hsl(${hueOf(person)}, 42%, 46%)` }]}>
      <Text style={{ color: '#fff', fontSize: Math.round(size * 0.42), fontWeight: '700' }}>{shown.slice(0, 1).toUpperCase()}</Text>
    </View>
  )
}

/** A channel's mark: a # on a rounded tile. */
export function HashTile({ size = 40 }: { size?: number }) {
  const theme = useTheme()
  return (
    <View accessible={false} style={[styles.hash, { width: size, height: size, borderRadius: size * 0.28, backgroundColor: theme.bubble }]}>
      <Text style={{ color: theme.muted, fontSize: size * 0.45, fontWeight: '700' }}>#</Text>
    </View>
  )
}

/** Who is in a channel, in a line under its name: "Juan, you and 2 bots". */
export function whoIsIn(channel: Channel, me: string, people: PersonCard[]): string {
  const joined = channel.people.filter((p) => p.state === 'joined')
  // The reader comes after the others, as one says it.
  const names = [...joined.filter((p) => p.person !== me).map((p) => personName(people, p.person)), ...joined.filter((p) => p.person === me).map(() => t('you'))]
  const bots = channel.bots.filter((b) => !b.removedAt).length
  const parts = bots ? [...names, t('{count, plural, one {# bot} other {# bots}}', { count: bots })] : names
  const line = parts.length > 1 ? t('{list} and {last}', { list: parts.slice(0, -1).join(', '), last: parts.at(-1) }) : (parts[0] ?? '')
  return line.slice(0, 1).toUpperCase() + line.slice(1)
}

// ---- messages

/** What a person wrote, as Markdown, with the people and bots it mentions drawn apart: a mention of the reader stands out more. */
export function MentionText({ channel, message, people, me }: { channel: Channel; message: Pick<ChannelMessage, 'text' | 'mentions'>; people: PersonCard[]; me: string }) {
  const { text, named } = useMemo(() => {
    const named: Mention[] = []
    // A name written in code or in a link's address is left as it is written.
    const literal = literalRanges(message.text, true)
    let at = 0
    const text = withMentions(channel, message, people)
      .map((part) => {
        const from = at
        at += part.text.length
        if (!part.mention || within(literal, from)) return part.text
        const mention = { text: part.text, mine: part.mention.kind === 'person' ? part.mention.person === me : part.mention.owner === me }
        named.push(mention)
        return mentionLink(named.length - 1, mention)
      })
      .join('')
    return { text, named }
  }, [channel, message, people, me])
  return <Markdown text={text} own mentions={named} />
}

/** A file that went with a message: its kind, name and where it is among the channel's files. Pressed, it is shown. */
export function FileChip({ file, open }: { file: ChannelFile; open: (file: ChannelFile) => void }) {
  const theme = useTheme()
  const folder = file.path.includes('/') ? `${file.path.slice(0, file.path.lastIndexOf('/'))}/` : t('files')
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('{name}, in {folder}', { name: fileName(file.path), folder })}
      onPress={() => open(file)}
      style={({ pressed }) => [styles.file, { borderColor: theme.border, backgroundColor: pressed ? theme.bubble : theme.bg }]}
    >
      <FileTag path={file.path} />
      <View style={{ flexShrink: 1 }}>
        <Text style={{ color: theme.text, fontSize: 14, fontWeight: '500' }} numberOfLines={1}>{fileName(file.path)}</Text>
        <Text style={{ color: theme.muted, fontSize: 12 }} numberOfLines={1}>{folder}</Text>
      </View>
    </Pressable>
  )
}

/** A file's kind as a small coloured tag: PDF in red, pictures in green, the rest in grey. */
export function FileTag({ path, size = 30 }: { path: string; size?: number }) {
  const ext = (/\.([a-z0-9]+)$/i.exec(path)?.[1] ?? '').toUpperCase().slice(0, 4)
  const kind = kindOfFile(path)
  const color = ext === 'PDF' ? '#e5484d' : kind === 'picture' ? '#2f9e6e' : kind === 'sound' || kind === 'video' ? '#7c5cff' : '#6e6e78'
  return (
    <View style={[styles.tag, { width: size * 0.82, height: size, backgroundColor: color }]}>
      <Text style={{ color: '#fff', fontSize: 8.5, fontWeight: '700' }}>{ext || t('FILE')}</Text>
    </View>
  )
}

/** How much of a long post is shown before it is asked for whole. Folded only when there is a good deal more. */
const FOLD = 230
const FADE = 56

/** A post's words, folded when they run long, so that one long post does not push the rest of the channel away. */
function Words({ text, whole, setWhole, children }: { text: string; whole: boolean; setWhole: (whole: boolean) => void; children: ReactNode }) {
  const theme = useTheme()
  const [size, setSize] = useState({ width: 0, height: 0 })
  const long = size.height > FOLD * 1.4
  const cut = long && !whole
  const minutes = readingMinutes(text)
  return (
    <View>
      <View style={cut && { height: FOLD, overflow: 'hidden' }}>
        {/* Taken out of the flow while it is cut: inside a box of a set height it would be measured as no taller than that. */}
        <View style={cut && styles.cutWords} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>{children}</View>
        {cut && (
          <View pointerEvents="none" accessibilityElementsHidden style={styles.fade}>
            <Canvas style={{ width: size.width, height: FADE }}>
              <Rect x={0} y={0} width={size.width} height={FADE}>
                <LinearGradient start={vec(0, 0)} end={vec(0, FADE)} colors={[theme.bg + '00', theme.bg]} />
              </Rect>
            </Canvas>
          </View>
        )}
      </View>
      {long && (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: whole }} hitSlop={8} style={styles.more} onPress={() => setWhole(!whole)}>
          <Text style={{ color: theme.muted, fontSize: 13.5, fontWeight: '600' }}>{whole ? t('Show less') : minutes ? t('Read the rest · {minutes} min', { minutes }) : t('Read the rest')}</Text>
          {!whole && <Glyph name="down" size={13} color={theme.muted} weight={2} />}
        </Pressable>
      )}
    </View>
  )
}

/**
 * One message, a person's or a bot's alike, on one edge: whose face it is, their name and the time,
 * what it answers, what it says and its files. Posted right after another of theirs (not `first`),
 * it goes without the face and the name. A bot of the reader's own opens its chat by its face, where
 * the work was done.
 */
export function ChannelPost({ channel, message, first, kept, foot, found, people, me, scale, whole, setWhole, open, openChat, answer, jump }: {
  channel: Channel
  message: ChannelMessage
  first: boolean
  /** One of the reader's that is not sent yet: how it stands. */
  kept?: Shown
  /** Under it, for one of those. */
  foot?: ReactNode
  /** Just looked for from an answer to it: marked for a moment. */
  found: boolean
  people: PersonCard[]
  me: string
  scale: number
  whole: boolean
  setWhole: (whole: boolean) => void
  open: (file: ChannelFile) => void
  openChat: (botId: string) => void
  /** Missing where nothing can be answered: an archived channel, an older server. */
  answer?: (message: ChannelMessage) => void
  jump: (id: number) => void
}) {
  const theme = useTheme()
  const { author, reply } = message
  const name = authorName(channel, author, me, people)
  const card = author.kind === 'bot' ? botOf(channel, author.owner, author.botId) : undefined
  const ownBot = author.kind === 'bot' && author.owner === me ? author.botId : ''
  const face = author.kind === 'person' ? <PersonAvatar person={author.person} people={people} size={34} /> : <FaceHead bot={card} size={34} />
  return (
    <View style={[styles.post, first && styles.postFirst]}>
      <View style={styles.postFace}>
        {first && (ownBot ? <Pressable accessibilityRole="link" accessibilityLabel={t('In {name}’s chat', { name })} hitSlop={6} onPress={() => openChat(ownBot)}>{face}</Pressable> : face)}
      </View>
      <View style={styles.postBody}>
        {first && (
          <View style={styles.postHead}>
            <Text style={{ color: theme.text, fontSize: 15 * scale, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>{name}</Text>
            {author.kind === 'bot' && !ownBot && <Text style={{ color: theme.muted, fontSize: 12.5 }}>{ownerWord(author.owner, me, people)}</Text>}
            <Text style={{ color: theme.faint, fontSize: 12.5, fontVariant: ['tabular-nums'] }}>{clockOf(kept?.message.at ?? message.at)}</Text>
            {message.asked?.via === 'automation' && <View accessible accessibilityRole="image" accessibilityLabel={askedWords(message, me, people)}><Glyph name="clock" size={12} color={theme.faint} weight={2} /></View>}
          </View>
        )}
        {reply && (
          <Pressable accessibilityRole="button" accessibilityHint={t('Shows the message it answers')} hitSlop={4} style={styles.reply} onPress={() => jump(reply.id)}>
            <Glyph name="undo" size={12} color={theme.faint} weight={2} />
            <Text style={{ color: theme.faint, fontSize: 13, flexShrink: 1 }} numberOfLines={1}><Text style={{ color: theme.muted, fontWeight: '600' }}>{authorName(channel, reply.author, me, people)}</Text> {inALine(reply.text)}</Text>
          </Pressable>
        )}
        {kept && !!message.text && <KeptWords shown={kept}><MentionText channel={channel} message={message} people={people} me={me} /></KeptWords>}
        {kept && <KeptFiles shown={kept} side="start" />}
        {!kept && !!message.text && (
          <Words text={message.text} whole={whole} setWhole={setWhole}>
            {author.kind === 'person' ? (
              <MentionText channel={channel} message={message} people={people} me={me} />
            ) : (
              // A link in it to a file is to the bot's own workspace, which is not this channel's: it opens nothing here.
              <View style={styles.mdEnd}><FileLinks.Provider value={null}><Markdown text={message.text} /></FileLinks.Provider></View>
            )}
          </Words>
        )}
        {message.files.length > 0 && <View style={styles.files}>{message.files.map((f) => <FileChip key={f.path} file={f} open={open} />)}</View>}
        {foot}
      </View>
      {answer && (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Reply to {name}', { name })} hitSlop={12} style={styles.answer} onPress={() => answer(message)}>
          <Glyph name="undo" size={15} color={theme.faint} weight={1.8} />
        </Pressable>
      )}
      {/* Over the post and not behind it, so that a folded one’s fade is tinted with the rest. */}
      {found && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 10, backgroundColor: theme.found }]} />}
    </View>
  )
}

/** The time of day something was posted; its day is said above it. */
const clockOf = (at: number) => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** A line across the messages: a day, and where what is new starts. */
export function StreamLine({ row }: { row: StreamRow & { kind: 'day' | 'new' } }) {
  const theme = useTheme()
  const rule = <View style={[styles.rule, { backgroundColor: row.fresh ? theme.fresh : theme.border }, !!row.fresh && { opacity: 0.4 }]} />
  return (
    <View style={styles.line}>
      {rule}
      <Text style={{ color: row.fresh ? theme.freshText : theme.faint, fontSize: 12.5, fontWeight: row.fresh ? '600' : '400' }}>{lineWords(row)}</Text>
      {rule}
    </View>
  )
}

// ---- the @ sheet

/**
 * Who can be mentioned, in a panel over the composer, in the order the computer shows it: the
 * reader's bots in the channel, which start working; their other bots, added when picked; the
 * people, who are notified; everyone else's bots, named only, greyed with whose they are. It sits
 * above the composer rather than over it, so what is typed after the @ stays in sight and narrows it.
 * With `several`, it stays for more than one to be picked: each is ticked, or taken out again, until Done.
 */
export function MentionSheet({ groups, pick, close, several, isTagged, me, people }: { groups: { title: string; choices: MentionChoice[] }[]; pick: (choice: MentionChoice) => void; close: () => void; several: boolean; isTagged: (choice: MentionChoice) => boolean; me: string; people: PersonCard[] }) {
  const theme = useTheme()
  return (
    <View style={[styles.sheetPane, { backgroundColor: theme.raised, borderColor: theme.border }]}>
      <View style={styles.sheetHead}>
        <Text accessibilityRole="header" style={[styles.sheetTitle, { color: theme.text }]}>{t('Mention')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={several ? t('Done') : t('Close')} hitSlop={10} onPress={close}>
          {several ? <Text style={{ color: theme.freshText, fontSize: 17, fontWeight: '600' }}>{t('Done')}</Text> : <Glyph name="x" size={16} color={theme.muted} weight={2} />}
        </Pressable>
      </View>
      <ScrollView style={{ maxHeight: 300, flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        {groups.map((group) => (
          <View key={group.title}>
            <Text style={[styles.sheetGroup, { color: theme.muted }]}>{group.title}</Text>
            {group.choices.map((choice) => (
              <Pressable
                key={choice.mention.kind === 'person' ? `p:${choice.mention.person}` : `b:${choice.mention.owner}:${choice.mention.botId}`}
                accessibilityRole="button"
                accessibilityLabel={`${choice.label}, ${choice.hint}`}
                accessibilityState={{ selected: isTagged(choice) }}
                style={({ pressed }) => [styles.choice, choice.off && { opacity: 0.5 }, pressed && { backgroundColor: theme.bubble }]}
                onPress={() => pick(choice)}
              >
                {choice.bot ? <BotHead bot={choice.bot} size={30} /> : <PersonAvatar person={choice.mention.kind === 'person' ? choice.mention.person : me} people={people} size={30} />}
                <Text style={{ flex: 1, color: theme.text, fontSize: 16 }} numberOfLines={1}>{choice.label}</Text>
                <Text style={{ color: theme.faint, fontSize: 13 }} numberOfLines={1}>{choice.hint}</Text>
                {several && <View style={[styles.tick, { borderColor: theme.faint }, isTagged(choice) && { borderColor: theme.fresh, backgroundColor: theme.fresh }]}>{isTagged(choice) && <Glyph name="check" size={13} color={theme.raised} weight={3.2} />}</View>}
              </Pressable>
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

// ---- a file of a channel, shown

/** The copies fetched into the caches, by key, and the ones being fetched. */
const fetching = new Map<string, Promise<{ uri: string; folder: string }>>()

const keyName = (text: string) => {
  let hash = 0
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0
  return `${(hash >>> 0).toString(36)}-${text.length}`
}

/** A file fetched into a folder of the caches of its own, with a page beside it for sound and video. */
async function fetchCopy(key: string, channelId: string, path: string, version: string, kind: FileKind): Promise<{ uri: string; folder: string }> {
  const folder = new Directory(Paths.cache, 'channel-files', keyName(key))
  const name = fileName(path).replace(/[/\\:]/g, '-') || 'file'
  const file = new File(folder, name)
  if (!file.exists) {
    if (folder.exists) folder.delete()
    folder.create({ intermediates: true })
    try {
      const { uri, headers } = await fileSource(channelId, path, version || undefined)
      await File.downloadFileAsync(uri, file, { headers })
    } catch (e) {
      if (folder.exists) folder.delete()
      throw e
    }
  }
  if (kind !== 'sound' && kind !== 'video') return { uri: file.uri, folder: folder.uri }
  const page = new File(folder, 'player.html')
  if (!page.exists) {
    const src = encodeURIComponent(name)
    const media = kind === 'video' ? `<video src="${src}" controls playsinline preload="metadata"></video>` : `<audio src="${src}" controls preload="metadata"></audio>`
    await page.write(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;height:100%;background:transparent}body{display:flex;align-items:center;justify-content:center}video{width:100%;max-height:100%;background:#000}audio{width:calc(100% - 32px)}</style>${media}`)
  }
  return { uri: page.uri, folder: folder.uri }
}

/** A file of a channel, at a version, fetched into the caches to be shown from there (a PDF, sound, video). */
function useChannelCopy(channelId: string, path: string, version: string, kind: FileKind, wanted: boolean) {
  const [got, setGot] = useState<{ key: string; uri: string; folder: string; error: string } | null>(null)
  const key = `${serverOf()}\n${channelId}\n${path}\n${version}`
  useEffect(() => {
    if (!wanted) return
    let current = true
    let job = fetching.get(key)
    if (!job) {
      job = fetchCopy(key, channelId, path, version, kind).finally(() => fetching.delete(key))
      fetching.set(key, job)
    }
    job.then(
      (copy) => current && setGot({ key, ...copy, error: '' }),
      (e) => current && setGot({ key, uri: '', folder: '', error: (e as Error).message }),
    )
    return () => {
      current = false
    }
  }, [key, kind, wanted])
  return got?.key === key ? got : null
}

/** When a version was shared, and by whom, in a line. */
function versionWords(version: ChannelFileVersion, channel: Channel, me: string, people: PersonCard[]): string {
  const by = !version.by ? '' : version.by.kind === 'person' ? (version.by.person === me ? t('You') : personName(people, version.by.person)) : `${channel.bots.find((b) => b.owner === (version.by as { owner: string }).owner && b.id === (version.by as { botId: string }).botId)?.name ?? t('A bot')}`
  return `${cardTime(version.at)}${by ? ` · ${by}` : ''}`
}

/**
 * A file of a channel, over the screen: as it is, or as it was at the version picked. Pictures,
 * PDFs, sound and video as themselves; Markdown drawn; tables as tables; other text as it is; a
 * card for the rest. Every version is listed above it, newest first: nothing is ever taken away.
 */
export function ChannelFileSheet({ channel, path, version: given, me, people, close }: { channel: Channel; path: string; version?: string; me: string; people: PersonCard[]; close: () => void }) {
  const theme = useTheme()
  const [versions, setVersions] = useState<ChannelFileVersion[] | null>(null)
  const [version, setVersion] = useState(given ?? '')
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState('')
  const kind = kindOfFile(path)
  const asText = kind === 'markdown' || kind === 'text' || kind === 'table' || kind === 'instructions'
  // The latest is fetched by its own version once the versions are known, so a copy kept from an older latest is never shown for it.
  const exact = version || versions?.[0]?.version || ''
  const picture = useServerFile(`/api/channels/${encodeURIComponent(channel.id)}/file?path=${encodeURIComponent(path)}${exact ? `&version=${exact}` : ''}`)
  const copy = useChannelCopy(channel.id, path, exact, kind, versions !== null && ((kind === 'pdf' && DRAWS_DOCUMENTS) || kind === 'sound' || kind === 'video'))
  useEffect(() => {
    let current = true
    // Without them the file is still shown, as it is now.
    fileVersions(channel.id, path).then((list) => current && setVersions(list), (e) => current && (setVersions([]), setError((e as Error).message)))
    return () => {
      current = false
    }
  }, [channel.id, path])
  useEffect(() => {
    if (!asText) return
    let current = true
    setText(null)
    fileText(channel.id, path, version || undefined).then((t) => current && setText(t), (e) => current && setError((e as Error).message))
    return () => {
      current = false
    }
  }, [channel.id, path, version, asText])
  const newest = versions?.[0]?.version
  const shown = version || newest || ''
  return (
    <Sheet title={fileName(path)} visible close={close}>
      {!!versions?.length && (
        <View style={[styles.versions, { borderBottomColor: theme.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 14 }}>
            {versions.map((v, i) => {
              const on = v.version === shown
              return (
                <Pressable
                  key={v.version}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setVersion(i === 0 ? '' : v.version)}
                  style={[styles.version, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.raised : 'transparent' }]}
                >
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: on ? '600' : '400' }}>{i === 0 ? tx('file version', 'Latest') : t('Version {number}', { number: versions.length - i })}</Text>
                  <Text style={{ color: theme.muted, fontSize: 12 }} numberOfLines={1}>{versionWords(v, channel, me, people)}</Text>
                </Pressable>
              )
            })}
          </ScrollView>
        </View>
      )}
      {!!error && <Text style={[styles.note, { color: theme.err }]}>{error}</Text>}
      {kind === 'picture' && picture && versions !== null ? (
        <ScrollView maximumZoomScale={4} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <Image accessibilityLabel={fileName(path)} source={{ uri: picture.uri, headers: picture.headers }} style={{ width: '100%', aspectRatio: 1 }} resizeMode="contain" />
        </ScrollView>
      ) : (kind === 'pdf' && DRAWS_DOCUMENTS) || kind === 'sound' || kind === 'video' ? (
        <LocalView copy={copy} label={fileName(path)} media={kind !== 'pdf'} />
      ) : asText ? (
        text === null ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={theme.muted} />
        ) : kind === 'table' ? (
          <ScrollView contentContainerStyle={{ padding: 16 }}><PhoneTable text={text} tabs={/\.tsv$/i.test(path)} /></ScrollView>
        ) : (
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            {kind === 'markdown' || kind === 'instructions' ? <FileLinks.Provider value={null}><Markdown text={text} /></FileLinks.Provider> : <Text selectable style={{ color: theme.text, fontFamily: MONO, fontSize: 13, lineHeight: 19 }}>{text}</Text>}
          </ScrollView>
        )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16 }}><PhoneCard path={path} size={0} note={t('The phone cannot show this kind of file. It is kept in the channel’s files on the computer.')} /></ScrollView>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  hash: { alignItems: 'center', justifyContent: 'center' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 7, paddingRight: 12, paddingVertical: 6, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignSelf: 'flex-start', maxWidth: '100%' },
  files: { gap: 6 },
  tag: { borderRadius: 4, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 3 },
  post: { flexDirection: 'row', gap: 11, paddingVertical: 3, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: 10 },
  postFirst: { marginTop: 12 },
  postFace: { width: 34, paddingTop: 2 },
  postBody: { flex: 1, minWidth: 0, gap: 4 },
  postHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: -2 },
  reply: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  answer: { width: 18, alignItems: 'center', paddingTop: 5 },
  more: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingVertical: 4 },
  cutWords: { position: 'absolute', top: 0, left: 0, right: 0 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 14, paddingBottom: 2 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  mdEnd: { marginBottom: -10 },
  // Gives way to the composer under it, where the keyboard leaves too little room for both.
  sheetPane: { flexShrink: 1, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingBottom: 8, marginBottom: 8, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 2 },
  sheetTitle: { fontSize: 17, fontWeight: '600' },
  sheetGroup: { fontSize: 13, fontWeight: '600', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 2 },
  tick: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 8 },
  versions: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  version: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, maxWidth: 220 },
  note: { fontSize: 14, lineHeight: 20, padding: 16 },
})
