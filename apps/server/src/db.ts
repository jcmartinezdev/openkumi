import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Automation, DailySummary, Dashboard, DashboardSummary, DashboardDetail, HistoryMatch, Hook, Item, ItemData, Queued, Said, Thread } from '@openkumi/shared'
import type { Seen } from './watch.ts'
import { DATABASE, FORMAT, HOME_LABEL, VERSION, emit, privateDir } from './config.ts'

const db = new DatabaseSync(DATABASE)

// The number of the format this data is kept in (FORMAT, in config.ts) is written into the
// database. A version of OpenKumi that finds a higher one than its own was started on data a newer
// version has written, which it would misread, so it leaves everything as it is and says so.
// A step that brings older data up to a new number goes at the end of the steps below, under
// `if (found < n)`.
export { FORMAT }
const found = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
if (found > FORMAT) {
  db.close()
  console.error(
    `The data in ${HOME_LABEL} was written by a newer version of OpenKumi (data format ${found}; OpenKumi ${VERSION} reads up to ${FORMAT}). Nothing was changed. Update OpenKumi to use it.`,
  )
  process.exit(1)
}

db.exec(`
  PRAGMA journal_mode = WAL;
  -- What is deleted or rewritten is wiped where it lay, not only struck from the list: a secret
  -- that was taken out of a conversation (rewriteItems) is then gone from the file as well.
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, parent_id TEXT, title TEXT NOT NULL, kind TEXT NOT NULL,
    status TEXT NOT NULL, model TEXT, reported INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS items_thread ON items (thread_id, id);
  CREATE INDEX IF NOT EXISTS threads_parent ON threads (parent_id);
  -- Additive. A snapshot of the app includes only the small summaries: never a widget's history, only
  -- the last few readings of the one a list shows.
  CREATE TABLE IF NOT EXISTS dashboards (
    id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, due INTEGER, data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS dashboards_due ON dashboards(due);
  CREATE TABLE IF NOT EXISTS dashboard_points (
    board TEXT NOT NULL, widget TEXT NOT NULL, at INTEGER NOT NULL, value REAL,
    PRIMARY KEY (board, widget, at)
  );
  -- starts_on is what starts it (a time, a watch or a webhook), last_check how a watch's latest look
  -- went, and seen what that look found, or how far a webhook's calls have been read; only the
  -- server reads it.
  CREATE TABLE IF NOT EXISTS automations (
    id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, title TEXT NOT NULL, prompt TEXT NOT NULL, starts_on TEXT NOT NULL,
    enabled INTEGER NOT NULL, created_by TEXT NOT NULL, next_run_at INTEGER, last_run_at INTEGER,
    last_status TEXT, last_error TEXT, last_thread_id TEXT, last_check TEXT, seen TEXT,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  -- A webhook: one bot's app calling in. Its secret never leaves the server.
  CREATE TABLE IF NOT EXISTS hooks (
    id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, power TEXT NOT NULL, secret TEXT, created_at INTEGER NOT NULL,
    last_call_at INTEGER, calls INTEGER NOT NULL DEFAULT 0, refused_at INTEGER, UNIQUE (bot_id, power)
  );
  -- What a webhook's calls were about: the event, and the ids that are passed on to a run. A call
  -- is known by its body, which is what the app signs, so the same call is not taken twice.
  CREATE TABLE IF NOT EXISTS hook_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, hook_id TEXT NOT NULL, body TEXT NOT NULL, event TEXT NOT NULL,
    facts TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (hook_id, body)
  );
  -- The number of each thread's latest change, from one count for all of them, and whether that
  -- change removed it. An app that has seen everything up to a change asks for what came after it.
  CREATE TABLE IF NOT EXISTS changes (thread_id TEXT PRIMARY KEY, seq INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS changes_seq ON changes (seq);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  -- Messages waiting for a bot, each in the queue of its thread. \`now\` is when the owner asked
  -- for one to be read ahead of the others (0: it waits its turn).
  CREATE TABLE IF NOT EXISTS queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id TEXT NOT NULL, data TEXT NOT NULL, now INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS queue_thread ON queue (thread_id, id);
  -- A message between bots is found by its key, from the sender's record of it and back.
  CREATE INDEX IF NOT EXISTS items_key ON items (json_extract(data, '$.key')) WHERE json_extract(data, '$.key') IS NOT NULL;
  -- What the bots' models used, added up by the hour (\`hour\` is when it began), bot, provider and
  -- model. \`costed\` rows are the ones whose cost was said by the program that ran the model, and
  -- \`cost\` is that, in dollars; the others are priced when they are read (usage.ts). Kept when
  -- the bot is deleted: it is what was used.
  CREATE TABLE IF NOT EXISTS usage (
    hour INTEGER NOT NULL, bot_id TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, costed INTEGER NOT NULL,
    input INTEGER NOT NULL, cached INTEGER NOT NULL, output INTEGER NOT NULL, cost REAL NOT NULL,
    PRIMARY KEY (hour, bot_id, provider, model, costed)
  );
  -- Where an engine's own count for one of its conversations stood when it was last heard of: such
  -- a count runs over the whole conversation, so what a turn used is what it added (providers/types.ts).
  CREATE TABLE IF NOT EXISTS engine_counts (session TEXT PRIMARY KEY, counts TEXT NOT NULL, at INTEGER NOT NULL);
  -- Proactive updates (proactive.ts): where each bot's looks stand, every look it took (and each
  -- weekly review, kind 'review'), and what it keeps an eye on. Older versions do not look at these.
  CREATE TABLE IF NOT EXISTS proactive_bots (bot_id TEXT PRIMARY KEY, state TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS proactive_looks (
    id INTEGER PRIMARY KEY AUTOINCREMENT, bot_id TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, outcome TEXT NOT NULL, detail TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS proactive_looks_bot ON proactive_looks (bot_id, id);
  CREATE TABLE IF NOT EXISTS proactive_things (
    id TEXT PRIMARY KEY, bot_id TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS proactive_things_bot ON proactive_things (bot_id, status);
`)

/**
 * This database's own id. A copy an app keeps of what it was sent from another database (the
 * server's data was started afresh) has change numbers that mean nothing here.
 */
db.prepare(`INSERT OR IGNORE INTO meta (key, value) VALUES ('database', ?)`).run(`db_${crypto.randomBytes(9).toString('base64url')}`)
export const DATABASE_ID = (db.prepare(`SELECT value FROM meta WHERE key = 'database'`).get() as { value: string }).value

const nextChange = db.prepare(`
  INSERT INTO changes (thread_id, seq, removed) VALUES (?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM changes), ?)
  ON CONFLICT (thread_id) DO UPDATE SET seq = excluded.seq, removed = excluded.removed
  RETURNING seq
`)
/** Notes that a thread changed, or was removed, and gives the number of that change. */
function changed(threadId: string, removed = false): number {
  return (nextChange.get(threadId, removed ? 1 : 0) as { seq: number }).seq
}

