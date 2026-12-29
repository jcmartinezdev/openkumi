// Channels on the phone (@openkumi/client/channels): the pieces the list of bots, a channel, its
// files and its members are drawn with. A channel is a place on the computer where people and
// their bots post; it has no model and is not a bot. People are a coloured circle with their
// initial, as on the computer; bots are their heads. A bot's post is a card that says whose bot it
// is and who asked it. Only a bot's owner can ask it, so the @ sheet greys everyone else's.
import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Directory, File, Paths } from 'expo-file-system'
import type { Channel, ChannelFile, ChannelFileVersion, ChannelMessage, PersonCard } from '@openkumi/shared'
import { type MentionChoice, askedWords, fileName, fileSource, fileText, fileVersions, ownerWord, personName, withMentions } from '@openkumi/client/channels'
import { serverOf, useServerFile } from '@openkumi/client/store'
import { type FileKind, kindOfFile } from '@openkumi/client/workspace'
import { cardTime } from '@openkumi/client/asks'
import { literalRanges, within } from '@openkumi/client/markdown'
import { Glyph } from './icons'
import { BotHead } from './Mascot'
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

/** Something a person posted. The reader's own is a bubble on the right, as in a bot's conversation; anyone else's has their circle and name. */
export function PersonPost({ channel, message, people, me, scale, open }: { channel: Channel; message: ChannelMessage; people: PersonCard[]; me: string; scale: number; open: (file: ChannelFile) => void }) {
  const theme = useTheme()
  const person = message.author.kind === 'person' ? message.author.person : ''
  const files = message.files.length > 0 && <View style={styles.files}>{message.files.map((f) => <FileChip key={f.path} file={f} open={open} />)}</View>
  if (person === me) {
    return (
      <View style={styles.mine}>
        {files}
        {!!message.text && (
          <View style={[styles.bubble, styles.mineBubble, { backgroundColor: theme.bubble }]}>
            <MentionText channel={channel} message={message} people={people} me={me} />
          </View>
        )}
        <Text style={[styles.time, { color: theme.faint }]}>{cardTime(message.at)}</Text>
      </View>
    )
  }
  return (
    <View style={styles.theirs}>
      <PersonAvatar person={person} people={people} size={26} />
      <View style={{ flexShrink: 1, gap: 3 }}>
        <Text style={{ color: theme.muted, fontSize: 12.5 }}>
          <Text style={{ color: theme.text, fontWeight: '600', fontSize: 13.5 }}>{personName(people, person)}</Text>  {cardTime(message.at)}
        </Text>
        {!!message.text && (
          <View style={[styles.bubble, styles.theirBubble, { backgroundColor: theme.bubble }]}>
            <MentionText channel={channel} message={message} people={people} me={me} />
          </View>
        )}
        {files}
      </View>
    </View>
  )
}

/**
 * Something a bot posted, as a card: its head, its name and whose it is, when; what it posted, as
 * Markdown; its files; who asked it, and for the reader's own bot, a way to its conversation, where
 * the work was done.
 */
