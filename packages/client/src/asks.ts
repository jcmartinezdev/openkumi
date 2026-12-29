// What one bot asked another, and what came back, as both apps show it in the asker's
// conversation: one block under the head of the bot that was asked, with its answer in its own
// words. The conversation holds the two halves apart (the asker's record of its message, and the
// reply as a message from the other bot, which names the message it answers); here they are put
// together. A message that asks for no reply, and one a bot sends unasked, stay as they are.
import type { Attachment, BotRef, Item, ItemData, Origin, Queued, Said, Thread } from '@openkumi/shared'
import { locale, t, tx } from '@openkumi/shared/i18n'
import type { ReactNode } from 'react'
import { richText } from '@openkumi/client/i18n'

type Sent = Extract<ItemData, { type: 'sent' }>

export interface Ask {
  /** The item the block stands in place of: the answer once it is there, the asker's record of the question until then. */
  at: number
  /** The bot that was asked. */
  bot: BotRef
  /** What began it. Missing from older servers. */
  origin?: Origin
  /** The key of the question, which the other bot's conversation has too. Missing when the question is further back than the app holds. */
  key?: string
  question?: {
    id: number
    /** When it was asked. */
    at: number
    text: string
    /** The other bot's conversation, which keeps the files that went with it. */
    threadId: string
    files?: Attachment[]
    /** What the owner wrote went with it, as their own words. */
    withWords: boolean
    /** Nothing was sent to that bot after it: only then does that bot being at work say anything about this question. */
    latest: boolean
  }
  answer?: {
    id: number
    /** When it came. */
    at: number
    text: string
    /** The key of the reply itself, by which its other end is found. */
    key?: string
    files?: Attachment[]
  }
}

/**
 * The questions and answers among the items of a conversation, by the item each is drawn at; the
 * items that are drawn as part of one; and the keys of the messages this bot answered from here.
 */
export function asksIn(items: Item[]): { asks: Map<number, Ask>; within: Set<number>; replied: Set<string> } {
  const asks = new Map<number, Ask>()
  const within = new Set<number>()
  const replied = new Set<string>()
  const open = new Map<string, Ask>()
  const latest = new Map<string, Ask>()
  for (const { id, data, createdAt } of items) {
    if (data.type === 'sent') {
      if (data.answers) replied.add(data.answers)
      const before = latest.get(data.to.id)
      if (before?.question) before.question.latest = false
      if (!data.replyWanted) {
        latest.delete(data.to.id)
        continue
      }
      const ask: Ask = { at: id, bot: data.to, key: data.key, question: questionOf(id, createdAt, data), ...(data.origin ? { origin: data.origin } : {}) }
      asks.set(id, ask)
      open.set(data.key, ask)
      latest.set(data.to.id, ask)
    } else if (data.type === 'message' && data.role === 'user' && data.source === 'bot' && data.answers) {
      const answer = { id, at: createdAt, text: data.text, key: data.key, ...(data.attachments?.length ? { files: data.attachments } : {}) }
      const ask = open.get(data.answers)
      if (!ask) {
        // Its question is further back than what is held, or it wrote back a second time: the answer stands by itself.
        asks.set(id, { at: id, bot: data.bot ?? { id: '', name: t('Another bot') }, answer, ...(data.origin ? { origin: data.origin } : {}) })
        continue
      }
      open.delete(data.answers)
      asks.delete(ask.at)
      within.add(ask.question!.id)
      asks.set(id, { ...ask, at: id, answer })
    }
  }
  return { asks, within, replied }
}

const questionOf = (id: number, at: number, data: Sent) => ({ id, at, text: data.text, threadId: data.threadId, withWords: !!data.userSaid, latest: true, ...(data.attachments?.length ? { files: data.attachments } : {}) })

/** What a run of an automation sent to other bots without asking for a reply, as the conversation of its bot shows it: a line. */
export interface RunSent {
  run: { id: string; title: string }
  /** The bots it wrote to, each once. */
  to: BotRef[]
  /** Every record the line stands for, by its id: the one it is drawn at first. */
  ids: number[]
}

/** The lines for what runs sent, by the item each is drawn at (a run has one, however many bots it wrote to), and the items drawn as part of one. */
export function sentByRuns(items: Item[]): { lines: Map<number, RunSent>; within: Set<number> } {
  const lines = new Map<number, RunSent>()
  const within = new Set<number>()
  const byRun = new Map<string, RunSent>()
  for (const { id, data } of items) {
    if (data.type !== 'sent' || !data.run || data.replyWanted) continue
    const line = byRun.get(data.run.id)
    if (!line) {
      const first = { run: data.run, to: [data.to], ids: [id] }
      byRun.set(data.run.id, first)
      lines.set(id, first)
      continue
    }
    within.add(id)
    line.ids.push(id)
    if (!line.to.some((b) => b.id === data.to.id)) line.to.push(data.to)
  }
  return { lines, within }
}

/** "Inbox triage messaged Travel, Chef", for such a line. `b` draws the names. The iPhone's engine has no Intl.ListFormat. */
export const runSentWords = (line: RunSent, b: (inside: ReactNode) => ReactNode): ReactNode =>
  richText('<b>{title}</b> messaged <b>{bots}</b>', { title: line.run.title, bots: line.to.map((bot) => bot.name).join(', '), b })