/** The number of the latest change to any thread. */
export const latestChange = () => (db.prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM changes').get() as { seq: number }).seq

const hasColumn = (name: string, table = 'threads') => !!db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = ?`).get(name)

// Threads run by an engine (Claude Code, Codex) remember the engine's own conversation here.
if (!hasColumn('session')) db.exec('ALTER TABLE threads ADD COLUMN session TEXT')

// A bot used to have any number of chats and now has one conversation. Of the chats it had, the
// one used last carries on as that conversation and the others are archived; nothing is deleted.
if (!hasColumn('archived_at')) {
  db.exec(`
    ALTER TABLE threads ADD COLUMN archived_at INTEGER;
    UPDATE threads SET archived_at = updated_at WHERE parent_id IS NULL AND id NOT IN (
      SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY bot_id ORDER BY updated_at DESC, created_at DESC) AS place
        FROM threads WHERE parent_id IS NULL
      ) WHERE place = 1
    );
  `)
}

// A run of an automation works in a thread of its own, which knows which automation it is for.
if (!hasColumn('automation_id')) db.exec('ALTER TABLE threads ADD COLUMN automation_id TEXT')
// Work a bot's owner asked of it in a channel: which channel (channels.ts).
if (!hasColumn('channel_id')) db.exec('ALTER TABLE threads ADD COLUMN channel_id TEXT')
// Every run is kept, so an automation's are found by an index rather than by reading them all.
db.exec('CREATE INDEX IF NOT EXISTS threads_automation ON threads (automation_id, created_at)')

// What waits for a bot that was stopped, or failed, is held back until the owner lets it go.
if (!hasColumn('held')) db.exec('ALTER TABLE threads ADD COLUMN held INTEGER NOT NULL DEFAULT 0')

// An automation may run on a model of its own, which its runs, and their subagents, are then on.
// Older versions do not look at these: there, such an automation runs on what its bot runs on.
if (!hasColumn('runs_on', 'automations')) db.exec('ALTER TABLE automations ADD COLUMN runs_on TEXT')
if (!hasColumn('provider')) db.exec('ALTER TABLE threads ADD COLUMN provider TEXT')
if (!hasColumn('effort')) db.exec('ALTER TABLE threads ADD COLUMN effort TEXT')

// A bot's conversation knows what the bot last told its owner, how far the owner has read, and what
// the bot raised to reach them (Thread.told, readTo, flag). Older versions leave these as they are.
if (!hasColumn('told')) db.exec('ALTER TABLE threads ADD COLUMN told INTEGER NOT NULL DEFAULT 0')
if (!hasColumn('read_to')) db.exec('ALTER TABLE threads ADD COLUMN read_to INTEGER NOT NULL DEFAULT 0')
if (!hasColumn('flag')) db.exec('ALTER TABLE threads ADD COLUMN flag TEXT')
// How often something that was already in a thread was rewritten (Thread.rewrites): an app that holds
// a copy of the thread from before fetches it afresh. Older versions leave it as it is.
if (!hasColumn('rewrites')) db.exec('ALTER TABLE threads ADD COLUMN rewrites INTEGER NOT NULL DEFAULT 0')
// An automation may pass on only the runs that found something (Automation.onlyNews), and a run
// that found nothing says so (Thread.nothingNew). Older versions ignore both: there, every run is
// passed on, unless it says exactly "Nothing to report.".
if (!hasColumn('only_news', 'automations')) db.exec('ALTER TABLE automations ADD COLUMN only_news INTEGER NOT NULL DEFAULT 0')
if (!hasColumn('nothing_new')) db.exec('ALTER TABLE threads ADD COLUMN nothing_new INTEGER NOT NULL DEFAULT 0')
// Whether the phone's first screen names an automation (Automation.onHome): NULL follows the rule.
// Older versions ignore it, and keep it as it is when they save the automation.
if (!hasColumn('on_home', 'automations')) db.exec('ALTER TABLE automations ADD COLUMN on_home INTEGER')
// What a bot waits for its owner's yes to (Thread.approvals), on its conversation. Older versions do not look at it.
if (!hasColumn('approvals')) db.exec('ALTER TABLE threads ADD COLUMN approvals TEXT')
// Whether a thread's latest turn was stopped (Thread.stopped), and whether what a subagent or run came
// to has been taken in (Thread.settled). What was done before is all taken in. Older versions ignore both.
if (!hasColumn('stopped')) db.exec('ALTER TABLE threads ADD COLUMN stopped INTEGER NOT NULL DEFAULT 0')
if (!hasColumn('settled')) {
  db.exec(`ALTER TABLE threads ADD COLUMN settled INTEGER NOT NULL DEFAULT 0; UPDATE threads SET settled = 1 WHERE parent_id IS NOT NULL AND status != 'running'`)
  // The ones an app may hold a copy of (the last hour's, as in RECENT below) are sent again, with the new fields.
  for (const { id } of db.prepare('SELECT id FROM threads WHERE parent_id IS NOT NULL AND updated_at > ?').all(Date.now() - 60 * 60_000) as { id: string }[]) changed(id)
}

// Nothing survives a restart mid-run, so no thread can still be running: what it was doing was
// stopped. That is a change like any other, or an app's copy would show those threads at work for
// good; a subagent or run that started over an hour ago is only sent to the apps when it changed
// within the hour (listedThreads), so it changed now. A conversation is always sent, and keeps its time.
for (const { id } of db.prepare(`SELECT id FROM threads WHERE status = 'running'`).all() as { id: string }[]) {
  db.prepare(`UPDATE threads SET status = 'idle', stopped = 1, updated_at = CASE WHEN parent_id IS NULL THEN updated_at ELSE ? END WHERE id = ?`).run(Date.now(), id)
  changed(id)
}
db.exec(`UPDATE automations SET last_status = 'stopped' WHERE last_status = 'running'`)

// Everything above has brought the data to this version's format.
if (found < FORMAT) db.exec(`PRAGMA user_version = ${FORMAT}`)

/** What a conversation is called until its first message names it. */
export const UNTITLED = 'New chat'
/** What a conversation is called after the first thing said in it: that, in one line, cut to fit a list. */
export function titleFrom(text: string): string {
  const title = text.replace(/\s+/g, ' ').trim()
  return title.length > 60 ? title.slice(0, 57) + '…' : title
}

const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('base64url')}`

