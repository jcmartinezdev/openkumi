// An app's copy of the environment it shows: one snapshot fetched over HTTP, then kept current by
// the server's events. Shared by the desktop app's window and the phone app; each brings its own
// connection (see connection.ts) and hands it over with `useTransport`.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AppInfo, AppState, CallLine, Channel, ChannelMessage, ClientEvent, FileEntry, HistoryEntry, Item, Partial, PersonCard, ServerEvent, ServerUpdate, Settings, Superpower, Thread } from '@openkumi/shared'
import type { Link } from '@openkumi/shared/desktop'
import { language, t } from '@openkumi/shared/i18n'
import { probe, reach } from './addresses'
import { STARTING_FOR } from './serverUpdate'
import { catalogInLanguage } from './superpowers'
import type { Command, Report } from './connection'
import { type PdfReading, pdfTextUrl } from './workspace'

export interface State extends AppState {
  /**
   * The superpower catalog. Not sent when the app connects: fetched when a view that shows it asks
   * (useSuperpowers), and kept while the environment is shown. `superpowersLoaded` says it has come.
   */
  superpowers: Superpower[]
  superpowerCategories: string[]
  superpowersLoaded: boolean
  /** Items of threads that have been opened, by thread id: the newest pages of each, not all of it. */
  items: Record<string, Item[]>
  /** Whether a thread that has been opened has older items than the ones held, to load with `loadOlder`. */
  older: Record<string, boolean>
  partial: Record<string, Partial>
  /** How much of each video going up to YouTube was sent, by the id of its card (an 'upload' item), as last told live. */
  uploads: Record<number, { sent: number; size: number }>
  /** What has been said on the call under way, as far as this app heard it. */
  callLines: CallLine[]
  /** What is being said on the call right now, by each side, until it is whole and joins `callLines`. */
  callSaying: { user: string; assistant: string }
  /** Why the last call ended, when it was not hung up. */
  callError: string
  /** Counts changes to each bot's workspace, so views of its files know when to refetch. */
  filesVersion: Record<string, number>
  /** Counts changes to each bot's secrets, the same way. */
  secretsVersion: Record<string, number>
  /** Counts up, per bot, each time something about its proactive updates changed: what shows them fetches them again. */
  proactiveVersion: Record<string, number>
  /** How often the owner's settings for a bot's superpower changed, by "<bot>/<superpower>": a page showing them fetches them again. */
  powerSettingsVersion: Record<string, number>
  connected: boolean
  loaded: boolean
  /** The connection is back, and what changed while it was away is being asked for: what is shown may be behind until it comes. */
  syncing: boolean
  /** Threads held from before (shown from a copy, or from before a drop) whose newer messages are on their way. */
  catchingUp: Record<string, true>
  /** How many times in a row the environment could not be reached. */
  failures: number
  /** The environment answered, but did not accept the access code. */
  refused: boolean
  /** The environment runs an OpenKumi too old to show who it is, so it is not sent the key. */
  outdated: boolean
  /** The server is too new for this app to work with: the app has to be updated. */
  newer: boolean
  /**
   * Where the server, too old for this app, showed it is the environment's: it can still be asked
   * there how it stands with its updates, and to update (`olderServer`). Null when it is not too
   * old, or too old to show who it is.
   */
  olderAt: string | null
  /**
   * The new version the server was told from here to start (or, too old for this app, was seen
   * starting): while it restarts, what it said last of its bots is no longer so, and an app says
   * it is starting rather than that it cannot be reached. Forgotten once connected, or after
   * STARTING_FOR, when not answering is no longer that.
   */
  serverStarting: { version: string | null } | null
  /** The address the connection uses, once one has shown it is the environment's server. */
  address: string | null
  /** The channels this environment's person is in or is asked to join, the newest activity first. Empty from a server from before channels. */
  channels: Channel[]
  /** Everyone with bots on the environment's computer, as channels show them. */
  people: PersonCard[]
  /** Messages of channels that have been opened, by channel id: the newest pages of each, oldest first. */
  channelMessages: Record<string, ChannelMessage[]>
  /** Whether an opened channel has older messages than the ones held. */
  channelOlder: Record<string, boolean>
}

/** What is known before an environment has answered. */
const EMPTY: State = {
  briefing: null,
  bots: [],
  threads: [],
  artifacts: undefined,
  automations: [],
  hooks: [],
  queue: [],
  providers: [],
  calls: { available: false, reason: '' },
  call: null,
  callLines: [],
  callSaying: { user: '', assistant: '' },
  callError: '',
  browsers: {},
  superpowers: [],
  superpowerCategories: [],
  superpowersLoaded: false,
  superpowerStatus: {},
  home: '',
  database: '',
  seq: 0,
  settings: {} as Settings,
  defaults: {} as Settings,
  about: { version: '', node: '', platform: '', port: 0, lanForced: false, timeZone: '', hooksPort: 0, protocol: 0 },
  update: { how: 'source', latest: null, staged: null, state: 'idle', error: '', checkedAt: 0, working: 0 },
  items: {},
  older: {},
  partial: {},
  uploads: {},
  filesVersion: {},
  secretsVersion: {},
  proactiveVersion: {},
  powerSettingsVersion: {},
  connected: false,
  loaded: false,
  syncing: false,
  catchingUp: {},
  failures: 0,
  refused: false,
  outdated: false,
  newer: false,
  olderAt: null,
  serverStarting: null,
  address: null,
  channels: [],
  people: [],
  channelMessages: {},
  channelOlder: {},
}
let state = EMPTY
const subscribers = new Set<() => void>()
/** While a batch of events is applied, the views are told once at the end instead of after each one. */
let batching = false
let changed = false

function set(patch: globalThis.Partial<State>) {
  state = { ...state, ...patch }
  if (batching) changed = true
  else subscribers.forEach((fn) => fn())
}

function subscribe(fn: () => void) {
  subscribers.add(fn)
  return () => subscribers.delete(fn)
}

/** Calls `fn` with the state each time it changes, outside of any view. Returns the way to stop. */
export function onState(fn: (s: State) => void): () => void {
  const call = () => fn(state)
  subscribers.add(call)
  return () => void subscribers.delete(call)
}

/** The state as it stands, outside of any view. */
export const stateNow = () => state

/** Selectors must return a value that is stable while the state is unchanged (a slice, not a new object). */
export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state))
}

// ---- the environment being shown

/** The environment the window shows: its addresses and access code. */
let link: Link | null = null
/** Where requests go: the address that last showed it is the environment's server. Null while there is none. */
let at: string | null = null
const leaving = new Set<() => void>()
/** `fn` is called when the window moves to another environment, to forget what was kept about the one left. */
export function onEnvironmentChange(fn: () => void) {
  leaving.add(fn)
}
/** Counts the environments shown, so an answer from one that was left behind can be told apart. */
let epoch = 0

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Whether what went wrong with a request says nothing about what was asked: it got no answer, or the server, or something in front of it, was in trouble. */
export const passing = (e: unknown) => !(e instanceof ApiError) || e.status >= 500 || e.status === 401

/**
 * A request to the environment, carrying its access code. `body` is sent as it is. Made while no
 * address has shown it is the server (the connection is being made again), it waits for one. With
 * `whileHere` it is given up when the connection drops, rather than wait a minute for an address
 * that is gone: for what is sent again once there is a connection.
 */