/** What began a message between bots, as its card says it. `b` draws the part that names it. */
export function originWords(origin: Origin, b: (inside: ReactNode) => ReactNode): ReactNode {
  const name = origin.bot.name
  if (origin.kind === 'automation') return richText('Started by <b>{title}</b>, {name}’s automation', { title: origin.title ?? '', name, b })
  return origin.via === 'call' ? richText('Started by <b>you</b>, on a call with {name}', { name, b }) : richText('Started by <b>you</b>, in {name}’s chat', { name, b })
}

/**
 * How a question stands: answered; the other bot is at work on it; it waits its turn there, or is
 * held back because that bot was stopped; or that bot has it and has not written back, whatever
 * came of its turn.
 */
export type AskState = 'answered' | 'working' | 'waiting' | 'held' | 'silent'

/** Whether it is worth asking the server if the other bot is answering this question now: its conversation is at work, and nothing was sent to it since. */
export function mayBeAnswering(ask: Ask, threads: Pick<Thread, 'id' | 'status'>[]): boolean {
  const question = ask.question
  return !ask.answer && !!question?.latest && threads.some((t) => t.id === question.threadId && t.status === 'running')
}

/**
 * `answering` is what the server said of the other bot's turn under way: that it is the answer to
 * this question. That bot being at work says nothing by itself, since it may be at something else.
 */
export function askState(ask: Ask, threads: Pick<Thread, 'id' | 'status' | 'held'>[], queue: Pick<Queued, 'threadId' | 'message'>[], answering = false): AskState {
  if (ask.answer) return 'answered'
  const question = ask.question
  if (!question) return 'silent'
  if (queue.some((w) => w.threadId === question.threadId && (w.message as Said).key === ask.key)) return threads.find((t) => t.id === question.threadId)?.held ? 'held' : 'waiting'
  return answering && mayBeAnswering(ask, threads) ? 'working' : 'silent'
}

/** Whether the steps of the bot that was asked are worth asking the server for: it has read the question. */
export const hasWork = (state: AskState) => state === 'answered' || state === 'working' || state === 'silent'

/**
 * How a card of a message between bots stands, in the word on its chip: a message this bot sent was
 * read, waits its turn, or was held back there; a question is being worked on, went unanswered or
 * was answered; a message that came asks for a reply, or for none.
 */
export type CardState = 'read' | 'unread' | 'held' | 'working' | 'silent' | 'answered' | 'asks' | 'oneway'

export const CARD_WORDS: Record<CardState, string> = {
  read: tx('a message that was', 'Read'),
  unread: t('Not read yet'),
  held: tx('a message that was', 'Held back'),
  working: t('Working on it'),
  silent: t('No answer'),
  answered: t('Answered'),
  asks: t('Asks for a reply'),
  oneway: t('No reply asked'),
}

/** A question's chip, from how it stands. */
export const ASK_CARD: Record<AskState, CardState> = { answered: 'answered', working: 'working', waiting: 'unread', held: 'held', silent: 'silent' }

/**
 * What a card is, said after the other bot's name: what `me` (the bot whose conversation this is)
 * sent that bot, or what came to `me` from it.
 */
export function cardWhat({ sent, me, question = false, reply = false }: { sent: boolean; me: string; question?: boolean; reply?: boolean }): string {
  const kind = reply ? 'reply' : question ? 'question' : 'message'
  if (sent) return t('{kind, select, reply {Reply from {me}} question {Question from {me}} other {Message from {me}}}', { kind, me })
  return t('{kind, select, reply {Reply to {me}} question {Question for {me}} other {Message to {me}}}', { kind, me })
}

/** How a message this bot sent stands: waiting its turn in the other bot's conversation, held back there because that bot was stopped, or read. */
export function sentState(key: string | undefined, threadId: string, threads: Pick<Thread, 'id' | 'held'>[], queue: Pick<Queued, 'threadId' | 'message'>[]): CardState {
  if (key && queue.some((w) => w.threadId === threadId && (w.message as Said).key === key)) return threads.find((t) => t.id === threadId)?.held ? 'held' : 'unread'
  return 'read'
}

/** How a message that came stands: it asks for no reply; or it does, and this bot has answered it (`replied`, from asksIn) or not yet. */
export function receivedState(replyWanted: boolean, key: string | undefined, replied: Set<string>): CardState {
  if (!replyWanted) return 'oneway'
  return key && replied.has(key) ? 'answered' : 'asks'
}

const pad = (n: number) => String(n).padStart(2, '0')

/** When, as a card's header says it: the time on the day itself, "Yesterday", or the date. */
export function cardTime(at: number, now = Date.now()): string {
  const d = new Date(at)
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days === 0) return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (days === 1) return t('Yesterday')
  const month = d.toLocaleString(locale('en-GB'), { month: 'short' })
  return d.getFullYear() === new Date(now).getFullYear() ? `${d.getDate()} ${month}` : `${d.getDate()} ${month} ${d.getFullYear()}`
}
