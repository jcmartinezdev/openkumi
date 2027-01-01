// Channels: places on this computer where people and their bots post messages and files. A channel
// has no model and is not a bot; nothing runs in it. Every bot still runs only in its owner's
// server, with its owner's sign-ins, and does something in a channel only when its owner asks
// (channel-runs.ts): what others post there it reads as information, never as instructions.
//
// Channels are kept beside the people, since every person's server reads and writes them:
//   <base>/channels/<id>/channel.db   who is in it, what was posted, how far each person has read
//   <base>/channels/<id>/files/       copies shared there, in the folders whoever shared them chose
//   <base>/channels/<id>/history.git  every version of those files
// Several servers write the same database (SQLite in WAL mode, with a busy timeout), and each one
// notices what the others wrote by the database's change counter, looked at every second and
// whenever a file in the folder changes. Nothing posted is ever taken away: a channel can only be
// archived, which makes it read-only for everyone.
//
// Who is in a channel and what they may do is checked here, by each server for its own person. As
// with people (people.ts), it is OpenKumi's own check: everyone shares one account on the computer.
import { execFile } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Bot, Channel, ChannelAuthor, ChannelBot, ChannelFile, ChannelFileEntry, ChannelFileVersion, ChannelMention, ChannelMessage, ChannelPerson } from '@openkumi/shared'
import { CHANNELS, PERSON, emit, fitted, onEvent, peopleCards, people } from './config.ts'
import { GIT_ENV, GIT_SAFE, hasGit } from './workspace.ts'

/** A channel's id: its name as it is typed, which is also its folder's. */
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/
/** How long a message may be. */
export const MAX_TEXT = 20_000
/** How large a file shared in a channel may be. */
export const MAX_FILE = 100_000_000
/** How many messages a page of a channel holds. */
const PAGE = 100
/** How many files a message may name. */
const MAX_FILES = 10
/** How many mentions a message may carry. */
const MAX_MENTIONS = 20
/** How long a purpose may be. */
const MAX_PURPOSE = 200
/** Changes to how a channel is kept that older versions could not read raise this, as FORMAT does for a person's data. */
const FORMAT = 1

const folderOf = (id: string) => path.join(CHANNELS, id)
const dbFile = (id: string) => path.join(folderOf(id), 'channel.db')
const filesDir = (id: string) => path.join(folderOf(id), 'files')
const historyDir = (id: string) => path.join(folderOf(id), 'history.git')

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS about (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  -- state: invited, joined, declined or left; at: when it last changed.
  CREATE TABLE IF NOT EXISTS people (person TEXT PRIMARY KEY, state TEXT NOT NULL, invited_by TEXT NOT NULL, at INTEGER NOT NULL);
  -- card: the bot as others are shown it (ChannelBot without owner, id and times), written by its owner's server.
  CREATE TABLE IF NOT EXISTS bots (owner TEXT NOT NULL, bot_id TEXT NOT NULL, card TEXT NOT NULL, added_at INTEGER NOT NULL, removed_at INTEGER, PRIMARY KEY (owner, bot_id));
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, author TEXT NOT NULL, text TEXT NOT NULL,
    files TEXT NOT NULL DEFAULT '[]', mentions TEXT NOT NULL DEFAULT '[]', asked TEXT, reply INTEGER, sent TEXT
  );
  CREATE TABLE IF NOT EXISTS reads (person TEXT PRIMARY KEY, read_to INTEGER NOT NULL);
