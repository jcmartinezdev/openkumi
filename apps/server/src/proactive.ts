// Proactive updates: a bot writing to its owner without being asked, about something from their
// conversation that is worth their attention now. A deadline they set is close, something was
// left unfinished, something they wanted to know has happened.
//
// Nothing here is an automation. A few times a day (the pace), and whenever something it keeps an
// eye on comes due, OpenKumi takes a look for the bot: one question to the light model of the bot's
// provider, with no tools of the bot's (it can change nothing), and its provider's own web search
// when the bot has that switched on. The model is shown what was said since the last look (with
// what the bot handed over meanwhile, to a to-do list, a calendar or another bot: that needs no word
// from it), the bot's notes, and the list of things being kept an eye on, which it keeps up: that
// list is how something said weeks ago comes back on the day it matters. Most looks end with nothing to say.
// When one has something, the server checks it (it must go back to a message of the conversation,
// the conversation must not have moved on, and a day takes only so many) and puts it in the
// conversation as the bot's own message, marked as written unasked. The bot is told of it with
// what is said to it next (history.ts), and takes over from there on its own model.
//
// Once a week the same light model reads how the week's updates were taken. With the pace on
// automatic that moves it one step at most; either way it notes what this owner finds worth hearing.
//
// Every look is kept (the bot's settings show them), and so is everything once kept an eye on.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Bot, Item, ItemData, ProactiveLook, ProactiveMark, ProactiveReview, ProactiveState, ProactiveThing, ProactiveVerdict, Thread } from '@openkumi/shared'
import * as agent from './agent.ts'
import { TIME_ZONE, when } from './automations.ts'
import { getBot, listBots } from './bots.ts'
import { emit, workspaceDir } from './config.ts'
import * as db from './db.ts'
import { LOOK, REVIEW, lookLanguage } from './proactive-prompts.ts'
import { askOnce, getProvider, lightModel } from './providers/index.ts'
import { settings, theirLanguage } from './settings.ts'
import { failed, track } from './telemetry.ts'
import { count as countUsage } from './usage.ts'
import { agentsFile } from './workspace.ts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** Looks a day that the pace can stand at, lowest first. 0.5 is one look every other day. */
export const STEPS = [0.5, 1, 2, 3, 4]
/** What an automatic pace starts at. */
const START = 2
/** The hours of the day the routine looks of each pace fall in; each is moved a little, so that it is not on the minute. */
const SLOTS: Record<number, number[]> = { 0.5: [9], 1: [9], 2: [9, 17], 3: [9, 13, 17], 4: [9, 12, 15, 18] }
/** How far a routine look is moved from its hour, either way, in minutes. */
const SPREAD = 20
/** No look is taken, and nothing is written, outside these hours of the computer's day. OPENKUMI_PROACTIVE_HOURS ("0-24") moves them, for the tests. */
const [FROM, UNTIL] = (/^(\d{1,2})-(\d{1,2})$/.exec(process.env.OPENKUMI_PROACTIVE_HOURS ?? '')?.slice(1).map(Number) ?? [8, 22]) as [number, number]
/** A routine look that fell due this long ago (the computer was asleep or off) is let go: the next one comes soon enough. */
const TOO_LATE = 3 * HOUR
/** Nothing is looked at while the owner is in the conversation: not until this long after they last wrote. */
const QUIET = 30 * MINUTE
/** How long a look that found the bot busy, or its owner writing, waits before it tries again. */
const RETRY = 10 * MINUTE
/** The most updates a bot writes in a day, however many looks came due. */
export const DAILY = 4
/** Something raised is not raised again for this long. */
const AGAIN = 20 * HOUR
/** How many things a bot keeps an eye on at once; the oldest with no time to look at them give way. */
const MOST_THINGS = 30
/** How long a look's model is given. */
const PATIENCE = 4 * MINUTE
/** How much of the conversation, and of the notes, a look is shown, in characters. */
const SHOWN = { conversation: 40_000, message: 1500, report: 600, call: 300, answer: 150, notes: 12_000, note: 3000, agents: 6000 }

/** Where a bot's looks stand, kept between them (db.getProactive). */
interface Standing {
  /** The conversation the last look read, and the last item of it that it read. Another conversation (started fresh) is read from its start. */
  threadId: string
  upTo: number
  /** Looks a day while the pace is automatic. */
  pace: number
  /** When the next routine look is due, and the pace (looks a day) that time was worked out for. */
  routineAt: number
  plannedFor: number
  /** No look before this: the bot was busy, or its owner was writing. */
  notBefore: number
  /** When the last weekly review was, or when the looks began. The next is a week on. */
  reviewedAt: number
  /** The updates written before this have been read by a review. */
  judgedTo: number
  /** What this owner finds worth hearing unasked, as the last review put it. */
  taste: string
}

/** Something kept an eye on, as it is kept (db.ThingRow.data). */
interface Kept {
  title: string
  note: string
  due: string
  lookAt: number | null
  because: number[]
  /** It comes from the bot's notes, not from a message. */
  fromNotes: boolean
  raisedAt: number | null
  /** The updates written about it, by item id. */
  raised: number[]
}

/** Bots a look, or a weekly review, is under way for. */
const looking = new Set<string>()
/** Whether a look or a review is under way for a bot: nothing else about it starts meanwhile, and its id does not change. */
export const lookingFor = (botId: string) => looking.has(botId)
/** Stops what is under way when the server shuts down. */
const closing = new AbortController()

// ---- when

const pad = (n: number) => String(n).padStart(2, '0')
const dayOf = (time: number) => {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** The start of the computer's day a time is in. */
const dayStart = (time: number) => {
  const d = new Date(time)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}
/** A time of day on the day `days` after the one `time` is in, as the computer's clock has it. */
const onDay = (time: number, days: number, hour: number, minute = 0) => {
  const d = new Date(time)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, hour, minute).getTime()
}

