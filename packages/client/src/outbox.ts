// What was sent from the phone and has not arrived yet: pressing Send always works, also where the
// computer cannot be reached. Each message is kept on the phone (unsent.ts), also when the app is
// closed, and goes by itself once the computer can be reached and the app is open. Nothing here
// grows old. The server's side is apps/server/src/outbox.ts.
//
// The messages of one place (a bot's conversation, a thread, a channel) go in the order they were
// written, together: the bot reads them in one turn. Each has a name of its own, by which the server
// knows one it already has, so that one whose answer got lost is sent again and is there once. A
// server from before that is sent them one at a time, and is looked through first for one whose
// answer never came.
//
// Not being able to reach the computer is never a failure: the message waits. Only what the
// computer said no to is said to have failed, with what it said, and stays until its owner tries
// again, changes it or deletes it. The ones after it go on.
import { useMemo, useSyncExternalStore } from 'react'
import type { ChannelFile, ChannelMention, ChannelMessage, Item, Outbox, OutboxResult, OutboxTo, Queued, Thread, Unsent } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import { alsoHeldBy, deleteDraft, letGo, sendOne, takeBack } from './attachments'
import { botById } from './bots'
import { type Pending, type Writing, back, copies, packed, packedTags, placesWritten, write, writingAt } from './drafts'
import { modelGone, noModelReady } from './models'
import { ApiError, api, mainThread, onEnvironmentChange, onState, passing, putChannelMessage, stateNow } from './store'
import { type Tag, putBack } from './tags'
import { botPlace, changePlace, channelPlace, environmentNow, homeOf, placeNow, remembered, saveUnsentNow } from './unsent'

/** A message that was sent and has not arrived. */
export interface Kept {
  /** Its own name, which the server knows it by. */
  id: string
  text: string
  /** When it was written, by this device's clock. */
  at: number
  files: Pending[]
  /** In a conversation: what this device held of it then (Unsent.seen). */
  seen?: Unsent['seen']
  /** In a channel: whom it names, the message it answers, and what it takes to change it in the composer. */
  mentions?: ChannelMention[]
  reply?: ChannelMessage | null
  led?: string
  tags?: Tag[]
  /** The computer said no to it: why, in its words. */
  refused?: { why: NonNullable<OutboxResult['why']>; reason: string }
  /** It was on its way, and no answer came so far: it may be there. */
  tried?: Before
}

/** What was there before a message was sent, to find out later whether it got there all the same. */
interface Before {
  /** It went to a server that knows it by its name, and only has to be asked. An older one is looked through, by what follows. */
  named?: true
  /** The last thing the conversation or the channel had. */
  last: number
  /** How many messages like it waited for the bot. They come after `last` too, as they are let in. */
  same: number
  /** The files it went with, as the server calls them, which also tells two photos without a word apart. */
  files: string[]
}

interface Line {
  /** What the place is called, for when it is gone. */
  name: string
  messages: Kept[]
}

const lines = remembered<Line>('outbox', {
  outlives: true,
  save: ({ name, messages }) => (messages.length ? { name, messages: messages.map(({ files, tags, ...m }) => ({ ...m, ...(tags?.length && { tags: packedTags(tags) }), ...(files.length && { files: packed(files) }) })) } : null),
  load: ({ name = '', messages = [] }) => (messages.length ? { name, messages: messages.map((m: Kept) => ({ ...m, files: (m.files ?? []).map(back) })) } : null),
})

const at = (place: string) => lines.get(place)?.messages ?? NONE
const NONE: Kept[] = []
const find = (place: string, id: string) => at(place).find((m) => m.id === id)

function put(place: string, messages: Kept[], name = lines.get(place)?.name ?? '') {
  lines.set(place, messages.length ? { name, messages } : null)
}
const patch = (place: string, id: string, change: Partial<Kept>) => put(place, at(place).map((m) => (m.id === id ? { ...m, ...change } : m)))

// A file that is still on its way up as its message is sent is found here from then on.
alsoHeldBy({
  find(id) {
    for (const { messages } of lines.all().values()) for (const m of messages) for (const f of m.files) if (f.id === id) return f
    return undefined
  },
  patch(id, values) {
    for (const [place, { messages }] of lines.all()) {
      const m = messages.find((m) => m.files.some((f) => f.id === id))
      if (m) patch(place, m.id, { files: m.files.map((f) => (f.id === id ? { ...f, ...values } : f)) })
    }
  },
})