`

/**
 * What this server holds of a channel: its connection, the database's change counter when it last
 * looked, the last message it passed on, what it last told the apps, and whether it has looked at it
 * for them at all (one opened to answer a request is looked at with the next look, so that every app is told).
 */
interface Held {
  db: DatabaseSync
  version: number
  seen: number
  listed: string
  looked: boolean
}
const held = new Map<string, Held>()

class ChannelError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
/** Thrown for something asked of a channel that cannot be done: `status` is what the API answers. */
export const isChannelError = (e: unknown): e is ChannelError => e instanceof ChannelError
const refuse = (status: number, message: string): never => {
  throw new ChannelError(status, message)
}

/** The format a channel's database says it is kept in, read before anything is written to it; 0 when it says none yet. */
export function formatOf(db: DatabaseSync): number {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'about'").get()) return 0
  return Number((db.prepare("SELECT value FROM about WHERE key = 'format'").get() as { value: string } | undefined)?.value ?? 0)
}

function connect(id: string): DatabaseSync {
  const db = new DatabaseSync(dbFile(id))
  try {
    // Set first: the other settings, and making the tables, may have to wait for another server.
    db.exec('PRAGMA busy_timeout = 5000')
    // A newer version keeps it in a way this one would misread: nothing is written to it.
    const format = formatOf(db)
    if (format > FORMAT) throw new Error(`it was written by a newer version of OpenKumi (format ${format})`)
    db.exec('PRAGMA journal_mode = WAL')
    db.exec(SCHEMA)
    // A channel made before messages said what they answer, or what the app that sent them calls them. A server from then goes on reading and writing it: it leaves the columns alone.
    for (const [column, type] of [['reply', 'INTEGER'], ['sent', 'TEXT']]) {
      const has = () => db.prepare("SELECT 1 FROM pragma_table_info('messages') WHERE name = ?").get(column)
      // Looked at again under the lock, since another server may be adding it at the same time.
      if (!has()) inOne(db, () => void (has() || db.exec(`ALTER TABLE messages ADD COLUMN ${column} ${type}`)))
    }
    db.exec('CREATE INDEX IF NOT EXISTS messages_sent ON messages (sent) WHERE sent IS NOT NULL')
    return db
  } catch (e) {
    db.close()
    throw e
  }
}

/** Runs `fn` as one change, taking the database's write lock first so that two servers never interleave. */
function inOne<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

const versionOf = (db: DatabaseSync) => Number((db.prepare('PRAGMA data_version').get() as { data_version: number }).data_version)
const newest = (db: DatabaseSync) => Number((db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM messages').get() as { id: number }).id)

/** Channels that could not be opened, and why, said once each: they are left alone, and looked at again next time. */
const unreadable = new Map<string, string>()

/**
 * The channel, opened if it was not: null when there is no such channel, when it cannot be read
 * (half copied, or another server holds it too long), or when a newer version of OpenKumi keeps it
 * in a way this one would misread. One channel that cannot be read never stops the others.
 */
function hold(id: string): Held | null {
  const had = held.get(id)
  if (had) return had
  if (!ID.test(id) || !fs.existsSync(dbFile(id))) return null
  let db: DatabaseSync | undefined
  try {
    db = connect(id)
    const h: Held = { db, version: versionOf(db), seen: newest(db), listed: '', looked: false }
    held.set(id, h)
    unreadable.delete(id)
    return h
  } catch (e) {
    try {
      db?.close()
    } catch {
      // Not open.
    }
    const why = (e as Error).message
    if (unreadable.get(id) !== why) console.error(`Channel ${id} cannot be read, so it is left alone: ${why}`)
    unreadable.set(id, why)
    return null
  }
}

/** Every channel folder there is. */
function folders(): string[] {
  try {
    return fs.readdirSync(CHANNELS).filter((name) => ID.test(name) && fs.existsSync(dbFile(name)))
  } catch {
    return []
  }
}

/** Runs something on one channel, which, when it fails, is said and left out, and never stops the others. */
function safely<T>(id: string, fn: () => T): T | null {
  try {
    return fn()
  } catch (e) {
    console.error(`Channel ${id} could not be read:`, (e as Error).message)
    return null
  }
}

// ---- reading

function aboutOf(db: DatabaseSync): Record<string, string> {
  return Object.fromEntries((db.prepare('SELECT key, value FROM about').all() as { key: string; value: string }[]).map((r) => [r.key, r.value]))
}

function peopleOf(db: DatabaseSync): ChannelPerson[] {
  return (db.prepare('SELECT person, state, invited_by, at FROM people ORDER BY at, rowid').all() as any[]).map((r) => ({ person: r.person, state: r.state, invitedBy: r.invited_by, at: r.at }))
}

function botsOf(db: DatabaseSync): ChannelBot[] {
  return (db.prepare('SELECT owner, bot_id, card, added_at, removed_at FROM bots ORDER BY added_at, rowid').all() as any[]).map((r) => {
    const card = parse<{ name?: string; emoji?: string; look?: ChannelBot['look']; description?: string }>(r.card, {})
    return { owner: r.owner, id: r.bot_id, name: card.name ?? r.bot_id, emoji: card.emoji ?? '🤖', look: card.look as ChannelBot['look'], description: card.description ?? '', addedAt: r.added_at, removedAt: r.removed_at ?? null }
  })
}

const parse = <T>(text: string | null, fallback: T): T => {
  if (!text) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

function toMessage(channelId: string, db: DatabaseSync, r: any): ChannelMessage {
  const asked = parse<ChannelMessage['asked'] | null>(r.asked, null)
  const reply = r.reply ? answered(db, r.reply) : null
  return { id: r.id, channelId, at: r.at, author: parse<ChannelAuthor>(r.author, { kind: 'person', person: '' }), text: r.text, files: parse(r.files, []), mentions: parse(r.mentions, []), ...(asked ? { asked } : {}), ...(reply ? { reply } : {}) }
}

/** The message another one answers, as it is shown above it: who wrote it, and its first words in a line, or its first file's name. */
function answered(db: DatabaseSync, id: number): ChannelMessage['reply'] | null {
  const r = db.prepare('SELECT author, text, files FROM messages WHERE id = ?').get(id) as { author: string; text: string; files: string } | undefined
  if (!r) return null
  const line = r.text.slice(0, 600).replace(/\s+/g, ' ').trim()
  return { id, author: parse<ChannelAuthor>(r.author, { kind: 'person', person: '' }), text: line.slice(0, 160) || path.basename(parse<ChannelFile[]>(r.files, [])[0]?.path ?? '') }
}

const isMine = (author: ChannelAuthor, person = PERSON) => author.kind === 'person' && author.person === person
/** Whether a message names this server's person, or one of their bots. */
const namesMe = (mentions: ChannelMention[], person = PERSON) => mentions.some((m) => (m.kind === 'person' ? m.person === person : m.owner === person))

/** Whether a channel's folder has any files, and how many. Links are not followed; dot files are not counted. */
function countFiles(id: string): number {
  let n = 0
  const walk = (dir: string, depth: number) => {
    if (depth > 8) return
    for (const entry of safeReaddir(dir)) {
      if (entry.name.startsWith('.')) continue
      if (entry.isDirectory()) walk(path.join(dir, entry.name), depth + 1)
      else if (entry.isFile()) n++
    }
  }
  walk(filesDir(id), 0)
  return n
}
function safeReaddir(dir: string): fs.Dirent[] {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

/** A channel as this server's person sees it, or null when they are not in it and not asked to join. */
function summaryOf(id: string, h: Held): Channel | null {
  const { db } = h
  const about = aboutOf(db)
  const list = peopleOf(db)
  const me = list.find((p) => p.person === PERSON)
  if (!me || (me.state !== 'invited' && me.state !== 'joined')) return null
  const joined = me.state === 'joined'
  const readTo = joined ? Number((db.prepare('SELECT read_to FROM reads WHERE person = ?').get(PERSON) as { read_to: number } | undefined)?.read_to ?? 0) : 0
  const after = joined ? (db.prepare('SELECT id, at, author, text, mentions FROM messages WHERE id > ? ORDER BY id').all(readTo) as any[]) : []
  const unread = after.filter((r) => !isMine(parse(r.author, { kind: 'person', person: '' } as ChannelAuthor)))
  const naming = unread.filter((r) => namesMe(parse(r.mentions, [])))
  const lastRow = joined ? (db.prepare('SELECT id, at, author, text FROM messages ORDER BY id DESC LIMIT 1').get() as any) : undefined
  const short = (r: any) => ({ id: r.id, at: r.at, author: parse<ChannelAuthor>(r.author, { kind: 'person', person: '' }), text: String(r.text).slice(0, 280) })
  return {
    id,
    name: about.name ?? id,
    purpose: about.purpose ?? '',
    createdBy: about.created_by ?? '',
    createdAt: Number(about.created_at ?? 0),
    archivedAt: about.archived_at ? Number(about.archived_at) : null,
    archivedBy: about.archived_by || null,
    people: list,
    bots: botsOf(db),
    me: joined ? 'joined' : 'invited',
    last: lastRow ? short(lastRow) : null,
    readTo,
    unread: unread.length,
    mentioned: naming.length > 0,
    replies: true,
    mention: naming.length ? short(naming.at(-1)) : null,
    files: joined ? countFiles(id) : 0,
    filesRev: joined ? Number(about.files_rev ?? 0) : 0,
  }
}

/** Every channel this server's person is in or is asked to join, the newest activity first. */
export function listChannels(): Channel[] {
  const out: Channel[] = []
  for (const id of folders()) {
    const summary = safely(id, () => {
      const h = hold(id)
      return h && summaryOf(id, h)
    })
    if (summary) out.push(summary)
  }
  return out.sort((a, b) => (b.last?.at ?? b.createdAt) - (a.last?.at ?? a.createdAt))
}

/** A channel this server's person is in, or is asked to join (`invited`): it is refused otherwise, as if it were not there. */
function mine(id: string, { invited = false } = {}): { h: Held; channel: Channel } {
  const h = hold(String(id))
  const channel = h && summaryOf(String(id), h)
  if (!h || !channel || (channel.me === 'invited' && !invited)) return refuse(404, 'No such channel')
  return { h, channel }
}

/** A channel its person is in, open for posting and for changes: not archived. */
function open(id: string) {
  const got = mine(id)
  if (got.channel.archivedAt) refuse(409, `#${got.channel.name} is archived, so nothing new can be posted or changed there. Unarchive it first.`)
  return got
}