export async function request(method: string, path: string, body?: BodyInit, type?: string, whileHere = false): Promise<Response> {
  if (!link) throw new Error(t('No environment is connected.'))
  const base = at ?? (await arrival())
  const res = await fetch(base + path, { method, headers: { Authorization: `Bearer ${link!.token}`, ...(type ? { 'Content-Type': type } : {}) }, body, ...(whileHere ? { signal: here.signal } : {}) })
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? t('Request failed ({status})', { status: res.status }))
  return res
}

/** Aborted when the address requests go to is left. */
let here = new AbortController()
function leave() {
  here.abort()
  here = new AbortController()
}

/** The server requests go to, by its own id ('' until it is known): the same whatever address it is reached at. */
export const serverOf = () => link?.serverId ?? ''

/**
 * Where a file of the environment is, with the header that lets it in, for a download the app makes
 * outside fetch (the phone saving a picture into Photos). Waits for an address, as a request does.
 */
export async function serverFile(path: string): Promise<{ uri: string; headers: Record<string, string> }> {
  if (!link) throw new Error(t('No environment is connected.'))
  const base = at ?? (await arrival())
  return { uri: base + path, headers: { Authorization: `Bearer ${link!.token}` } }
}

export async function api<T = any>(method: string, path: string, body?: unknown, whileHere = false): Promise<T> {
  const res = body ? await request(method, path, JSON.stringify(body), 'application/json', whileHere) : await request(method, path, undefined, undefined, whileHere)
  return res.json().catch(() => ({}))
}

/**
 * Asks the environment's server, which runs an OpenKumi this app cannot work with, how it stands
 * with its updates (GET), or to update (POST, at once with `now`). Those two never change, whatever
 * version answers (protocol.ts). Only at `olderAt`, and only once it has shown again, just now,
 * that it is the server there: the phone may be on another network since, where something else
 * has that address.
 */
export async function olderServer(method: 'GET' | 'POST', now = false): Promise<ServerUpdate> {
  const url = state.olderAt
  if (!link || !url) throw new Error(t('No environment is connected.'))
  const asked = epoch
  const { token, serverId } = link
  const there = await probe(url, token, serverId)
  if (asked !== epoch || !link || link.token !== token || !there.proven) throw new Error(t('The environment cannot be reached right now.'))
  const stop = new AbortController()
  // Inside a desktop app, the server answers a POST once that app has fetched its new version.
  const late = setTimeout(() => stop.abort(), method === 'POST' ? 120_000 : 10_000)
  try {
    const res = await fetch(`${url}/api/update`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
      body: method === 'POST' ? JSON.stringify(now ? { now } : {}) : undefined,
      signal: stop.signal,
      redirect: 'error',
    })
    const said = await res.json().catch(() => ({}))
    if (!res.ok) throw new ApiError(res.status, said.error ?? t('Request failed ({status})', { status: res.status }))
    return said
  } finally {
    clearTimeout(late)
  }
}

/** The server is starting its new `version` (see `serverStarting`). */
export function serverIsStarting(version: string | null) {
  const mark = { version }
  set({ serverStarting: mark })
  setTimeout(() => state.serverStarting === mark && set({ serverStarting: null }), STARTING_FOR)
}

/** How the server stands with its updates before it has said: an app shows nothing of it until it has (a copy kept on the device has only its version). */
export const UPDATE_UNHEARD = EMPTY.update

/** The changes to the settings that the server has not answered yet, and the last one made. */
const saving = new Set<object>()
let lastSave: object | null = null

/**
 * Changes app-wide settings. The page shows the new values at once; the server confirms them or
 * the old ones come back. While a later change waits for its answer, what the server says of an
 * earlier one is passed over: it would put back, for a moment, what the later one changed (a bot
 * moved twice in a row would jump back a place, and the next move would start from there).
 */
export async function saveSettings(patch: globalThis.Partial<Settings>) {
  const before = state.settings
  const asked = epoch
  const mine = {}
  saving.add(mine)
  lastSave = mine
  set({ settings: { ...before, ...patch } })
  try {
    const saved = await api<Settings>('PATCH', '/api/settings', patch)
    saving.delete(mine)
    // Another environment is showing by now; the answer is about the one that was left.
    if (asked === epoch && mine === lastSave) set({ settings: saved })
  } catch (e) {
    saving.delete(mine)
    // Not over a later change: what was there before this one no longer is.
    if (asked === epoch && mine === lastSave) set({ settings: before })
    throw e
  }
}

const upsert = <T extends { id: string }>(list: T[], value: T) =>
  list.some((x) => x.id === value.id) ? list.map((x) => (x.id === value.id ? value : x)) : [...list, value]

const omit = <T,>(record: Record<string, T>, key: string) => {
  const { [key]: _, ...rest } = record
  return rest
}

/** What the socket delivered for a thread while its history was being fetched. */
interface Loading {
  items: Item[]
  text: string
  reasoning: string
  /** A finished message/thought arrived, so streaming text from before it is obsolete. */
  cutText: boolean
  cutReasoning: boolean
  upserted: boolean
  /** Something of the thread was held when it was asked for: this brings what is shown up to date. */
  held: boolean
}
const loading = new Map<string, Loading>()

/** The threads being fetched while something of them is held, as `catchingUp` says them: the same object while they are the same. */
function catchingUpNow(): Record<string, true> {
  const ids = [...loading].filter(([, l]) => l.held).map(([id]) => id)
  const had = state.catchingUp
  if (ids.length === Object.keys(had).length && ids.every((id) => had[id])) return had
  return Object.fromEntries(ids.map((id) => [id, true]))
}


/** Channels in the order the lists show them: the newest activity first. */
export const byActivity = (list: Channel[]) => [...list].sort((a, b) => (b.last?.at ?? b.createdAt) - (a.last?.at ?? a.createdAt))

/** The channels and people of a snapshot, as an older server, which sends none, has them: none. Messages held of a channel no longer listed go. */
function channelsFrom(fresh: AppState): Pick<State, 'channels' | 'people' | 'channelMessages' | 'channelOlder'> {
  const channels = byActivity(fresh.channels ?? [])
  const open = new Set(channels.filter((c) => c.me === 'joined').map((c) => c.id))
  const keep = <T,>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).filter(([id]) => open.has(id)))
  return { channels, people: fresh.people ?? [], channelMessages: keep(state.channelMessages), channelOlder: keep(state.channelOlder) }
}

/** Where the catch-up of each channel held starts, until it is done: what came after it is not known to be all there. */
const caughtUpTo = new Map<string, number>()

/** Fetches what was posted in a held channel after its last message held, laid over what is held. */
async function catchUpChannel(id: string, after: number, asked: number) {
  try {
    const page = await api<{ messages: ChannelMessage[]; more: boolean }>('GET', `/api/channels/${encodeURIComponent(id)}/messages?after=${after}&limit=400`)
    if (asked !== opens) return
    if (!state.channelMessages[id]) return
    // Too much came while away: the newest page stands in for what is held, as a chat's gap does.
    if (page.more) {
      const newest = await api<{ messages: ChannelMessage[]; more: boolean }>('GET', `/api/channels/${encodeURIComponent(id)}/messages`)
      if (asked !== opens || !state.channelMessages[id]) return
      caughtUpTo.delete(id)
      return void set({ channelMessages: { ...state.channelMessages, [id]: mergeMessages(newest.messages, state.channelMessages[id].filter((m) => m.id > (newest.messages.at(-1)?.id ?? 0))) }, channelOlder: { ...state.channelOlder, [id]: true } })
    }
    caughtUpTo.delete(id)
    set({ channelMessages: { ...state.channelMessages, [id]: mergeMessages(state.channelMessages[id], page.messages) } })
  } catch {
    // Not there any more, or the connection went again: opened next time, it fetches afresh.
  }
}