// ---- where a message goes

function goesTo(place: string): OutboxTo {
  const [kind, id] = [place.slice(0, place.indexOf(':')), place.slice(place.indexOf(':') + 1)]
  return kind === 'bot' || kind === 'channel' ? { kind, id } : { kind: 'thread', id: place }
}
/** The conversation messages to a bot or a thread go into, once there is one. */
function threadOf({ kind, id }: OutboxTo): Thread | undefined {
  const { threads } = stateNow()
  return kind === 'bot' ? mainThread(threads, id) : kind === 'thread' ? threads.find((t) => t.id === id) : undefined
}
/** Whether nothing could answer there now: no model is ready, or the bot's own is gone (models.ts). Sent, the message would only fail. */
function unanswerable(to: OutboxTo): boolean {
  const { providers, bots } = stateNow()
  if (to.kind === 'channel') return false
  const thread = threadOf(to)
  const bot = botById(bots, to.kind === 'bot' ? to.id : thread?.botId)
  return noModelReady(providers) || (!!bot && !!modelGone(bot, thread, providers))
}

/** Why nothing can be sent there any more, as far as is known here: a file says it without the words (the server says only that there is no such bot). */
function noLonger({ kind, id }: OutboxTo): 'gone' | 'archived' | undefined {
  const { bots, channels } = stateNow()
  if (kind === 'bot') return botById(bots, id) ? undefined : 'gone'
  const channel = kind === 'channel' ? channels.find((c) => c.id === id) : undefined
  return kind !== 'channel' ? undefined : !channel ? 'gone' : channel.archivedAt ? 'archived' : undefined
}

// ---- sending

/** As many as go in one go: as many as may wait for a bot. */
const MOST = 10
/** How long a message just written may take before it is said that it is not there yet: nearby it takes no time worth a word. */
const SLOW = 1500
/** How long until one is tried again that did not get through with the connection up, or that the server could not take then. */
const REST = { lost: 3_000, trouble: 30_000, full: 60_000 }
/** How long a message that arrived is still shown from here while the conversation does not have it yet. */
const LANDS = 8_000

/** The messages on their way now, and which photo or file of how many is going up. */
const going = new Map<string, { file?: { at: number; of: number } }>()
/** The places whose messages are on their way. */
const busy = new Set<string>()
/** The places that are left alone until a time, and the most that waited for the bot since, when that was why. */
const resting = new Map<string, { until: number; waiting?: number }>()
/** Messages that arrived, until the conversation shows them. */
let landing: { place: string; message: Kept; until: number }[] = []
/** The message whose owner is changing it, by place. It and the ones after it stay until they are done. */
const changing = new Map<string, string>()

const listeners = new Set<() => void>()
let version = 0
const changed = () => (version++, listeners.forEach((fn) => fn()))
lines.onChange(changed)
const soon = (ms: number, fn: () => void) => void setTimeout(fn, ms)

const waitingFor = (to: OutboxTo) => {
  const id = threadOf(to)?.id
  return id ? stateNow().queue.filter((w) => w.threadId === id).length : 0
}

/** The messages of a place that may go now, in order: up to one that is being changed. */
function ready(place: string): Kept[] {
  const stop = changing.get(place)
  const messages = at(place)
  const end = stop ? messages.findIndex((m) => m.id === stop) : -1
  return (end < 0 ? messages : messages.slice(0, end)).filter((m) => !m.refused).slice(0, MOST)
}

/** Sends what can go. Called whenever something changed that may let it. */
function nudge() {
  const all = lines.all()
  if (!all.size) return
  const { connected, syncing, loaded } = stateNow()
  if (loaded) leaveChanges()
  // Not before what changed while away is known: a bot may be gone, or called by another id.
  if (!connected || syncing || !loaded) return
  for (const place of all.keys()) {
    if (busy.has(place) || !ready(place).length) continue
    const rest = resting.get(place)
    const to = goesTo(place)
    if (rest && Date.now() < rest.until) {
      if (rest.waiting === undefined) continue
      // The computer may have said it was full before word of what waits there got here: fewer than the most there were since is fewer.
      const waiting = waitingFor(to)
      if (waiting >= rest.waiting) {
        rest.waiting = waiting
        continue
      }
    }
    if (unanswerable(to)) continue
    resting.delete(place)
    void deliver(place)
  }
}