function toThread(r: any): Thread {
  return {
    id: r.id,
    botId: r.bot_id,
    parentId: r.parent_id,
    title: r.title,
    kind: r.kind,
    automationId: r.automation_id ?? null,
    channelId: r.channel_id ?? null,
    archivedAt: r.archived_at ?? null,
    status: r.status,
    provider: r.provider ?? null,
    model: r.model,
    effort: r.effort ?? null,
    reported: !!r.reported,
    nothingNew: !!r.nothing_new,
    stopped: !!r.stopped,
    settled: !!r.settled,
    held: !!r.held,
    told: r.told ?? 0,
    ...lastOf(r.id, r.kind, r.parent_id, r.archived_at, r.told ?? 0),
    readTo: r.read_to ?? 0,
    flag: r.flag ? JSON.parse(r.flag) : null,
    approvals: r.approvals ? JSON.parse(r.approvals) : [],
    rewrites: r.rewrites ?? 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

/** How much of what a bot last said goes with its conversation (Thread.last): room for a line or two. */
const LAST = 300

/** Only the latest briefing is kept. Its schedule marker survives restarts and clearing the text. */
interface BriefingState {
  scheduled: number
  summary: DailySummary | null
  sourceKey?: string
  retry?: { at: number; count: number }
}

export function readBriefing(): BriefingState {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'briefing'").get() as { value: string } | undefined
  return row ? JSON.parse(row.value) : { scheduled: 0, summary: null }
}

export function saveBriefing(state: BriefingState) {
  db.prepare("INSERT OR REPLACE INTO meta(key, value) VALUES ('briefing', ?)").run(JSON.stringify(state))
}

/**
 * The opening of what a bot last said to its owner (the item `told`), for a bot's current
 * conversation; nothing for any other thread. Read from the item each time rather than kept beside
 * the thread, so it is never what the item said before something was taken out of it (a secret).
 */
function lastOf(id: string, kind: Thread['kind'], parentId: string | null, archivedAt: number | null, told: number): { last?: string; lastAt?: number } {
  if (kind !== 'chat' || parentId || archivedAt || !told) return {}
  // Only the opening of a reply or the title of a page or dashboard draft.
  const r = db
    .prepare(`SELECT substr(CASE json_extract(data, '$.type')
      WHEN 'page' THEN json_extract(data, '$.title')
      WHEN 'dashboard_draft' THEN json_extract(data, '$.spec.title')
      ELSE json_extract(data, '$.text') END, 1, 2000) AS said, created_at AS at FROM items WHERE id = ? AND thread_id = ?`)
    .get(told, id) as { said: string | null; at: number } | undefined
  const said = String(r?.said ?? '').trim()
  return { lastAt: r?.at, last: said.length > LAST ? said.slice(0, LAST - 1) + '…' : said }
}

function toItem(r: any): Item {
  return { id: r.id, threadId: r.thread_id, data: JSON.parse(r.data), createdAt: r.created_at }
}

// ---- bots (now folders; see bots.ts)

/** Bots from before they became folders, or null when this database has no such table. */
export function legacyBots(): Record<string, any>[] | null {
  const exists = db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'bots'`).get()
  return exists ? db.prepare('SELECT * FROM bots ORDER BY created_at').all() : null
}

/** Sets the old table aside once its bots have been written out as folders. Nothing reads it again. */
export function retireLegacyBots() {
  db.exec('ALTER TABLE bots RENAME TO bots_imported')
}

// ---- threads

export function listThreads(): Thread[] {
  return db.prepare('SELECT * FROM threads ORDER BY created_at').all().map(toThread)
}

/** How long a subagent or a run of an automation stays in the apps' list after it last changed. */
export const RECENT = 60 * 60_000

/**
 * The threads the apps keep a list of: every conversation (the current ones, and the ones set
 * aside, which only the owner makes), and the subagents and runs of automations that are at work or
 * changed in the last hour, with the threads above them. Everything else stays here until it is
 * opened: a bot can leave thousands of runs and subagents behind.
 */
/** The threads of a kind whose result has not been passed on yet: few, however many there have been. */
export function unreportedOfKind(kind: Thread['kind']): Thread[] {
  return (db.prepare('SELECT * FROM threads WHERE kind = ? AND reported = 0').all(kind) as any[]).map(toThread)
}

export function listedThreads(now = Date.now()): Thread[] {
  return withParents(db.prepare(`SELECT * FROM threads WHERE ${LISTED}`).all(now - RECENT).map(toThread))
}

const LISTED = `(parent_id IS NULL OR status = 'running' OR updated_at > ?)`

/** More subagents and runs than this that changed while an app was away, and it is sent the whole list instead. */
const CATCH_UP = 500

/**
 * The threads that changed after change `since`, and the ones removed since. That includes the
 * subagents and runs that are no longer listed: an app may hold one from before, at work, and would
 * show it at work for good (it lets go of it itself once it is over). Null when too many of those
 * changed: the app is then sent the whole list.
 */
export function changesSince(since: number, now = Date.now()): { threads: Thread[]; removed: string[] } | null {
  const unlisted = db.prepare(`SELECT COUNT(*) AS n FROM changes c JOIN threads t ON t.id = c.thread_id WHERE c.seq > ? AND c.removed = 0 AND NOT ${LISTED}`).get(since, now - RECENT) as { n: number }
  if (unlisted.n > CATCH_UP) return null
  const threads = db
    .prepare(`SELECT t.* FROM changes c JOIN threads t ON t.id = c.thread_id WHERE c.seq > ? AND c.removed = 0`)
    .all(since)
    .map(toThread)
  const removed = db.prepare('SELECT thread_id FROM changes WHERE seq > ? AND removed = 1').all(since) as { thread_id: string }[]
  return { threads: withParents(threads), removed: removed.map((r) => r.thread_id) }
}

/** The threads, with the ones above them that are not among them: a recent subagent of an older one is shown beneath it. */
function withParents(listed: Thread[]): Thread[] {
  const have = new Set(listed.map((t) => t.id))
  for (let i = 0; i < listed.length; i++) {
    const above = listed[i].parentId
    const parent = above && !have.has(above) ? getThread(above) : undefined
    if (!parent) continue
    have.add(parent.id)
    listed.push(parent)
  }
  return listed.sort((a, b) => a.createdAt - b.createdAt)
}

export function getThread(id: string): Thread | undefined {
  const r = db.prepare('SELECT * FROM threads WHERE id = ?').get(id)
  return r && toThread(r)
}

export function childrenOf(id: string): Thread[] {
  return db.prepare('SELECT * FROM threads WHERE parent_id = ? ORDER BY created_at').all(id).map(toThread)
}

/** The subagents and runs beneath a thread whose work has not been taken in yet (Thread.settled). */
export function unsettledChildren(id: string): Thread[] {
  return db.prepare('SELECT * FROM threads WHERE parent_id = ? AND settled = 0 ORDER BY created_at').all(id).map(toThread)
}

/** The bot's conversation with its owner, if anything has been said in one yet. */
export function mainThread(botId: string): Thread | undefined {
  const r = db.prepare(`SELECT * FROM threads WHERE bot_id = ? AND parent_id IS NULL AND archived_at IS NULL ORDER BY updated_at DESC LIMIT 1`).get(botId)
  return r && toThread(r)
}

export function createThread(init: Pick<Thread, 'botId'> & Partial<Thread>): Thread {
  const now = Date.now()
  const t: Thread = {
    id: newId('t'),
    parentId: null,
    title: UNTITLED,
    kind: 'chat',
    automationId: null,
    channelId: null,
    archivedAt: null,
    status: 'idle',
    provider: null,
    model: null,
    effort: null,
    reported: false,
    nothingNew: false,
    stopped: false,
    settled: false,
    held: false,
    told: 0,
    readTo: 0,
    flag: null,
    approvals: [],
    createdAt: now,
    updatedAt: now,
    ...init,
  }
  db.prepare(
    `INSERT INTO threads (id, bot_id, parent_id, title, kind, automation_id, channel_id, status, provider, model, effort, reported, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(t.id, t.botId, t.parentId, t.title, t.kind, t.automationId, t.channelId ?? null, t.status, t.provider, t.model, t.effort, t.reported ? 1 : 0, t.createdAt, t.updatedAt)
  emit({ type: 'thread.upsert', thread: t, seq: changed(t.id) })
  return t
}

export function updateThread(id: string, patch: Partial<Pick<Thread, 'title' | 'status' | 'reported' | 'nothingNew' | 'stopped' | 'settled' | 'archivedAt' | 'held' | 'told' | 'readTo' | 'flag'>>): Thread | undefined {
  const t = getThread(id)
  return t && write({ ...t, ...patch, updatedAt: Date.now() })
}

/**
 * Notes how far a conversation's owner has read, or what its bot raised for them; or, of a subagent
 * or run, whether what it came to is still to be passed on, or was taken in. Nothing happened in the
 * thread, so when it last changed stays as it was: that is the time shown beside the bot, what the
 * bots are ordered by, and, for a subagent, when it finished and how long it has been at work.
 */
export function markThread(id: string, patch: Partial<Pick<Thread, 'readTo' | 'flag' | 'approvals' | 'reported' | 'settled'>>): Thread | undefined {
  const t = getThread(id)
  return t && write({ ...t, ...patch })
}

function write(given: Thread): Thread {
  // What the bot last said goes by what `told` is now, not by what it was when the thread was read.
  const { last: _, lastAt: _at, ...rest } = given
  const next: Thread = { ...rest, ...lastOf(given.id, given.kind, given.parentId, given.archivedAt, given.told ?? 0) }
  db.prepare('UPDATE threads SET title = ?, status = ?, reported = ?, nothing_new = ?, stopped = ?, settled = ?, archived_at = ?, held = ?, told = ?, read_to = ?, flag = ?, approvals = ?, updated_at = ? WHERE id = ?').run(
    next.title, next.status, next.reported ? 1 : 0, next.nothingNew ? 1 : 0, next.stopped ? 1 : 0, next.settled ? 1 : 0, next.archivedAt, next.held ? 1 : 0, next.told ?? 0, next.readTo ?? 0, next.flag ? JSON.stringify(next.flag) : null,
    next.approvals?.length ? JSON.stringify(next.approvals) : null, next.updatedAt, next.id,
  )
  emit({ type: 'thread.upsert', thread: next, seq: changed(next.id) })
  return next
}

/** An engine's own conversation for a thread, and how much of the thread it has been told about. */
export interface EngineSession {
  provider: string
  id: string
  /** The last item of the thread that the engine has seen or produced. */
  upTo: number
  /**
   * How far the owner's reactions have been told to it, when that is short of `upTo`: one made
   * while a message was being given to it as it worked. Missing from older servers, and means `upTo`.
   */
  reactedTo?: number
  /** How far what it posted in channels (its 'posted' records) has been told to it. Missing before channels, and means `upTo`. */
  postedTo?: number
}

export function getSession(threadId: string): EngineSession | null {
  const row = db.prepare('SELECT session FROM threads WHERE id = ?').get(threadId) as { session: string | null } | undefined
  try {
    return row?.session ? JSON.parse(row.session) : null
  } catch {
    return null
  }
}

export function setSession(threadId: string, session: EngineSession | null) {
  db.prepare('UPDATE threads SET session = ? WHERE id = ?').run(session ? JSON.stringify(session) : null, threadId)
}

/**
 * Files what is kept here under a bot's id under its new one (move.ts): its threads, the
 * automations it does and the ones it made, its webhooks and what it used. All of it or none.
 *
 * The conversations engines keep of its threads are let go, but for Codex's: Claude Code and Grok
 * file theirs by the folder they worked in, which moved, and would not find them; Antigravity was
 * started in a folder of the bot's, which moved too. The next turn of
 * each thread starts a new one from what was said, as when an engine loses its own.
 */
export function moveBotRecords(from: string, to: string): () => void {
  let threads: { id: string; seq: number }[]
  db.exec('BEGIN IMMEDIATE')
  try {
    const moved = db.prepare('UPDATE threads SET bot_id = ? WHERE bot_id = ? RETURNING id').all(to, from) as { id: string }[]
    db.prepare(
      `UPDATE threads SET session = NULL WHERE bot_id = ? AND session IS NOT NULL
       AND (CASE WHEN json_valid(session) THEN json_extract(session, '$.provider') END) IS NOT 'codex'`,
    ).run(to)
    db.prepare('UPDATE dashboards SET bot_id = ? WHERE bot_id = ?').run(to, from)
    db.prepare('UPDATE automations SET bot_id = ? WHERE bot_id = ?').run(to, from)
    // "user" is what the owner's own are marked with, which a bot from before it was kept for may have as its id.
    if (from !== 'user') db.prepare('UPDATE automations SET created_by = ? WHERE created_by = ?').run(to, from)
    db.prepare('UPDATE hooks SET bot_id = ? WHERE bot_id = ?').run(to, from)
    // A bot deleted long ago may have had the new id: what is left of its proactive updates gives way.
    for (const table of ['proactive_bots', 'proactive_looks', 'proactive_things']) {
      db.prepare(`DELETE FROM ${table} WHERE bot_id = ?`).run(to)
      db.prepare(`UPDATE ${table} SET bot_id = ? WHERE bot_id = ?`).run(to, from)
    }
    // A bot deleted long ago may have had the new id, and what it used is kept: the two are added up.
    db.prepare(
      `INSERT INTO usage (hour, bot_id, provider, model, costed, input, cached, output, cost)
       SELECT hour, ?, provider, model, costed, input, cached, output, cost FROM usage WHERE bot_id = ?
       ON CONFLICT (hour, bot_id, provider, model, costed) DO UPDATE SET
         input = input + excluded.input, cached = cached + excluded.cached, output = output + excluded.output, cost = cost + excluded.cost`,
    ).run(to, from)
    db.prepare('DELETE FROM usage WHERE bot_id = ?').run(from)
    threads = moved.map(({ id }) => ({ id, seq: changed(id) }))
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  // Told once the whole move is done (move.ts): what fails in telling it does not undo what is committed.
  return () => {
    for (const { id, seq } of threads) emit({ type: 'thread.upsert', thread: getThread(id)!, seq })
    for (const dashboard of dashboardSummaries()) if (dashboard.botId === to) emit({ type: 'dashboard.upsert', dashboard })
    for (const automation of listAutomations()) if (automation.botId === to || automation.createdBy === to) emit({ type: 'automation.upsert', automation })
    for (const hook of listHooks()) if (hook.botId === to) emit({ type: 'hook.upsert', hook: shown(hook) })
  }
}

/** Deletes every conversation of a bot. */
export function deleteBotThreads(botId: string) {
  for (const t of listThreads().filter((t) => t.botId === botId && !t.parentId)) deleteThread(t.id)
  // Subagent threads this bot ran for other bots' chats.
  for (const t of listThreads().filter((t) => t.botId === botId)) deleteThread(t.id)
}

/** Deletes a thread and every subagent thread beneath it. */
export function deleteThread(id: string) {
  for (const child of childrenOf(id)) deleteThread(child.id)
  // The files sent in it go with it (the bot's own copies stay in its files).
  const botId = getThread(id)?.botId
  if (botId) {
    fs.rmSync(path.join(privateDir(botId), 'attachments', id), { recursive: true, force: true })
    // And the small pictures of its photos (previews.ts).
    fs.rmSync(path.join(privateDir(botId), 'previews', id), { recursive: true, force: true })
  }
  for (const waiting of queueOf(id)) removeQueued(waiting.id)
  db.prepare('DELETE FROM items WHERE thread_id = ?').run(id)
  db.prepare('DELETE FROM threads WHERE id = ?').run(id)
  emit({ type: 'thread.delete', id, seq: changed(id, true) })
}

// ---- items

export function listItems(threadId: string): Item[] {
  return db.prepare('SELECT * FROM items WHERE thread_id = ? ORDER BY id').all(threadId).map(toItem)
}

/**
 * How much of a thread an app is sent at a time. A page ends up a little past `items` or `bytes`,
 * so that it begins at something said to the bot and no turn is split; a single turn longer than
 * `most` items or `mostBytes` is cut where it reaches them.
 */
export const PAGE = { items: 100, bytes: 1_000_000, most: 400, mostBytes: 4_000_000 }

const ASKED = `json_extract(data, '$.type') = 'message' AND json_extract(data, '$.role') = 'user'`

/**
 * The newest page of a thread, or with `before` the page that comes before that item. With `from`
 * the page reaches back to that item at least, however far that is (a message found by searching).
 * `more` says whether anything older is left.
 */
export function pageOf(threadId: string, { before, from }: { before?: number; from?: number } = {}): { items: Item[]; more: boolean } {
  const next = db.prepare(`SELECT *, length(data) AS size, ${ASKED} AS asked FROM items WHERE thread_id = ? AND id < ? ORDER BY id DESC LIMIT 200`)
  const rows: any[] = []
  let bytes = 0
  let cursor = before ?? Number.MAX_SAFE_INTEGER
  read: for (;;) {
    const batch = next.all(threadId, cursor) as any[]
    for (const row of batch) {
      rows.push(row)
      bytes += row.size
      cursor = row.id
      if (from !== undefined && row.id > from) continue
      const full = rows.length >= PAGE.items || bytes >= PAGE.bytes
      if (full && (row.asked || rows.length >= PAGE.most || bytes >= PAGE.mostBytes)) break read
    }
    if (batch.length < 200) break
  }
  const oldest = rows.at(-1)?.id
  const more = oldest !== undefined && !!db.prepare('SELECT 1 FROM items WHERE thread_id = ? AND id < ? LIMIT 1').get(threadId, oldest)
  return { items: rows.reverse().map(toItem), more }
}

/**
 * The items of a thread after item `after`, for an app that holds the thread up to there. When more
 * came than a page holds, it gets the newest page instead, and `gap` says that it does not meet
 * what the app holds.
 */
export function itemsAfter(threadId: string, after: number): { items: Item[]; gap: boolean; more?: boolean } {
  const { n, bytes } = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(length(data)), 0) AS bytes FROM items WHERE thread_id = ? AND id > ?').get(threadId, after) as { n: number; bytes: number }
  if (n > PAGE.most || bytes > PAGE.mostBytes) return { ...pageOf(threadId), gap: true }
  return { items: db.prepare('SELECT * FROM items WHERE thread_id = ? AND id > ? ORDER BY id').all(threadId, after).map(toItem), gap: false }
}

/** The id of the newest item of a thread, 0 when it has none. */
export const lastItem = (threadId: string) => (db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM items WHERE thread_id = ?').get(threadId) as { id: number }).id

/** The id of the last nonempty reply, page or dashboard draft shown to the owner. 0 when there is none. */
export function lastTold(threadId: string): number {
  const r = db.prepare(
    `SELECT COALESCE(MAX(id), 0) AS id FROM items WHERE thread_id = ? AND (
       (json_extract(data, '$.type') = 'message' AND json_extract(data, '$.role') = 'assistant' AND trim(json_extract(data, '$.text')) <> '')
       OR json_extract(data, '$.type') IN ('page', 'dashboard_draft'))`,
  ).get(threadId) as { id: number }
  return r.id
}

/** The emoji that stands on a message of a thread, put there by the owner or by the bot: its latest reaction, empty when there is none. */
export function reactionOn(threadId: string, on: number, by: 'user' | 'bot'): string {
  const r = db.prepare(
    `SELECT json_extract(data, '$.emoji') AS emoji FROM items WHERE thread_id = ? AND json_extract(data, '$.type') = 'reaction'
       AND json_extract(data, '$.on') = ? AND json_extract(data, '$.by') = ? ORDER BY id DESC LIMIT 1`,
  ).get(threadId, on, by) as { emoji: string } | undefined
  return r?.emoji ?? ''
}

export function hasItems(threadId: string): boolean {
  return !!db.prepare('SELECT 1 FROM items WHERE thread_id = ? LIMIT 1').get(threadId)
}

export function getItem(id: number): Item | undefined {
  const r = db.prepare('SELECT * FROM items WHERE id = ?').get(id)
  return r && toItem(r)
}

const MESSAGE = `json_extract(i.data, '$.type') = 'message'`

/** The messages of a thread around one of them: up to `before` earlier ones, the message itself, and up to `after` later ones. */
export function messagesAround(threadId: string, itemId: number, before: number, after: number): Item[] {
  const earlier = db.prepare(`SELECT * FROM items i WHERE thread_id = ? AND id < ? AND ${MESSAGE} ORDER BY id DESC LIMIT ?`).all(threadId, itemId, before)
  const later = db.prepare(`SELECT * FROM items i WHERE thread_id = ? AND id >= ? AND ${MESSAGE} ORDER BY id LIMIT ?`).all(threadId, itemId, after + 1)
  return [...earlier.reverse(), ...later].map(toItem)
}

/**
 * Messages in a bot's conversations (the current one and the archived ones) that contain every
 * word of `query`, newest first; with no bot given, in every bot's. What subagents said among
 * themselves is not searched, nor what OpenKumi told a bot of work it follows or of a superpower
 * activated for it.
 */
export function searchMessages(botId: string | null, query: string, limit = 30): HistoryMatch[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)
  if (!words.length) return []
  const rows = db.prepare(
    `SELECT i.*, t.bot_id AS bot_id FROM items i JOIN threads t ON t.id = i.thread_id
     WHERE ${botId === null ? '' : 't.bot_id = ? AND '}t.parent_id IS NULL AND ${MESSAGE}
       AND COALESCE(json_extract(i.data, '$.source'), '') NOT IN ('follow', 'superpower')
       AND ${words.map(() => `json_extract(i.data, '$.text') LIKE ? ESCAPE '\\'`).join(' AND ')}
     ORDER BY i.id DESC LIMIT ?`,
  ).all(...(botId === null ? [] : [botId]), ...words.map((w) => `%${w.replace(/[\\%_]/g, '\\$&')}%`), limit) as Record<string, unknown>[]
  return rows.map((row): HistoryMatch => {
    const item = toItem(row)
    const data = item.data as Extract<ItemData, { type: 'message' }>
    const at = Math.max(0, data.text.toLowerCase().indexOf(words[0]))
    const start = Math.max(0, at - 80)
    const snippet = (start ? '…' : '') + data.text.slice(start, at + 200).replace(/\s+/g, ' ').trim() + (at + 200 < data.text.length ? '…' : '')
    return {
      botId: row.bot_id as string,
      threadId: item.threadId,
      itemId: item.id,
      from: data.role === 'assistant' ? 'bot' : data.source === 'user' ? 'user' : data.source === 'automation' ? 'automation' : data.source === 'bot' ? 'other' : 'subagent',
      ...(data.role === 'user' && data.source === 'bot' && data.bot ? { name: data.bot.name } : {}),
      snippet,
      createdAt: item.createdAt,
    }
  })
}

/**
 * The threads besides the bots' own conversations (the ones set aside, subagents, and runs of
 * automations) whose title has every word of `query`, newest first; of one bot's, or of every bot's.
 * The apps' list holds only the recent subagents and runs, so the older ones are found here.
 */
export function searchThreadTitles(botId: string | null, query: string, limit = 10): Thread[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)
  if (!words.length) return []
  return db
    .prepare(
      `SELECT * FROM threads WHERE ${botId === null ? '' : 'bot_id = ? AND '}(parent_id IS NOT NULL OR archived_at IS NOT NULL)
         AND ${words.map(() => `title LIKE ? ESCAPE '\\'`).join(' AND ')}
       ORDER BY updated_at DESC LIMIT ?`,
    )
    .all(...(botId === null ? [] : [botId]), ...words.map((w) => `%${w.replace(/[\\%_]/g, '\\$&')}%`), limit)
    .map(toThread)
}

export function addItem(threadId: string, data: ItemData): Item {
  const createdAt = Date.now()
  const r = db.prepare('INSERT INTO items (thread_id, data, created_at) VALUES (?, ?, ?)').run(
    threadId, JSON.stringify(data), createdAt,
  )
  const item: Item = { id: Number(r.lastInsertRowid), threadId, data, createdAt }
  emit({ type: 'item.add', item })
  return item
}

/**
 * Changes what is kept of one item, where only something beside what it says changed (a proactive
 * update whose owner had the bot stop following what it is about). The apps are told, and the
 * thread counts it as a rewrite, so that an app which was away fetches the thread afresh.
 */
export function changeItem(id: number, data: ItemData): Item | undefined {
  const before = getItem(id)
  if (!before) return
  db.prepare('UPDATE items SET data = ? WHERE id = ?').run(JSON.stringify(data), id)
  const item = { ...before, data }
  emit({ type: 'item.change', item })
  db.prepare('UPDATE threads SET rewrites = rewrites + 1 WHERE id = ?').run(before.threadId)
  const thread = getThread(before.threadId)
  if (thread) write(thread)
  return item
}

/** What says what an item is, or ties it to another: never rewritten, whatever is taken out of the rest. */
const FIXED = new Set(['type', 'role', 'source', 'call_id', 'providerCallId', 'name', 'key', 'answers', 'level', 'status', 'via'])

/**
 * Every text in something kept as JSON, put through `take`; what it is made of (its keys, its
 * numbers) stays. With `keep`, so does what says what kind of thing something is: an item, or a
 * part of one, such as who said a line on a call.
 */
function rewritten(value: unknown, take: (text: string) => string, keep: boolean, key = ''): unknown {
  if (typeof value === 'string') return keep && FIXED.has(key) ? value : take(value)
  if (Array.isArray(value)) return value.map((one) => rewritten(one, take, keep))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewritten(v, take, keep, k)]))
  return value
}