/** Messages put together, each once, in the order they were posted. */
export function mergeMessages(a: ChannelMessage[], b: ChannelMessage[]): ChannelMessage[] {
  const byId = new Map<number, ChannelMessage>()
  for (const m of [...a, ...b]) byId.set(m.id, m)
  return [...byId.values()].sort((x, y) => x.id - y.id)
}

/** Messages that arrived for a channel while its first page was being fetched, for the page to be laid under: one list for each fetch under way. */
const loadingChannels = new Map<string, Set<ChannelMessage[]>>()

/**
 * Fetches a page of a channel's messages and lays it with what is held: messages that arrived
 * meanwhile stay. An answer about an environment left meanwhile, or a channel no longer listed, is
 * dropped. `older` says whether there are older ones still, when the page is the oldest held.
 */
export async function loadChannelPage(id: string, path: string, { first = false } = {}): Promise<boolean> {
  const asked = epoch
  // This fetch's own list, so that another one for the same channel (or the same channel of someone else's, after a switch) never takes it away.
  const arrived: ChannelMessage[] = []
  if (first) loadingChannels.set(id, (loadingChannels.get(id) ?? new Set()).add(arrived))
  try {
    const page = await api<{ messages: ChannelMessage[]; more: boolean }>('GET', path)
    if (asked !== epoch || !state.channels.some((c) => c.id === id && c.me === 'joined')) return false
    const held = state.channelMessages[id] ?? []
    const oldest = page.messages[0]?.id ?? Infinity
    // The page is older than what is held when its first message is: then it says whether older ones are left.
    const older = !held.length || oldest <= held[0].id ? page.more : !!state.channelOlder[id]
    set({ channelMessages: { ...state.channelMessages, [id]: mergeMessages(mergeMessages(page.messages, held), arrived) }, channelOlder: { ...state.channelOlder, [id]: older } })
    return page.more
  } finally {
    const lists = loadingChannels.get(id)
    lists?.delete(arrived)
    if (lists && !lists.size) loadingChannels.delete(id)
  }
}
/** Lays a channel the server sent over the one held. */
export function putChannel(channel: Channel) {
  set({ channels: byActivity(upsert(state.channels, channel)) })
}
/** Takes a channel out of the list, as declining or leaving it does at once. */
export function dropChannel(id: string) {
  set({ channels: state.channels.filter((c) => c.id !== id), channelMessages: omit(state.channelMessages, id), channelOlder: omit(state.channelOlder, id) })
}
/** Lays a message over the ones held of its channel, when the channel is held. */
export function putChannelMessage(message: ChannelMessage) {
  const held = state.channelMessages[message.channelId]
  if (held && !held.some((m) => m.id === message.id)) set({ channelMessages: { ...state.channelMessages, [message.channelId]: [...held, message].sort((a, b) => a.id - b.id) } })
}
/** The people the server sent, laid over the ones held. */
export const putPeople = (people: PersonCard[]) => set({ people })