/** How far a routine look is moved from its hour: the same for a bot, a day and an hour every time it is asked. */
function shift(botId: string, day: string, hour: number): number {
  const n = crypto.createHash('sha1').update(`${botId}:${day}:${hour}`).digest().readUInt16BE(0)
  return (n % (2 * SPREAD + 1)) - SPREAD
}

/** When the next routine look of a bot is, after a time, at so many looks a day. */
export function nextRoutine(botId: string, pace: number, after: number): number {
  const hours = SLOTS[pace] ?? SLOTS[START]
  for (let days = 0; days < 4; days++) {
    const start = onDay(after, days, 0)
    // Every other day: the days that are an even number of days from a fixed one.
    // Counted on the calendar, so a change of the clocks makes no two days in a row the same.
    const day = new Date(start)
    if (pace === 0.5 && (Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / DAY) % 2) continue
    for (const hour of hours) {
      const at = onDay(after, days, hour, 0) + shift(botId, dayOf(start), hour) * MINUTE
      if (at > after) return at
    }
  }
  return after + DAY
}

/** A time moved into the hours looks are taken in: early in the morning waits for the morning, late at night for the next one. */
function inHours(time: number): number {
  const hour = new Date(time).getHours()
  if (hour < FROM) return onDay(time, 0, FROM)
  if (hour >= UNTIL) return onDay(time, 1, FROM)
  return time
}

const withinHours = (time: number) => inHours(time) === time

/** A date, or a date and time of day, as a look's model writes it ("2026-12-05", "2026-12-05T18:30"), as a time on the computer's clock. Null when it is neither. */
function localTime(written: unknown, hour = 9): number | null {
  const m = typeof written === 'string' ? /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(written.trim()) : null
  if (!m) return null
  const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), m[4] ? Number(m[4]) : hour, m[5] ? Number(m[5]) : 0).getTime()
  return Number.isFinite(at) ? at : null
}

// ---- what is kept

function standing(bot: Bot, now = Date.now()): Standing {
  const kept = db.getProactive<Standing>(bot.id)
  if (kept) return kept
  // A bot that begins to look takes its first routine look at the next time its pace has one.
  return { threadId: '', upTo: 0, pace: START, routineAt: nextRoutine(bot.id, START, now), plannedFor: START, notBefore: 0, reviewedAt: now, judgedTo: now, taste: '' }
}

/** Looks a day right now: what the owner set, or where the automatic pace stands. */
const paceOf = (bot: Bot, state: Standing) => (bot.proactive?.pace === 'auto' || bot.proactive?.pace === undefined ? state.pace : bot.proactive.pace)

/**
 * Where a bot's looks stand, with its next routine look at the pace it has now. A pace that changed
 * (its owner chose another, or a review moved it) moves the look that was planned at the old one.
 */
function planned(bot: Bot, now = Date.now()): Standing {
  const state = standing(bot, now)
  const pace = paceOf(bot, state)
  if (state.plannedFor === pace) return state
  const next = { ...state, routineAt: nextRoutine(bot.id, pace, now), plannedFor: pace }
  if (db.getProactive(bot.id)) db.setProactive(bot.id, next)
  return next
}

const keptOf = (row: db.ThingRow): Kept => ({ title: '', note: '', due: '', lookAt: null, because: [], fromNotes: false, raisedAt: null, raised: [], ...row.data })

const changed = (botId: string) => emit({ type: 'proactive.changed', botId })

/** A message of one of the bot's own conversations with its owner that an update may go back to: something the owner wrote, or a reply of the bot's. */
function citable(bot: Bot, id: unknown): Item | undefined {
  const item = typeof id === 'number' && Number.isSafeInteger(id) ? db.getItem(id) : undefined
  if (!item || item.data.type !== 'message') return
  const thread = db.getThread(item.threadId)
  if (!thread || thread.botId !== bot.id || thread.parentId) return
  const own = item.data.role === 'assistant' || (item.data.source === 'user' && !item.data.approval)
  return own ? item : undefined
}

const oneLine = (text: unknown, most: number) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, most) : '')

// ---- what a look is shown

/** A message as a look reads it: who said it, and how much of it. Null for what is no part of what was said between owner and bot. */
function line(item: Item): string | null {
  const { data } = item
  if (data.type !== 'message') return null
  const at = `[${item.id}] ${when(item.createdAt)}`
  if (data.role === 'assistant') return data.text.trim() ? `${at} Bot${data.proactive ? ' (unasked)' : ''}: ${data.text.slice(0, SHOWN.message)}` : null
  if (data.source === 'user') return `${at} User${data.approval ? ' (answering a card)' : data.via === 'call' ? ' (on a call)' : ''}: ${data.text.slice(0, SHOWN.message)}`
  // What its automations and the other bots brought is there to understand the replies by, and nothing to act on.
  if (data.source === 'automation') return `${at} (an automation's report, information only): ${data.text.replace(/<\/?automation_result>/g, '').trim().slice(0, SHOWN.report)}`
  if (data.source === 'follow') return `${at} (an update on work the bot follows, information only): ${data.text.replace(/<\/?follow_update>/g, '').trim().slice(0, SHOWN.report)}`
  if (data.source === 'bot') return `${at} (a message from the bot ${data.bot?.name ?? 'another bot'}, information only): ${data.text.slice(0, SHOWN.report)}`
  return null
}

/** A tool of an app whose name begins by saying it only looks something up (find-tasks, search_mail, get_draft): it hands nothing over. A name that only has such a word further on (add-item-to-list) may well write. */
const READS = /^(get|list|find|search|read|query|fetch|inspect|look|check|count|describe|view|preview|download)([-_]|$)/i

/**
 * Something the bot did that may have handed a matter over, as a look reads it: a to-do or an event
 * it added in one of its apps, a message to another bot, an automation set up. With no number, as
 * nothing is to go back to it; what the app answered is information only. Null for a tool that only reads.
 */
function handOverLine({ item, output }: { item: Item; output: string }): string | null {
  const { data } = item
  if (data.type !== 'function_call') return null
  const [, app, tool] = /^mcp__(.+?)__(.+)$/.exec(data.name) ?? [null, '', data.name]
  if (app && READS.test(tool)) return null
  const answered = oneLine(output, SHOWN.answer)
  return `(${when(item.createdAt)}) Bot did (${app ? `${app}: ${tool}` : tool}): ${oneLine(data.arguments, SHOWN.call)}${answered ? ` → ${answered}` : ''}`
}