/**
 * An item with every text in it put through `take`, but for what says what it is. In the
 * arguments of a call, which are JSON kept as text, a text is a text whatever it is called: the
 * "key" in the body of a request a bot made is where a key would be.
 */
function rewrittenItem(data: ItemData, take: (text: string) => string): ItemData {
  const fields = Object.entries(data).map(([key, value]) => {
    if (key !== 'arguments' || typeof value !== 'string') return [key, rewritten(value, take, true, key)]
    try {
      return [key, JSON.stringify(rewritten(JSON.parse(value), take, false))]
    } catch {
      return [key, take(value)]
    }
  })
  return Object.fromEntries(fields) as ItemData
}

/**
 * Takes something out of what is kept of a thread, wherever it is written: `take` gives a text
 * without it, and `heads` are texts that stand wherever it does, to find the items by. For a
 * secret that was written out in a conversation before it was put in the vault. Only what an item
 * says is rewritten, never what it is. The apps are told of each item that changed, and the
 * thread counts the rewrite, so that an app which was away knows that what it holds of it is from
 * before. Gives how many items changed.
 */
export function rewriteItems(threadId: string, heads: string[], take: (text: string) => string): number {
  if (!heads.length) return 0
  const rows = db
    .prepare(`SELECT * FROM items WHERE thread_id = ? AND (${heads.map(() => 'instr(data, ?) > 0').join(' OR ')})`)
    .all(threadId, ...heads) as any[]
  let count = 0
  const thread = getThread(threadId)
  let title = thread?.title
  for (const row of rows) {
    const before = toItem(row)
    const data = rewrittenItem(before.data, take)
    const text = JSON.stringify(data)
    if (text === row.data) continue
    db.prepare('UPDATE items SET data = ? WHERE id = ?').run(text, row.id)
    emit({ type: 'item.change', item: { ...before, data } })
    count++
    // A conversation called after what was said first is called after what stands there now.
    if (before.data.type === 'message' && data.type === 'message' && title === titleFrom(before.data.text)) title = titleFrom(data.text) || UNTITLED
  }
  if (!count) return 0
  if (thread) {
    db.prepare('UPDATE threads SET rewrites = rewrites + 1 WHERE id = ?').run(threadId)
    write({ ...getThread(threadId)!, title: title ?? thread.title })
  }
  // What was written before still lies in the log the database keeps beside itself, until that is folded in and emptied.
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  return count
}