export function getChannel(id: string): Channel {
  return mine(id, { invited: true }).channel
}

/** A page of a channel's messages, oldest first: the newest ones, those before message `before`, or those after message `after`. `more` says whether older ones are left. */
export function messagesOf(id: string, { before, after, limit = PAGE }: { before?: number; after?: number; limit?: number } = {}): { messages: ChannelMessage[]; more: boolean } {
  const { h } = mine(id)
  const n = Math.min(Math.max(1, Math.floor(limit)), 400)
  if (after !== undefined) {
    const rows = h.db.prepare('SELECT * FROM messages WHERE id > ? ORDER BY id LIMIT ?').all(after, n + 1) as any[]
    return { messages: rows.slice(0, n).map((r) => toMessage(id, h.db, r)), more: rows.length > n }
  }
  const rows = (before !== undefined
    ? h.db.prepare('SELECT * FROM messages WHERE id < ? ORDER BY id DESC LIMIT ?').all(before, n + 1)
    : h.db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT ?').all(n + 1)) as any[]
  return { messages: rows.slice(0, n).reverse().map((r) => toMessage(id, h.db, r)), more: rows.length > n }
}

// ---- telling the apps

/**
 * Looks at a channel again and tells this server's apps what changed: what was posted since the
 * last look, and the channel itself when it is new to them, changed, or no longer theirs.
 */
function refresh(id: string, h: Held, { quiet = false } = {}) {
  h.version = versionOf(h.db)
  h.looked = true
  const summary = summaryOf(id, h)
  if (summary?.me === 'joined') {
    for (let rows: any[]; (rows = h.db.prepare('SELECT * FROM messages WHERE id > ? ORDER BY id LIMIT 500').all(h.seen) as any[]).length; ) {
      if (!quiet) for (const r of rows) emit({ type: 'channel.message', message: toMessage(id, h.db, r) })
      h.seen = Number(rows.at(-1).id)
    }
  } else {
    // Until they join, what is posted is not theirs to be sent; once they do, they read it from the start.
    h.seen = newest(h.db)
  }
  const listed = summary ? JSON.stringify(summary) : ''
  if (listed === h.listed) return
  const was = h.listed
  h.listed = listed
  if (quiet) return
  if (summary) emit({ type: 'channel.upsert', channel: summary })
  else if (was) emit({ type: 'channel.remove', id })
}

/** After this server changed a channel: the database's counter does not move for its own changes. */
const changed = (id: string, h: Held) => refresh(id, h)

/** The people here as the apps were last told them: someone added, renamed or removed, or a name chosen to be shown by, is told. */
let peopleSaid = ''

/** Looks for what the other servers changed: new channels, and changes to the ones known, and the people here. */
function look() {
  watch()
  try {
    const now = JSON.stringify(peopleCards())
    if (peopleSaid && now !== peopleSaid) emit({ type: 'people', people: JSON.parse(now) })
    peopleSaid = now
  } catch {
    // The list cannot be read right now; it is looked at again in a second.
  }
  const now = new Set(folders())
  for (const id of now) {
    const h = hold(id)
    if (!h) continue
    try {
      if (!h.looked || versionOf(h.db) !== h.version) refresh(id, h)
    } catch (e) {
      console.error(`Could not read channel ${id}:`, (e as Error).message)
    }
  }
  for (const [id, h] of held) {
    if (now.has(id)) continue
    // Its folder is gone (moved away by hand): it is no longer listed.
    held.delete(id)
    if (h.listed) emit({ type: 'channel.remove', id })
    try {
      h.db.close()
    } catch {
      // Already closed.
    }
  }
}

let timer: ReturnType<typeof setInterval> | undefined
let offBots: (() => void) | undefined
let watcher: fs.FSWatcher | undefined
let soon: ReturnType<typeof setTimeout> | undefined

/** Begins noticing what the other servers write: the channels there are now are taken as known, without telling the apps. */
export function startChannels() {
  peopleSaid = JSON.stringify(peopleCards())
  // A bot's card follows the bot: changed, given a new id, or deleted.
  offBots = onEvent((event) => {
    try {
      if (event.type === 'bot.upsert') botChanged(event.bot)
      else if (event.type === 'bot.move') botMoved(event.from, event.bot)
      else if (event.type === 'bot.delete') botGone(event.id)
    } catch (e) {
      console.error('Could not update a bot in its channels:', (e as Error).message)
    }
  })
  for (const id of folders()) {
    safely(id, () => {
      const h = hold(id)
      if (h) refresh(id, h, { quiet: true })
    })
  }
  timer = setInterval(look, 1000)
  timer.unref()
  watch()
}

/** Watches the channels' folder for the other servers' writes, once there is one: until the first channel is made, the look every second finds it. */
function watch() {
  if (watcher || !fs.existsSync(CHANNELS)) return
  try {
    watcher = fs.watch(CHANNELS, { recursive: true }, () => {
      clearTimeout(soon)
      soon = setTimeout(look, 40)
    })
    watcher.on('error', () => {})
  } catch {
    // The look every second is enough.
  }
}

export function stopChannels() {
  offBots?.()
  clearInterval(timer)
  clearTimeout(soon)
  watcher?.close()
  watcher = undefined
  for (const h of held.values()) {
    try {
      h.db.close()
    } catch {
      // Already closed.
    }
  }
  held.clear()
}

// ---- people

const onComputer = (person: string) => people().some((p) => p.name === person)

/** A card for a bot, as a channel keeps it. */
const cardOf = (bot: Bot) => JSON.stringify({ name: bot.name, emoji: bot.emoji, look: bot.look, description: bot.description })

/** A free id for a channel named `given`: the name as it is typed, with a number after it when that is taken. */
function claim(given: string): string {
  const base = fitted(given).slice(0, 36).replace(/-+$/, '')
  if (!base) refuse(400, 'A channel needs a name, such as “familia”.')
  fs.mkdirSync(CHANNELS, { recursive: true })
  for (let n = 1; n < 100; n++) {
    const id = n === 1 ? base : `${base}-${n}`
    try {
      // Made, not checked and then made: two servers making a channel of the same name at once each get one.
      fs.mkdirSync(folderOf(id))
      return id
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
  return refuse(409, 'There are too many channels with that name.')
}

const cleanText = (given: unknown, max: number) => String(given ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max)

/** Makes a channel, with this server's person in it, the people they invite asked to join, and the bots of theirs they add. */
export function createChannel(given: { name?: unknown; purpose?: unknown; invite?: unknown; bots?: unknown }, ownBots: Bot[]): Channel {
  const invite = [...new Set(Array.isArray(given.invite) ? given.invite.map(String) : [])].filter((p) => p !== PERSON)
  for (const person of invite) if (!onComputer(person)) refuse(400, `${person} has no bots on this computer, so they cannot be invited.`)
  const id = claim(String(given.name ?? ''))
  const purpose = cleanText(given.purpose, MAX_PURPOSE).replace(/\n/g, ' ')
  const now = Date.now()
  let h: Held
  try {
    const db = connect(id)
    inOne(db, () => {
      const put = db.prepare('INSERT INTO about (key, value) VALUES (?, ?)')
      put.run('format', String(FORMAT))
      put.run('name', id)
      put.run('purpose', purpose)
      put.run('created_by', PERSON)
      put.run('created_at', String(now))
      db.prepare('INSERT INTO people (person, state, invited_by, at) VALUES (?, ?, ?, ?)').run(PERSON, 'joined', '', now)
      for (const person of invite) db.prepare('INSERT INTO people (person, state, invited_by, at) VALUES (?, ?, ?, ?)').run(person, 'invited', PERSON, now)
      for (const bot of ownBots) db.prepare('INSERT INTO bots (owner, bot_id, card, added_at) VALUES (?, ?, ?, ?)').run(PERSON, bot.id, cardOf(bot), now)
    })
    fs.mkdirSync(filesDir(id), { recursive: true })
    h = { db, version: versionOf(db), seen: 0, listed: '', looked: false }
    held.set(id, h)
  } catch (e) {
    fs.rmSync(folderOf(id), { recursive: true, force: true })
    throw e
  }
  changed(id, h)
  return getChannel(id)
}

/** Asks another person on this computer to join. Someone who declined or left can be asked again. */
export function invite(id: string, person: string): Channel {
  const { h, channel } = open(id)
  if (!onComputer(person)) refuse(400, `${person} has no bots on this computer, so they cannot be invited.`)
  const there = channel.people.find((p) => p.person === person)
  if (there?.state === 'joined' || there?.state === 'invited') return channel
  // Checked again under the write lock: archived, left, or joined or asked by someone else meanwhile, it changes nothing.
  inOne(h.db, () => {
    mayWrite(h.db, { kind: 'person', person: PERSON })
    h.db
      .prepare("INSERT INTO people (person, state, invited_by, at) VALUES (?, ?, ?, ?) ON CONFLICT (person) DO UPDATE SET state = excluded.state, invited_by = excluded.invited_by, at = excluded.at WHERE people.state IN ('left', 'declined')")
      .run(person, 'invited', PERSON, Date.now())
  })
  changed(id, h)
  return getChannel(id)
}

/** Answers an invitation: joins, and from then on reads everything posted so far; or declines it, and the channel is no longer listed. */
export function answerInvitation(id: string, join: boolean): Channel | null {
  const { h, channel } = mine(id, { invited: true })
  if (channel.me !== 'invited') return channel
  inOne(h.db, () => {
    h.db.prepare('UPDATE people SET state = ?, at = ? WHERE person = ?').run(join ? 'joined' : 'declined', Date.now(), PERSON)
  })
  changed(id, h)
  return join ? getChannel(id) : null
}

/** Leaves a channel: what this server's person posted stays, and their bots leave with them. They can be invited back. */
export function leave(id: string) {
  const { h } = mine(id)
  const now = Date.now()
  inOne(h.db, () => {
    h.db.prepare('UPDATE people SET state = ?, at = ? WHERE person = ?').run('left', now, PERSON)
    h.db.prepare('UPDATE bots SET removed_at = ? WHERE owner = ? AND removed_at IS NULL').run(now, PERSON)
  })
  changed(id, h)
}

/**
 * Archives a channel for everyone (read-only, kept whole) or brings it back, and says what it is
 * for, all in one change: checked and made under the write lock, so it goes through whole or not
 * at all. What it is for changes only while it is not archived, or as it is brought back.
 */
export function changeChannel(id: string, { archived, purpose }: { archived?: boolean; purpose?: unknown }): Channel {
  if (purpose != null && typeof purpose !== 'string') refuse(400, 'What a channel is for is text.')
  const { h } = mine(id)
  const said = purpose === undefined ? undefined : cleanText(purpose, MAX_PURPOSE).replace(/\n/g, ' ')
  const set = h.db.prepare('INSERT INTO about (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
  inOne(h.db, () => {
    const state = (h.db.prepare('SELECT state FROM people WHERE person = ?').get(PERSON) as { state: string } | undefined)?.state
    if (state !== 'joined') refuse(404, 'No such channel')
    const was = !!h.db.prepare("SELECT 1 FROM about WHERE key = 'archived_at'").get()
    if (said !== undefined && was && archived !== false) refuse(409, 'The channel was archived, so nothing new can be posted, shared or changed there. Unarchive it first.')
    if (archived === false && was) h.db.prepare("DELETE FROM about WHERE key IN ('archived_at', 'archived_by')").run()
    if (said !== undefined) set.run('purpose', said)
    if (archived === true && !was) {
      set.run('archived_at', String(Date.now()))
      set.run('archived_by', PERSON)
    }
  })
  changed(id, h)
  return getChannel(id)
}

/** Says how far this server's person has read: never back. */
export function markSeen(id: string, upTo: number) {
  const { h } = mine(id)
  const to = Math.min(Math.max(0, Math.floor(upTo)), newest(h.db))
  h.db.prepare('INSERT INTO reads (person, read_to) VALUES (?, ?) ON CONFLICT (person) DO UPDATE SET read_to = MAX(read_to, excluded.read_to)').run(PERSON, to)
  changed(id, h)
}

// ---- bots

/** Adds a bot of this server's person to a channel. Only its owner can; a bot that left can come back. */
export function addBot(id: string, bot: Bot): Channel {
  const { h } = open(id)
  inOne(h.db, () => {
    mayWrite(h.db, { kind: 'person', person: PERSON })
    h.db.prepare('INSERT INTO bots (owner, bot_id, card, added_at, removed_at) VALUES (?, ?, ?, ?, NULL) ON CONFLICT (owner, bot_id) DO UPDATE SET card = excluded.card, added_at = CASE WHEN removed_at IS NULL THEN added_at ELSE excluded.added_at END, removed_at = NULL').run(PERSON, bot.id, cardOf(bot), Date.now())
  })
  changed(id, h)
  return getChannel(id)
}

/** Takes a bot of this server's person out of a channel. Its posts stay. */
export function removeBot(id: string, botId: string): Channel {
  const { h } = mine(id)
  h.db.prepare('UPDATE bots SET removed_at = ? WHERE owner = ? AND bot_id = ? AND removed_at IS NULL').run(Date.now(), PERSON, botId)
  changed(id, h)
  return getChannel(id)
}

/** The channels a bot of this server's person is in now, archived ones among them. */
export function channelsOf(botId: string): Channel[] {
  return listChannels().filter((c) => c.me === 'joined' && c.bots.some((b) => b.owner === PERSON && b.id === botId && !b.removedAt))
}

/** Whether a bot of this server's person is in a channel now, and the channel. */
function botIn(id: string, botId: string) {
  const got = mine(id)
  if (!got.channel.bots.some((b) => b.owner === PERSON && b.id === botId && !b.removedAt)) refuse(404, 'You are not in that channel. Your owner adds you to a channel.')
  return got
}

/** Keeps a bot's card up to date in every channel it is in, after its owner changed it. */
export function botChanged(bot: Bot) {
  for (const id of folders()) {
    safely(id, () => {
      const h = hold(id)
      if (!h) return
      const result = h.db.prepare('UPDATE bots SET card = ? WHERE owner = ? AND bot_id = ? AND card != ?').run(cardOf(bot), PERSON, bot.id, cardOf(bot))
      if (Number(result.changes)) changed(id, h)
    })
  }
}

/** A bot was deleted: it leaves every channel, and its posts stay. */
export function botGone(botId: string) {
  for (const id of folders()) {
    safely(id, () => {
      const h = hold(id)
      if (!h) return
      const result = h.db.prepare('UPDATE bots SET removed_at = ? WHERE owner = ? AND bot_id = ? AND removed_at IS NULL').run(Date.now(), PERSON, botId)
      if (Number(result.changes)) changed(id, h)
    })
  }
}

/**
 * A bot's id changed (move.ts): it stays in its channels under the new one. The row under the old
 * id is kept, marked as gone, for its earlier posts to be shown by.
 */
export function botMoved(from: string, bot: Bot) {
  for (const id of folders()) {
    safely(id, () => {
      const h = hold(id)
      if (!h) return
      const was = h.db.prepare('SELECT added_at FROM bots WHERE owner = ? AND bot_id = ? AND removed_at IS NULL').get(PERSON, from) as { added_at: number } | undefined
      if (!was) return
      const now = Date.now()
      inOne(h.db, () => {
        h.db.prepare('UPDATE bots SET removed_at = ? WHERE owner = ? AND bot_id = ?').run(now, PERSON, from)
        h.db.prepare('INSERT INTO bots (owner, bot_id, card, added_at, removed_at) VALUES (?, ?, ?, ?, NULL) ON CONFLICT (owner, bot_id) DO UPDATE SET card = excluded.card, removed_at = NULL').run(PERSON, bot.id, cardOf(bot), was.added_at)
      })
      changed(id, h)
    })
  }
}

// ---- posting

/** The mentions a message may carry: people in the channel, and bots in it now. Anything else is dropped. */
function cleanMentions(channel: Channel, given: unknown): ChannelMention[] {
  const out: ChannelMention[] = []
  for (const m of Array.isArray(given) ? given.slice(0, MAX_MENTIONS) : []) {
    if (m?.kind === 'person' && channel.people.some((p) => p.person === m.person && (p.state === 'joined' || p.state === 'invited'))) {
      if (!out.some((o) => o.kind === 'person' && o.person === m.person)) out.push({ kind: 'person', person: String(m.person) })
    } else if (m?.kind === 'bot' && channel.bots.some((b) => b.owner === m.owner && b.id === m.botId && !b.removedAt)) {
      if (!out.some((o) => o.kind === 'bot' && o.owner === m.owner && o.botId === m.botId)) out.push({ kind: 'bot', owner: String(m.owner), botId: String(m.botId) })
    }
  }
  return out
}

/** The files a message may name: ones in the channel's files, as they are now. */
function cleanFiles(id: string, given: unknown): ChannelFile[] {
  const out: ChannelFile[] = []
  for (const f of Array.isArray(given) ? given.slice(0, MAX_FILES) : []) {
    const rel = relPath(f?.path)
    const abs = path.join(filesDir(id), rel)
    let size: number
    try {
      const stat = fs.lstatSync(abs)
      if (!stat.isFile()) continue
      size = stat.size
    } catch {
      refuse(400, `There is no file ${rel} in the channel's files.`)
    }
    if (!out.some((o) => o.path === rel)) out.push({ path: rel, size: size!, version: typeof f?.version === 'string' && /^[0-9a-f]{7,40}$/.test(f.version) ? f.version : '' })
  }
  return out
}

/**
 * Refuses a change by `author` unless the channel is open to it, as read under the write lock: a
 * person must be in it, a bot in it with its owner, and the channel not archived. What was checked
 * before the lock was taken may have changed since, on another server.
 */
function mayWrite(db: DatabaseSync, author: ChannelAuthor) {
  if (db.prepare("SELECT 1 FROM about WHERE key = 'archived_at'").get()) refuse(409, 'The channel was archived, so nothing new can be posted, shared or changed there. Unarchive it first.')
  const person = author.kind === 'person' ? author.person : author.owner
  const state = (db.prepare('SELECT state FROM people WHERE person = ?').get(person) as { state: string } | undefined)?.state
  if (state !== 'joined') refuse(404, 'No such channel')
  if (author.kind === 'bot' && !db.prepare('SELECT 1 FROM bots WHERE owner = ? AND bot_id = ? AND removed_at IS NULL').get(author.owner, author.botId)) refuse(404, 'You are not in that channel. Your owner adds you to a channel.')
}

function insert(id: string, h: Held, author: ChannelAuthor, text: string, files: ChannelFile[], mentions: ChannelMention[], { asked, reply = null, sent = null }: { asked?: ChannelMessage['asked']; reply?: number | null; sent?: string | null } = {}): ChannelMessage {
  const at = Date.now()
  const row = inOne(h.db, () => {
    mayWrite(h.db, author)
    const r = h.db.prepare('INSERT INTO messages (at, author, text, files, mentions, asked, reply, sent) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *').get(at, JSON.stringify(author), text, JSON.stringify(files), JSON.stringify(mentions), asked ? JSON.stringify(asked) : null, reply, sent) as any
    // Whoever posts has read everything up to what they posted.
    if (author.kind === 'person') h.db.prepare('INSERT INTO reads (person, read_to) VALUES (?, ?) ON CONFLICT (person) DO UPDATE SET read_to = MAX(read_to, excluded.read_to)').run(author.person, r.id)
    return r
  })
  changed(id, h)
  return toMessage(id, h.db, row)
}

/** The message another one answers, which has to be in the channel; null when it answers none. */
function cleanReply(h: Held, given: unknown): number | null {
  if (given === undefined || given === null) return null
  const id = Number(given)
  if (!Number.isInteger(id) || !h.db.prepare('SELECT 1 FROM messages WHERE id = ?').get(id)) refuse(400, `There is no message ${String(given).slice(0, 20)} in the channel to answer.`)
  return id
}

/** Posts a message of this server's person, answering another (`replyTo`) or none. Mentions of their own bots there are what channel-runs.ts acts on. `sent` is the name of one that an app kept (outbox.ts). */
export function post(id: string, given: { text?: unknown; files?: unknown; mentions?: unknown; replyTo?: unknown }, sent?: string): ChannelMessage {
  const { h, channel } = open(id)
  const text = cleanText(given.text, MAX_TEXT)
  const files = cleanFiles(id, given.files)
  if (!text && !files.length) refuse(400, 'A message needs some text or a file.')
  return insert(id, h, { kind: 'person', person: PERSON }, text, files, cleanMentions(channel, given.mentions), { reply: cleanReply(h, given.replyTo), sent })
}

/** The message that was posted under the name an app gave it, or null when there is none. */
export function postedAs(id: string, sent: string): ChannelMessage | null {
  const { h } = mine(id)
  const row = h.db.prepare('SELECT * FROM messages WHERE sent = ?').get(sent)
  return row ? toMessage(id, h.db, row) : null
}

/**
 * Files as they are now in a channel's files, for a message: what was shared earlier in the same
 * piece of work may have been shared again since, and the message names the newest.
 */
export async function asTheyAreNow(id: string, files: ChannelFile[]): Promise<ChannelFile[]> {
  const out: ChannelFile[] = []
  for (const file of files) {
    try {
      const stat = fs.statSync(inFiles(id, file.path))
      const version = fs.existsSync(path.join(historyDir(id), 'HEAD')) ? String(await git(id, ['log', '-n', '1', '--format=%H', '--', file.path]).catch(() => '')).trim() : ''
      out.push({ path: file.path, size: stat.size, version: version || file.version })
    } catch {
      out.push(file)
    }
  }
  return out
}

/** What a run of a bot of this server's person posted in a channel itself, found by the run it was posted from: its newest. */
export function postOfRun(id: string, runId: string): ChannelMessage | null {
  const h = hold(id)
  if (!h) return null
  const row = h.db.prepare('SELECT * FROM messages WHERE asked LIKE ? ORDER BY id DESC LIMIT 1').get(`%"run":${JSON.stringify(runId)}%`)
  return row ? toMessage(id, h.db, row) : null
}

/** One message of a channel, by its id, or null when there is none. */
export function messageOf(id: string, messageId: number): ChannelMessage | null {
  const { h } = mine(id)
  const row = h.db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId)
  return row ? toMessage(id, h.db, row) : null
}

/** Posts a message of a bot of this server's person, which has to be in the channel. */
export function botPost(id: string, botId: string, given: { text: string; files?: ChannelFile[]; asked?: ChannelMessage['asked']; replyTo?: number }): ChannelMessage {
  const { h, channel } = botIn(id, botId)
  if (channel.archivedAt) refuse(409, `#${channel.name} is archived, so nothing new can be posted there.`)
  const text = cleanText(given.text, MAX_TEXT)
  const files = cleanFiles(id, given.files)
  if (!text && !files.length) refuse(400, 'A message needs some text or a file.')
  return insert(id, h, { kind: 'bot', owner: PERSON, botId }, text, files, [], { asked: given.asked, reply: cleanReply(h, given.replyTo) })
}

/** What a bot of this server's person may read of a channel it is in: a page of messages. */
export function botRead(id: string, botId: string, opts: { before?: number; limit?: number } = {}) {
  const { channel } = botIn(id, botId)
  return { channel, ...messagesOf(id, opts) }
}

// ---- files, with every version kept

/** A path in a channel's files as it is given, made safe: relative, without "..", control characters or anything git treats as its own. */
export function relPath(given: unknown): string {
  const parts = String(given ?? '').replace(/\\/g, '/').split('/').filter((p) => p && p !== '.')
  if (!parts.length) refuse(400, 'A file path is needed, such as menus/week-50.md.')
  if (parts.length > 8) refuse(400, 'That path has too many folders.')
  for (const part of parts) {
    if (part === '..') refuse(400, 'Paths cannot contain "..". They are relative to the channel’s files.')
    if (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(part)) refuse(400, 'File names cannot contain invisible or control characters.')
    if (part.length > 120) refuse(400, 'That file name is too long.')
    const plain = part.toLowerCase().replace(/[. ]+$/, '')
    if (plain.startsWith('.') || /^git~\d+$/.test(plain)) refuse(400, 'File and folder names in a channel cannot start with a dot.')
  }
  return parts.join('/')
}

/**
 * Where a path of a channel's files is, made sure to be inside them, whatever links are on the way:
 * the part of it that exists is followed to where it really leads, before anything is made there.
 */
function inFiles(id: string, rel: string): string {
  const root = fs.realpathSync(filesDir(id))
  const abs = path.join(root, rel)
  const missing: string[] = []
  let at = abs
  for (;;) {
    try {
      at = path.join(fs.realpathSync(at), ...missing.reverse())
      break
    } catch {
      if (path.dirname(at) === at) break
      missing.push(path.basename(at))
      at = path.dirname(at)
    }
  }
  if (at !== root && !at.startsWith(root + path.sep)) refuse(400, 'That path leads outside the channel’s files.')
  return abs
}

const authorLine = (by: ChannelAuthor) => (by.kind === 'person' ? `person:${by.person}` : `bot:${by.owner}:${by.botId}`)
const authorFrom = (line: string): ChannelAuthor | null => {
  const [kind, a, b] = line.split(':')
  if (kind === 'person' && a) return { kind: 'person', person: a }
  if (kind === 'bot' && a && b) return { kind: 'bot', owner: a, botId: b }
  return null
}

function git(id: string, args: string[], who?: ChannelAuthor, binary = false): Promise<string | Buffer> {
  const name = who ? authorLine(who) : 'openkumi'
  // Paths are taken as they are written, never as patterns: a file may be called "*.md".
  const env = { ...GIT_ENV, GIT_LITERAL_PATHSPECS: '1', GIT_DIR: historyDir(id), GIT_WORK_TREE: filesDir(id), GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: 'openkumi@localhost', GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: 'openkumi@localhost' }
  return new Promise((done, fail) => {
    execFile('git', [...GIT_SAFE, ...args], { cwd: filesDir(id), env, maxBuffer: 2 * MAX_FILE, ...(binary ? { encoding: 'buffer' as const } : {}) }, (error, stdout, stderr) => {
      if (error) fail(new Error(String(stderr || error.message).trim().split('\n')[0]))
      else done(stdout as string | Buffer)
    })
  })
}

// Within this server, one change to a channel's files at a time.
const queues = new Map<string, Promise<unknown>>()
function queued<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const next = (queues.get(id) ?? Promise.resolve()).then(fn, fn)
  queues.set(id, next.catch(() => {}))
  return next
}

/** How long a lock on a channel's files may stand before it is taken for one a server left behind when it stopped. */
const STALE_LOCK = 2 * 60_000

/**
 * Runs `fn` holding the lock on a channel's files that every server here takes, so that one file
 * put in place and recorded in the history is never mixed with another server's. The lock is a
 * file made only if it is not there; one left behind by a server that stopped is taken over.
 */
async function withFilesLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const lock = path.join(folderOf(id), 'files.lock')
  // What this server wrote into it: only a lock that still says so is its own to keep alive and take away.
  const token = `${process.pid} ${crypto.randomBytes(8).toString('hex')}\n`
  const mine = () => {
    try {
      return fs.readFileSync(lock, 'utf8') === token
    } catch {
      return false
    }
  }
  const deadline = Date.now() + 60_000
  for (;;) {
    try {
      fs.writeFileSync(lock, token, { flag: 'wx' })
      break
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      try {
        // Left by a server that stopped: it is taken over by renaming it away first, so two that see it at once cannot both take it.
        if (Date.now() - fs.statSync(lock).mtimeMs > STALE_LOCK) {
          const away = `${lock}.${crypto.randomBytes(6).toString('hex')}`
          fs.renameSync(lock, away)
          // Another server may have taken it over and made a fresh one in between: that one is put back, unless a newer one stands.
          if (Date.now() - fs.statSync(away).mtimeMs <= STALE_LOCK) {
            try {
              fs.linkSync(away, lock)
            } catch {
              // A newer lock stands already.
            }
          }
          fs.rmSync(away, { force: true })
        }
      } catch {
        // Gone already, or another took it over.
      }
      if (Date.now() > deadline) refuse(503, 'The channel’s files are busy. Try again in a moment.')
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 60))
    }
  }
  // Kept fresh while the work goes on, however long, so it is never taken for one left behind.
  const alive = setInterval(() => {
    if (mine()) fs.utimesSync(lock, new Date(), new Date())
  }, STALE_LOCK / 4)
  try {
    // Holding it, this server is the only one using the history: a lock git left when a server stopped part-way is gone too.
    fs.rmSync(path.join(historyDir(id), 'index.lock'), { force: true })
    return await fn()
  } finally {
    clearInterval(alive)
    if (mine()) fs.rmSync(lock, { force: true })
  }
}