/** The environment whose unfinished changes were looked at. */
let looked: string | null = null
/** A change that was under way as the app was closed is not gone on with: the message is as it was. */
function leaveChanges() {
  if (looked === environmentNow()) return
  looked = environmentNow()
  for (const place of placesWritten()) if (homeOf(place) !== place && !changing.has(homeOf(place))) deleteDraft(place)
}

function rest(place: string, ms: number, waiting?: number) {
  resting.set(place, { until: Date.now() + ms, waiting })
  soon(ms + 50, nudge)
}

async function deliver(place: string) {
  const environment = environmentNow()
  const elsewhere = () => environmentNow() !== environment
  busy.add(place)
  /** The messages it has on their way. */
  let ids: string[] = []
  const settled = () => ids.forEach((id) => going.delete(id))
  try {
    for (;;) {
      settled()
      const batch = ready(place)
      if (!batch.length || unanswerable(goesTo(place))) break
      // One at a time to a server that does not know what it is sent together.
      const together = !!stateNow().about.outbox
      ids = (together ? batch : batch.slice(0, 1)).map((m) => m.id)
      for (const id of ids) going.set(id, {})
      changed()
      await lookFor(place, ids, elsewhere)
      if (elsewhere()) return
      if (!(await filesUp(place, ids))) break
      if (elsewhere()) return
      // Taken out, or wanted back to change, while its files were on their way.
      const now = ready(place).filter((m) => ids.includes(m.id) && m.files.every((f) => f.staged))
      if (!now.length) continue
      for (const m of now) if (!m.tried) patch(place, m.id, { tried: { ...(together && { named: true }), ...before(goesTo(place), m) } })
      saveUnsentNow()
      const results = together ? await sendAll(place, now) : await sendOneMessage(place, now[0])
      if (elsewhere()) return
      if (!took(place, now, results)) break
    }
  } catch (e) {
    if (elsewhere()) return
    // No answer at all: it did not get through, or nobody can say. An answer that is not about the message is the server's trouble.
    rest(place, e instanceof ApiError ? REST.trouble : REST.lost)
  } finally {
    settled()
    if (!elsewhere()) {
      busy.delete(place)
      changed()
      // What came meanwhile, or is called otherwise by now.
      queueMicrotask(nudge)
    }
  }
}

/**
 * Finds out about messages that were sent before and never answered, ahead of their files: one that
 * is there has none waiting any more, nor do they have to be on this phone still. What is there is
 * done with; the rest are sent as if for the first time.
 */
async function lookFor(place: string, ids: string[], elsewhere: () => boolean) {
  for (const id of ids) {
    const m = find(place, id)
    if (!m?.tried) continue
    const named = m.tried.named && !!stateNow().about.outbox
    // With its files still there, sending it again is asking.
    if (named && m.files.every((f) => f.staged)) continue
    const result = named ? await ask(place, id) : await look(place, m, m.tried)
    if (elsewhere()) return
    if (result.state === 'files') patch(place, id, { tried: undefined })
    else took(place, [m], [result])
  }
}

/** Gets the files of these messages to the server, where they wait for the words. False when they have to wait. */
async function filesUp(place: string, ids: string[]): Promise<boolean> {
  const files = at(place).filter((m) => ids.includes(m.id)).flatMap((m) => m.files.map((f) => ({ id: m.id, file: f })))
  const missing = files.filter(({ file }) => !file.staged)
  let done = files.length - missing.length
  for (const { id, file } of missing) {
    const now = find(place, id)?.files.find((f) => f.id === file.id)
    done++
    if (!now || now.staged) continue
    for (const one of ids) going.set(one, { file: { at: done, of: files.length } })
    changed()
    const trouble = now.lost ? undefined : await sendOne(place, now)
    const after = find(place, id)?.files.find((f) => f.id === file.id)
    if (!after || after.staged) continue
    if (after.lost || (after.error && !after.unreached)) {
      patch(place, id, { refused: { why: noLonger(goesTo(place)) ?? 'other', reason: after.error || t('No longer on this device') } })
      continue
    }
    patch(place, id, { files: find(place, id)!.files.map((f) => (f.id === file.id ? { ...f, error: undefined, unreached: undefined } : f)) })
    rest(place, trouble ? REST.trouble : REST.lost)
    return false
  }
  for (const one of ids) if (going.has(one)) going.set(one, {})
  return true
}