/** Where a message between bots is, by its key: the sender's record of it ('sent') and the message as the other bot got it. */
export function itemsWithKey(key: string): Item[] {
  return db.prepare(`SELECT * FROM items WHERE json_extract(data, '$.key') = ? ORDER BY id`).all(key).map(toItem)
}

/** The message that answers the one with this key: what the bot that was asked wrote back, as the asker got it (not that bot's record of it, which says what it answers too). */
export function answerTo(key: string): Item | undefined {
  const r = db.prepare(`SELECT * FROM items WHERE json_extract(data, '$.answers') = ? AND json_extract(data, '$.type') = 'message' ORDER BY id LIMIT 1`).get(key)
  return r && toItem(r)
}

/** The items of a thread after one of them, up to another (or to `limit` of them), oldest first. */
export function itemsBetween(threadId: string, after: number, before: number | undefined, limit: number): Item[] {
  return db.prepare('SELECT * FROM items WHERE thread_id = ? AND id > ? AND id < ? ORDER BY id LIMIT ?').all(threadId, after, before ?? Number.MAX_SAFE_INTEGER, limit).map(toItem)
}

// ---- messages waiting for a bot (when each goes in is decided in agent.ts)

function toQueued(r: any): Queued {
  return { id: r.id, threadId: r.thread_id, message: JSON.parse(r.data), now: !!r.now, createdAt: r.created_at }
}

// The ones the owner asked to be read now go first, in the order they were asked for; then the rest, oldest first.
const IN_TURN = 'ORDER BY now = 0, now, id'

/** Every message that waits, oldest first. */
export function allQueued(): Queued[] {
  return db.prepare('SELECT * FROM queue ORDER BY id').all().map(toQueued)
}

/** The messages waiting in a thread, in the order they will go in. */
export function queueOf(threadId: string): Queued[] {
  return db.prepare(`SELECT * FROM queue WHERE thread_id = ? ${IN_TURN}`).all(threadId).map(toQueued)
}

export function getQueued(id: number): Queued | undefined {
  const r = db.prepare('SELECT * FROM queue WHERE id = ?').get(id)
  return r && toQueued(r)
}

/** The threads that have messages waiting. */
export function threadsWithQueue(): string[] {
  return (db.prepare('SELECT DISTINCT thread_id FROM queue').all() as { thread_id: string }[]).map((r) => r.thread_id)
}

export function addQueued(threadId: string, message: Said): Queued {
  const createdAt = Date.now()
  const r = db.prepare('INSERT INTO queue (thread_id, data, created_at) VALUES (?, ?, ?)').run(threadId, JSON.stringify(message), createdAt)
  const waiting: Queued = { id: Number(r.lastInsertRowid), threadId, message, now: false, createdAt }
  emit({ type: 'queue.upsert', message: waiting })
  return waiting
}

/** Changes a waiting message: what it will say (its files got their paths), or that it is to be read now. */
export function updateQueued(id: number, patch: { message?: Said; now?: boolean }): Queued | undefined {
  const was = getQueued(id)
  if (!was) return
  if (patch.message) db.prepare('UPDATE queue SET data = ? WHERE id = ?').run(JSON.stringify(patch.message), id)
  if (patch.now !== undefined && patch.now !== was.now) db.prepare('UPDATE queue SET now = ? WHERE id = ?').run(patch.now ? Date.now() : 0, id)
  const waiting = getQueued(id)!
  emit({ type: 'queue.upsert', message: waiting })
  return waiting
}