function handle(ev: ServerEvent) {
  switch (ev.type) {
    case 'bot.upsert':
      return set({ bots: upsert(state.bots, ev.bot) })
    case 'bot.delete':
      return set({ bots: state.bots.filter((b) => b.id !== ev.id) })
    case 'bot.move':
      // The same bot under a new id, where it was in the list: the first is the main assistant.
      return set({ bots: state.bots.some((b) => b.id === ev.from) ? state.bots.map((b) => (b.id === ev.from ? ev.bot : b)) : upsert(state.bots, ev.bot) })
    case 'thread.upsert': {
      // Older than what is held: it was already in what the server sent when the connection opened.
      if (ev.seq <= state.seq) return
      const during = loading.get(ev.thread.id)
      if (during) during.upserted = true
      // A thread that is being followed has had each rewritten item changed as it was told of it.
      if (current.has(ev.thread.id)) heldAt.set(ev.thread.id, ev.thread.rewrites ?? 0)
      const patch: globalThis.Partial<State> = { threads: upsert(state.threads, ev.thread), seq: ev.seq }
      if (ev.thread.status !== 'running') patch.partial = omit(state.partial, ev.thread.id)
      return set(patch)
    }
    case 'thread.delete':
      if (ev.seq <= state.seq) return
      return set({ threads: state.threads.filter((t) => t.id !== ev.id), items: omit(state.items, ev.id), older: omit(state.older, ev.id), seq: ev.seq })
    case 'briefing':
      return set({ briefing: ev.summary })
    case 'artifact.upsert':
      return set({ artifacts: upsert(state.artifacts ?? [], ev.artifact) })
    case 'artifact.records':
      // Invalidate only an open viewer. Records never travel in the cached app state.
      return set({ artifacts: state.artifacts?.map(a => a.id === ev.id ? { ...a } : a) })
    case 'artifact.delete':
      return set({ artifacts: state.artifacts?.filter((d) => d.id !== ev.id) })
    case 'automation.upsert':
      return set({ automations: upsert(state.automations, ev.automation) })
    case 'automation.delete':
      return set({ automations: state.automations.filter((a) => a.id !== ev.id) })
    case 'hook.upsert':
      return set({ hooks: upsert(state.hooks, ev.hook) })
    case 'hook.delete':
      return set({ hooks: state.hooks.filter((h) => h.id !== ev.id) })
    case 'item.add': {
      const { threadId, data } = ev.item
      // The thread is being fetched, or caught up, right now: the item is kept for that to put in place.
      const during = loading.get(threadId)
      if (during) {
        during.items.push(ev.item)
        if (data.type === 'message' && data.role === 'assistant') (during.text = ''), (during.cutText = true)
        if (data.type === 'reasoning') (during.reasoning = ''), (during.cutReasoning = true)
        return
      }
      const list = state.items[threadId]
      // Not held, or held but not caught up since the connection opened (a copy kept on the
      // device, or one from before a drop): put after what is held it would leave a gap, and
      // catching the thread up when it is shown fetches it anyway.
      if (!list || !current.has(threadId)) return
      const partial = state.partial[threadId]
      const cleared =
        partial && data.type === 'message' && data.role === 'assistant' ? { ...partial, text: '' }
        : partial && data.type === 'reasoning' ? { ...partial, reasoning: '' }
        : partial
      return set({
        // One that a page fetched meanwhile held already is there; what came here of its words goes all the same.
        items: (list.at(-1)?.id ?? 0) >= ev.item.id ? state.items : { ...state.items, [threadId]: [...list, ev.item] },
        partial: cleared ? { ...state.partial, [threadId]: cleared } : state.partial,
      })
    }
    case 'item.change': {
      // Something in a conversation was rewritten (a secret taken out of it): what is held of it follows.
      const { threadId, id } = ev.item
      // Whatever is being fetched of the thread right now, or is fetched later, may still be how it was before.
      rewrittenItems.set(threadId, (rewrittenItems.get(threadId) ?? new Map()).set(id, ev.item))
      const list = state.items[threadId]
      if (!list?.some((i) => i.id === id)) return
      return set({ items: { ...state.items, [threadId]: list.map((i) => (i.id === id ? ev.item : i)) } })
    }
    case 'upload.progress':
      return set({ uploads: { ...state.uploads, [ev.item]: { sent: ev.sent, size: ev.size } } })
    case 'queue.upsert':
      return set({ queue: state.queue.some((w) => w.id === ev.message.id) ? state.queue.map((w) => (w.id === ev.message.id ? ev.message : w)) : [...state.queue, ev.message] })
    case 'queue.remove':
      return set({ queue: state.queue.filter((w) => w.id !== ev.id) })
    case 'stream.delta': {
      const during = loading.get(ev.threadId)
      if (during) during[ev.kind] += ev.delta
      const partial = state.partial[ev.threadId] ?? { text: '', reasoning: '' }
      return set({ partial: { ...state.partial, [ev.threadId]: { ...partial, [ev.kind]: partial[ev.kind] + ev.delta } } })
    }
    case 'providers':
      return set({ providers: ev.providers, calls: ev.calls ?? state.calls })
    case 'call': {
      // Another call, or none: what was said on the one before is not this one's.
      const same = !!ev.call && ev.call.id === state.call?.id
      return set({ call: ev.call, callError: ev.error ?? '', ...(same ? {} : { callLines: [], callSaying: EMPTY.callSaying }) })
    }
    case 'call.words': {
      if (ev.callId !== state.call?.id) return
      // Said in full: it takes the place of the words that came one by one.
      if (ev.done) return set({ callLines: [...state.callLines, { role: ev.role, text: ev.text }], callSaying: { ...state.callSaying, [ev.role]: '' } })
      return set({ callSaying: { ...state.callSaying, [ev.role]: state.callSaying[ev.role] + ev.text } })
    }
    case 'settings':
      // Told of a change of this app's own while a later one waits: the answer to that one has the last word.
      return saving.size ? undefined : set({ settings: ev.settings })
    case 'update':
      return set({ update: ev.update })
    case 'superpowers':
      // From a server that sends the catalog whole (one from before it could be fetched apart).
      catalogFor = opens
      return set({ ...catalogOf(ev.superpowers, ev.categories), superpowersLoaded: true })
    case 'superpowers.changed':
      return staleCatalog()
    case 'superpower.status': {
      const { [ev.id]: _, ...rest } = state.superpowerStatus[ev.botId] ?? {}
      return set({ superpowerStatus: { ...state.superpowerStatus, [ev.botId]: ev.status ? { ...rest, [ev.id]: ev.status } : rest } })
    }
    case 'files.changed':
      return set({ filesVersion: { ...state.filesVersion, [ev.botId]: (state.filesVersion[ev.botId] ?? 0) + 1 } })
    case 'secrets.changed':
      return set({ secretsVersion: { ...state.secretsVersion, [ev.botId]: (state.secretsVersion[ev.botId] ?? 0) + 1 } })
    case 'proactive.changed':
      return set({ proactiveVersion: { ...state.proactiveVersion, [ev.botId]: (state.proactiveVersion[ev.botId] ?? 0) + 1 } })
    case 'superpower.settings': {
      const key = `${ev.botId}/${ev.id}`
      return set({ powerSettingsVersion: { ...state.powerSettingsVersion, [key]: (state.powerSettingsVersion[key] ?? 0) + 1 } })
    }
    case 'channel.upsert': {
      const listed = upsert(state.channels, ev.channel)
      set({ channels: byActivity(listed) })
      break
    }
    case 'channel.remove':
      set({ channels: state.channels.filter((c) => c.id !== ev.id), channelMessages: omit(state.channelMessages, ev.id), channelOlder: omit(state.channelOlder, ev.id) })
      break
    case 'channel.message': {
      // Kept only for a channel that has been opened: one that has not fetches its newest page when it is.
      const held = state.channelMessages[ev.message.channelId]
      if (held && !held.some((m) => m.id === ev.message.id)) set({ channelMessages: { ...state.channelMessages, [ev.message.channelId]: [...held, ev.message].sort((a, b) => a.id - b.id) } })
      else if (!held) for (const arrived of loadingChannels.get(ev.message.channelId) ?? []) arrived.push(ev.message)
      break
    }
    case 'people':
      set({ people: ev.people })
      break
    case 'browser.state':
      return set({ browsers: { ...state.browsers, [ev.botId]: ev.state } })
  }
}

/** Applies what arrived since the last frame, then tells the views once. */
function apply(events: ServerEvent[]) {
  batching = true
  try {
    for (const event of events) handle(event)
  } finally {
    batching = false
    if (changed) {
      changed = false
      subscribers.forEach((fn) => fn())
    }
  }
}

// ---- the connection, which the app provides

let tell: (command: Command) => void = () => {}
/** Gives the store the connection to use. What the connection reports goes to `receive`. */
export function useTransport(command: (command: Command) => void) {
  tell = command
}

export function send(event: ClientEvent) {
  tell({ type: 'send', event })
}

let app: AppInfo | null = null
/** Says which app this is. It is passed on with each connection, for the server to count the apps in use (it never sends more than that on). */
export function useApp(info: AppInfo) {
  app = info
}
export const appInfo = () => app

let learn: (id: string, learned: { serverId?: string; addresses?: string[]; person?: string }) => void = () => {}
/**
 * `fn` is told what was learned about the environment being shown: its server's id, once an
 * address has shown it, and the addresses the server reports. The app keeps them with the environment.
 */
export function onLearn(fn: typeof learn) {
  learn = fn
}

/**
 * Shows this environment, leaving the one shown before. With null there is nothing to show. The
 * window stays as it is; only what it is connected to changes.
 */
export function follow(next: Link | null) {
  // An environment whose server turned out to be another one (the phone paired with another computer) is another environment.
  // Someone else's bots on the same computer are another environment too.
  const same = next && link && next.id === link.id && next.person === link.person && (!next.serverId || !link.serverId || next.serverId === link.serverId)
  if (next && link && same) {
    // The same environment with its addresses brought up to date, or with a new access code: what
    // is on screen stays. An address it no longer has is left; a new code is used from now on.
    const renewed = next.token !== link.token
    link = { ...next, serverId: next.serverId ?? link.serverId }
    if (at && !next.addresses.includes(at)) tell({ type: 'reconnect' })
    else if (renewed && !state.connected) void find()
    return
  }
  epoch++
  opens++
  // Another environment's channels: where this one's catch-ups stood means nothing there.
  caughtUpTo.clear()
  waiting = null
  at = null
  leave()
  arrived(null)
  clearTimeout(again)
  // Whatever was being fetched, or saved, belonged to the environment that is being left.
  loading.clear()
  saving.clear()
  current.clear()
  carried.clear()
  leaving.forEach((fn) => fn())
  // After what is being left was written to its copy, which says how often each thread had been rewritten.
  heldAt.clear()
  rewrittenItems.clear()
  set(EMPTY)
  link = next
  if (next) void begin(next)
  else tell({ type: 'disconnect' })
}

