// Channels, as both apps show them: places on the computer where people and their bots post
// messages and files (apps/server/src/channels.ts). A channel has no model and is not a bot. Only a
// bot's owner can ask it to do something there, by mentioning it; mentioning anyone else's bot
// only points at it. Nothing posted is ever taken away: a channel can only be archived.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Bot, Channel, ChannelAuthor, ChannelBot, ChannelFile, ChannelFileEntry, ChannelFileVersion, ChannelMention, ChannelMessage, PersonCard } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'
import { api, dropChannel, loadChannelPage, putChannel, putChannelMessage, putPeople, request, saveSettings, serverFile, stateNow, useStore } from './store'

const at = (id: string) => `/api/channels/${encodeURIComponent(id)}`

// ---- who is who

/** The name a person is shown by: the one they chose, or their name written as a name. */
export function personName(people: PersonCard[], name: string): string {
  return people.find((p) => p.name === name)?.display || name.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || name
}

/** A bot as a channel knows it, by its owner and id; a bot that left is still known, for its posts. */
export const botOf = (channel: Channel | undefined, owner: string, botId: string): ChannelBot | undefined => channel?.bots.find((b) => b.owner === owner && b.id === botId)

/** Who posted something, as the apps say it: "You", a person's name, or a bot's name. */
export function authorName(channel: Channel | undefined, author: ChannelAuthor, me: string, people: PersonCard[]): string {
  if (author.kind === 'person') return author.person === me ? t('You') : personName(people, author.person)
  return botOf(channel, author.owner, author.botId)?.name ?? author.botId
}

/** Whose a bot is, as its card says under its name: "yours", or "Diana's". */
export const ownerWord = (owner: string, me: string, people: PersonCard[]) => (owner === me ? t('yours') : t("{person}'s", { person: personName(people, owner) }))

/** Who asked a bot for what it posted, in words: "Asked by you", "Asked by Juan", or "From an automation". */
export function askedWords(message: ChannelMessage, me: string, people: PersonCard[]): string {
  if (!message.asked) return ''
  if (message.asked.via === 'automation') return t('From an automation')
  return message.asked.by === me ? t('Asked by you') : t('Asked by {person}', { person: personName(people, message.asked.by) })
}

/** What a mention is written as in the text: "@Juan", "@Family Manager". */
export function mentionText(channel: Channel | undefined, mention: ChannelMention, people: PersonCard[]): string {
  return '@' + (mention.kind === 'person' ? personName(people, mention.person) : (botOf(channel, mention.owner, mention.botId)?.name ?? mention.botId))
}

/** Whether a message names this person, or a bot of theirs. */
export const mentionsMe = (message: ChannelMessage, me: string) => message.mentions.some((m) => (m.kind === 'person' ? m.person === me : m.owner === me))

/**
 * A message's text cut into what is plain and what mentions someone, for the apps to draw the
 * mentions apart: each @name the message carries a mention for, found where it is written.
 */
export function withMentions(channel: Channel | undefined, message: Pick<ChannelMessage, 'text' | 'mentions'>, people: PersonCard[]): { text: string; mention?: ChannelMention }[] {
  const names = message.mentions.map((mention) => ({ mention, text: mentionText(channel, mention, people) })).sort((a, b) => b.text.length - a.text.length)
  const out: { text: string; mention?: ChannelMention }[] = []
  let rest = message.text
  while (rest) {
    let first = -1
    let found: (typeof names)[number] | undefined
    for (const n of names) {
      const i = rest.indexOf(n.text)
      if (i >= 0 && (first < 0 || i < first)) (first = i), (found = n)
    }
    if (!found) {
      out.push({ text: rest })
      break
    }
    if (first > 0) out.push({ text: rest.slice(0, first) })
    out.push({ text: found.text, mention: found.mention })
    rest = rest.slice(first + found.text.length)
  }
  return out
}

/** One choice in the @ menu. `wakes`: mentioning it sets it to work. `off`: it can be named, and that starts nothing. */
export interface MentionChoice {
  mention: ChannelMention
  label: string
  hint: string
  wakes: boolean
  off: boolean
  /** A bot of this person's that is not in the channel: choosing it adds it first. */
  adds?: boolean
  bot?: ChannelBot | Bot
}

/**
 * What the @ menu offers, in the order the mockups show it: this person's bots in the channel (they
 * start working), their other bots (added when picked), the people in it (they are notified), and
 * everyone else's bots (named only). `typed` narrows it to names that start with it.
 */