const words = (place: string, m: Kept): Unsent => ({
  id: m.id,
  text: m.text,
  age: Math.max(0, Date.now() - m.at),
  ...(goesTo(place).kind === 'channel'
    ? { mentions: m.mentions ?? [], files: m.files.flatMap((f) => (f.shared ? [f.shared] : [])), ...(m.reply && { replyTo: m.reply.id }) }
    : { attachments: m.files.map((f) => f.staged!), ...(m.seen && { seen: m.seen }) }),
})

async function sendAll(place: string, messages: Kept[]): Promise<OutboxResult[]> {
  const body: Outbox = { to: goesTo(place), messages: messages.map((m) => words(place, m)) }
  try {
    return (await api<{ results: OutboxResult[] }>('POST', '/api/outbox', body, true)).results
  } catch (e) {
    // No to all of it at once, as for more words than it takes in one go: each is sent by itself, and the one it is about is said to have failed.
    if (!(e instanceof ApiError) || (e.status !== 400 && e.status !== 413)) throw e
    if (messages.length === 1) return [{ id: messages[0].id, state: 'refused', why: 'other', reason: e.message }]
    const results: OutboxResult[] = []
    // Up to one that has to wait: they are read in the order they were written.
    for (const m of messages) results.push(...(results.some((r) => r.state === 'files' || r.state === 'later') ? [{ id: m.id, state: 'later' as const }] : await sendAll(place, [m])))
    return results
  }
}

/** Asks the server about a message by its name alone: 'taken' when it has it, 'files' when it has to be sent. */
async function ask(place: string, id: string): Promise<OutboxResult> {
  const body: Outbox = { to: goesTo(place), messages: [{ id, text: '', age: 0, ask: true }] }
  return (await api<{ results: OutboxResult[] }>('POST', '/api/outbox', body, true)).results[0]
}

/** What came of messages that were sent. False when the rest have to wait. */
function took(place: string, sent: Kept[], results: OutboxResult[]): boolean {
  let on = true
  for (const m of sent) {
    const result = results.find((r) => r.id === m.id)
    if (result?.state === 'taken') {
      if (result.posted) putChannelMessage(result.posted)
      arrived(place, find(place, m.id) ?? m)
    } else if (result?.state === 'refused') patch(place, m.id, { refused: { why: result.why ?? 'other', reason: result.reason ?? '' }, tried: undefined })
    // They waited there too long and were cleared away: they go up again from the phone's own copies.
    else if (result?.state === 'files') {
      patch(place, m.id, { files: m.files.map(({ staged: _, stagedAt: _at, ...f }) => f), tried: undefined })
      // Not over and over at once, should they never stay there.
      if (again.has(m.id)) {
        rest(place, REST.full)
        on = false
      }
      again.add(m.id)
    } else if (result?.state === 'later') {
      patch(place, m.id, { tried: undefined })
      // As many as may wait for the bot already do, unless it only waits for the files of one before it.
      if (!results.some((r) => r.state === 'files')) {
        rest(place, REST.full, waitingFor(goesTo(place)))
        on = false
      }
    } else throw new ApiError(500, '')
  }
  saveUnsentNow()
  return on
}

/** It is on the computer: nothing of it is kept here any more, and it is shown until the conversation has it. */
function arrived(place: string, m: Kept) {
  put(place, at(place).filter((other) => other.id !== m.id))
  going.delete(m.id)
  if (goesTo(place).kind !== 'channel' && stateNow().about.outbox) {
    landing = [...landing.filter((l) => l.until > Date.now()), { place, message: m, until: Date.now() + LANDS }]
    soon(LANDS + 50, changed)
  }
  letGo(m.files)
}

// ---- a server from before it took them together

/** What an older server says when as many messages as may wait for a bot already do. */
const FULL = /is busy: \d+ messages/