/**
 * Where an app keeps its copy of what an environment sent it, to show at once the next time and
 * while it cannot be reached (see copies.ts). Only environments on other computers have one.
 */
export interface Copies {
  /** The copy of the environment's state, or null when there is none to use. */
  restore(link: Link): Promise<globalThis.Partial<State> | null>
  /** The copy of one of its threads, or null. */
  thread(link: Link, id: string): Promise<{ items: Item[]; older: boolean; rewrites?: number } | null>
}
let copies: Copies | null = null
export function useCopies(kept: Copies) {
  copies = kept
}

/** Shows the copy kept of the environment, if there is one, and then connects to it. */
async function begin(next: Link) {
  const asked = epoch
  if (copies && !next.local) {
    const copy = await copies.restore(next).catch(() => null)
    if (asked !== epoch) return
    if (copy) set({ ...copy, loaded: true })
  }
  void find()
}

// ---- finding the address to connect to
// A remote environment is only sent its key at an address that has just shown it is the
// environment's server (see addresses.ts). The connection is made there, and again after every
// drop, each time after asking. On this computer the app has already made sure who it is talking
// to (apps/desktop/src/local.ts), so the one address is used as it is.

/** Set while the addresses are being asked, so two askings never overlap. */
let finding = false
let again: ReturnType<typeof setTimeout> | undefined

function connectTo(url: string) {
  if (at !== url) leave()
  at = url
  set({ address: url })
  const who = app ? `&app=${app.app}&appVersion=${encodeURIComponent(app.version)}&os=${app.os}` : ''
  // The superpower catalog is fetched apart (useSuperpowers): the server says when it changed rather than send it.
  tell({ type: 'connect', epoch, url: `${url.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(link!.token)}&without=superpowers${who}` })
  arrived(url)
}

/** Finds an address where the environment's server answers, and connects there. Tries again until one does. */
async function find() {
  clearTimeout(again)
  // Connected meanwhile (a second asking, put off while the first was under way): moving is `keep`'s to decide.
  if (!link || state.connected) return
  // The addresses are being asked already (by `keep`): once that is done, this asks afresh.
  if (finding) return void (again = setTimeout(find, 1000))
  if (link.local) return connectTo(link.addresses[0])
  const asked = epoch
  finding = true
  try {
    const { found, answers } = await reach(link.addresses, link.token, link.serverId)
    if (asked !== epoch || !link) return
    if (found) {
      if (!link.serverId && found.serverId) {
        link = { ...link, serverId: found.serverId }
        learn(link.id, { serverId: found.serverId })
      }
      return connectTo(found.url)
    }
    const refused = answers.some((probe) => probe.answer === 'refused')
    const outdated = !refused && answers.some((probe) => probe.answer === 'outdated')
    const newer = !refused && !outdated && answers.some((probe) => probe.answer === 'newer')
    const older = outdated ? answers.find((probe) => probe.answer === 'outdated' && probe.proven) : undefined
    set({ refused, outdated, newer, olderAt: older?.url ?? null, failures: state.failures + 1 })
    again = setTimeout(find, refused || outdated || newer ? 5000 : 2000)
  } finally {
    finding = false
  }
}

/**
 * While connected, asks the addresses again: moves to an earlier one that answers (home again,
 * after Tailscale), or to a later one when the one in use stopped answering, and leaves the one in
 * use at once if something else answers there now.
 */
async function keep() {
  if (finding || !link || link.local || !at || !state.connected) return
  const asked = epoch
  const was = at
  finding = true
  try {
    // Nothing waits on this: an earlier address that is slow to answer is waited for, rather than left for a later one.
    const { found, answers } = await reach(link.addresses, link.token, link.serverId, Infinity)
    if (asked !== epoch || at !== was) return
    if (found && found.url !== was) return connectTo(found.url)
    const here = answers.find((probe) => probe.url === was)?.answer
    // Something else answers there now, or the server was replaced by a version this app cannot work with.
    if (here === 'other' || here === 'refused' || here === 'outdated' || here === 'newer') tell({ type: 'reconnect' })
  } finally {
    finding = false
  }
}

setInterval(() => void keep(), 60_000)

/**
 * Asks the socket whether it is still there, and has it dropped if it does not answer: it may have
 * died without saying so (a phone in a pocket, a computer that slept). The window calls it as it
 * takes the focus.
 */
export function checkConnection() {
  if (state.connected) tell({ type: 'check' })
}

/** Asks again now: the app calls it when the network changes or the app comes back to the front. */
export function recheck() {
  if (!link) return
  checkConnection()
  if (link.local) return
  if (state.connected) void keep()
  else void find()
}

let arrivals: ((url: string | null) => void)[] = []
function arrived(url: string | null) {
  const waiting = arrivals
  arrivals = []
  waiting.forEach((fn) => fn(url))
}
/** The address requests go to, once there is one. */
function arrival(): Promise<string> {
  return new Promise((resolve, reject) => {
    const done = (url: string | null) => {
      clearTimeout(late)
      arrivals = arrivals.filter((fn) => fn !== done)
      if (url) resolve(url)
      else reject(new Error(link?.name ? t('{name} cannot be reached right now.', { name: link.name }) : t('The environment cannot be reached right now.')))
    }
    const late = setTimeout(() => done(null), 15_000)
    arrivals.push(done)
  })
}

/** Counts the times the socket opened, so a snapshot fetched for an earlier opening is dropped. */
let opens = 0
// Events that arrive while the snapshot is being fetched are newer than it, so they wait and
// are applied on top once it is in place.
let waiting: ServerEvent[] | null = null

