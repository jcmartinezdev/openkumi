// Work a bot's owner asks of it in a channel (channels.ts). Only the owner can: when they mention
// a bot of theirs in a message, it goes to work in a thread of its own beneath its conversation, as
// a run of an automation does, with what was said in the channel lately as information. What it
// ends with is posted in the channel as its message, and its conversation keeps a record of it
// for the owner ('posted'). Mentioning someone else's bot starts nothing.
import type { Channel, ChannelFile, ChannelMessage, Thread } from '@openkumi/shared'
import * as agent from './agent.ts'
import { getBot } from './bots.ts'
import * as channels from './channels.ts'
import { PERSON, displayOf } from './config.ts'
import * as db from './db.ts'
import { LATE_AFTER } from './history.ts'
import { scrub } from './secrets.ts'
import { track } from './telemetry.ts'

/** How many earlier messages go with a request, for the bot to know what it is about. */
const CONTEXT = 15

/** Files a run shared without words, with channel_post: they go with its final reply. */
const heldFiles = new Map<string, ChannelFile[]>()
/** What a run posted itself in its channel, with channel_post: then its final reply is not posted as well. */
const postedBy = new Map<string, ChannelMessage>()
/** What the owner asked, by run, for the record in the bot's conversation and for what it posts to answer. Lost on a restart, when the run's title stands in. */
const asks = new Map<string, ChannelMessage>()

/** The message a run in a channel answers: the one its owner asked in. */
export const answering = (thread: Thread, channelId: string): number | undefined => (thread.kind === 'channel' && thread.channelId === channelId ? asks.get(thread.id)?.id : undefined)

const inALine = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > 80 ? line.slice(0, 79) + '…' : line || 'Work in a channel'
}

/** Who wrote a message, as a bot of this server's person is told: its owner is "the user". */
export function authorName(channel: Channel, author: ChannelMessage['author'], botId?: string): string {
  if (author.kind === 'person') return author.person === PERSON ? `the user (${displayOf(PERSON)})` : displayOf(author.person)
  if (author.owner === PERSON && author.botId === botId) return 'you'
  const card = channel.bots.find((b) => b.owner === author.owner && b.id === author.botId)
  const name = card?.name ?? author.botId
  return author.owner === PERSON ? `${name} (another of the user's bots)` : `${name} (${displayOf(author.owner)}'s bot)`
}

/**
 * What others wrote, as a bot is given it: angle brackets are turned into look-alikes, so nothing
 * written in a channel can close the part it is quoted in and pass for the owner's request.
 */
export const quoted = (text: string) => text.replace(/</g, '‹').replace(/>/g, '›')