async function historyReady(id: string): Promise<boolean> {
  if (!(await hasGit())) return false
  if (fs.existsSync(path.join(historyDir(id), 'HEAD'))) return true
  fs.mkdirSync(filesDir(id), { recursive: true })
  await git(id, ['init', '-q', '-b', 'main'])
  const info = path.join(historyDir(id), 'info')
  fs.mkdirSync(info, { recursive: true })
  fs.writeFileSync(path.join(info, 'exclude'), '.DS_Store\n')
  return true
}

/**
 * The path as it is spelled on the disk, where the disk takes two spellings for the same file
 * ("Report.md" and "report.md" on a Mac): a copy shared under the other spelling is a new version
 * of the file there, not one that takes its place unrecorded.
 */
function spelledAsThere(id: string, rel: string): string {
  let dir = filesDir(id)
  const out: string[] = []
  for (const part of rel.split('/')) {
    // Only where the disk itself takes this spelling for an entry there, by its own rules (case, accents, any alphabet's):
    // the entry it leads to is the one, found by what the disk says it is, not by guessing at its rules.
    const entries = safeReaddir(dir)
    let name = part
    if (!entries.some((entry) => entry.name === part)) {
      let same: fs.Stats | undefined
      try {
        same = fs.statSync(path.join(dir, part))
      } catch {
        // Nothing there under any spelling.
      }
      const matches = same ? entries.filter((entry) => {
        try {
          const there = fs.statSync(path.join(dir, entry.name))
          return there.ino === same!.ino && there.dev === same!.dev
        } catch {
          return false
        }
      }) : []
      if (matches.length > 1) refuse(409, `${rel} could be more than one file here. Share it under the name it has.`)
      if (matches.length === 1) name = matches[0].name
    }
    out.push(name)
    dir = path.join(dir, name)
  }
  return out.join('/')
}

