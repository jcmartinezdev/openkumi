// The subagents (and runs of automations) beneath a conversation, as both apps show them. While
// they work, and until what they came to has been taken in, they sit in a tray at the foot of the
// conversation, each saying whether it is at work, done, failed or stopped. After that, the turn
// that started them keeps them as one line that unfolds.
import type { Item, ItemData, Thread } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'

export type SubagentState = 'running' | 'done' | 'failed' | 'stopped'

export function stateOf(t: Pick<Thread, 'status' | 'stopped'>): SubagentState {
  if (t.status === 'running') return 'running'
  if (t.status === 'error') return 'failed'
  return t.stopped ? 'stopped' : 'done'
}

/**
 * How long one whose work is over stays in the tray at most: as long as the apps are sent it at
 * all (the server lists the last hour's), when nothing says it was taken in before that, such as a
 * run nobody answers (it found nothing, or was stopped) or a server from before Thread.settled.
 */
export const KEEP_MS = 60 * 60_000

/**
 * Whether a subagent or run is in the tray: always while it works; once it is done, until the
 * thread above it has finished a turn since (Thread.settled), the owner hid it, or an hour went by.
 */
export function inTray(t: Thread, now = Date.now()): boolean {
  return t.status === 'running' || (!t.settled && now - t.updatedAt < KEEP_MS)
}

/** What is in the tray of a conversation (or of a subagent's thread): what is beneath it, at any depth, oldest first. */
export function trayOf(threads: Thread[], root: Thread, now = Date.now()): Thread[] {
  const found: Thread[] = []
  const collect = (parent: Thread) => {
    for (const t of threads) {
      if (t.parentId !== parent.id) continue
      if (inTray(t, now)) found.push(t)
      collect(t)
    }
  }
  collect(root)
  return found.sort((a, b) => a.createdAt - b.createdAt)
}

export interface Tally {
  running: number
  done: number
  failed: number
  stopped: number
}

export function tally(states: (SubagentState | undefined)[]): Tally {
  const count = { running: 0, done: 0, failed: 0, stopped: 0 }
  for (const s of states) if (s) count[s]++
  return count
}

/** What they all are: subagents, runs of automations, requests in channels, or some of each. */
function kindOf(list: Pick<Thread, 'kind'>[]): 'subagent' | 'run' | 'channel' | 'mixed' {
  const runs = list.filter((one) => one.kind === 'automation').length
  const asked = list.filter((one) => one.kind === 'channel').length
  if (!runs && !asked) return 'subagent'
  if (runs === list.length) return 'run'
  if (asked === list.length) return 'channel'
  return 'mixed'
}

/** What they are, counted: "2 subagents", "1 automation run", "1 request in a channel", "3 subagents and runs". */
export function noun(list: Pick<Thread, 'kind'>[]): string {
  const count = list.length
  switch (kindOf(list)) {
    case 'subagent': return t('{count, plural, one {# subagent} other {# subagents}}', { count })
    case 'run': return t('{count, plural, one {# automation run} other {# automation runs}}', { count })
    case 'channel': return t('{count, plural, one {# request in a channel} other {# requests in channels}}', { count })
    default: return t('{count} subagents and runs', { count })
  }
}

/** The same, once they are all done: "2 subagents done". */
function nounDone(list: Pick<Thread, 'kind'>[]): string {
  const count = list.length
  switch (kindOf(list)) {
    case 'subagent': return t('{count, plural, one {# subagent done} other {# subagents done}}', { count })
    case 'run': return t('{count, plural, one {# automation run done} other {# automation runs done}}', { count })
    case 'channel': return t('{count, plural, one {# request in a channel done} other {# requests in channels done}}', { count })
    default: return t('{count} subagents and runs done', { count })
  }
}

/** The tray folds itself to one line once nothing in it works or failed: there is nothing to watch. */
export const foldsByItself = (list: Thread[]) => list.every((t) => stateOf(t) === 'done' || stateOf(t) === 'stopped')

/** Only what is over can be hidden: one at work stays in sight, to be watched or stopped. A server from before Thread.settled cannot hide. */
export const hideable = (list: Thread[]) => list.length > 0 && list.every((t) => stateOf(t) !== 'running' && t.settled !== undefined)

/** A part of what the tray or a line says, with what it is about, for the apps to colour. */
export interface Part {
  text: string
  tone: 'run' | 'bad' | 'plain'
}

/** "1 at work", "2 done", "1 failed", "1 stopped", in that order, each that there is. */
function parts(count: Tally): Part[] {
  const out: Part[] = []
  if (count.running) out.push({ text: t('{count} at work', { count: count.running }), tone: 'run' })
  if (count.done) out.push({ text: t('{count} done', { count: count.done }), tone: 'plain' })
  if (count.failed) out.push({ text: t('{count} failed', { count: count.failed }), tone: 'bad' })
  if (count.stopped) out.push({ text: t('{count} stopped', { count: count.stopped }), tone: 'plain' })
  return out
}

/** How many are at work, done, failed and stopped, each that there is: "1 at work · 1 done", "2 done". */
export const countWords = (list: Thread[]): Part[] => parts(tally(list.map(stateOf)))

/**
 * What the head of the tray says: "2 subagents" and "at work" while all of them work, "2
 * subagents" and "1 at work · 1 done" when some are over, "2 subagents done" once they all are.
 */
