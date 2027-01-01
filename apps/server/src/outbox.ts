// What an app kept for its owner until it could reach this server: they can write, and press Send,
// wherever they are, and the phone sends it once it gets through (POST /api/outbox; the phone's side
// is packages/client/src/outbox.ts). Each message has a name its app gave it, so that one whose
// answer got lost on the way back can be sent again and is still here once. What comes to a bot in
// one go is read by it in one turn: whoever wrote "dinner for six" and then "we're eight now" meant
// both. A message knows when it was written, and the bot is told (history.ts).
import crypto from 'node:crypto'
import type { Outbox, OutboxResult, Unsent } from '@openkumi/shared'
import * as agent from './agent.ts'
import { checkWaiting, isWaiting } from './attachments.ts'
import { findBot } from './bots.ts'
import { startFor as startChannelRuns } from './channel-runs.ts'
import * as channels from './channels.ts'
import * as db from './db.ts'

/** How many messages may come in one go. An app sends the rest after them. */
const MOST = 50
/** A name an app gives a message: long enough to be its own. */
const NAME = /^[\w-]{16,64}$/

const refused = (id: string, why: OutboxResult['why'], reason: string): OutboxResult => ({ id, state: 'refused', why, reason })

/** Takes in what an app kept, in order, and says what became of each. Throws only when the request itself makes no sense. */
export function takeIn(given: unknown): OutboxResult[] {
  const { to, messages } = (given ?? {}) as Partial<Outbox>
  if (!to || typeof to.id !== 'string' || !['bot', 'thread', 'channel'].includes(to.kind)) throw new Error('Say which bot, thread or channel the messages are for.')
  if (!Array.isArray(messages) || !messages.length || messages.length > MOST) throw new Error(`Between 1 and ${MOST} messages can come in one go.`)
  if (!messages.every((m) => m && typeof m.id === 'string' && NAME.test(m.id)) || new Set(messages.map((m) => m.id)).size < messages.length) throw new Error('Each message needs a name of its own.')
  return to.kind === 'channel' ? toChannel(to.id, messages) : toThread(to, messages)
}

const ageOf = ({ age }: Unsent) => (typeof age === 'number' && Number.isFinite(age) && age > 0 ? age : 0)

/** What the app held of the conversation when its owner wrote, or nothing when it does not say. */
function seenOf({ seen }: Unsent): agent.Written['seen'] {
  if (!seen || !Number.isInteger(seen.item) || seen.item < 0) return undefined
  return { item: seen.item, flag: typeof seen.flag === 'number' ? seen.flag : null }
}

function toThread(to: Outbox['to'], messages: Unsent[]): OutboxResult[] {
  const bot = to.kind === 'bot' ? findBot(to.id) : undefined
  const named = to.kind === 'thread' ? db.getThread(to.id) : undefined
  const none = bot || named ? null : to.kind === 'bot' ? 'This bot was deleted.' : 'This conversation was deleted.'
  // A bot's conversation begins with the first thing said in it, so it is only made for something that gets in.
  let threadId = named?.id
  const botId = bot?.id ?? named?.botId ?? ''
  const together = messages.length > 1 ? crypto.randomBytes(9).toString('base64url') : undefined
  let added = false
  /** One that has to come later holds back those after it: they are read in the order they were written. */
  let waits = false
  const results = messages.map((m): OutboxResult => {
    if (db.hasArrived(m.id)) return { id: m.id, state: 'taken' }
    if (none) return refused(m.id, 'gone', none)
    if (m.ask) return { id: m.id, state: 'files' }
    if (waits) return { id: m.id, state: 'later' }
    const text = typeof m.text === 'string' ? m.text.trim() : ''
    const files = Array.isArray(m.attachments) ? m.attachments : []
    if (!text && !files.length) return refused(m.id, 'other', 'The message is empty.')
    if (files.some((id) => !isWaiting(botId, id))) {
      waits = true
      return { id: m.id, state: 'files' }
    }
    try {
      threadId ??= agent.conversation(botId).id
      agent.postMessage(threadId, { source: 'user', text, sentId: m.id, ...(together ? { together } : {}) }, { files: checkWaiting(botId, files), written: { age: ageOf(m), seen: seenOf(m) }, more: true })
      added = true
      return { id: m.id, state: 'taken' }
    } catch (e) {
      if (e instanceof agent.Busy) {
        waits = true
        return { id: m.id, state: 'later' }
      }
      return refused(m.id, db.getThread(threadId!)?.archivedAt ? 'archived' : 'other', (e as Error).message)
    }
  })
  if (added) agent.run(threadId!)
  return results
}

function toChannel(channelId: string, messages: Unsent[]): OutboxResult[] {
  const posted: Parameters<typeof startChannelRuns>[0] = []
  const results = messages.map((m): OutboxResult => {
    if (db.hasArrived(m.id)) return { id: m.id, state: 'taken' }
    try {
      // The channel has a database of its own, and keeps the name with the message. One that is there but is not noted here was posted as the server went down: its bots are still to be set to work.
      const there = channels.postedAs(channelId, m.id)
      if (!there && m.ask) return { id: m.id, state: 'files' }
      const message = there ?? channels.post(channelId, { text: m.text, files: m.files, mentions: m.mentions, replyTo: m.replyTo }, m.id)
      posted.push({ message, age: Math.max(0, ageOf(m) - (Date.now() - message.at)) })
      return { id: m.id, state: 'taken', posted: message }
    } catch (e) {
      const status = channels.isChannelError(e) ? e.status : 0
      return refused(m.id, status === 404 ? 'gone' : status === 409 ? 'archived' : 'other', (e as Error).message)
    }
  })
  try {
    if (posted.length) startChannelRuns(posted)
  } finally {
    // Only now: had the server gone down before, the app would send them again, and the bots would still start.
    for (const { id, posted } of results) if (posted) db.noteArrived(id)
  }
  return results
}
