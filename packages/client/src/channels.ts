// Channels, as both apps show them: places on the computer where people and their bots post
// messages and files (apps/server/src/channels.ts). A channel has no model and is not a bot. Only a
// bot's owner can ask it to do something there, by mentioning it; mentioning anyone else's bot
// only points at it. Nothing posted is ever taken away: a channel can only be archived.
import { useEffect } from 'react'
import type { Bot, Channel, ChannelAuthor, ChannelBot, ChannelFile, ChannelFileEntry, ChannelFileVersion, ChannelMention, ChannelMessage, PersonCard } from '@openkumi/shared'
import { api, dropChannel, putChannel, putChannelMessage, putPeople, request, serverFile, setChannelMessages, stateNow, useStore } from './store'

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
  if (author.kind === 'person') return author.person === me ? 'You' : personName(people, author.person)
  return botOf(channel, author.owner, author.botId)?.name ?? author.botId
}

/** Whose a bot is, as its card says under its name: "yours", or "Diana's". */
export const ownerWord = (owner: string, me: string, people: PersonCard[]) => (owner === me ? 'yours' : `${personName(people, owner)}'s`)

/** Who asked a bot for what it posted, in words: "Asked by you", "Asked by Juan", or "From an automation". */
export function askedWords(message: ChannelMessage, me: string, people: PersonCard[]): string {
  if (!message.asked) return ''
  if (message.asked.via === 'automation') return 'From an automation'
  return message.asked.by === me ? 'Asked by you' : `Asked by ${personName(people, message.asked.by)}`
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
    { title: `Your bots in #${channel.name}`, choices: mineIn.map((b): MentionChoice => ({ mention: { kind: 'bot', owner: me, botId: b.id }, label: b.name, hint: 'will start working', wakes: true, off: false, bot: b })) },
    { title: 'Your other bots', choices: mineOut.map((b): MentionChoice => ({ mention: { kind: 'bot', owner: me, botId: b.id }, label: b.name, hint: 'add to channel', wakes: true, off: false, adds: true, bot: b })) },
    { title: 'People', choices: others.map((p): MentionChoice => ({ mention: { kind: 'person', person: p.person }, label: personName(people, p.person), hint: 'gets a notification', wakes: false, off: false })) },
    ...[...new Set(theirBots.map((b) => b.owner))].map((owner) => ({
      title: `${personName(people, owner)}'s bots`,
      choices: theirBots.filter((b) => b.owner === owner).map((b): MentionChoice => ({ mention: { kind: 'bot', owner, botId: b.id }, label: b.name, hint: `only ${personName(people, owner)} can ask it`, wakes: false, off: true, bot: b })),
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

/** What a channel row says beside its name: an @ for a mention, a count of unread, nothing. */
export function rowMark(channel: Channel): { kind: 'mention' | 'count' | 'invited' | null; count: number } {
  if (channel.me === 'invited') return { kind: 'invited', count: 0 }
  if (channel.mentioned) return { kind: 'mention', count: channel.unread }
  if (channel.unread) return { kind: 'count', count: channel.unread }
  return { kind: null, count: 0 }
}

/** Notifications for mentions: one per channel whose unread messages name this person, for the window to hand to the computer. */
export function channelNotices(channels: Channel[], me: string, people: PersonCard[]): { id: string; title: string; body: string }[] {
  return channels
    .filter((c) => c.me === 'joined' && c.mentioned && c.mention)
    .map((c) => ({ id: `channel:${c.id}`, title: `${authorName(c, c.mention!.author, me, people)} in #${c.name}`, body: c.mention!.text.slice(0, 240) }))
}

// ---- a channel's messages

/** Fetches a channel's newest page, unless it is held already: it is kept current by events from then on. */
export async function openChannel(id: string): Promise<void> {
  if (stateNow().channelMessages[id]) return
  const page = await api<{ messages: ChannelMessage[]; more: boolean }>('GET', `${at(id)}/messages`)
  setChannelMessages(id, page.messages, page.more)
}

/** Fetches the page before the oldest held. Returns whether there are older ones still. */
export async function loadOlderMessages(id: string): Promise<boolean> {
  const held = stateNow().channelMessages[id] ?? []
  if (!held.length) return false
  const page = await api<{ messages: ChannelMessage[]; more: boolean }>('GET', `${at(id)}/messages?before=${held[0].id}`)
  const known = new Set(held.map((m) => m.id))
  setChannelMessages(id, [...page.messages.filter((m) => !known.has(m.id)), ...held], page.more)
  return page.more
}

/** The messages held of a channel, opened when a view shows it. Undefined until they come. */
export function useChannelMessages(id: string | undefined): ChannelMessage[] | undefined {
  const messages = useStore((s) => (id ? s.channelMessages[id] : undefined))
  const joined = useStore((s) => !!id && s.channels.some((c) => c.id === id && c.me === 'joined'))
  useEffect(() => {
    if (id && joined) void openChannel(id).catch(() => {})
  }, [id, joined])
  return messages
}
export const useOlderMessages = (id: string | undefined) => useStore((s) => (id ? !!s.channelOlder[id] : false))

/** Posts a message as this environment's person. Mentions of their own bots set those to work. */
export async function post(id: string, given: { text: string; mentions?: ChannelMention[]; files?: ChannelFile[] }): Promise<ChannelMessage> {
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

// ---- making and changing channels

export async function createChannel(given: { name: string; purpose?: string; invite?: string[]; bots?: string[] }): Promise<Channel> {
  const channel = await api<Channel>('POST', '/api/channels', given)
  putChannel(channel)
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

/** A file of a channel, as it is or at a version, as bytes. */
export async function fileBlob(id: string, path: string, version?: string): Promise<Blob> {
  const res = await request('GET', `${at(id)}/file?path=${encodeURIComponent(path)}${version ? `&version=${version}` : ''}`)
  return res.blob()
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