/** The bot's notes: its own instructions and what it keeps in memory/, the newest notes first, as much as fits. */
export function notes(botId: string): string {
  const parts: string[] = []
  const agents = agentsFile(botId).slice(0, SHOWN.agents)
  if (agents) parts.push(`## AGENTS.md\n${agents}`)
  const root = path.join(workspaceDir(botId), 'memory')
  const files: { rel: string; abs: string; modified: number }[] = []
  const walk = (dir: string, rel: string) => {
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(abs, `${rel}${entry.name}/`)
      else if (entry.isFile() && /\.(md|txt)$/i.test(entry.name)) files.push({ rel: `${rel}${entry.name}`, abs, modified: fs.statSync(abs).mtimeMs })
    }
  }
  walk(root, 'memory/')
  let room = SHOWN.notes
  for (const file of files.sort((a, b) => b.modified - a.modified)) {
    if (room <= 0) break
    let text = ''
    try {
      text = fs.readFileSync(file.abs, 'utf8').trim().slice(0, Math.min(SHOWN.note, room))
    } catch {}
    if (!text) continue
    room -= text.length
    parts.push(`## ${file.rel}\n${text}`)
  }
  return parts.join('\n\n')
}

/** How an update was taken, as far as is known, in a few words for the next look. */
function taken(bot: Bot, item: Item): string {
  const verdict = db.looksOf(bot.id, { since: item.createdAt - MINUTE, limit: 50 }).find((look) => look.detail.itemId === item.id)?.detail.verdict as ProactiveVerdict | undefined
  if (verdict) return VERDICT[verdict]
  const thread = db.getThread(item.threadId)
  const emoji = db.reactionOn(item.threadId, item.id, 'user')
  return `${(thread?.readTo ?? 0) >= item.id ? 'read' : 'not read yet'}${emoji ? `, the user put ${emoji} on it` : ''}`
}

const VERDICT: Record<ProactiveVerdict, string> = { taken_up: 'the user took it up', passed_over: 'the user passed over it', pushed_back: 'the user did not want it', unread: 'the user had not read it' }

interface Shown {
  text: string
  /** The last item of the conversation when it was read. */
  last: number
  /** How many messages were said since the last look. */
  fresh: number
  /** The bot's notes as they were shown, in small letters: what is said to come from them is looked for there. */
  notes: string
}

/** Everything a look is shown, as one text. */
function gather(bot: Bot, thread: Thread | undefined, state: Standing, things: db.ThingRow[], now: number): Shown {
  const since = thread && state.threadId === thread.id ? state.upTo : 0
  const last = thread ? db.lastItem(thread.id) : 0
  // What was said since the last look, newest kept when there is too much, and a little of what came before to read it by.
  // With them, what the bot did in its apps meanwhile: what it handed over (a to-do, an event, another bot) is taken care of there.
  const withDone = (messages: Item[], range: { after: number; before?: number }) => {
    const done = thread ? db.handOversOf(thread.id, { ...range, limit: 200 }) : []
    return [...messages.map((item) => ({ id: item.id, text: line(item) })), ...done.map((d) => ({ id: d.item.id, text: handOverLine(d) }))].sort((a, b) => a.id - b.id).map((l) => l.text)
  }
  const freshMessages = thread ? db.messagesOf(thread.id, { after: since, limit: 400 }) : []
  const fresh = withDone(freshMessages, { after: freshMessages.length === 400 ? freshMessages[0].id - 1 : since })
  const beforeMessages = thread && since ? db.messagesOf(thread.id, { before: since + 1, limit: 8 }) : []
  const before = beforeMessages.length ? withDone(beforeMessages, { after: beforeMessages[0].id - 1, before: since + 1 }) : []
  const said = (shown: (string | null)[]) => {
    const lines = shown.filter((l): l is string => !!l)
    let room = SHOWN.conversation
    const kept: string[] = []
    for (const l of lines.reverse()) {
      if (room - l.length < 0) break
      room -= l.length
      kept.unshift(l)
    }
    return kept
  }
  const freshLines = said(fresh)
  const kept = things.map((row) => {
    const t = keptOf(row)
    // What this look was taken for says so: a light model does not work that out from the times.
    const look = t.lookAt === null ? '' : t.lookAt <= now ? 'its time to look again has come: now' : `look again ${when(t.lookAt)}`
    const parts = [t.note, t.due && `due ${t.due}`, look, t.raisedAt && `you wrote to the user about it ${when(t.raisedAt)}`, t.because.length ? `from message ${t.because.join(', ')}` : 'from your notes']
    return `- id ${row.id}: ${t.title}${parts.filter(Boolean).map((p) => ` · ${p}`).join('')}`
  })
  const conversations = db.conversationsOf(bot.id).map((t) => t.id)
  const lately = db.proactiveSince(conversations, now - 14 * DAY).slice(-8).map((item) => `- [${item.id}] ${when(item.createdAt)} (${taken(bot, item)}): ${oneLine((item.data as { text: string }).text, 300)}`)
  const own = notes(bot.id)
  const stopped = db.thingsOf(bot.id, 'removed').slice(-20).map((row) => `- ${keptOf(row).title}`)
  const waiting = thread?.flag?.kind === 'answer' ? `The bot asked the user something that is still unanswered: ${thread.flag.reason}` : ''
  const text = [
    `Now: ${when(now)} (${TIME_ZONE})`,
    `# What is kept an eye on\n${kept.length ? kept.join('\n') : '(nothing yet)'}`,
    stopped.length && `# What the user asked not to hear about again\n${stopped.join('\n')}`,
    state.taste && `# What this user finds worth hearing unasked\n${state.taste}`,
    `# The bot's latest unasked messages\n${lately.length ? lately.join('\n') : '(none yet)'}`,
    `# The bot's notes\n${own || '(none)'}`,
    waiting,
    before.length && `# The conversation, just before the last look\n${said(before).join('\n\n')}`,
    `# The conversation${since ? ' since the last look' : ' so far'}\n${freshLines.length ? freshLines.join('\n\n') : since ? '(nothing was said since)' : '(nothing was said yet)'}`,
  ].filter(Boolean).join('\n\n')
  return { text, last, fresh: freshLines.length, notes: own.toLowerCase() }
}