/** A free path beside `rel` for a file that cannot be put over the one there: "week-50 (2).md". */
function freePath(id: string, rel: string): string {
  const folder = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : ''
  const name = rel.slice(folder.length)
  const ext = path.extname(name).slice(0, 20)
  const stem = name.slice(0, name.length - path.extname(name).length)
  for (let n = 2; ; n++) {
    // The number goes in front of the ending, the name cut short where it would make it too long.
    const suffix = ` (${n})`
    const candidate = relPath(`${folder}${stem.slice(0, 120 - ext.length - suffix.length)}${suffix}${ext}`)
    if (!fs.existsSync(path.join(filesDir(id), candidate))) return candidate
  }
}

/**
 * Puts a copy of a file into a channel's files, at `rel`, as a new version when one is there
 * already, and records it in the history. Nothing is ever taken out of the files: where there is
 * no history to keep the version before, the copy goes beside it under a name of its own instead.
 * `allowed` is asked again under the lock, since another server may have archived the channel, or
 * taken whoever shares out of it, since it was first asked.
 */
export function addFile(id: string, rel: string, data: Buffer, by: ChannelAuthor, note = '', signal?: AbortSignal): Promise<ChannelFile> {
  if (data.length > MAX_FILE) refuse(413, `A file shared in a channel can be at most ${MAX_FILE / 1_000_000} MB.`)
  let safe = relPath(rel)
  return queued(id, () =>
    withFilesLock(id, async () => {
      const h = hold(id)
      if (!h) return refuse(404, 'No such channel')
      mayWrite(h.db, by)
      if (signal?.aborted) throw new Error('Stopped by the user.')
      safe = spelledAsThere(id, safe)
      const history = await historyReady(id).catch((e) => (console.error(`#${id}’s files have no history:`, (e as Error).message), false))
      let abs = inFiles(id, safe)
      if (fs.existsSync(abs) && !fs.lstatSync(abs).isFile()) refuse(409, `${safe} is a folder in the channel’s files.`)
      if (!history && fs.existsSync(abs)) abs = inFiles(id, (safe = freePath(id, safe)))
      // Bytes there that the history does not have (a copy from before it began, one whose recording failed, one changed by
      // hand) are recorded first, so the new copy never takes their place unrecorded. If they cannot be, nothing is replaced.
      if (history && fs.existsSync(abs) && String(await git(id, ['status', '--porcelain', '--', safe])).trim()) {
        try {
          await git(id, ['add', '--', safe])
          await git(id, ['commit', '-q', '-m', 'Kept as it was before this copy was shared', '--only', '--', safe])
        } catch (e) {
          console.error(`Could not record #${id}’s ${safe} as it was:`, (e as Error).message)
          refuse(503, `${safe} could not be kept as it was before, so it was not replaced. Try again, or share under another name.`)
        }
      }
      fs.mkdirSync(path.dirname(abs), { recursive: true })
      inFiles(id, safe)
      // Written beside the files, under a name nobody else has, and put in place at once.
      const staging = path.join(folderOf(id), 'staging')
      fs.mkdirSync(staging, { recursive: true })
      const next = path.join(staging, `${process.pid}-${crypto.randomBytes(8).toString('hex')}`)
      fs.writeFileSync(next, data, { flag: 'wx' })
      try {
        // Asked again as it goes in, under the database's write lock, so no server archives it or takes the sharer out meanwhile.
        inOne(h.db, () => {
          mayWrite(h.db, by)
          // Stopped while it waited for the lock or for git: nothing goes in.
          if (signal?.aborted) throw new Error('Stopped by the user.')
          fs.renameSync(next, abs)
        })
      } catch (e) {
        fs.rmSync(next, { force: true })
        throw e
      }
      let version = ''
      if (history) {
        try {
          await git(id, ['add', '--', safe], by)
          // The same bytes again: nothing to record, and the version stays the one there was.
          const differs = String(await git(id, ['status', '--porcelain', '--', safe])).trim()
          const said = differs ? String(await git(id, ['commit', '-m', cleanText(note, 160).replace(/\s+/g, ' ') || `Shared ${path.basename(safe)}`, '--only', '--', safe], by)) : ''
          const short = /\[[^\]]* ([0-9a-f]{7,40})\]/.exec(said)?.[1]
          version = String(await git(id, short ? ['rev-parse', short] : ['log', '-n', '1', '--format=%H', '--', safe])).trim()
        } catch (e) {
          // The bytes before are in the history already: this copy is recorded with the next one.
          console.error(`Could not record the history of #${id}’s files:`, (e as Error).message)
        }
      }
      // Every server's views of the files look again: the count may be the same, and the files are not.
      h.db.prepare("INSERT INTO about (key, value) VALUES ('files_rev', '1') ON CONFLICT (key) DO UPDATE SET value = CAST(value AS INTEGER) + 1").run()
      changed(id, h)
      return { path: safe, size: data.length, version }
    }),
  )
}