/** What an older server's no to a message means. What is no answer about the message is thrown on. */
function no(e: unknown): Omit<OutboxResult, 'id'> {
  if (passing(e)) throw e
  const { status, message } = e as ApiError
  return { state: 'refused', why: status === 404 ? 'gone' : status === 409 ? 'archived' : 'other', reason: message }
}

async function sendOneMessage(place: string, m: Kept): Promise<OutboxResult[]> {
  const to = goesTo(place)
  const result = (r: Omit<OutboxResult, 'id'>): OutboxResult[] => [{ id: m.id, ...r }]
  try {
    const { attachments, mentions, files, replyTo } = words(place, m)
    if (to.kind === 'channel') return result({ state: 'taken', posted: await api<ChannelMessage>('POST', `/api/channels/${encodeURIComponent(to.id)}/messages`, { text: m.text, mentions, files, replyTo }, true) })
    await api('POST', to.kind === 'bot' ? `/api/bots/${encodeURIComponent(to.id)}/messages` : `/api/threads/${encodeURIComponent(to.id)}/messages`, { text: m.text, attachments }, true)
    return result({ state: 'taken' })
  } catch (e) {
    const refused = no(e)
    if (refused.why === 'archived' && FULL.test(refused.reason!)) return result({ state: 'later' })
    // Files that waited over a day are gone there, which it says in the same way as anything else that is wrong with a message.
    if ((e as ApiError).status === 400 && m.files.some((f) => f.staged && f.copy) && !again.has(m.id)) return result({ state: 'files' })
    return result(refused)
  }
}
/** The messages whose files were sent up again. For an older server, not a second time. */
const again = new Set<string>()

/** What the server calls a file: the same as it waits there and once its message is in. */
const called = (f: ChannelFile) => `${f.path} ${f.version}`
/** Whether something in a conversation or a channel has the words and the files a message went with. */
const sameAs = (m: Kept, sent: string[]) => (text: string, files: string[]) => text === m.text && files.join('\n') === sent.join('\n')

/** How things stand where a message goes, as far as this device knows. */
function before(to: OutboxTo, m: Kept): Before {
  const { items, channelMessages, channels } = stateNow()
  const files = m.files.map((f) => (f.shared ? called(f.shared) : f.staged!))
  if (to.kind === 'channel') return { last: channelMessages[to.id]?.at(-1)?.id ?? channels.find((c) => c.id === to.id)?.last?.id ?? 0, same: 0, files }
  const thread = threadOf(to)
  if (!thread) return { last: 0, same: 0, files }
  return { last: Math.max(items[thread.id]?.at(-1)?.id ?? 0, thread.told ?? 0), same: waiting(thread, m, files), files }
}
const isLike = ({ source, text, attachments }: Queued['message'], m: Kept, sent: string[]) => source === 'user' && sameAs(m, sent)(text, (attachments ?? []).map((a) => a.id))
/** How many messages like this one wait for the bot. */
const waiting = (thread: Thread, m: Kept, sent: string[]) => stateNow().queue.filter((w) => w.threadId === thread.id && isLike(w.message, m, sent)).length

/** Looks for a message an older server never answered: 'taken' when it is there, 'files' when it has to be sent. */
async function look(place: string, m: Kept, tried: Before): Promise<OutboxResult> {
  try {
    return { id: m.id, state: (await isThere(goesTo(place), m, tried)) ? 'taken' : 'files' }
  } catch (e) {
    return { id: m.id, ...no(e) }
  }
}

/** Whether what came after a message was first sent has one more like it than waited by then. All of it is looked at, however many pages it takes. */
async function isThere(to: OutboxTo, m: Kept, { last, same, files }: Before): Promise<boolean> {
  if (to.kind === 'channel') {
    const me = stateNow().about.person
    for (let after = last; ; ) {
      const { messages, more } = await api<{ messages: ChannelMessage[]; more?: boolean }>('GET', `/api/channels/${encodeURIComponent(to.id)}/messages?after=${after}`)
      if (messages.some((p) => p.author.kind === 'person' && p.author.person === me && sameAs(m, files)(p.text, p.files.map(called)))) return true
      if (!more || !messages.length) return false
      after = messages.at(-1)!.id
    }
  }
  const thread = threadOf(to)
  if (!thread) return false
  let found = 0
  // When more came than one page holds, it is the newest page, and the ones before it are asked for until they meet what was there.
  let page = await api<{ items: Item[]; gap?: boolean; more?: boolean }>('GET', `/api/threads/${thread.id}?after=${last}`)
  for (let whole = !page.gap; ; ) {
    found += page.items.filter(({ id, data }) => id > last && data.type === 'message' && data.role === 'user' && isLike(data, m, files)).length
    const first = page.items[0]?.id ?? 0
    if (found > same) return true
    if (whole || first <= last) break
    page = await api('GET', `/api/threads/${thread.id}?before=${first}`)
    whole = !page.more
  }
  return found + waiting(thread, m, files) > same
}