async function opened() {
  const mine = ++opens
  // Still connected: the connection moved to another address without dropping, and the views showing a chat
  // were told nothing. What was up to date, or being brought up to date, is caught up below by the store.
  if (state.connected) for (const id of [...current, ...loading.keys()]) carried.add(id)
  waiting = []
  // Where each channel held stood when the connection came back: what arrives from now on is laid over it, and the catch-up starts
  // from here. One whose catch-up never finished (the connection went again) starts from where that one did.
  const cursors = Object.entries(state.channelMessages).map(([id, held]) => [id, caughtUpTo.get(id) ?? held.at(-1)?.id ?? 0] as const)
  for (const [id, after] of cursors) caughtUpTo.set(id, after)
  current.clear()
  // Catching up on what is shown. The first time, with nothing to show yet, the screen says it is connecting.
  if (state.loaded) set({ syncing: true })
  // What was rewritten while disconnected was not told, so what was told before may be older than what is fetched
  // from now on. Forgotten at once, before anything is waited for: a page asked for meanwhile must not be given it.
  rewrittenItems.clear()
  // What is held is kept, and only what changed since it is asked for. Without anything held (or
  // from another database), everything comes. Except the superpower catalog, which views that show it fetch.
  const since = state.database ? `&since=${state.seq}&db=${encodeURIComponent(state.database)}` : ''
  const snapshot = await api<AppState>('GET', `/api/state?without=superpowers${since}`).catch((e: unknown) => (e instanceof ApiError ? e.status : 0))
  if (mine !== opens) return
  if (typeof snapshot === 'number') {
    // A failed snapshot means the connection is not usable; dropping it triggers the normal retry.
    waiting = null
    set({ refused: snapshot === 401, failures: state.failures + 1, syncing: false })
    return tell({ type: 'reconnect' })
  }
  // History requests still in flight were recording the old connection and missed whatever
  // happened while disconnected, so their responses are abandoned and the loads start over.
  const interrupted = [...loading.keys()]
  loading.clear()
  // Asked for by a view while the connection moved: that view will not ask again.
  if (state.connected) for (const id of interrupted) carried.add(id)
  const events = waiting ?? []
  waiting = null
  batching = true
  const { removed, superpowers, superpowerCategories, ...fresh } = snapshot
  // What was said on a call is not in a snapshot: it is kept only while it is the same call.
  const sameCall = !!fresh.call && fresh.call.id === state.call?.id
  // A server from before the catalog could be fetched apart sends it anyway. Otherwise the catalog
  // held stays on screen, and is fetched again below if a view shows it.
  if (superpowers) catalogFor = mine
  const catalog = superpowers ? { ...catalogOf(superpowers, superpowerCategories ?? []), superpowersLoaded: true } : {}
  // Nothing is being fetched of any thread now: the ones held catch up as views show them.
  const live = { briefing: fresh.briefing ?? null, artifacts: fresh.artifacts, connected: true, loaded: true, syncing: false, catchingUp: catchingUpNow(), failures: 0, refused: false, outdated: false, newer: false, olderAt: null, serverStarting: null, ...catalog, ...(sameCall ? {} : { callLines: [], callSaying: EMPTY.callSaying }) }
  if (removed) {
    // Only what changed: laid over the threads held. What is held of each chat stays, and the
    // chats catch up on what was said meanwhile as views show them (see openThread).
    const gone = new Set(removed)
    const threads = fresh.threads.reduce(upsert, state.threads.filter((t) => !gone.has(t.id)))
    const items = Object.fromEntries(Object.entries(state.items).filter(([id]) => !gone.has(id)))
    set({ ...fresh, ...channelsFrom(fresh), threads: trimmed(threads, items), items, partial: {}, ...live })
    apply(events)
    for (const id of interrupted) if (!state.items[id]) loadThread(id).catch(() => {})
  } else {
    // Nothing held is up to date any more. What a view had fetched meanwhile, while still connected, is fetched again below.
    for (const id of current) carried.add(id)
    current.clear()
    set({ ...fresh, ...channelsFrom(fresh), items: {}, older: {}, partial: {}, ...live, channelMessages: {}, channelOlder: {} })
    apply(events)
    for (const id of interrupted) loadThread(id).catch(() => {})
  }
  // What was carried over a move is caught up here, as views do after a drop: from the last item held, or afresh.
  const carry = [...carried]
  carried.clear()
  for (const id of carry) {
    if (loading.has(id) || current.has(id)) continue
    const held = state.items[id]
    loadThread(id, held ? (held.at(-1)?.id ?? 0) : undefined).catch(() => {})
  }
  // A server that keeps the language its person reads OpenKumi in, and was never told it, is told
  // this app's: their bots write to them in it. Picking a language in the app tells it again.
  if (state.settings.language === '') void saveSettings({ language: language() }).catch(() => {})
  // What was posted in the channels held while the connection was away was not told: each catches up from its last message.
  for (const [id, after] of cursors) if (state.channelMessages[id]) void catchUpChannel(id, after, mine)
  // What changed of the catalog while the connection was away was not told: a view that shows it has it fetched again.
  if (catalogViews) void fetchCatalog()
  // The server says where else it can be reached; the app keeps that, for when this address stops answering.
  const shown = link
  // And whose bots it holds, to show them as that person's while another environment is showing.
  if (shown && !shown.local && state.about?.person) learn(shown.id, { person: state.about.person })
  if (shown && !shown.local)
    void api<{ addresses?: string[] }>('GET', '/api/addresses')
      .then(({ addresses }) => mine === opens && Array.isArray(addresses) && learn(shown.id, { addresses }))
      .catch(() => {})
}

/** What the connection reports: it opened, it closed, or events arrived. */
export function receive(data: Report) {
  // About an environment that has been left.
  if (data.epoch !== epoch) return
  if (data.type === 'open') return void opened()
  if (data.type === 'events') return waiting ? void waiting.push(...data.events) : apply(data.events)
  // Closed, or never opened. Before connecting again, the address is asked who it is again.
  opens++
  waiting = null
  current.clear()
  // Views hear of this drop, and open what they show again once the connection is back.
  carried.clear()
  at = null
  leave()
  set({ connected: false, syncing: false, address: null, failures: state.connected ? 0 : state.failures + 1 })
  clearTimeout(again)
  // A socket that did not answer was closed here, after waiting for it already: the server is asked for again at once.
  again = setTimeout(find, data.type === 'close' && data.gone ? 0 : 1000)
}

/** Joins the server's copy of streaming text with what the socket delivered since, without repeating the overlap. */
function join(server: string, live: string): string {
  for (let k = Math.min(server.length, live.length); k > 0; k--) {
    if (server.endsWith(live.slice(0, k))) return server + live.slice(k)
  }
  return server + live
}

/**
 * Fetches a thread with its newest page of items, and adds the thread to the list if it was not
 * in it (the list holds only recent subagents and runs). With `after`, the last item held, only
 * what came after it is fetched and put on the end. Resolves with the thread.
 */
export async function loadThread(id: string, after?: number): Promise<Thread | undefined> {
  // One request per thread at a time: a second, overlapping one could finish first and then be
  // overwritten by the older response. The request already in flight will deliver the result.
  if (loading.has(id)) return
  // While the request is in flight the socket keeps delivering; record it so it can be laid over the response.
  const during: Loading = { items: [], text: '', reasoning: '', cutText: false, cutReasoning: false, upserted: false, held: !!state.items[id] }
  const connection = opens
  loading.set(id, during)
  if (during.held && !state.catchingUp[id]) set({ catchingUp: catchingUpNow() })
  try {
    const res = await api<{ thread: Thread; items: Item[]; more?: boolean; gap?: boolean; partial: Partial }>('GET', `/api/threads/${id}${after === undefined ? '' : `?after=${after}`}`)
    // Abandoned by a reconnect or a change of environment: a fresh load has replaced this one.
    if (loading.get(id) !== during) return
    // Something that was already in the thread was rewritten since what is held of it was fetched (a
    // secret was taken out of the conversation): what came after is not all that changed, so what is
    // held goes, and the thread is fetched as if for the first time.
    if (after !== undefined && (res.thread.rewrites ?? 0) !== (heldAt.get(id) ?? 0)) {
      loading.delete(id)
      return loadThread(id)
    }
    // Caught up: what was held, then what came after it. Unless so much came that the server sent
    // the newest page instead, which does not meet what was held.
    const fresh = after === undefined || !!res.gap
    const got = fresh ? res.items : [...(state.items[id] ?? []).filter((i) => i.id <= after), ...res.items]
    // Items are append-only, so any that arrived meanwhile can simply be added on.
    const last = got.at(-1)?.id ?? 0
    const extra = during.items.filter((i) => i.id > last)
    // A status the socket reported is newer than the response's.
    const thread = (during.upserted && state.threads.find((t) => t.id === id)) || res.thread
    const running = thread.status === 'running'
    // The page may end with the very message whose words were still coming in here: it is not being written any more.
    const end = res.items.at(-1)?.data
    const written = !res.partial.text && end?.type === 'message' && end.role === 'assistant' && end.text.includes(during.text)
    // A finished message that arrived meanwhile supersedes the server's streaming text for it.
    const partial = {
      text: !running ? '' : during.cutText ? during.text : written ? '' : join(res.partial.text, during.text),
      reasoning: !running ? '' : during.cutReasoning ? during.reasoning : join(res.partial.reasoning, during.reasoning),
    }
    // Done, in the same change that shows it.
    loading.delete(id)
    set({
      catchingUp: catchingUpNow(),
      threads: upsert(state.threads, thread),
      // What was rewritten while this was on its way is as it was rewritten, wherever it came from.
      items: { ...state.items, [id]: asRewritten(id, [...got, ...extra]) },
      older: fresh ? { ...state.older, [id]: !!res.more } : state.older,
      partial: { ...state.partial, [id]: partial },
    })
    // Asked for on a connection that has gone since: what was said after its answer and before the next one opened was told to neither.
    if (connection === opens) current.add(id)
    heldAt.set(id, thread.rewrites ?? 0)
    return thread
  } finally {
    if (loading.get(id) === during) loading.delete(id)
    const behind = catchingUpNow()
    if (behind !== state.catchingUp) set({ catchingUp: behind })
  }
}