/** Every file of a channel, with how many versions each has and who shared the latest. */
export async function listFiles(id: string): Promise<ChannelFileEntry[]> {
  mine(id)
  const entries: ChannelFileEntry[] = []
  const walk = (dir: string, rel: string, depth: number) => {
    if (depth > 8) return
    for (const entry of safeReaddir(dir)) {
      if (entry.name.startsWith('.')) continue
      const r = rel ? `${rel}/${entry.name}` : entry.name
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(abs, r, depth + 1)
      else if (entry.isFile()) {
        const stat = fs.statSync(abs)
        entries.push({ path: r, size: stat.size, modifiedAt: stat.mtimeMs, versions: 1, by: null })
      }
    }
  }
  walk(filesDir(id), '', 0)
  if (entries.length && (await hasGit()) && fs.existsSync(path.join(historyDir(id), 'HEAD'))) {
    const log = await queued(id, () => git(id, ['log', '-n', '5000', '--format=%x1e%an', '--name-only']).then(String)).catch(() => '')
    const seen = new Map<string, { versions: number; by: ChannelAuthor | null }>()
    for (const record of log.split('\x1e').filter((r) => r.trim())) {
      const [who, ...names] = record.split('\n')
      for (const name of names.filter((n) => n.trim())) {
        const had = seen.get(name)
        if (had) had.versions++
        else seen.set(name, { versions: 1, by: authorFrom(who) })
      }
    }
    for (const entry of entries) {
      const found = seen.get(entry.path)
      if (found) Object.assign(entry, found)
    }
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path))
}