export function mentionChoices(channel: Channel, me: string, people: PersonCard[], ownBots: Bot[], typed = ''): { title: string; choices: MentionChoice[] }[] {
  const fits = (name: string) => !typed || name.toLowerCase().split(/\s+/).some((w) => w.startsWith(typed.toLowerCase())) || name.toLowerCase().startsWith(typed.toLowerCase())
  const present = channel.bots.filter((b) => !b.removedAt)
  const mineIn = present.filter((b) => b.owner === me && fits(b.name))
  const mineOut = channel.archivedAt ? [] : ownBots.filter((b) => !present.some((p) => p.owner === me && p.id === b.id) && fits(b.name))
  const others = channel.people.filter((p) => p.person !== me && (p.state === 'joined' || p.state === 'invited') && fits(personName(people, p.person)))
  const theirBots = present.filter((b) => b.owner !== me && fits(b.name))
  const groups = [
    { title: t('Your bots in #{channel}', { channel: channel.name }), choices: mineIn.map((b): MentionChoice => ({ mention: { kind: 'bot', owner: me, botId: b.id }, label: b.name, hint: t('will start working'), wakes: true, off: false, bot: b })) },
    { title: t('Your other bots'), choices: mineOut.map((b): MentionChoice => ({ mention: { kind: 'bot', owner: me, botId: b.id }, label: b.name, hint: t('add to channel'), wakes: true, off: false, adds: true, bot: b })) },
    { title: t('People'), choices: others.map((p): MentionChoice => ({ mention: { kind: 'person', person: p.person }, label: personName(people, p.person), hint: t('gets a notification'), wakes: false, off: false })) },
    ...[...new Set(theirBots.map((b) => b.owner))].map((owner) => ({
      title: t("{person}'s bots", { person: personName(people, owner) }),
      choices: theirBots
        .filter((b) => b.owner === owner)
        .map((b): MentionChoice => ({ mention: { kind: 'bot', owner, botId: b.id }, label: b.name, hint: t('only {person} can ask it', { person: personName(people, owner) }), wakes: false, off: true, bot: b })),
    })),
  ]
  return groups.filter((g) => g.choices.length)
}

/** The word being typed after an @ at the end of a draft, or null when there is none: what the @ menu narrows to. */
export function typingMention(draft: string): string | null {
  const m = /(?:^|\s)@([^\s@]{0,30})$/.exec(draft)
  return m ? m[1] : null
}

/** A draft with the @word being typed replaced by the chosen name, and a space after it. */
export const completeMention = (draft: string, label: string) => draft.replace(/@([^\s@]{0,30})$/, `@${label} `)

/** The mentions a draft still holds: those whose @name is in its text. */
export const keptMentions = (channel: Channel | undefined, draft: string, mentions: ChannelMention[], people: PersonCard[]) =>
  mentions.filter((m) => draft.includes(mentionText(channel, m, people)))

// ---- the list

/** The channels listed, as a view shows them: the newest activity first. */
export const useChannels = () => useStore((s) => s.channels)
export const usePeople = () => useStore((s) => s.people)
export const useChannel = (id: string | undefined) => useStore((s) => s.channels.find((c) => c.id === id))
/** Who this environment's person is (their name here), for "you" and "yours". */
export const useMe = () => useStore((s) => s.about?.person ?? '')
/** Whether the server keeps channels at all: one from before them sends none of this. */
export const useHasChannels = () => useStore((s) => s.loaded && Array.isArray((s as { people?: unknown }).people) && s.people.length > 0)

/** The channels as both apps list them: the open ones, with the invitations, the ones their person hid, and the archived ones. */
export function channelLists(channels: Channel[], hidden: string[] | undefined): { listed: Channel[]; hidden: Channel[]; archived: Channel[] } {
  // An invitation waits for an answer, and an archived channel has a place of its own: neither is hidden.
  const tucked = (c: Channel) => c.me === 'joined' && !!hidden?.includes(c.id)
  const open = channels.filter((c) => !c.archivedAt)
  return { listed: open.filter((c) => !tucked(c)), hidden: open.filter(tucked), archived: channels.filter((c) => c.archivedAt && c.me === 'joined') }
}

/** The channels in their lists, kept up to date; and whether the server can hide one: one from before that would not keep it. */
export function useChannelLists() {
  const channels = useChannels()
  const hiding = useStore((s) => s.settings.hiddenChannels)
  const hidable = useStore((s) => s.defaults.hiddenChannels !== undefined)
  const lists = useMemo(() => channelLists(channels, hiding), [channels, hiding])
  return { ...lists, hidable }
}