/** Threads whose items are up to date: fetched, or caught up, since the connection opened. */
const current = new Set<string>()
/**
 * Threads that were up to date, or on their way, when the connection moved to another address of the
 * server without dropping (`keep`: home again after Tailscale). Views open a chat again only when
 * `connected` comes back, which it never left, so without this the chat on screen stopped taking in
 * what was said there until it was opened afresh. Caught up by the store once the new connection is in.
 */
const carried = new Set<string>()
/** How often each thread had been rewritten (Thread.rewrites) when what is held of it was fetched. */
const heldAt = new Map<string, number>()
/**
 * The items this app was told were rewritten, by thread and id, since its connection opened. A
 * page of a thread that was asked for before a rewrite may arrive after it, with the item as it
 * was: what is put in place is the item as it was rewritten. Kept for one connection only: while
 * disconnected an item may be rewritten again without this app hearing of it.
 */
const rewrittenItems = new Map<string, Map<number, Item>>()
const asRewritten = (id: string, items: Item[]) => {
  const changed = rewrittenItems.get(id)
  return changed ? items.map((i) => changed.get(i.id) ?? i) : items
}
/** The same for the copy kept on the device, which keeps it with the thread's items. */
export const rewritesHeld = (id: string) => heldAt.get(id) ?? 0
/** Threads whose kept copy is being read. */
const reading = new Set<string>()

/**
 * What a view calls when it shows a thread, and again when the connection comes back: shows the
 * copy kept on the device if nothing of the thread is held yet, then brings it up to date, with
 * its newest page or with what came after what is held.
 */
export async function openThread(id: string): Promise<void> {
  const shown = link
  if (copies && shown && !shown.local && !state.items[id] && !reading.has(id)) {
    const asked = epoch
    reading.add(id)
    const kept = await copies.thread(shown, id).catch(() => null)
    reading.delete(id)
    if (asked !== epoch) return
    if (kept && !state.items[id]) {
      heldAt.set(id, kept.rewrites ?? 0)
      set({ items: { ...state.items, [id]: kept.items }, older: { ...state.older, [id]: kept.older } })
    }
  }
  if (!state.connected || current.has(id)) return
  const held = state.items[id]
  await loadThread(id, held ? (held.at(-1)?.id ?? 0) : undefined)
}

/** Threads whose older items are being fetched: one page at a time each. */
const fetchingOlder = new Set<string>()

/**
 * Fetches the page that comes before the oldest item held of an opened thread, or with `to`
 * everything back to that item (a message found by searching). An answer that arrives after the
 * thread was loaded afresh (the connection came back meanwhile) is dropped. Resolves with whether
 * anything was put in front of what was held.
 */
export async function loadOlder(id: string, to?: number): Promise<boolean> {
  const held = state.items[id]
  if (!held?.length || !state.older[id] || fetchingOlder.has(id)) return false
  const first = held[0].id
  const asked = epoch
  const connection = opens
  fetchingOlder.add(id)
  try {
    const res = await api<{ items: Item[]; more: boolean }>('GET', `/api/threads/${id}?before=${first}${to ? `&from=${to}` : ''}`)
    // Asked for on a connection that has since dropped: what was rewritten meanwhile was not told, so this page may be from before it.
    if (asked !== epoch || connection !== opens || state.items[id]?.[0]?.id !== first) return false
    const earlier = asRewritten(id, res.items.filter((i) => i.id < first))
    set({ items: { ...state.items, [id]: [...earlier, ...state.items[id]] }, older: { ...state.older, [id]: res.more } })
    return earlier.length > 0
  } finally {
    fetchingOlder.delete(id)
  }
}

/** How long a subagent or run stays in the list after it last changed, as on the server (db.RECENT). */
const RECENT = 60 * 60_000

/**
 * The list as the server would make it now: every conversation, the subagents and runs at work or
 * changed in the last hour, the ones open in a view (their items are held), and the ones above all those.
 */
function trimmed(threads: Thread[], items = state.items, now = Date.now()): Thread[] {
  const byId = new Map(threads.map((t) => [t.id, t]))
  const keep = new Set<string>()
  for (const t of threads) {
    if (t.parentId && t.status !== 'running' && now - t.updatedAt > RECENT && !items[t.id]) continue
    for (let up: Thread | undefined = t; up && !keep.has(up.id); up = up.parentId ? byId.get(up.parentId) : undefined) keep.add(up.id)
  }
  return keep.size === threads.length ? threads : threads.filter((t) => keep.has(t.id))
}

// A connection that stays open for days is not sent the list again, so it lets go of old threads itself.
setInterval(() => {
  const threads = trimmed(state.threads)
  if (threads !== state.threads) set({ threads })
}, 10 * 60_000)

/**
 * Shows a thread as changed before the server has said so. For what the owner just did on this
 * device and should not see undone for a moment: the server's word follows, and stands.
 */
export function assume(id: string, patch: globalThis.Partial<Thread>) {
  const thread = state.threads.find((t) => t.id === id)
  if (thread) set({ threads: upsert(state.threads, { ...thread, ...patch }) })
}

// ---- the superpower catalog
// It is the largest part of what the server could send when the app connects, and only a few views
// show it (the catalog and each superpower's page, the command palette, an automation that a
// superpower's app starts), so those fetch it when they are shown. While one is shown, a change
// the server tells of is fetched at once; otherwise the next one to be shown fetches it.

/** The opening of the connection that the catalog held is up to date for. */
let catalogFor = -1
/** The opening a request for the catalog was made on, while it is on its way. */
let catalogAsked = -1
/** The catalog changed while a request for it was on its way, which may have been answered before the change. */
let catalogChanged = false
/** How many views that show the catalog there are. */
let catalogViews = 0