onState(nudge)
lines.onChange(() => queueMicrotask(nudge))
onState(({ connected }) => {
  // A new connection is a new chance, whatever was waited for on the last one.
  if (!connected) resting.clear()
})
onEnvironmentChange(() => {
  going.clear()
  resting.clear()
  changing.clear()
  busy.clear()
  landing = []
  queueMicrotask(changed)
})

// ---- what its owner does

/** A name no other message has: when it was written, and enough chance that no other device picks the same. */
const newName = () => `${Date.now().toString(36)}-${[1, 2, 3].map(() => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('')}`

/** The files that go with what is sent now, also when they are still on their way up. One the computer said no to, or that is no longer on the device, stays behind in the composer, which says so. */
export const goingWith = (files: Pending[]): Pending[] => files.filter((f) => !f.lost && (!f.error || f.unreached))

/** Keeps a message to send and sends it as soon as it can go: at once, when the computer can be reached. */
export function keepToSend(place: string, name: string, message: Omit<Kept, 'id' | 'at' | 'refused' | 'tried'>) {
  put(place, [...at(place), { ...message, id: newName(), at: Date.now() }], name)
  // Down on the phone before anything else can happen to the app.
  saveUnsentNow()
  nudge()
  soon(SLOW, changed)
}

/** A message that was written outside the app's own chats, as from another app's Share button. */
export interface HandedIn {
  /** Its own name (as in Unsent): a message that is here already, or got to the server already under this name, is not there twice. */
  id: string
  to: { kind: 'bot' | 'channel'; id: string; /** What it is called, for when it is gone. */ name: string }
  text: string
  /** Files on this device, made smaller already. They are copied. */
  files: { uri: string; name: string; type: string }[]
  mentions?: ChannelMention[]
  writtenAt: number
}

/**
 * Takes a message in that no chat here wrote, to send it as any other. To be called once it is known
 * which computer is shown. False when it could not be kept: then whoever had it still has to, and
 * hands it in again later. With no room on the device to write it down it is sent all the same, from
 * memory: should it get through, the server knows it by its name when it comes again.
 */
export function handIn({ id, to, text, files, mentions, writtenAt }: HandedIn): boolean {
  if (!environmentNow()) return false
  const place = placeNow(to.kind === 'bot' ? botPlace(to.id) : channelPlace(to.id))
  if (find(place, id)) {
    // Here already: written down once more, in case there was no room the last time.
    put(place, [...at(place)])
    return saveUnsentNow()
  }
  const kept: Pending[] = []
  try {
    for (const [n, file] of files.entries()) {
      const copy = `${id}-${n}${/\.[a-z0-9]{1,8}$/i.exec(file.name)?.[0] ?? ''}`
      if (!copies) throw new Error('This app keeps no files.')
      // Still there from the last time, when the app was ended before the message was written down.
      copies.remove(copy)
      copies.keep(file.uri, copy)
      const preview = file.type.startsWith('image/') ? copies.uri(copy) : null
      kept.push({ id: `${id}-${n}`, name: file.name, type: file.type, copy, ...(preview && { preview }), ...(to.kind === 'bot' && { botId: place.slice('bot:'.length) }) })
    }
  } catch {
    kept.forEach((f) => f.copy && copies?.remove(f.copy))
    return false
  }
  // Its writer saw nothing of the conversation: what the bot asked there stays asked.
  const more = to.kind === 'bot' ? { seen: { item: 0, flag: null } } : { mentions: mentions ?? [] }
  // It may have got there without anyone here hearing of it, so the server is asked before its files go up.
  const tried = stateNow().about.outbox ? { named: true as const, last: 0, same: 0, files: [] } : undefined
  put(place, [...at(place), { id, text, at: writtenAt, files: kept, ...more, ...(tried && { tried }) }], to.name)
  const written = saveUnsentNow()
  nudge()
  return written
}