/** Hides a channel from this person's list, on every device, or lists it again. Nothing changes for the bots and people in it. */
export function hideChannel(id: string, hide: boolean): Promise<void> {
  const rest = (stateNow().settings.hiddenChannels ?? []).filter((other) => other !== id)
  return saveSettings({ hiddenChannels: hide ? [...rest, id] : rest })
}

/** What a channel row says beside its name: an @ for a mention, a count of unread, nothing. A hidden one's posts are not counted. */
export function rowMark(channel: Channel, hidden = false): { kind: 'mention' | 'count' | 'invited' | null; count: number } {
  if (channel.me === 'invited') return { kind: 'invited', count: 0 }
  if (channel.mentioned) return { kind: 'mention', count: channel.unread }
  if (channel.unread && !hidden) return { kind: 'count', count: channel.unread }
  return { kind: null, count: 0 }
}

/** Notifications for mentions: one per channel whose unread messages name this person, for the window to hand to the computer. */
export function channelNotices(channels: Channel[], me: string, people: PersonCard[]): { id: string; title: string; body: string }[] {
  return channels
    .filter((c) => c.me === 'joined' && c.mentioned && c.mention)
    .map((c) => ({ id: `channel:${c.id}`, title: t('{author} in #{channel}', { author: authorName(c, c.mention!.author, me, people), channel: c.name }), body: c.mention!.text.slice(0, 240) }))
}

// ---- a channel's messages

/** Fetches a channel's newest page, unless it is held already: it is kept current by events from then on. */
export async function openChannel(id: string): Promise<void> {
  if (stateNow().channelMessages[id]) return
  await loadChannelPage(id, `${at(id)}/messages`, { first: true })
}

/** Fetches the page before the oldest held. Returns whether there are older ones still. */
export async function loadOlderMessages(id: string): Promise<boolean> {
  const held = stateNow().channelMessages[id] ?? []
  if (!held.length) return false
  return loadChannelPage(id, `${at(id)}/messages?before=${held[0].id}`)
}

/** Fetches everything back to a message, for it to be shown. */
export async function loadBackTo(id: string, messageId: number): Promise<void> {
  while ((stateNow().channelMessages[id]?.[0]?.id ?? 0) > messageId && (await loadOlderMessages(id)));
}

/** The messages held of a channel, opened when a view shows it. Undefined until they come. */
export function useChannelMessages(id: string | undefined): ChannelMessage[] | undefined {
  const messages = useStore((s) => (id ? s.channelMessages[id] : undefined))
  const joined = useStore((s) => !!id && s.channels.some((c) => c.id === id && c.me === 'joined'))
  // Fetched again when what was held is let go: the connection came back to a server whose data started afresh.
  const gone = !messages
  useEffect(() => {
    if (id && joined && gone) void openChannel(id).catch(() => {})
  }, [id, joined, gone])
  return messages
}
export const useOlderMessages = (id: string | undefined) => useStore((s) => (id ? !!s.channelOlder[id] : false))

/** Posts a message as this environment's person. Mentions of their own bots set those to work. */
export async function post(id: string, given: { text: string; mentions?: ChannelMention[]; files?: ChannelFile[]; /** The message it answers. */ replyTo?: number }): Promise<ChannelMessage> {
  const message = await api<ChannelMessage>('POST', `${at(id)}/messages`, given)
  putChannelMessage(message)
  return message
}

/** Says how far this person has read: what an app with the channel in front of them tells the server. */
export async function markSeen(id: string, upTo: number) {
  const channel = stateNow().channels.find((c) => c.id === id)
  if (!channel || channel.me !== 'joined' || (upTo <= channel.readTo && !channel.unread)) return
  putChannel({ ...channel, readTo: Math.max(channel.readTo, upTo), unread: 0, mentioned: false, mention: null })
  await api('POST', `${at(id)}/seen`, { upTo }).catch(() => {})
}

// ---- the messages as one conversation, the same in both apps

/** Posts of one author this close together share one face and name. */
const TOGETHER = 10 * 60_000

const sameAuthor = (a: ChannelAuthor, b: ChannelAuthor) => (a.kind === 'person' ? b.kind === 'person' && a.person === b.person : b.kind === 'bot' && a.owner === b.owner && a.botId === b.botId)
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

/** Where what is new starts: after message `after`, and how many there were when the reader came. */
export interface NewFrom {
  after: number
  count: number
}

export type StreamRow =
  | { key: string; kind: 'day'; at: number; /** What is new starts with this day: how many. */ fresh: number }
  | { key: string; kind: 'new'; fresh: number }
  /** `first`: with its author's face and name; the ones after it, close together, go without. */
  | { key: string; kind: 'message'; message: ChannelMessage; first: boolean }