export function trayWords(list: Thread[]): { title: string; detail: Part[] } {
  const count = tally(list.map(stateOf))
  if (count.done === list.length) return { title: nounDone(list), detail: [] }
  if (count.running === list.length) return { title: noun(list), detail: [{ text: t('at work'), tone: 'run' }] }
  return { title: noun(list), detail: parts(count) }
}

/**
 * What the line a turn's subagents leave in the conversation says after their number: "done",
 * "both done", "all done", or "2 done · 1 failed". Nothing when how some went is not known (an
 * older one that is not among the threads the app was sent).
 */
export function lineWords(states: (SubagentState | undefined)[]): Part[] {
  if (states.some((s) => !s)) return []
  const count = tally(states)
  if (count.done === states.length) return [{ text: states.length === 1 ? t('done') : states.length === 2 ? t('both done') : t('all done'), tone: 'plain' }]
  if (states.length === 1) {
    const state = states[0]!
    const text = state === 'running' ? t('at work') : state === 'failed' ? t('failed') : state === 'stopped' ? t('stopped') : state
    return [{ text, tone: state === 'failed' ? 'bad' : state === 'running' ? 'run' : 'plain' }]
  }
  return parts(count)
}

/** One that the bot started, as its spawn_subagent call says once it has come back; and how it went, as far as the conversation says. */
export interface Spawned {
  id: string
  title: string
  outcome?: SubagentState
}

const OUTCOMES: Record<string, SubagentState> = { completed: 'done', failed: 'failed', stopped: 'stopped' }

/**
 * How the subagents of a conversation went, as what they came to says in it: their reports, and
 * what wait_subagents gave back. The app is only sent the last hour's subagents, so for an older
 * turn this is all there is. The latest says, for one that was set to work again.
 */
export function outcomesIn(items: Item[]): Map<string, SubagentState> {
  const found = new Map<string, SubagentState>()
  // The first line of each, as the server writes it (apps/server/src/agent.ts describeSubagent);
  // never a line further down, which is what a subagent said and may quote another's.
  const head = (text: string) => {
    const [, id, status] = /^Subagent ".*" \(id: (\S+)\) — (\w+)$/m.exec(text.split('\n', 1)[0]) ?? []
    if (id && OUTCOMES[status]) found.set(id, OUTCOMES[status])
  }
  const waits = new Set(items.flatMap(({ data }) => (data.type === 'function_call' && data.name === 'wait_subagents' ? [data.call_id] : [])))
  for (const { data } of items) {
    if (data.type === 'message' && data.role === 'user' && data.source === 'subagent') head(data.text.replace(/^<subagent_notification>\n/, ''))
    // What a wait gave back: one part for each subagent, after a line when it gave way to a message.
    else if (data.type === 'function_call_output' && waits.has(data.call_id)) data.output.replace(/^Stopped waiting:[^\n]*\n\n/, '').split('\n\n---\n\n').forEach(head)
  }
  return found
}

/** The subagent a spawn_subagent call started, once the call has come back with it; null for any other call. */
export function spawnedBy(call: Extract<ItemData, { type: 'function_call' }>, output: string | undefined): Spawned | null {
  if (call.name !== 'spawn_subagent' || !output) return null
  try {
    const made = JSON.parse(output)
    if (typeof made?.id !== 'string') return null
    if (typeof made.name === 'string' && made.name) return { id: made.id, title: made.name }
    const args = JSON.parse(call.arguments || '{}')
    return { id: made.id, title: typeof args?.name === 'string' && args.name ? args.name : t('Subagent') }
  } catch {
    return null
  }
}

/**
 * What the bot is doing while it waits for its subagents (wait_subagents calls that have not come
 * back; its calls run side by side): "Waiting for 2 subagents". Null when it is not waiting, or none
 * of them is still at work.
 */
export function waitingFor(items: Item[], threads: Thread[], thread: Thread): string | null {
  if (thread.status !== 'running') return null
  const back = new Set(items.flatMap(({ data }) => (data.type === 'function_call_output' ? [data.call_id] : [])))
  let every = false
  const ids = new Set<string>()
  for (const { data } of items) {
    if (data.type !== 'function_call' || data.name !== 'wait_subagents' || back.has(data.call_id)) continue
    let named: unknown
    try {
      named = JSON.parse(data.arguments || '{}')?.ids
    } catch {}
    const listed = Array.isArray(named) ? named.filter((id): id is string => typeof id === 'string') : []
    // Without ids it waits for all of them.
    if (!listed.length) every = true
    listed.forEach((id) => ids.add(id))
  }
  if (!every && !ids.size) return null
  // Without ids it waits for the ones whose result it has not had (apps/server/src/agent.ts waitSubagents).
  const at = threads.filter((t) => t.parentId === thread.id && t.kind === 'subagent' && t.status === 'running' && (ids.has(t.id) || (every && !t.reported))).length
  return at ? t('{count, plural, one {Waiting for # subagent} other {Waiting for # subagents}}', { count: at }) : null
}

/** How long one has been at work, from when it started (its last change, while it works): "0:48", "12:05", "1:02:05". */
export function elapsed(t: Pick<Thread, 'updatedAt'>, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - t.updatedAt) / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}

/** The word a row of the tray ends with, once its work is over. */
export const STATE_WORD: Record<Exclude<SubagentState, 'running'>, string> = { done: t('Done'), failed: t('Failed'), stopped: t('Stopped') }