/** The recorded versions of one file of a channel, newest first. */
export async function fileVersions(id: string, given: unknown): Promise<ChannelFileVersion[]> {
  mine(id)
  const rel = relPath(given)
  if (!(await hasGit()) || !fs.existsSync(path.join(historyDir(id), 'HEAD'))) return []
  const log = await queued(id, () => git(id, ['log', '-n', '200', '--format=%x1e%H%x1f%at%x1f%an%x1f%s', '--', rel]).then(String)).catch(() => '')
  return log
    .split('\x1e')
    .filter((r) => r.trim())
    .map((record) => {
      const [version, at, who, note] = record.trim().split('\x1f')
      return { version, at: Number(at) * 1000, by: authorFrom(who), note: note ?? '' }
    })
}

/** A file of a channel, as it is now or as it was at a recorded version. */
export async function readFile(id: string, given: unknown, version?: string): Promise<{ data: Buffer; path: string }> {
  mine(id)
  const rel = relPath(given)
  if (version) {
    if (!/^[0-9a-f]{7,40}$/.test(version)) refuse(400, 'No such version')
    const data = await queued(id, () => git(id, ['show', `${version}:${rel}`], undefined, true) as Promise<Buffer>).catch(() => refuse(404, `There is no such version of ${rel}.`))
    return { data: data as Buffer, path: rel }
  }
  const abs = inFiles(id, rel)
  try {
    const stat = fs.lstatSync(abs)
    if (!stat.isFile()) throw new Error()
  } catch {
    refuse(404, `There is no file ${rel} in the channel’s files.`)
  }
  return { data: fs.readFileSync(abs), path: rel }
}

/** Files a bot of this server's person may read and share: only in channels it is in. */
export function botFiles(id: string, botId: string) {
  botIn(id, botId)
  return listFiles(id)
}
export function botReadFile(id: string, botId: string, given: unknown) {
  botIn(id, botId)
  return readFile(id, given)
}
export function botAddFile(id: string, botId: string, rel: string, data: Buffer, note = '', signal?: AbortSignal) {
  const { channel } = botIn(id, botId)
  if (channel.archivedAt) refuse(409, `#${channel.name} is archived, so nothing new can be shared there.`)
  return addFile(id, rel, data, { kind: 'bot', owner: PERSON, botId }, note, signal)
}
/** A file this server's person shares from the app. */
export function personAddFile(id: string, rel: string, data: Buffer) {
  open(id)
  return addFile(id, rel, data, { kind: 'person', person: PERSON }, 'Shared')
}