/**
 * A channel's messages as rows: each day said once, a line where what is new starts, and the posts
 * of one author close together under one name. `older` says there are messages before the ones held:
 * the line waits until it is known where it goes.
 */
export function streamOf(messages: ChannelMessage[], { newFrom = null, older = false }: { newFrom?: NewFrom | null; older?: boolean } = {}): StreamRow[] {
  const out: StreamRow[] = []
  let was: ChannelMessage | undefined
  let marked = !newFrom?.count || (older && !!messages.length && messages[0].id > newFrom.after)
  for (const message of messages) {
    const fresh = !marked && message.id > newFrom!.after ? newFrom!.count : 0
    if (fresh) marked = true
    const newDay = !was || !sameDay(was.at, message.at)
    if (newDay) out.push({ key: `day-${message.id}`, kind: 'day', at: message.at, fresh })
    else if (fresh) out.push({ key: `new-${message.id}`, kind: 'new', fresh })
    const follows =
      !newDay && !fresh && !!was && sameAuthor(was.author, message.author) && message.at - was.at < TOGETHER &&
      // One that answers something else, or that an automation posted and the one before not, says so beside its name.
      (!message.reply || message.reply.id === was.reply?.id) && (message.asked?.via === 'automation') === (was.asked?.via === 'automation')
    out.push({ key: String(message.id), kind: 'message', message, first: !follows })
    was = message
  }
  return out
}

/**
 * Where what is new to the reader starts in the channel they look at. It stays while they read,
 * though the messages count as read at once, and moves on when more comes while they are away:
 * `looking` is with the channel in front and the server connected. What came meanwhile may be known
 * only once they are back, in the same step as the connection is.
 */
export function useNewFrom(channel: Channel | undefined, looking: boolean): [NewFrom | null, () => void] {
  const now = (): NewFrom | null => (channel?.me === 'joined' && channel.unread ? { after: channel.readTo, count: channel.unread } : null)
  const [from, setFrom] = useState(now)
  // An app that opens on the channel knows it only once the server has answered: taken then, before it counts as read.
  const known = useRef(!!channel)
  if (!known.current && channel) {
    known.current = true
    setFrom(now())
  }
  const looked = useRef(looking)
  useEffect(() => {
    if (!(looking && looked.current) && channel?.unread) setFrom(now())
    looked.current = looking
  }, [looking, channel?.readTo, channel?.unread])
  return [from, () => setFrom(null)]
}

/** A day in the channel, as it is said above what was posted then. */
export function dayWords(at: number): string {
  const now = new Date()
  if (sameDay(at, now.getTime())) return t('Today')
  if (sameDay(at, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12).getTime())) return t('Yesterday')
  const date = new Date(at)
  return date.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

/** What a line across the messages says: the day, how many are new from there, or both. */
export function lineWords(row: StreamRow & { kind: 'day' | 'new' }): string {
  const fresh = row.fresh ? t('{count, plural, one {# new} other {# new}}', { count: row.fresh }) : ''
  return row.kind === 'new' ? fresh : [dayWords(row.at), fresh].filter(Boolean).join(' · ')
}

/** What the draft starts with when a message is answered: the name of the reader's own bot that wrote it, since a bot works only when it is named. Null for anyone else's. */
export function replyMention(channel: Channel, me: string, message: ChannelMessage): { mention: ChannelMention; label: string } | null {
  const author = message.author
  if (author.kind !== 'bot' || author.owner !== me) return null
  const bot = botOf(channel, author.owner, author.botId)
  return bot && !bot.removedAt ? { mention: { kind: 'bot', owner: me, botId: bot.id }, label: bot.name } : null
}

/** The draft once another message is answered, or none: led by that bot's name (`label`) in place of the one the last choice put there (`led`), with what was written after it kept. Named already, it stays as it is. */
export function leadWith(draft: string, led: string, label = ''): { text: string; led: string } {
  const words = led && draft.startsWith(led) ? draft.slice(led.length) : draft
  const lead = label && !words.includes(`@${label}`) ? `@${label} ` : ''
  return { text: lead + words, led: lead }
}