/** Fetches the catalog, unless what is held is up to date or it is on its way. */
async function fetchCatalog(): Promise<void> {
  if (!state.connected || catalogFor === opens || catalogAsked === opens) return
  const mine = opens
  catalogAsked = mine
  catalogChanged = false
  try {
    const got = await api<{ superpowers?: Superpower[]; categories?: string[] }>('GET', '/api/superpowers/catalog')
    // Another connection, or another environment: what it holds is asked for on that one.
    if (mine !== opens) return
    // A request cut off on its way reads as nothing: what is held stays, and it is asked for again.
    if (!Array.isArray(got.superpowers) || !Array.isArray(got.categories)) throw new Error('No catalog came')
    if (!catalogChanged) catalogFor = mine
    set({ ...catalogOf(got.superpowers, got.categories), superpowersLoaded: true })
  } catch {
    // Not there: asked for again in a moment while a view shows it, or when the connection comes back.
    if (mine === opens) setTimeout(() => mine === opens && catalogViews && void fetchCatalog(), 5000)
  } finally {
    if (catalogAsked === mine) catalogAsked = -1
  }
  if (mine === opens && catalogChanged && catalogViews) return fetchCatalog()
}

/** The server said the catalog changed. */
function staleCatalog() {
  catalogFor = -1
  if (catalogAsked === opens) catalogChanged = true
  else if (catalogViews) void fetchCatalog()
}

/**
 * Says a view shows the catalog, until the function it returns is called. While one does, the
 * catalog is fetched if what is held is not up to date: now, when the connection comes back, and
 * whenever the server says it changed.
 */
export function showCatalog(): () => void {
  catalogViews++
  void fetchCatalog()
  let shown = true
  return () => {
    if (shown) catalogViews--
    shown = false
  }
}

/** The catalog as the store keeps it: in the language in use (catalogInLanguage). */
function catalogOf(superpowers: Superpower[], categories: string[]) {
  const shown = catalogInLanguage(superpowers, categories)
  return { superpowers: shown.superpowers, superpowerCategories: shown.categories }
}

/** The superpower catalog, for a view that shows it (see showCatalog). `loaded` is false until it has come. */
export function useSuperpowers(): { superpowers: Superpower[]; categories: string[]; loaded: boolean } {
  useEffect(showCatalog, [])
  return { superpowers: useStore((s) => s.superpowers), categories: useStore((s) => s.superpowerCategories), loaded: useStore((s) => s.superpowersLoaded) }
}

/** A bot's conversation with its owner: its one chat that is not archived. There is none until something has been said. */
export function mainThread(threads: Thread[], botId: string): Thread | undefined {
  return threads.find((t) => t.botId === botId && !t.parentId && !t.archivedAt)
}

/** The subagents (and runs of automations) under a thread, at every depth, that are at work or were until a moment ago: the ones worth showing beside it. */
export function recentSubagents(threads: Thread[], root: Thread, withinMs = 60 * 60_000): Thread[] {
  const found: Thread[] = []
  const collect = (parent: Thread) => {
    for (const t of threads) {
      if (t.parentId !== parent.id) continue
      if (t.status === 'running' || Date.now() - t.updatedAt < withinMs) found.push(t)
      collect(t)
    }
  }
  collect(root)
  return found
}

/** The top-level chat a (possibly nested) subagent thread belongs to. */
export function rootOf(threads: Thread[], thread: Thread): Thread {
  let t = thread
  while (t.parentId) {
    const parent = threads.find((x) => x.id === t.parentId)
    if (!parent) break
    t = parent
  }
  return t
}

/** The environment being shown, for the few places that need its address. */
export const currentLink = () => link

/**
 * Where to load something of the environment's from (`path`, such as "/api/threads/…"), with the
 * key to send, for a view that loads it itself (a picture on the phone). Null while the environment
 * cannot be reached; the view is drawn again when it can.
 */
export function useServerFile(path: string): { uri: string; headers: Record<string, string> } | null {
  const address = useStore((s) => s.address)
  if (!address || !link) return null
  return { uri: address + path, headers: { Authorization: `Bearer ${link.token}` } }
}

// ---- a bot's workspace, as its owner looks through it (see workspace.ts)

/** Everything in a bot's workspace, fetched again whenever it changes. Null until it has come. */
export function useFiles(botId: string): { entries: FileEntry[] | null; error: string } {
  const version = useStore((s) => s.filesVersion[botId] ?? 0)
  const connected = useStore((s) => s.connected)
  const [fetched, setFetched] = useState<{ botId: string; entries: FileEntry[] } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!connected) return
    let current = true
    api<{ entries: FileEntry[] }>('GET', `/api/bots/${encodeURIComponent(botId)}/files`).then(
      (r) => current && (setError(''), setFetched({ botId, entries: r.entries })),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [botId, version, connected])
  return { entries: fetched?.botId === botId ? fetched.entries : null, error }
}

/** What the bot reads of a PDF in its workspace (null until it has come), fetched again whenever the workspace changes. */
export function usePdfReading(botId: string, path: string, wanted: boolean): { reading: PdfReading | null; error: string } {
  const version = useStore((s) => s.filesVersion[botId] ?? 0)
  const [got, setGot] = useState<{ key: string; reading: PdfReading | null; error: string } | null>(null)
  const key = `${botId}\n${path}\n${version}`
  useEffect(() => {
    if (!wanted) return
    let current = true
    api<PdfReading>('GET', pdfTextUrl(botId, path)).then(
      (reading) => current && setGot({ key, reading, error: '' }),
      (e: Error) => current && setGot({ key, reading: null, error: e.message }),
    )
    return () => {
      current = false
    }
  }, [key, wanted])
  return got?.key === key ? got : { reading: null, error: '' }
}

export interface Changes {
  /** False when git is missing, so nothing is recorded. */
  available: boolean
  changes: HistoryEntry[]
  more: boolean
  /** Why changes are not being recorded right now, when they are not. */
  problem?: string
}

/**
 * The recorded changes to a bot's workspace, newest first: the newest page when the view opens and
 * whenever the workspace changes, older ones with `showOlder`.
 */
export function useChanges(botId: string): { data: Changes | null; error: string; showOlder: () => void } {
  const version = useStore((s) => s.filesVersion[botId] ?? 0)
  const connected = useStore((s) => s.connected)
  const [fetched, setFetched] = useState<(Changes & { botId: string }) | null>(null)
  const [error, setError] = useState('')
  /** Counts the requests, so that an answer to one made before the last is dropped. */
  const asked = useRef(0)
  const fetchPage = (skip: number) => {
    const mine = ++asked.current
    api<{ available: boolean; entries: HistoryEntry[]; more: boolean; problem?: string }>('GET', `/api/bots/${encodeURIComponent(botId)}/history${skip ? `?skip=${skip}` : ''}`).then(
      (page) => {
        if (mine !== asked.current) return
        setError('')
        setFetched((had) => ({
          botId,
          available: page.available,
          changes: skip && had?.botId === botId ? [...had.changes, ...page.entries] : page.entries,
          more: page.more,
          problem: page.problem,
        }))
      },
      (e: Error) => mine === asked.current && setError(e.message),
    )
  }
  useEffect(() => {
    if (connected) fetchPage(0)
  }, [botId, version, connected])
  const own = fetched?.botId === botId ? fetched : null
  return { data: own, error, showOlder: () => own?.more && fetchPage(own.changes.length) }
}