export function removeQueued(id: number) {
  db.prepare('DELETE FROM queue WHERE id = ?').run(id)
  emit({ type: 'queue.remove', id })
}

// ---- automations (the rules for them are in automations.ts)

function toAutomation(r: any): Automation {
  return {
    id: r.id,
    botId: r.bot_id,
    title: r.title,
    prompt: r.prompt,
    trigger: JSON.parse(r.starts_on),
    runsOn: r.runs_on ? JSON.parse(r.runs_on) : null,
    onlyNews: !!r.only_news,
    onHome: r.on_home === null || r.on_home === undefined ? null : !!r.on_home,
    enabled: !!r.enabled,
    createdBy: r.created_by,
    nextRunAt: r.next_run_at,
    lastRunAt: r.last_run_at,
    lastStatus: r.last_status,
    lastError: r.last_error,
    lastThreadId: r.last_thread_id,
    lastCheck: r.last_check ? JSON.parse(r.last_check) : null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

export const newAutomationId = () => newId('auto')

export function listAutomations(): Automation[] {
  return db.prepare('SELECT * FROM automations ORDER BY created_at').all().map(toAutomation)
}

export function getAutomation(id: string): Automation | undefined {
  const r = db.prepare('SELECT * FROM automations WHERE id = ?').get(id)
  return r && toAutomation(r)
}

/** Writes an automation as it is given, new or changed. What its watch last saw is kept apart (setSeen). */
export function saveAutomation(automation: Automation): Automation {
  const a = { ...automation, updatedAt: Date.now() }
  db.prepare(
    `INSERT INTO automations (id, bot_id, title, prompt, starts_on, runs_on, only_news, on_home, enabled, created_by, next_run_at, last_run_at, last_status, last_error, last_thread_id, last_check, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET bot_id = excluded.bot_id, title = excluded.title, prompt = excluded.prompt, starts_on = excluded.starts_on, runs_on = excluded.runs_on,
       only_news = excluded.only_news, on_home = excluded.on_home, enabled = excluded.enabled, next_run_at = excluded.next_run_at, last_run_at = excluded.last_run_at, last_status = excluded.last_status,
       last_error = excluded.last_error, last_thread_id = excluded.last_thread_id, last_check = excluded.last_check, updated_at = excluded.updated_at`,
  ).run(a.id, a.botId, a.title, a.prompt, JSON.stringify(a.trigger), a.runsOn ? JSON.stringify(a.runsOn) : null, a.onlyNews ? 1 : 0, typeof a.onHome === 'boolean' ? (a.onHome ? 1 : 0) : null, a.enabled ? 1 : 0, a.createdBy, a.nextRunAt, a.lastRunAt, a.lastStatus, a.lastError, a.lastThreadId, a.lastCheck ? JSON.stringify(a.lastCheck) : null, a.createdAt, a.updatedAt)
  emit({ type: 'automation.upsert', automation: a })
  return a
}

export function deleteAutomation(id: string) {
  db.prepare('DELETE FROM automations WHERE id = ?').run(id)
  emit({ type: 'automation.delete', id })
}

/** What an automation's watch found at its last look that worked. The apps are never sent it. */
export function getSeen(id: string): Seen | null {
  const r = db.prepare('SELECT seen FROM automations WHERE id = ?').get(id) as { seen: string | null } | undefined
  return r?.seen ? JSON.parse(r.seen) : null
}

export function setSeen(id: string, seen: Seen | null) {
  db.prepare('UPDATE automations SET seen = ? WHERE id = ?').run(seen ? JSON.stringify(seen) : null, id)
}

/** How far an automation that starts on a webhook's calls has read them: the number of the last one a run was given. It is kept where a watch keeps what it saw. */
export function getCursor(id: string): number {
  const r = db.prepare('SELECT seen FROM automations WHERE id = ?').get(id) as { seen: string | null } | undefined
  return (r?.seen && Number(JSON.parse(r.seen).upTo)) || 0
}

export function setCursor(id: string, upTo: number) {
  db.prepare('UPDATE automations SET seen = ? WHERE id = ?').run(JSON.stringify({ upTo }), id)
}

/** The automations that are due by `time` (a run, or a watch's look), soonest first. */
export function dueAutomations(time: number): Automation[] {
  return db.prepare('SELECT * FROM automations WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at').all(time).map(toAutomation)
}

/** The runs of an automation, newest first, `limit` at a time: the ones that started before `before`. `more` says whether older ones are left. */
export function runsOf(automationId: string, { before, limit = 20 }: { before?: number; limit?: number } = {}): { runs: Thread[]; more: boolean } {
  const rows = db
    .prepare('SELECT * FROM threads WHERE automation_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?')
    .all(automationId, before ?? Number.MAX_SAFE_INTEGER, limit + 1)
    .map(toThread)
  return { runs: rows.slice(0, limit), more: rows.length > limit }
}

/** When the next automation is due, or null when none is. */
export function nextDue(): number | null {
  const r = db.prepare('SELECT MIN(next_run_at) AS at FROM automations WHERE enabled = 1 AND next_run_at IS NOT NULL').get() as { at: number | null }
  return r.at
}

// ---- webhooks (how a call is checked and what it starts is in hooks.ts)

/** A webhook with its secret, which only the server sees. */
export interface StoredHook extends Hook {
  key: string | null
}

/** What one call of a webhook was about. */
export interface HookEvent {
  id: number
  event: string
  facts: Record<string, string | number | boolean>
  at: number
}

function toHook(r: any): StoredHook {
  return { id: r.id, botId: r.bot_id, power: r.power, secret: !!r.secret, key: r.secret, createdAt: r.created_at, lastCallAt: r.last_call_at, calls: r.calls, refusedAt: r.refused_at }
}

/** A webhook as the apps are sent it: without its secret. */
export const shown = ({ key: _, ...hook }: StoredHook): Hook => hook

export function listHooks(): StoredHook[] {
  return db.prepare('SELECT * FROM hooks ORDER BY created_at').all().map(toHook)
}

export function getHook(id: string): StoredHook | undefined {
  const r = db.prepare('SELECT * FROM hooks WHERE id = ?').get(id)
  return r && toHook(r)
}

export function hookOf(botId: string, power: string): StoredHook | undefined {
  const r = db.prepare('SELECT * FROM hooks WHERE bot_id = ? AND power = ?').get(botId, power)
  return r && toHook(r)
}

export function saveHook(hook: StoredHook): StoredHook {
  db.prepare(
    `INSERT INTO hooks (id, bot_id, power, secret, created_at, last_call_at, calls, refused_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET secret = excluded.secret, last_call_at = excluded.last_call_at, calls = excluded.calls, refused_at = excluded.refused_at`,
  ).run(hook.id, hook.botId, hook.power, hook.key, hook.createdAt, hook.lastCallAt, hook.calls, hook.refusedAt)
  emit({ type: 'hook.upsert', hook: shown(hook) })
  return hook
}

/** Removes a webhook, and what its calls were about. */
export function deleteHook(id: string) {
  db.prepare('DELETE FROM hook_events WHERE hook_id = ?').run(id)
  db.prepare('DELETE FROM hooks WHERE id = ?').run(id)
  emit({ type: 'hook.delete', id })
}

/** Keeps what a call was about. False when that very call was taken before. */
export function addHookEvent(hookId: string, body: string, event: string, facts: HookEvent['facts']): boolean {
  return db.prepare('INSERT OR IGNORE INTO hook_events (hook_id, body, event, facts, at) VALUES (?, ?, ?, ?, ?)').run(hookId, body, event, JSON.stringify(facts), Date.now()).changes > 0
}

/** What a webhook's calls after number `after` were about, oldest first, `limit` at most; only `events` when any are named. */
export function hookEvents(hookId: string, after: number, events: string[], limit: number): HookEvent[] {
  const named = events.length ? `AND event IN (${events.map(() => '?').join(', ')})` : ''
  return db
    .prepare(`SELECT * FROM hook_events WHERE hook_id = ? AND id > ? ${named} ORDER BY id LIMIT ?`)
    .all(hookId, after, ...events, limit)
    .map((r: any) => ({ id: r.id, event: r.event, facts: JSON.parse(r.facts), at: r.at }))
}

/** The number of the latest call any webhook has taken. */
export const lastHookEvent = () => (db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM hook_events').get() as { id: number }).id

// ---- what the models used (what is counted, and what it costs, is in usage.ts)

/** What a model used in one hour for one bot. `cost` is in dollars, when the program that ran the model said it (`costed`). */
export interface Used {
  hour: number
  botId: string
  provider: string
  model: string
  costed: boolean
  input: number
  cached: number
  output: number
  cost: number
}

const HOUR = 60 * 60_000

/** Adds what a model just used to its hour's count. */
export function addUsage(used: Omit<Used, 'hour'>, at = Date.now()) {
  db.prepare(
    `INSERT INTO usage (hour, bot_id, provider, model, costed, input, cached, output, cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (hour, bot_id, provider, model, costed) DO UPDATE SET
       input = input + excluded.input, cached = cached + excluded.cached, output = output + excluded.output, cost = cost + excluded.cost`,
  ).run(Math.floor(at / HOUR) * HOUR, used.botId, used.provider, used.model, used.costed ? 1 : 0, used.input, used.cached, used.output, used.cost)
}

/** What was used in the hours that began at `from` or later, oldest first. */
export function usageSince(from: number): Used[] {
  return db
    .prepare('SELECT * FROM usage WHERE hour >= ? ORDER BY hour')
    .all(from)
    .map((r: any) => ({ hour: r.hour, botId: r.bot_id, provider: r.provider, model: r.model, costed: !!r.costed, input: r.input, cached: r.cached, output: r.output, cost: r.cost }))
}

/** The hour of the first thing ever counted, or null when nothing has been. */
export const firstUsage = () => (db.prepare('SELECT MIN(hour) AS hour FROM usage').get() as { hour: number | null }).hour

// ---- how the owner and the bots worked together (team.ts)

/** One record of a conversation that says who did something, read without what was written. */
export interface TeamItem {
  at: number
  /** The bot whose conversation it is in. */
  bot: string
  type: string
  source: string | null
  role: string | null
  /** The tool a function_call called. */
  name: string | null
  /** The bot a `sent` message went to, by the id and the name it had then. */
  toId: string | null
  toName: string | null
  ask: number | null
  /** The owner's answer to an approval card, posted as theirs: not a message they wrote. */
  approval: number
}

/**
 * The id of the first item written at `from` or later. Items are written in order, so it is found
 * by halving, without reading the ones before it.
 */
function firstItemAt(from: number): number {
  const ends = db.prepare('SELECT MIN(id) AS lo, MAX(id) AS hi FROM items').get() as { lo: number | null; hi: number | null }
  if (ends.hi === null) return 0
  const next = db.prepare('SELECT id, created_at FROM items WHERE id >= ? ORDER BY id LIMIT 1')
  let lo = ends.lo!
  let hi = ends.hi + 1
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    const row = next.get(mid) as { id: number; created_at: number } | undefined
    if (!row || row.created_at >= from) hi = mid
    else lo = row.id + 1
  }
  return lo
}

/**
 * The records since `from` that say someone did something: messages the owner wrote, messages bots
 * sent each other, calls, and the tools bots called. Only who and when is read, never what was said.
 */
export function teamItems(from: number): TeamItem[] {
  return db
    .prepare(
      `SELECT i.created_at AS at, t.bot_id AS bot, json_extract(i.data, '$.type') AS type, json_extract(i.data, '$.source') AS source,
         json_extract(i.data, '$.role') AS role, json_extract(i.data, '$.name') AS name, json_extract(i.data, '$.to.id') AS toId,
         json_extract(i.data, '$.to.name') AS toName, json_extract(i.data, '$.replyWanted') AS ask,
         json_extract(i.data, '$.approval') IS NOT NULL AS approval
       FROM items i JOIN threads t ON t.id = i.thread_id
       WHERE i.id >= ? AND i.created_at >= ? AND json_extract(i.data, '$.type') IN ('message', 'sent', 'call', 'function_call', 'web_search_call')
       ORDER BY i.id`,
    )
    .all(firstItemAt(from), from) as unknown as TeamItem[]
}

/** The automation runs and subagents begun since `from`, oldest first. */
export function teamThreads(from: number): { at: number; bot: string; kind: 'automation' | 'subagent'; title: string }[] {
  return db
    .prepare(`SELECT created_at AS at, bot_id AS bot, kind, title FROM threads WHERE kind IN ('automation', 'subagent') AND created_at >= ? ORDER BY created_at`)
    .all(from) as any[]
}

/** Where an engine's count for one of its conversations stood when it was last heard of, or null when it never was. */
export function getCounted<T>(session: string): T | null {
  const r = db.prepare('SELECT counts FROM engine_counts WHERE session = ?').get(session) as { counts: string } | undefined
  try {
    return r ? JSON.parse(r.counts) : null
  } catch {
    return null
  }
}

export function setCounted(session: string, counts: unknown) {
  db.prepare('INSERT INTO engine_counts (session, counts, at) VALUES (?, ?, ?) ON CONFLICT (session) DO UPDATE SET counts = excluded.counts, at = excluded.at').run(session, JSON.stringify(counts), Date.now())
}

// ---- proactive updates (proactive.ts)

/** Where a bot's looks stand, as proactive.ts keeps it, or null when it never looked. */
export function getProactive<T>(botId: string): T | null {
  const r = db.prepare('SELECT state FROM proactive_bots WHERE bot_id = ?').get(botId) as { state: string } | undefined
  try {
    return r ? JSON.parse(r.state) : null
  } catch {
    return null
  }
}

export function setProactive(botId: string, state: unknown) {
  db.prepare('INSERT INTO proactive_bots (bot_id, state) VALUES (?, ?) ON CONFLICT (bot_id) DO UPDATE SET state = excluded.state').run(botId, JSON.stringify(state))
}

/** One look, or one weekly review (kind 'review'), as it is kept: `detail` is proactive.ts's to read. */
export interface LookRow {
  id: number
  botId: string
  at: number
  kind: string
  outcome: string
  detail: Record<string, any>
}

const toLook = (r: any): LookRow => ({ id: r.id, botId: r.bot_id, at: r.at, kind: r.kind, outcome: r.outcome, detail: JSON.parse(r.detail) })

export function addLook(look: Omit<LookRow, 'id'>): LookRow {
  const r = db.prepare('INSERT INTO proactive_looks (bot_id, at, kind, outcome, detail) VALUES (?, ?, ?, ?, ?)').run(look.botId, look.at, look.kind, look.outcome, JSON.stringify(look.detail))
  return { ...look, id: Number(r.lastInsertRowid) }
}

export function setLookDetail(id: number, detail: Record<string, any>) {
  db.prepare('UPDATE proactive_looks SET detail = ? WHERE id = ?').run(JSON.stringify(detail), id)
}

/** A bot's looks, newest first: with `review` its weekly reviews instead. `since` keeps to the ones at that time or later. */
export function looksOf(botId: string, { before, limit = 20, review = false, since = 0 }: { before?: number; limit?: number; review?: boolean; since?: number } = {}): LookRow[] {
  return db
    .prepare(`SELECT * FROM proactive_looks WHERE bot_id = ? AND kind ${review ? '=' : '!='} 'review' AND id < ? AND at >= ? ORDER BY id DESC LIMIT ?`)
    .all(botId, before ?? Number.MAX_SAFE_INTEGER, since, limit)
    .map(toLook)
}

/** Something a bot keeps an eye on, as it is kept: `data` is proactive.ts's to read. */
export interface ThingRow {
  id: string
  botId: string
  /** 'open', 'done' (the bot closed it) or 'removed' (its owner did). */
  status: string
  data: Record<string, any>
  createdAt: number
  updatedAt: number
}

const toThing = (r: any): ThingRow => ({ id: r.id, botId: r.bot_id, status: r.status, data: JSON.parse(r.data), createdAt: r.created_at, updatedAt: r.updated_at })

export const newThingId = () => newId('pt')

export function thingsOf(botId: string, status = 'open'): ThingRow[] {
  return db.prepare('SELECT * FROM proactive_things WHERE bot_id = ? AND status = ? ORDER BY created_at, id').all(botId, status).map(toThing)
}

export function getThing(id: string): ThingRow | undefined {
  const r = db.prepare('SELECT * FROM proactive_things WHERE id = ?').get(id)
  return r && toThing(r)
}

export function saveThing(thing: ThingRow): ThingRow {
  db.prepare(
    `INSERT INTO proactive_things (id, bot_id, status, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET status = excluded.status, data = excluded.data, updated_at = excluded.updated_at`,
  ).run(thing.id, thing.botId, thing.status, JSON.stringify(thing.data), thing.createdAt, thing.updatedAt)
  return thing
}

/** Everything kept of a bot's proactive updates goes with the bot. */
export function forgetProactive(botId: string) {
  for (const table of ['proactive_bots', 'proactive_looks', 'proactive_things']) db.prepare(`DELETE FROM ${table} WHERE bot_id = ?`).run(botId)
}

/** The proactive updates a bot wrote in a thread at or after a time, oldest first. */
export function proactiveSince(threadIds: string[], since: number): Item[] {
  if (!threadIds.length) return []
  return db
    .prepare(`SELECT * FROM items WHERE thread_id IN (${threadIds.map(() => '?').join(', ')}) AND created_at >= ? AND json_extract(data, '$.proactive') IS NOT NULL ORDER BY id`)
    .all(...threadIds, since)
    .map(toItem)
}

/** The messages of a thread after one item and before another, oldest first: the newest `limit` of them when there are more. */
export function messagesOf(threadId: string, { after = 0, before = Number.MAX_SAFE_INTEGER, limit }: { after?: number; before?: number; limit: number }): Item[] {
  return db
    .prepare(`SELECT * FROM items i WHERE thread_id = ? AND id > ? AND id < ? AND ${MESSAGE} ORDER BY id DESC LIMIT ?`)
    .all(threadId, after, before, limit)
    .reverse()
    .map(toItem)
}

/**
 * What a bot did in a thread after one item and before another that may have handed something over:
 * its calls to the tools of its apps (superpowers), to another bot, and to its automations, each with
 * the start of what came back (empty when nothing did). Oldest first: the newest `limit` of them when there are more.
 */
export function handOversOf(threadId: string, { after = 0, before = Number.MAX_SAFE_INTEGER, limit }: { after?: number; before?: number; limit: number }): { item: Item; output: string }[] {
  // What came back is the first answer to its call after it in the same thread (other threads go on meanwhile).
  return (
    db
      .prepare(
        `SELECT i.*, (SELECT substr(json_extract(o.data, '$.output'), 1, 400) FROM items o WHERE o.thread_id = i.thread_id AND o.id > i.id
             AND json_extract(o.data, '$.type') = 'function_call_output' AND json_extract(o.data, '$.call_id') = json_extract(i.data, '$.call_id') ORDER BY o.id LIMIT 1) AS output
           FROM items i WHERE thread_id = ? AND id > ? AND id < ? AND json_extract(i.data, '$.type') = 'function_call'
             AND (json_extract(i.data, '$.name') IN ('message_bot', 'create_automation', 'update_automation') OR json_extract(i.data, '$.name') LIKE 'mcp\\_\\_%' ESCAPE '\\')
           ORDER BY id DESC LIMIT ?`,
      )
      .all(threadId, after, before, limit) as any[]
  )
    .reverse()
    .map((r) => ({ item: toItem(r), output: typeof r.output === 'string' ? r.output : '' }))
}

/** What the owner wrote themselves in a thread after one item and before a time (not an answer to a card): the first `limit` of it, oldest first. */
export function ownerWroteAfter(threadId: string, after: number, until: number, limit: number): Item[] {
  return db
    .prepare(
      `SELECT * FROM items i WHERE thread_id = ? AND id > ? AND created_at < ? AND ${MESSAGE} AND json_extract(data, '$.role') = 'user'
         AND json_extract(data, '$.source') = 'user' AND json_extract(data, '$.approval') IS NULL ORDER BY id LIMIT ?`,
    )
    .all(threadId, after, until, limit)
    .map(toItem)
}

/** When the owner last wrote in a thread themselves (not an answer to a card), or 0 when they never did. */
export function lastFromOwner(threadId: string): number {
  const r = db
    .prepare(`SELECT created_at FROM items i WHERE thread_id = ? AND ${MESSAGE} AND json_extract(data, '$.role') = 'user' AND json_extract(data, '$.source') = 'user' ORDER BY id DESC LIMIT 1`)
    .get(threadId) as { created_at: number } | undefined
  return r?.created_at ?? 0
}

/** Whether a bot's model has ever run for it: an answer of its in any of its threads, or anything it used counted. */
export function hasAnswered(botId: string): boolean {
  if (db.prepare('SELECT 1 FROM usage WHERE bot_id = ? LIMIT 1').get(botId)) return true
  return !!db
    .prepare(`SELECT 1 FROM items i JOIN threads t ON t.id = i.thread_id WHERE t.bot_id = ? AND ${MESSAGE} AND json_extract(i.data, '$.role') = 'assistant' LIMIT 1`)
    .get(botId)
}

/** A bot's conversations, the one going on and the ones set aside, oldest first. */
export function conversationsOf(botId: string): Thread[] {
  return db.prepare('SELECT * FROM threads WHERE bot_id = ? AND parent_id IS NULL ORDER BY created_at').all(botId).map(toThread)
}

export function closeDb() {
  db.close()
}

// ---- Dashboards. The indexed owner follows a bot when its folder is renamed.
const dashboardOf = (row: any): Dashboard => ({ ...JSON.parse(row.data), botId: row.bot_id })
export function dashboard(id: string) {
  const row = db.prepare('SELECT bot_id, data FROM dashboards WHERE id = ?').get(id)
  return row ? dashboardOf(row) : undefined
}
export function summary(d: Dashboard): DashboardSummary {
  const { id, botId, title, pinned, status, updated, revision, mode, stale, notice } = d
  const w = d.spec.widgets.find(w => w.source !== 'linear') ?? d.spec.widgets[0]
  const reading = w && d.readings[w.id]
  const headline = w && {
    widget: w.id, title: w.title, source: w.source, chart: w.chart, every: w.every,
    value: reading?.latest?.value, at: reading?.latest?.at, error: !!reading?.error || undefined,
    recent: w.source === 'linear' ? [] : db.prepare('SELECT value FROM dashboard_points WHERE board = ? AND widget = ? AND value IS NOT NULL ORDER BY at DESC LIMIT 24').all(d.id, w.id).map(row => Number(row.value)).reverse(),
  }
  return { id, botId, title, pinned, status, updated, revision, mode, stale, notice, headline, widgets: d.spec.widgets.length }
}
export const dashboardSummaries = () => db.prepare('SELECT bot_id, data FROM dashboards ORDER BY rowid DESC').all().map(row => summary(dashboardOf(row)))
export const dueDashboards = (now: number) => db.prepare('SELECT id FROM dashboards WHERE due <= ? ORDER BY due').all(now).map(row => String(row.id))

export function pruneDashboardHistory() {
  db.prepare('DELETE FROM dashboard_points WHERE at < ?').run(Date.now() - 30 * 86400000)
}

export function dashboardHistory(id: string): DashboardDetail['history'] {
  const result: DashboardDetail['history'] = {}
  const points = db.prepare('SELECT widget, at, value FROM dashboard_points WHERE board = ? AND at >= ? ORDER BY at')
  for (const { widget, at, value } of points.iterate(id, Date.now() - 30 * 86400000)) {
    const list = result[String(widget)] ??= []
    list.push({ at: Number(at), value: value === null ? null : Number(value) })
  }
  return result
}

/** Save a reading, its rule transition and any notice together, before telling the apps. */
export function saveDashboard(d: Dashboard, sampled: string[] = [], reset: string[] = []) {
  d.updated = Math.max(Date.now(), d.updated + 1)
  d.stale = !!d.tableError || Object.values(d.readings).some(r => !!r.error)
  const due = d.status === 'active' ? Math.min(...Object.values(d.readings).map(r => r.next)) : null
  db.exec('BEGIN IMMEDIATE')
  try {
    db.prepare(`INSERT INTO dashboards (id,bot_id,due,data) VALUES (?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET due=excluded.due, data=excluded.data`).run(d.id, d.botId, due, JSON.stringify(d))
    for (const widget of reset) db.prepare('DELETE FROM dashboard_points WHERE board = ? AND widget = ?').run(d.id, widget)
    for (const widget of sampled) {
      const reading = d.readings[widget]
      db.prepare('INSERT OR REPLACE INTO dashboard_points VALUES (?,?,?,?)').run(d.id, widget, reading.attempted!, reading.error ? null : reading.latest!.value)
      db.prepare('DELETE FROM dashboard_points WHERE board = ? AND widget = ? AND at < ?').run(d.id, widget, Date.now() - 30 * 86400000)
      db.prepare('DELETE FROM dashboard_points WHERE board = ? AND widget = ? AND at < (SELECT at FROM dashboard_points WHERE board = ? AND widget = ? ORDER BY at DESC LIMIT 1 OFFSET 2999)').run(d.id, widget, d.id, widget)
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  emit({ type: 'dashboard.upsert', dashboard: summary(d) })
}

export function forgetDashboards(botId: string) {
  db.prepare('DELETE FROM dashboard_points WHERE board IN (SELECT id FROM dashboards WHERE bot_id = ?)').run(botId)
  for (const { id } of db.prepare('DELETE FROM dashboards WHERE bot_id = ? RETURNING id').all(botId)) emit({ type: 'dashboard.delete', id: String(id) })
}

export function localMetric(botId: string, source: 'tokens' | 'runs', now: number) {
  const row = source === 'runs'
    ? db.prepare("SELECT COUNT(*) AS n FROM threads WHERE bot_id = ? AND kind = 'automation' AND created_at >= ?").get(botId, now - 86400000)
    : db.prepare('SELECT SUM(input + output) AS n FROM usage WHERE bot_id = ? AND hour >= ?').get(botId, Math.floor(now / 3600000) * 3600000 - 23 * 3600000)
  return Number(row?.n ?? 0)
}