export function BotPost({ channel, message, people, me, scale, open, openChat }: { channel: Channel; message: ChannelMessage; people: PersonCard[]; me: string; scale: number; open: (file: ChannelFile) => void; openChat: (botId: string) => void }) {
  const theme = useTheme()
  if (message.author.kind !== 'bot') return null
  const { owner, botId } = message.author
  const card = channel.bots.find((b) => b.owner === owner && b.id === botId)
  const name = card?.name ?? botId
  const asked = askedWords(message, me, people)
  const mine = owner === me
  return (
    <View style={[styles.card, { borderColor: theme.border, backgroundColor: theme.card }]}>
      <View style={[styles.cardHead, { borderBottomColor: theme.border, backgroundColor: theme.side }]}>
        <BotHead bot={card} size={22} />
        <Text style={{ color: theme.text, fontSize: 14 * scale, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>
          {name} <Text style={{ color: theme.muted, fontWeight: '400' }}>· {ownerWord(owner, me, people)}</Text>
        </Text>
        <View style={{ flex: 1 }} />
        <Text style={{ color: theme.faint, fontSize: 12, fontVariant: ['tabular-nums'] }}>{cardTime(message.at)}</Text>
      </View>
      <View style={styles.cardBody}>
        {/* A link in it to a file is to the bot's own workspace, which is not this channel's: it opens nothing here. */}
        {!!message.text && <View style={styles.mdEnd}><FileLinks.Provider value={null}><Markdown text={message.text} /></FileLinks.Provider></View>}
        {message.files.length > 0 && <View style={styles.files}>{message.files.map((f) => <FileChip key={f.path} file={f} open={open} />)}</View>}
      </View>
      {(!!asked || mine) && (
        <View style={[styles.cardFoot, { borderTopColor: theme.border }]}>
          <Text style={{ color: theme.muted, fontSize: 12.5 }}>{asked}</Text>
          <View style={{ flex: 1 }} />
          {mine && (
            <Pressable accessibilityRole="link" accessibilityLabel={t('In {name}’s chat', { name })} hitSlop={8} style={styles.footLink} onPress={() => openChat(botId)}>
              <Text style={{ color: theme.muted, fontSize: 12.5 }}>{t('In {name}’s chat', { name })}</Text>
              <Glyph name="chevron" size={13} color={theme.faint} />
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}

// ---- the @ sheet

/**
 * Who can be mentioned, in a panel over the composer, in the order the computer shows it: the
 * reader's bots in the channel, which start working; their other bots, added when picked; the
 * people, who are notified; everyone else's bots, named only, greyed with whose they are. It sits
 * above the composer rather than over it, so what is typed after the @ stays in sight and narrows it.
 */
export function MentionSheet({ groups, pick, close, me, people }: { groups: { title: string; choices: MentionChoice[] }[]; pick: (choice: MentionChoice) => void; close: () => void; me: string; people: PersonCard[] }) {
  const theme = useTheme()
  return (
    <View style={[styles.sheetPane, { backgroundColor: theme.raised, borderColor: theme.border }]}>
      <View style={styles.sheetHead}>
        <Text accessibilityRole="header" style={[styles.sheetTitle, { color: theme.text }]}>{t('Mention')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} hitSlop={10} onPress={close}>
          <Glyph name="x" size={16} color={theme.muted} weight={2} />
        </Pressable>
      </View>
      <ScrollView style={{ maxHeight: 300 }} keyboardShouldPersistTaps="handled">
        {!groups.length && <Text style={[styles.sheetHint, { color: theme.faint }]}>{t('Nobody in this channel goes by that name.')}</Text>}
        {groups.map((group) => (
          <View key={group.title}>
            <Text style={[styles.sheetGroup, { color: theme.muted }]}>{group.title}</Text>
            {group.choices.map((choice) => (
              <Pressable
                key={choice.mention.kind === 'person' ? `p:${choice.mention.person}` : `b:${choice.mention.owner}:${choice.mention.botId}`}
                accessibilityRole="button"
                accessibilityLabel={`${choice.label}, ${choice.hint}`}
                style={({ pressed }) => [styles.choice, choice.off && { opacity: 0.5 }, pressed && { backgroundColor: theme.bubble }]}
                onPress={() => pick(choice)}
              >
                {choice.bot ? <BotHead bot={choice.bot} size={30} /> : <PersonAvatar person={choice.mention.kind === 'person' ? choice.mention.person : me} people={people} size={30} />}
                <Text style={{ flex: 1, color: theme.text, fontSize: 16 }} numberOfLines={1}>{choice.label}</Text>
                <Text style={{ color: theme.faint, fontSize: 13 }} numberOfLines={1}>{choice.hint}</Text>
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
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '86%', marginVertical: 5, gap: 4 },
  theirs: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, maxWidth: '92%', marginVertical: 5 },
  bubble: { paddingHorizontal: 13, paddingVertical: 8 },
  mineBubble: { borderRadius: 18 },
  theirBubble: { borderRadius: 16, borderTopLeftRadius: 5, alignSelf: 'flex-start' },
  time: { fontSize: 11.5 },
  card: { marginVertical: 6, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, paddingRight: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  cardBody: { paddingHorizontal: 13, paddingTop: 9, paddingBottom: 11, gap: 8 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', minHeight: 34, paddingHorizontal: 13, borderTopWidth: StyleSheet.hairlineWidth },
  footLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  mdEnd: { marginBottom: -10 },
  sheetPane: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, paddingTop: 10, paddingBottom: 8, marginBottom: 8, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 2 },
  sheetTitle: { fontSize: 17, fontWeight: '600' },
  sheetGroup: { fontSize: 13, fontWeight: '600', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 2 },
  sheetHint: { fontSize: 14, paddingHorizontal: 18, paddingVertical: 12 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 8 },
  versions: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  version: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, maxWidth: 220 },
  note: { fontSize: 14, lineHeight: 20, padding: 16 },
})