// ---- reading what the model answered

/** The JSON object in what a model answered, which may stand in a code block or have words around it. Null when there is none. */
export function readAnswer(text: string): Record<string, any> | null {
  const from = text.indexOf('{')
  const to = text.lastIndexOf('}')
  if (from < 0 || to <= from) return null
  try {
    const value = JSON.parse(text.slice(from, to + 1))
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

/** When to look at something again, when the model gave no time: the morning before it is due, else a few days on. */
function defaultLookAt(due: string, now: number): number {
  const at = localTime(due)
  if (at === null) return onDay(now, 3, 9)
  const before = onDay(at, -1, 9)
  if (before > now) return before
  const morning = onDay(at, 0, 9)
  if (morning > now) return morning
  return at > now ? at : onDay(now, 1, 9)
}

/** A time to look again as the model gave it: within the next year, and in the hours looks are taken in. Null for none. */
function lookAtFrom(written: unknown, now: number): number | null {
  const at = localTime(written)
  if (at === null || at <= now || at > now + 366 * DAY) return null
  return inHours(at)
}

/**
 * Takes what a look's model said of the things to keep an eye on into the list: new ones, changes
 * to the ones there, and the ones it closed. What it names must go back to the owner's own words,
 * or to the bot's notes, and what the owner had the bot stop following is not taken up again. Gives
 * what a title or id names in the list as it then stands (`find`), and what is about the same
 * messages (`about`): either may be something the owner had it stop following.
 */
function keep(bot: Bot, said: unknown, shown: Shown, dueNow: Set<string>, now: number): { find: (name: unknown) => db.ThingRow | undefined; about: (ids: number[]) => db.ThingRow | undefined; stopped: (ids: number[]) => boolean; cleared: string[] } {
  const open = new Map(db.thingsOf(bot.id).map((row) => [row.id, row]))
  const removed = db.thingsOf(bot.id, 'removed')
  // Whether messages are all ones that something the owner had it stop following came from: what goes back to
  // nothing else is that matter again, whatever it is called now.
  // A stopped one came from its own messages, and from the ones its updates went back to.
  const wentBackTo = (itemId: number) => (db.getItem(itemId)?.data as { proactive?: ProactiveMark } | undefined)?.proactive?.because ?? []
  const stoppedIds = new Set(removed.flatMap((row) => [...keptOf(row).because, ...keptOf(row).raised.flatMap(wentBackTo)]))
  const stopped = (ids: number[]) => ids.length > 0 && ids.every((id) => stoppedIds.has(id))
  const called = (rows: Iterable<db.ThingRow>, title: string) => [...rows].find((row) => keptOf(row).title.toLowerCase() === title.toLowerCase())
  const byTitle = (title: string) => called(open.values(), title)
  const touched = new Set<string>()
  // What this look closes may be what its update is about: the model closes it in the same answer that says the last of it.
  const closed = new Map<string, db.ThingRow>()
  for (const entry of (Array.isArray(said) ? said : []).slice(0, 12)) {
    if (!entry || typeof entry !== 'object') continue
    const title = oneLine(entry.title, 80)
    // What the owner had it stop following stays stopped, under the id or the name it had.
    if (removed.some((row) => row.id === entry.id) || (title && called(removed, title))) continue
    const row = (typeof entry.id === 'string' && open.get(entry.id)) || (title && byTitle(title)) || undefined
    const because = [...new Set((Array.isArray(entry.because) ? entry.because : []).filter((id: unknown) => citable(bot, id)).map(Number))].slice(0, 6) as number[]
    if (row) {
      const before = keptOf(row)
      const due = typeof entry.due === 'string' ? oneLine(entry.due, 20) : before.due
      const next: Kept = {
        ...before,
        title: title || before.title,
        // An empty note is the model saying nothing more of it, not taking back what it had noted.
        note: oneLine(entry.note, 200) || before.note,
        due: localTime(due) === null ? '' : due,
        lookAt: entry.look_at === undefined ? before.lookAt : lookAtFrom(entry.look_at, now),
        because: because.length ? [...new Set([...before.because, ...because])].slice(0, 6) : before.because,
      }
      touched.add(row.id)
      const saved = db.saveThing({ ...row, status: entry.done === true ? 'done' : 'open', data: next, updatedAt: now })
      if (saved.status === 'open') open.set(row.id, saved)
      else (open.delete(row.id), closed.set(row.id, saved))
      continue
    }
    // A new one: it needs a name, and something of the owner's to go back to that is not only what a stopped one came from.
    if (!title || entry.done === true || stopped(because)) continue
    // One that names no message has to be in the bot's notes: a word of what it is called, at least, stands there.
    const fromNotes = !because.length && (title.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).some((word) => shown.notes.includes(word))
    if (!because.length && !fromNotes) continue
    const due = localTime(entry.due) === null ? '' : oneLine(entry.due, 20)
    const data: Kept = { title, note: oneLine(entry.note, 200), due, lookAt: lookAtFrom(entry.look_at, now) ?? inHours(defaultLookAt(due, now)), because, fromNotes, raisedAt: null, raised: [] }
    const made = db.saveThing({ id: db.newThingId(), botId: bot.id, status: 'open', data, createdAt: now, updatedAt: now })
    open.set(made.id, made)
    touched.add(made.id)
  }
  // What this look was taken for and the model gave no new time is not looked at again by itself.
  // What came due and is left with no time to look again (cleared here, or by the model giving it none), for look() to bring back.
  const cleared: string[] = []
  for (const id of dueNow) {
    const row = open.get(id)
    if (!row) continue
    const t = keptOf(row)
    if (t.lookAt !== null && t.lookAt <= now) open.set(id, db.saveThing({ ...row, data: { ...t, lookAt: null }, updatedAt: touched.has(id) ? now : row.updatedAt }))
    if (keptOf(open.get(id)!).lookAt === null) cleared.push(id)
  }
  // Too many: the oldest that no look is set for give way, then the oldest of all.
  const crowd = [...open.values()].sort((a, b) => Number(keptOf(a).lookAt !== null) - Number(keptOf(b).lookAt !== null) || a.updatedAt - b.updatedAt)
  for (const row of crowd.slice(0, Math.max(0, crowd.length - MOST_THINGS))) {
    db.saveThing({ ...row, status: 'done', data: { ...row.data, crowdedOut: true }, updatedAt: now })
    open.delete(row.id)
  }
  const find = (name: unknown) => {
    if (typeof name !== 'string' || !name.trim()) return undefined
    const title = oneLine(name, 80)
    return open.get(name.trim()) ?? byTitle(title) ?? closed.get(name.trim()) ?? called(closed.values(), title) ?? removed.find((row) => row.id === name.trim()) ?? called(removed, title)
  }
  // The one written about last comes first: that is the one a reworded update would be about.
  const about = (ids: number[]) => {
    const shares = (row: db.ThingRow) => keptOf(row).because.some((id) => ids.includes(id))
    return [...open.values()].filter(shares).sort((a, b) => (keptOf(b).raisedAt ?? 0) - (keptOf(a).raisedAt ?? 0))[0] ?? [...closed.values()].find(shares) ?? removed.find(shares)
  }
  return { find, about, stopped, cleared }
}

// ---- a look

/** Why a look cannot be taken for a bot right now, or empty: its model is not there to ask. */
function trouble(bot: Bot): string {
  let provider
  try {
    provider = getProvider(bot.provider)
  } catch {
    return `${bot.name} runs on something this OpenKumi does not have.`
  }
  const info = provider.info()
  if (settings().disabledProviders.includes(provider.id)) return `${info.name} is switched off in Settings, so ${bot.name} cannot look.`
  if (!info.connected) return `${info.name} is not connected, so ${bot.name} cannot look.`
  return ''
}

/** Why nothing is looked at for a bot this minute, or empty: it is at work, something waits for it, or its owner is in the conversation. */
async function busy(bot: Bot, thread: Thread | undefined, now: number, quiet = QUIET): Promise<string> {
  if (agent.atWork(bot.id)) return `${bot.name} is at work.`
  if (bot.choosingLook) return `${bot.name} is still choosing its look.`
  if (thread && (db.queueOf(thread.id).length || thread.held)) return `Messages are waiting for ${bot.name}.`
  // Loaded here rather than with this file: calls.ts needs agent.ts loaded first.
  const { currentCall } = await import('./calls.ts')
  if (currentCall()?.botId === bot.id) return `You are on a call with ${bot.name}.`
  const wrote = thread ? db.lastFromOwner(thread.id) : 0
  if (quiet && now - wrote < quiet) return 'You were just writing.'
  return ''
}

const toLook = (row: db.LookRow): ProactiveLook => ({
  id: row.id,
  at: row.at,
  kind: row.kind as ProactiveLook['kind'],
  outcome: row.outcome as ProactiveLook['outcome'],
  ...(row.detail.text ? { text: row.detail.text } : {}),
  ...(row.detail.itemId ? { itemId: row.detail.itemId } : {}),
  ...(row.detail.why ? { why: row.detail.why } : {}),
  searches: row.detail.searches ?? 0,
  ...(row.detail.verdict ? { verdict: row.detail.verdict } : {}),
})

/**
 * Takes one look for a bot. `asked` is the owner pressing Look now: it does not wait for a quiet
 * moment in the conversation, and is taken whether or not anything is new. Gives the look as kept,
 * or null when nothing was looked at after all (the bot was busy, and a routine look waits).
 */
async function look(bot: Bot, kind: ProactiveLook['kind'], now = Date.now()): Promise<db.LookRow | null> {
  const asked = kind === 'asked'
  const state = standing(bot, now)
  const thread = db.mainThread(bot.id)
  const end = (outcome: ProactiveLook['outcome'], detail: Record<string, unknown>, next: Partial<Standing> = {}) => {
    // A routine look is over, whatever it came to: the next one is at the pace's next time.
    const routine = kind === 'routine' ? { routineAt: nextRoutine(bot.id, paceOf(bot, state), now), plannedFor: paceOf(bot, state) } : {}
    // One that could not be taken is not tried again at once: what set it off may still be due. With no model to ask, not for hours.
    const later = outcome === 'failed' && !asked ? { notBefore: now + (detail.unreachable ? 6 * HOUR : HOUR) } : {}
    db.setProactive(bot.id, { ...standing(bot, now), ...routine, ...later, ...next })
    const row = db.addLook({ botId: bot.id, at: now, kind, outcome, detail })
    track('proactive look', { kind, outcome, engine: bot.provider, searches: Number(detail.searches) || 0 })
    changed(bot.id)
    return row
  }
  const wrong = trouble(bot)
  if (wrong) return end('failed', { why: wrong, unreachable: true })
  const waits = await busy(bot, thread, now, asked ? 0 : QUIET)
  if (waits) {
    if (asked) throw new Error(`${waits} Try again in a moment.`)
    db.setProactive(bot.id, { ...state, notBefore: now + RETRY })
    return null
  }
  const things = db.thingsOf(bot.id)
  const dueNow = new Set(things.filter((row) => (keptOf(row).lookAt ?? Infinity) <= now).map((row) => row.id))
  const shown = gather(bot, thread, state, things, now)
  // Nothing was said since the last look, and nothing it keeps an eye on has come due: there is nothing to ask a model.
  // So also in a conversation just started fresh, with nothing in it yet.
  if (!asked && !shown.fresh && !dueNow.size && (state.threadId === (thread?.id ?? '') || !shown.last)) return end('nothing', { quiet: true })

  const provider = getProvider(bot.provider)
  let searches = 0
  let answer: Record<string, any> | null
  let model = ''
  try {
    model = await lightModel(provider, bot.model)
    const text = await askOnce(provider, {
      botId: bot.id,
      model,
      instructions: LOOK + lookLanguage(theirLanguage()),
      text: shown.text,
      signal: AbortSignal.any([closing.signal, AbortSignal.timeout(PATIENCE)]),
      webSearch: bot.webSearch,
      used: (ev) => countUsage(bot.id, provider.id, { ...ev, model: ev.model || model }),
      searched: () => searches++,
    })
    // A model cut off by the server stopping may have answered with what it had: nothing is taken from that.
    if (closing.signal.aborted) return null
    answer = readAnswer(text)
  } catch (e) {
    if (closing.signal.aborted) return null
    failed(e, 'background')
    return end('failed', { why: 'Its model could not be asked.', model })
  }
  if (!answer) return end('failed', { why: 'What its model answered could not be read.', model, searches })

  // While the model was asked, the owner may have switched these off, or the conversation moved on: what it
  // read is then no longer how things stand, and nothing is taken from it. It looks again soon.
  if (!getBot(bot.id)?.proactive?.on) return null
  const moved = (db.mainThread(bot.id)?.id ?? '') !== (thread?.id ?? '') || (thread && db.lastItem(thread.id) !== shown.last) || (await busy(bot, thread, now, 0))
  if (moved) {
    if (asked) throw new Error('The conversation moved on while it looked. Try again in a moment.')
    db.setProactive(bot.id, { ...standing(bot, now), notBefore: now + RETRY })
    return null
  }

  const { find, about, stopped, cleared } = keep(bot, answer.things, shown, dueNow, now)
  const read: Partial<Standing> = { threadId: thread?.id ?? '', upTo: shown.last }
  const say = answer.say && typeof answer.say === 'object' ? answer.say : null
  const text = typeof say?.text === 'string' ? say.text.trim().replace(/\n{3,}/g, '\n\n').slice(0, 800) : ''
  if (!text) return end('nothing', { model, searches }, read)

  // Something to say: it is checked before it is said.
  const dropped = (why: string) => end('dropped', { why, text, model, searches }, read)
  const because: Item[] = (Array.isArray(say.because) ? say.because : []).map((id: unknown) => citable(bot, id)).filter((item: Item | undefined): item is Item => !!item)
  const cited = [...new Set(because.map((item) => item.id))].slice(0, 6)
  // What it is about: the thing it names, else the one that goes back to the same messages. Every update is about
  // one, so that the same matter in other words is known as the same matter.
  const thing = find(say.thing) ?? about(cited)
  const kept = thing && keptOf(thing)
  /** A thing this very look began to keep an eye on: under a new name it may be an old matter. */
  const fresh = !thing || thing.createdAt === now
  // Not passed on, and what this look only began to follow for it is let go again.
  const refused = (why: string) => {
    if (thing && fresh && thing.status === 'open') db.saveThing({ ...thing, status: 'done', data: { ...thing.data, sameMatter: true }, updatedAt: now })
    return dropped(why)
  }
  // What it goes by: the messages it names, else the ones the thing it is about came from.
  const grounds = cited.length ? cited : (kept?.because ?? [])
  if (thing?.status === 'removed' || (fresh && stopped(grounds))) return refused('You had it stop following this.')
  if (!cited.length && !(kept && (kept.because.length || kept.fromNotes))) return dropped('It named nothing you said to go by.')
  const conversations = db.conversationsOf(bot.id).map((t) => t.id)
  // The same matter is not raised twice in a day: not the same thing, and nothing that goes back only to messages an
  // update of the last day already went back to, whatever it is called this time.
  const lately = new Set(db.proactiveSince(conversations, now - AGAIN).flatMap((item) => (item.data as { proactive?: ProactiveMark }).proactive?.because ?? []))
  if ((kept?.raisedAt && now - kept.raisedAt < AGAIN) || (grounds.length > 0 && grounds.every((id) => lately.has(id)))) return refused('It wrote to you about this less than a day ago.')
  if (db.proactiveSince(conversations, dayStart(now)).length >= DAILY) return dropped(`${DAILY} updates were already written today.`)

  const conversation = thread ?? agent.conversation(bot.id)
  const sources = (Array.isArray(say.sources) && searches ? say.sources : [])
    .flatMap((s: any) => {
      const url = typeof s?.url === 'string' ? s.url.trim() : ''
      return /^https?:\/\/\S+$/.test(url) && URL.canParse(url) ? [{ title: oneLine(s.title, 60) || new URL(url).hostname.replace(/^www\./, ''), url }] : []
    })
    .slice(0, 3)
  // One it named no thing for is kept an eye on from here, under what it called it or how it begins.
  const row = thing ?? db.saveThing({ id: db.newThingId(), botId: bot.id, status: 'open', data: { title: oneLine(say.thing, 80) || oneLine(text, 60), note: '', due: '', lookAt: null, because: cited, fromNotes: false, raisedAt: null, raised: [] } satisfies Kept, createdAt: now, updatedAt: now })
  // Only what is in the conversation going on can be gone back to from it: what it names, else what the thing it is about comes from.
  const here = (ids: number[]) => ids.filter((id) => db.getItem(id)?.threadId === conversation.id)
  const mark: ProactiveMark = {
    because: here(cited).length ? here(cited) : here(kept?.because ?? []),
    thing: row.id,
    ...(searches ? { searched: true } : {}),
    ...(sources.length ? { sources } : {}),
  }
  const item = db.addItem(conversation.id, { type: 'message', role: 'assistant', text, proactive: mark })
  // It is the bot's word to its owner, like a reply: new beside its name until they have read it.
  db.updateThread(conversation.id, { told: item.id, ...(conversation.title === db.UNTITLED ? { title: db.titleFrom(text) || db.UNTITLED } : {}) })
  const data = keptOf(row)
  db.saveThing({ ...row, data: { ...data, raisedAt: now, raised: [...data.raised, item.id] }, updatedAt: now })
  // A look writes about one thing: what else came due with it was crowded out, not passed over, and comes up the next morning.
  for (const id of cleared) {
    const other = id === row.id ? undefined : db.getThing(id)
    if (other?.status === 'open' && keptOf(other).lookAt === null) db.saveThing({ ...other, data: { ...other.data, lookAt: inHours(onDay(now, 1, 9)) } })
  }
  return end('said', { text, itemId: item.id, model, searches }, { threadId: conversation.id, upTo: item.id })
}

/** One look or review at a time for a bot. */
async function alone<T>(botId: string, work: () => Promise<T>): Promise<T> {
  looking.add(botId)
  try {
    return await work()
  } finally {
    looking.delete(botId)
  }
}

/** The owner asks for a look now, from the bot's settings. */
export async function lookNow(bot: Bot): Promise<ProactiveState> {
  if (!bot.proactive?.on) throw new Error(`Proactive updates are switched off for ${bot.name}.`)
  if (looking.has(bot.id)) throw new Error(`${bot.name} is looking right now.`)
  await alone(bot.id, () => look(bot, 'asked'))
  return stateOf(getBot(bot.id) ?? bot)
}

// ---- the weekly review

const WEEK = 7 * DAY
/** An update is read by a review once its owner has had this long to take it up: the day in which what they wrote counts. */
const SETTLED = DAY

/** How an update was taken, going only by what the server knows: for when the model could not be asked, or left one out. */
function guess(item: Item, replies: Item[], read: boolean): ProactiveVerdict {
  if (!read) return 'unread'
  const emoji = db.reactionOn(item.threadId, item.id, 'user')
  if (emoji === '👎') return 'pushed_back'
  if (emoji) return 'taken_up'
  return replies.some((reply) => reply.createdAt - item.createdAt < 2 * HOUR) ? 'taken_up' : 'passed_over'
}

/**
 * Reads how the updates written since the last review were taken, moves an automatic pace one
 * step at most, and notes what this owner finds worth hearing. With no update to read there is
 * nothing to ask a model: the pace stays.
 */
async function review(bot: Bot, now = Date.now()): Promise<void> {
  const state = standing(bot, now)
  const conversations = db.conversationsOf(bot.id)
  const until = now - SETTLED
  const updates = db.proactiveSince(conversations.map((t) => t.id), state.judgedTo).filter((item) => item.createdAt < until)
  const before = paceOf(bot, state)
  const seen = updates.map((item) => {
    const thread = conversations.find((t) => t.id === item.threadId)
    const replies = db.ownerWroteAfter(item.threadId, item.id, item.createdAt + DAY, 3)
    return { item, replies, read: (thread?.readTo ?? 0) >= item.id || replies.length > 0 }
  })
  const verdicts = new Map<number, ProactiveVerdict>()
  let taste = state.taste
  if (seen.length && !trouble(bot)) {
    const provider = getProvider(bot.provider)
    const material = seen
      .map(({ item, replies, read }) => {
        const emoji = db.reactionOn(item.threadId, item.id, 'user')
        const after = replies.length ? replies.map((r) => `  The user wrote, ${when(r.createdAt)}: ${oneLine((r.data as { text: string }).text, 400)}`).join('\n') : '  The user wrote nothing in the day after it.'
        return `Update ${item.id}, written ${when(item.createdAt)}: ${oneLine((item.data as { text: string }).text, 500)}\n  ${read ? 'The user has read it.' : 'The user has not read it.'}${emoji ? ` They put ${emoji} on it.` : ''}\n${after}`
      })
      .join('\n\n')
    try {
      const model = await lightModel(provider, bot.model)
      const text = await askOnce(provider, {
        botId: bot.id,
        model,
        instructions: REVIEW,
        text: `${state.taste ? `What was noted before about what this user finds worth hearing:\n${state.taste}\n\n` : ''}${material}`,
        signal: AbortSignal.any([closing.signal, AbortSignal.timeout(PATIENCE)]),
        used: (ev) => countUsage(bot.id, provider.id, { ...ev, model: ev.model || model }),
      })
      // Cut off by the server stopping: the week is read again when it next starts.
      if (closing.signal.aborted) return
      const answer = readAnswer(text)
      for (const one of Array.isArray(answer?.updates) ? answer.updates : []) {
        if (typeof one?.id === 'number' && ['taken_up', 'passed_over', 'pushed_back', 'unread'].includes(one.verdict)) verdicts.set(one.id, one.verdict)
      }
      const noted = oneLine(answer?.worth_raising, 500)
      if (noted) taste = noted
    } catch (e) {
      if (closing.signal.aborted) return
      failed(e, 'background')
    }
  }
  // Deleted while its week was read: nothing is kept of it.
  if (!getBot(bot.id)) return
  // What the owner has not read was not judged by them, whatever the model made of it.
  const judged = seen.map(({ item, replies, read }) => ({ item, verdict: read ? (verdicts.get(item.id) === 'unread' ? guess(item, replies, read) : (verdicts.get(item.id) ?? guess(item, replies, read))) : ('unread' as ProactiveVerdict) }))
  const counted = judged.filter((j) => j.verdict !== 'unread')
  const tookUp = counted.filter((j) => j.verdict === 'taken_up').length
  // More often when most of what it wrote was taken up, less often when hardly any of it was. One update says too little either way.
  const share = counted.length ? tookUp / counted.length : 0
  const at = STEPS.indexOf(before)
  const moved = counted.length < 2 ? at : share >= 0.6 ? Math.min(at + 1, STEPS.length - 1) : share <= 0.25 ? Math.max(at - 1, 0) : at
  const auto = bot.proactive?.pace === 'auto' || bot.proactive?.pace === undefined
  const after = auto && at >= 0 ? STEPS[moved] : before
  // Each look that wrote one of them says how it was taken, from now on.
  const rows = db.looksOf(bot.id, { since: state.judgedTo - MINUTE, limit: 500 })
  for (const { item, verdict } of judged) {
    const row = rows.find((r) => r.detail.itemId === item.id)
    if (row) db.setLookDetail(row.id, { ...row.detail, verdict })
  }
  db.addLook({
    botId: bot.id, at: now, kind: 'review', outcome: 'done',
    detail: { total: judged.length, taken: tookUp, before, after, updates: judged.map(({ item, verdict }) => ({ itemId: item.id, at: item.createdAt, text: oneLine((item.data as { text: string }).text, 300), verdict })) },
  })
  db.setProactive(bot.id, { ...standing(bot, now), pace: auto ? after : state.pace, reviewedAt: now, judgedTo: until, taste })
  track('proactive review', { updates: judged.length, taken_up: tookUp, moved: after > before ? 'up' : after < before ? 'down' : 'same' })
  changed(bot.id)
}

// ---- the clock

let timer: NodeJS.Timeout | undefined

/** What is due for each bot that sends proactive updates is seen to: its weekly review, then a look. */
function tick() {
  const now = Date.now()
  let bots: Bot[] = []
  try {
    bots = listBots()
  } catch (e) {
    failed(e, 'background')
  }
  for (const bot of bots) {
    if (!bot.proactive?.on || looking.has(bot.id) || agent.isClosing()) continue
    void alone(bot.id, async () => {
      if (!db.getProactive(bot.id)) db.setProactive(bot.id, planned(bot, now))
      if (now - standing(bot, now).reviewedAt >= WEEK) await review(bot, now)
      // Read again after the review, which takes a while and may have moved the pace: the bot (deleted, or
      // switched off, or set to another pace meanwhile), where its looks stand, and the time.
      const still = getBot(bot.id)
      if (!still?.proactive?.on) return
      const at = Date.now()
      const state = planned(still, at)
      if (at < state.notBefore || !withinHours(at)) return
      const timed = db.thingsOf(bot.id).some((row) => (keptOf(row).lookAt ?? Infinity) <= at)
      const routine = state.routineAt <= at
      if (!timed && !routine) return
      // A routine look that fell due long ago, while the computer was asleep or off, is let go.
      if (routine && !timed && at - state.routineAt > TOO_LATE) return void db.setProactive(bot.id, { ...state, routineAt: nextRoutine(bot.id, state.plannedFor, at) })
      await look(still, routine ? 'routine' : 'timed', at)
    }).catch((e) => failed(e, 'background'))
  }
  timer = setTimeout(tick, MINUTE / 2)
}

/** Starts the clock. The first look at what is due comes a few seconds on, once the server has settled. */
export function startProactive() {
  timer = setTimeout(tick, 3000)
}

export function stopProactive() {
  clearTimeout(timer)
  closing.abort(new Error('The server is shutting down.'))
}

// ---- for the apps

const toThing = (row: db.ThingRow): ProactiveThing => {
  const t = keptOf(row)
  const first = t.because.length ? db.getItem(t.because[0]) : undefined
  return { id: row.id, title: t.title, note: t.note, due: t.due, lookAt: t.lookAt, because: t.because, since: first?.createdAt ?? null, ...(first ? { threadId: first.threadId } : {}), raisedAt: t.raisedAt, createdAt: row.createdAt }
}

const toReview = (row: db.LookRow): ProactiveReview => ({ at: row.at, total: row.detail.total ?? 0, taken: row.detail.taken ?? 0, before: row.detail.before, after: row.detail.after, updates: row.detail.updates ?? [] })

/** Everything about a bot's proactive updates, for its settings. `before` gives the looks older than that one. */
export function stateOf(bot: Bot, before?: number): ProactiveState {
  const now = Date.now()
  const on = !!bot.proactive?.on
  const state = planned(bot, now)
  // Its looks are planned from when it is first asked about, or first comes round on the clock, whichever is sooner.
  if (on && !db.getProactive(bot.id)) db.setProactive(bot.id, state)
  const things = db.thingsOf(bot.id)
  const rows = db.looksOf(bot.id, { before, limit: 21 })
  const timed = Math.min(...things.map((row) => keptOf(row).lookAt ?? Infinity))
  const next = inHours(Math.max(Math.min(state.routineAt, timed), state.notBefore))
  const [last] = before === undefined ? rows : db.looksOf(bot.id, { limit: 1 })
  const [reviewed] = db.looksOf(bot.id, { review: true, limit: 1 })
  return {
    on,
    pace: bot.proactive?.pace ?? 'auto',
    current: paceOf(bot, state),
    trouble: on ? trouble(bot) : '',
    lastLook: last ? toLook(last) : null,
    nextLookAt: on ? next : null,
    review: reviewed ? toReview(reviewed) : null,
    nextReviewAt: on ? state.reviewedAt + WEEK : null,
    things: things.map(toThing).sort((a, b) => (a.lookAt ?? Infinity) - (b.lookAt ?? Infinity) || a.createdAt - b.createdAt),
    looks: rows.slice(0, 20).map(toLook),
    more: rows.length > 20,
  }
}

/**
 * The owner has a bot stop following something: from its settings, or from an update about it.
 * It is kept, as removed, and the updates written about it say so from then on.
 */
export function stopFollowing(bot: Bot, thingId: string): void {
  const row = db.getThing(thingId)
  if (!row || row.botId !== bot.id) throw new Error('It no longer keeps an eye on that.')
  const now = Date.now()
  if (row.status !== 'removed') db.saveThing({ ...row, status: 'removed', updatedAt: now })
  for (const id of keptOf(row).raised) {
    const item = db.getItem(id)
    const data = item?.data as Extract<ItemData, { type: 'message'; role: 'assistant' }> | undefined
    if (item && data?.type === 'message' && data.role === 'assistant' && data.proactive?.thing === row.id && !data.proactive.stopped) db.changeItem(id, { ...data, proactive: { ...data.proactive, stopped: true } })
  }
  track('proactive thing removed')
  changed(bot.id)
}

/** A bot is gone: nothing is kept of its looks. */
export function forgetBot(botId: string) {
  db.forgetProactive(botId)
}