/** What is known of a conversation as its owner writes in it, for the server to tell what came after that. */
export function seenOf(thread: Thread | undefined): Unsent['seen'] {
  if (!thread) return { item: 0, flag: null }
  return { item: stateNow().items[thread.id]?.at(-1)?.id ?? 0, flag: thread.flag?.at ?? null }
}

/** Sends one again that the computer said no to. */
export function tryAgain(place: string, id: string) {
  const m = find(place, id)
  if (!m) return
  resting.delete(place)
  patch(place, id, { refused: undefined, files: m.files.map((f) => (f.error && !f.lost ? { ...f, error: undefined, unreached: undefined } : f)) })
  saveUnsentNow()
}

/** Takes one back before it went. */
export function deleteKept(place: string, id: string) {
  const m = find(place, id)
  if (!m || going.has(id)) return
  put(place, at(place).filter((other) => other.id !== id))
  saveUnsentNow()
  takeBack(m.files)
  letGo(m.files)
}

/** Takes one back into a composer of its own to change it, what else is written there left as it is. Null when it is on its way by now. */
export function beginChange(place: string, id: string): Writing | null {
  const m = find(place, id)
  if (!m || going.has(id)) return null
  endChange(place)
  changing.set(place, id)
  write(changePlace(place), { text: m.text, tags: m.tags ?? [], reply: m.reply ?? null, led: m.led ?? '', files: m.files, before: !!m.tags?.length })
  changed()
  return writingAt(changePlace(place))
}

/** Whether a message as it was changed is the one it was. */
const unchanged = (was: Kept, now: Pick<Kept, 'text' | 'files' | 'mentions' | 'reply'>) => {
  const said = ({ text, files, mentions, reply }: typeof now) => JSON.stringify([text, files.map((f) => f.id), mentions ?? [], reply?.id ?? 0])
  return said(was) === said(now)
}

/**
 * Puts a changed message where the one it was is: it keeps its place, and when it was first written.
 * A file the computer said no to does not go with it, and waits in the composer, as when a message is sent.
 */
export function saveChange(place: string, message: Omit<Kept, 'id' | 'at' | 'refused' | 'tried' | 'seen'>) {
  const id = changing.get(place)
  const was = id && find(place, id)
  if (!was) return endChange(place)
  const goes = (f: Pending) => message.files.some((kept) => kept.id === f.id)
  const stay = writingAt(changePlace(place)).files.filter((f) => !goes(f))
  // As it was, it may be there by now. Under the same name, the computer would take the other words for the ones it has.
  const now: Kept = { ...was, ...message, refused: undefined, ...(!unchanged(was, message) && { id: newName(), tried: undefined }) }
  put(place, at(place).map((m) => (m.id === was.id ? now : m)))
  write(changePlace(place), { files: [] })
  if (stay.length) write(place, { files: [...writingAt(place).files, ...stay] })
  const left = was.files.filter((f) => !goes(f) && !stay.some((s) => s.id === f.id))
  takeBack(left)
  letGo(left)
  endChange(place)
  saveUnsentNow()
}

/** Leaves a message as it was. */
export function endChange(place: string) {
  if (!changing.delete(place)) return
  deleteDraft(changePlace(place))
  changed()
  nudge()
}

/** Moves one that has nowhere to go into what is being written to another bot, for its owner to look over and send. */
export function moveTo(place: string, id: string, botId: string) {
  const m = find(place, id)
  if (!m) return
  const to = botPlace(botId)
  const now = writingAt(to)
  const files = m.files.map(({ staged: _, stagedAt: _at, shared: _shared, error, unreached: _unreached, ...f }) => ({ ...f, botId, ...(f.lost && { error }) }))
  write(to, { ...putBack({ text: m.text, tags: [] }, { text: now.text, tags: now.tags }), files: [...now.files, ...files] })
  put(place, at(place).filter((other) => other.id !== id))
  saveUnsentNow()
}

// ---- what the apps show