/** The words of a message in a line, for where one is named: Markdown's marks are left out. */
export const inALine = (text: string) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[-*+]\s+/, '')
    .replace(/(^|\s)(#{1,6}|>)\s+/g, '$1')
    .replace(/\*\*|~~|`+/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** How long a text takes to read, in minutes, said for the ones that take two or more; 0 for the rest. */
export function readingMinutes(text: string): number {
  const minutes = Math.round(text.split(/\s+/).filter(Boolean).length / 220)
  return minutes >= 2 ? minutes : 0
}

// ---- making and changing channels

/** Makes a channel, hidden from its maker's list from the start with `hide`. */
export async function createChannel({ hide, ...given }: { name: string; purpose?: string; invite?: string[]; bots?: string[]; hide?: boolean }): Promise<Channel> {
  const channel = await api<Channel>('POST', '/api/channels', given)
  putChannel(channel)
  // It is made either way: not hidden, it is listed, and can be hidden from there.
  if (hide) await hideChannel(channel.id, true).catch(() => {})
  return channel
}

export async function join(id: string): Promise<Channel> {
  const channel = await api<Channel>('POST', `${at(id)}/join`)
  putChannel(channel)
  return channel
}

export async function decline(id: string) {
  await api('POST', `${at(id)}/decline`)
  dropChannel(id)
}

export async function leave(id: string) {
  await api('POST', `${at(id)}/leave`)
  dropChannel(id)
}

export async function invite(id: string, person: string): Promise<Channel> {
  const channel = await api<Channel>('POST', `${at(id)}/invite`, { person })
  putChannel(channel)
  return channel
}

/** Archives a channel for everyone (read-only, kept whole), or brings it back. */
export async function setArchived(id: string, archived: boolean): Promise<Channel> {
  const channel = await api<Channel>('PATCH', at(id), { archived })
  putChannel(channel)
  return channel
}

export async function setPurpose(id: string, purpose: string): Promise<Channel> {
  const channel = await api<Channel>('PATCH', at(id), { purpose })
  putChannel(channel)
  return channel
}

/** Adds a bot of this person's to a channel, or takes it out. Only a bot's owner can. */
export async function addBot(id: string, botId: string): Promise<Channel> {
  const channel = await api<Channel>('PUT', `${at(id)}/bots/${encodeURIComponent(botId)}`)
  putChannel(channel)
  return channel
}
export async function removeBot(id: string, botId: string): Promise<Channel> {
  const channel = await api<Channel>('DELETE', `${at(id)}/bots/${encodeURIComponent(botId)}`)
  putChannel(channel)
  return channel
}

/** The channels a bot of this person's is in now. */
export const channelsOfBot = (channels: Channel[], me: string, botId: string) => channels.filter((c) => c.me === 'joined' && c.bots.some((b) => b.owner === me && b.id === botId && !b.removedAt))

// ---- files

export async function listFiles(id: string): Promise<ChannelFileEntry[]> {
  return (await api<{ entries: ChannelFileEntry[] }>('GET', `${at(id)}/files`)).entries
}

export async function fileVersions(id: string, path: string): Promise<ChannelFileVersion[]> {
  return (await api<{ versions: ChannelFileVersion[] }>('GET', `${at(id)}/file/versions?path=${encodeURIComponent(path)}`)).versions
}

/** A file's text, for the views that show text. */
export async function fileText(id: string, path: string, version?: string): Promise<string> {
  const res = await request('GET', `${at(id)}/file?path=${encodeURIComponent(path)}${version ? `&version=${version}` : ''}`)
  return res.text()
}

/** Where a file of a channel is, with the header that lets it in, for an app that downloads it outside fetch. */
export const fileSource = (id: string, path: string, version?: string) => serverFile(`${at(id)}/file?path=${encodeURIComponent(path)}${version ? `&version=${version}` : ''}`)

/** Shares a file from this person's device in a channel's files, at `path`: a new version when one is there. */
export async function shareFile(id: string, path: string, data: Blob | ArrayBuffer | Uint8Array): Promise<ChannelFile> {
  const res = await request('POST', `${at(id)}/files?path=${encodeURIComponent(path)}`, data as BodyInit, 'application/octet-stream')
  return res.json()
}

/** The folders of a channel's files, each with its files, in the order the list shows them. */
export function byFolder(entries: ChannelFileEntry[]): { folder: string; files: ChannelFileEntry[] }[] {
  const groups = new Map<string, ChannelFileEntry[]>()
  for (const entry of entries) {
    const folder = entry.path.includes('/') ? entry.path.slice(0, entry.path.lastIndexOf('/')) : ''
    groups.set(folder, [...(groups.get(folder) ?? []), entry])
  }
  return [...groups].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b))).map(([folder, files]) => ({ folder, files }))
}

/** A file's name without its folder. */
export const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

// ---- people

/** Sets the name this person is shown by in channels; empty goes back to their name. */
export async function setDisplayName(display: string): Promise<PersonCard[]> {
  const people = await api<PersonCard[]>('PATCH', '/api/people/me', { display })
  putPeople(people)
  return people
}