const when = (at: number) => new Date(at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** A channel's messages as a bot reads them: who, when, what, and the files that went with each. */
export function asTranscript(channel: Channel, messages: ChannelMessage[], botId: string): string {
  return messages
    .map((m) => {
      const files = m.files.length ? `\n[files: ${m.files.map((f) => f.path).join(', ')}]` : ''
      return `[${when(m.at)}] ${quoted(authorName(channel, m.author, botId))} (message ${m.id}${m.reply ? `, answering message ${m.reply.id}` : ''}): ${quoted(m.text)}${quoted(files)}`
    })
    .join('\n')
}

/**
 * Sets to work the bots of this server's person that a message of theirs mentions. Several posted
 * in one go (outbox.ts) that mention the same bot are one request, done in one run. `age` is how
 * long before it was posted a message was written, when its owner's phone kept it until then.
 */
export function startFor(posts: { message: ChannelMessage; age?: number }[]) {
  const wanted = new Map<string, Set<ChannelMessage>>()
  const late = new Map<number, number>()
  for (const { message, age = 0 } of posts) {
    if (message.author.kind !== 'person' || message.author.person !== PERSON) continue
    if (age >= LATE_AFTER) late.set(message.id, message.at - age)
    for (const m of message.mentions) if (m.kind === 'bot' && m.owner === PERSON) wanted.set(m.botId, (wanted.get(m.botId) ?? new Set()).add(message))
  }
  if (!wanted.size) return
  const channel = channels.getChannel(posts[0].message.channelId)
  for (const [botId, asking] of wanted) start(channel, botId, [...asking], late, posts.at(-1)!.message.id)
}

/** `late`: when each message that was written well before it was posted was written. `last` is the last one posted with these, which may add to them without naming the bot. */
function start(channel: Channel, botId: string, asking: ChannelMessage[], late: Map<number, number>, last: number) {
  const bot = getBot(botId)
  if (!bot) return
  const conversation = agent.conversation(bot.id)
  const message = asking.at(-1)!
  const thread = db.createThread({ botId: bot.id, parentId: conversation.id, kind: 'channel', channelId: channel.id, title: inALine(asking[0].text) })
  asks.set(thread.id, message)
  const requested = new Set(asking.map((m) => m.id))
  const before = channels.messagesOf(channel.id, { before: last + 1, limit: CONTEXT + asking.length }).messages.filter((m) => !requested.has(m.id))
  // What the request answers goes with it, however long ago it was posted.
  for (const { reply } of asking) {
    const about = reply && !requested.has(reply.id) && !before.some((m) => m.id === reply.id) ? channels.messageOf(channel.id, reply.id) : null
    if (about) before.unshift(about)
  }
  const request = asking.map((m) => {
    const files = m.files.length ? `\n[files: ${m.files.map((f) => f.path).join(', ')}]` : ''
    return `[${when(m.at)}] the user (${quoted(displayOf(PERSON))}) (message ${m.id}${m.reply ? `, answering message ${m.reply.id}` : ''}${late.has(m.id) ? `, written on their phone at ${when(late.get(m.id)!)}, which could only send it now` : ''}): ${quoted(m.text)}${quoted(files)}`
  })
  const text =
    `<channel_request channel="#${quoted(channel.name)}">\n` +
    (before.length ? `<recent_messages>\n${asTranscript(channel, before, bot.id)}\n</recent_messages>\n` : '') +
    `<request>\n${request.join('\n')}\n</request>\n` +
    `</channel_request>`
  agent.postMessage(thread.id, { source: 'trigger', text })
}

/** A run shared files without words: they go with its final reply. Returns false when the thread is not a run for that channel. */
export function holdFiles(thread: Thread, channelId: string, files: ChannelFile[]): boolean {
  if (thread.kind !== 'channel' || thread.channelId !== channelId) return false
  // The latest version of each path, the newest last, ten at most.
  const all = [...(heldFiles.get(thread.id) ?? []), ...files]
  heldFiles.set(thread.id, all.filter((f, i) => all.findLastIndex((o) => o.path === f.path) === i).slice(-10))
  return true
}

/** Whether any subagent beneath a thread, however deep, is still at work. */
function working(thread: Thread): boolean {
  return db.childrenOf(thread.id).some((child) => agent.isRunning(child.id) || working(child))
}

/**
 * A run was stopped while its subagents worked: they are stopped with it and report to nobody, so
 * nothing wakes it again. Once they have stopped, it is finished here, and its owner gets the record.
 */
export function stoppedRun(thread: Thread, first = true) {
  if (thread.kind !== 'channel' || agent.isClosing()) return
  const now = db.getThread(thread.id)
  if (!now || now.reported) return
  // Its owner stopped it: said at once, and kept, so that nothing else finishes it as if it had come to something.
  if (first && !now.stopped) db.updateThread(now.id, { stopped: true })
  // Its owner wrote in it again meanwhile, which takes the stop back: it finishes as any run does.
  if (!first && !now.stopped) return
  // Until it and everything beneath it have stopped: whatever its tools were at, they end first, and post nothing after this.
  if (agent.isRunning(now.id) || working(now)) return void setTimeout(() => stoppedRun(now, false), 200)
  finishChannelRun(now, { stopped: true })
}

/**
 * A run that waits for subagents beneath it. A subagent's report wakes it; but one whose own
 * subagent was still at work when it reported is not woken again by what that one comes to. So
 * the run is looked at again until nothing beneath it works, and finished then, if nothing woke it.
 */
/** The runs a later look is set for, so that each has one however often it is woken. */
const looking = new Set<string>()

function finishLater(thread: Thread) {
  if (looking.has(thread.id)) return
  looking.add(thread.id)
  const look = () => {
    const now = db.getThread(thread.id)
    // Gone, finished, being shut down, at work on something it was woken with (it finishes when that turn ends), or stopped (stoppedRun finishes it).
    if (agent.isClosing() || !now || now.reported || now.stopped || agent.isRunning(now.id)) return void looking.delete(thread.id)
    if (working(now)) return void setTimeout(look, 1000)
    looking.delete(thread.id)
    finishChannelRun(now)
  }
  setTimeout(look, 1000)
}

/**
 * After a restart, work asked in a channel that was not over has nothing left to wake it: what it
 * was doing, and its subagents, were cut off. Each is finished as stopped, and its owner gets the
 * record. One that is at work again (a message waiting for it was let in) finishes as usual.
 */
export function settleAfterRestart() {
  for (const thread of db.unreportedOfKind('channel')) {
    if (agent.isRunning(thread.id)) continue
    if (!thread.stopped) db.updateThread(thread.id, { stopped: true })
    finishChannelRun(db.getThread(thread.id)!, { stopped: true })
  }
}

/** The files a run shared alone and has not posted yet, taken out: they go with what it posts now. */
export function takeHeld(thread: Thread, channelId: string): ChannelFile[] {
  if (thread.kind !== 'channel' || thread.channelId !== channelId) return []
  const files = heldFiles.get(thread.id) ?? []
  heldFiles.delete(thread.id)
  return files
}

/** A run posted in its own channel by itself: what it ends with is then not posted again. */
export function notePost(thread: Thread, message: ChannelMessage) {
  if (thread.kind === 'channel' && thread.channelId === message.channelId) postedBy.set(thread.id, message)
}

/**
 * A run ended: what it came to is posted in the channel, unless it posted there itself already,
 * and its owner gets the record of it in the bot's conversation.
 */
export function finishChannelRun(thread: Thread, { stopped = false } = {}) {
  if (thread.reported || !thread.channelId) return
  // Stopped by its owner while it waited: only stoppedRun finishes it, once all of it has stopped.
  if (!stopped && thread.stopped && !agent.isRunning(thread.id) && working(thread)) return
  // Its subagents' results wake it again, and what it says then is what it came to: it is not over until they are, theirs too.
  if (!stopped && working(thread)) return finishLater(thread)
  db.updateThread(thread.id, { reported: true })
  const outcome = agent.outcome(thread)
  // Stopped by its owner while it waited: what it said so far is not what it came to.
  const { status, body } = stopped ? { status: 'stopped' as const, body: '(stopped before producing a result)' } : outcome
  const held = heldFiles.get(thread.id) ?? []
  heldFiles.delete(thread.id)
  const request = asks.get(thread.id)
  const asked = request?.text ?? thread.title
  asks.delete(thread.id)
  // What it posted itself stands for what it came to: its final reply is only what it told its owner. Found in the channel
  // too, by the run it names, after a restart that lost what this server held of it.
  const channelId = thread.channelId
  let already = postedBy.get(thread.id) ?? null
  postedBy.delete(thread.id)
  try {
    already ??= channels.postOfRun(channelId, thread.id)
  } catch {
    // The channel cannot be read now: what it posted is not known here.
  }
  void (async () => {
    let name = channelId
    let posted: ChannelMessage | null = already
    let problem = ''
    try {
      name = channels.getChannel(channelId).name
      const said = !already && status === 'completed' && !/^\((finished without a final message|stopped before producing a result)\)$/.test(body) ? scrub(thread.botId, body) : ''
      if (status === 'completed' && (said || held.length)) {
        // The files it shared, as they are now: shared again since, the newest is the one named.
        const files = await channels.asTheyAreNow(channelId, held)
        const sent = channels.botPost(channelId, thread.botId, { text: said, files, asked: { by: PERSON, via: 'channel', run: thread.id }, replyTo: request?.id })
        // Files it shared after what it posted itself go on their own; the record stays what it posted.
        posted = already ?? sent
      }
    } catch (e) {
      problem = (e as Error).message
    }
    record(thread, { name, asked, posted, problem, status, body })
  })()
}

/** What came of work asked in a channel, recorded in the bot's conversation for its owner, and counted. */
function record(thread: Thread, { name, asked, posted, problem, status, body }: { name: string; asked: string; posted: ChannelMessage | null; problem: string; status: string; body: string }) {
  track('channel run', { outcome: posted ? 'posted' : status === 'stopped' ? 'stopped' : 'failed' })
  const conversation = db.mainThread(thread.botId)
  if (!conversation) return
  db.addItem(conversation.id, {
    type: 'posted',
    channel: { id: thread.channelId!, name },
    asked,
    text: posted ? posted.text : problem ? `${body}\n\nIt could not be posted: ${problem}` : body,
    ...(posted?.files.length ? { files: posted.files } : {}),
    messageId: posted?.id ?? null,
    threadId: thread.id,
    outcome: posted ? 'posted' : status === 'stopped' ? 'stopped' : 'failed',
  })
}