/**
 * How a message stands. 'going': just sent, and shown as any message is; 'sending': on its way for a
 * while; 'waiting': it goes once the computer can be reached; 'model': once the bot can answer again;
 * 'full': once fewer wait for the bot; 'refused': the computer said no.
 */
export type Standing = 'going' | 'sending' | 'waiting' | 'model' | 'full' | 'refused'

export interface Shown {
  message: Kept
  standing: Standing
  /** The photo or file on its way up, of how many. */
  file?: { at: number; of: number }
  /** Its owner is changing it. */
  changing: boolean
}

const standingOf = (place: string, m: Kept): Standing => {
  if (m.refused) return 'refused'
  const { connected } = stateNow()
  if (connected && unanswerable(goesTo(place))) return 'model'
  const rests = resting.get(place)
  // Just written, and nothing in its way.
  if (connected && !rests && !changing.has(place) && Date.now() - m.at < SLOW) return 'going'
  if (going.has(m.id)) return 'sending'
  return connected && rests?.waiting !== undefined ? 'full' : 'waiting'
}

/** The messages sent from a place that it does not have yet, in order, as they stand now. */
export function outboxAt(place: string): Shown[] {
  const to = goesTo(place)
  const thread = threadOf(to)
  const { items, queue } = stateNow()
  const there = new Set<string | undefined>()
  if (thread && landing.length) {
    for (const { data } of (items[thread.id] ?? []).slice(-60)) if (data.type === 'message' && data.role === 'user') there.add(data.sentId)
    for (const { message } of queue) there.add(message.sentId)
  }
  return [
    ...landing.filter((l) => placeNow(l.place) === place && l.until > Date.now() && !there.has(l.message.id)).map(({ message }): Shown => ({ message, standing: 'going', changing: false })),
    ...at(place).map((message): Shown => ({ message, standing: standingOf(place, message), file: going.get(message.id)?.file, changing: changing.get(place) === message.id })),
  ]
}

/** What the lists show is worked out again only when it changed: after something here did, or the store did. */
function memoed<T>(work: () => T): () => T {
  let was: T | undefined
  let as = ''
  return () => {
    const now = work()
    const text = JSON.stringify(now)
    if (was === undefined || text !== as) [was, as] = [now, text]
    return was
  }
}
const subscribe = (fn: () => void) => {
  const off = onState(fn)
  listeners.add(fn)
  return () => (off(), void listeners.delete(fn))
}

/** The messages sent from a place that it does not have yet, in order. */
export function useOutbox(place: string): Shown[] {
  const snapshot = useMemo(() => memoed(() => outboxAt(place)), [place])
  return useSyncExternalStore(subscribe, snapshot)
}

/** How many messages of each place wait on this phone, and how many of them the computer said no to. What is only just on its way is not counted. */
export interface Mark {
  waiting: number
  refused: number
}
/** What a mark counts, in the order it is shown. */
export const MARK_KEYS = ['waiting', 'refused'] as const
const marks = memoed(() =>
  [...lines.all()].flatMap(([place, { messages }]): [string, Mark][] => {
    const standing = messages.map((m) => standingOf(place, m))
    const refused = standing.filter((s) => s === 'refused').length
    const waiting = standing.filter((s) => s !== 'refused' && s !== 'going').length
    return refused || waiting ? [[place, { waiting, refused }]] : []
  }),
)
export function useOutboxMarks(): ReadonlyMap<string, Mark> {
  const list = useSyncExternalStore(subscribe, marks)
  return useMemo(() => new Map(list), [list])
}

/** How many messages wait on this phone in all, the ones the computer said no to among them. */
export const useNotSent = (): number => [...useOutboxMarks().values()].reduce((sum, { waiting, refused }) => sum + waiting + refused, 0)

/** Messages with nowhere to go: their bot was deleted, or the channel is no longer its owner's to see. */
export interface Stranded {
  place: string
  /** What the place was called. */
  name: string
  channel: boolean
  message: Kept
}
const strandedNow = memoed(() => [...lines.all()].flatMap(([place, { name, messages }]) => messages.filter((m) => m.refused?.why === 'gone').map((message): Stranded => ({ place, name, channel: goesTo(place).kind === 'channel', message }))))
export const useStranded = (): Stranded[] => useSyncExternalStore(subscribe, strandedNow)
