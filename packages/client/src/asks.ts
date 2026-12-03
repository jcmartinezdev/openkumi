// What one bot asked another, and what came back, as both apps show it in the asker's
// conversation: one block under the head of the bot that was asked, with its answer in its own
// words. The conversation holds the two halves apart (the asker's record of its message, and the
// reply as a message from the other bot, which names the message it answers); here they are put
// together. A message that asks for no reply, and one a bot sends unasked, stay as they are.
import type { Attachment, BotRef, Item, ItemData, Queued, Said, Thread } from '@openkumi/shared'

type Sent = Extract<ItemData, { type: 'sent' }>

export interface Ask {
  /** The item the block stands in place of: the answer once it is there, the asker's record of the question until then. */
  at: number
  /** The bot that was asked. */
  bot: BotRef
  /** The key of the question, which the other bot's conversation has too. Missing when the question is further back than the app holds. */
  key?: string
  question?: {
    id: number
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
    text: string
    /** The key of the reply itself, by which its other end is found. */
    key?: string
    files?: Attachment[]
  }
}

/** The questions and answers among the items of a conversation, by the item each is drawn at, and the items that are drawn as part of one. */
export function asksIn(items: Item[]): { asks: Map<number, Ask>; within: Set<number> } {
  const asks = new Map<number, Ask>()
  const within = new Set<number>()
  const open = new Map<string, Ask>()
  const latest = new Map<string, Ask>()
  for (const { id, data } of items) {
    if (data.type === 'sent') {
      const before = latest.get(data.to.id)
      if (before?.question) before.question.latest = false
      if (!data.replyWanted) {
        latest.delete(data.to.id)
        continue
      }
      const ask: Ask = { at: id, bot: data.to, key: data.key, question: questionOf(id, data) }
      asks.set(id, ask)
      open.set(data.key, ask)
      latest.set(data.to.id, ask)
    } else if (data.type === 'message' && data.role === 'user' && data.source === 'bot' && data.answers) {
      const answer = { id, text: data.text, key: data.key, ...(data.attachments?.length ? { files: data.attachments } : {}) }
      const ask = open.get(data.answers)
      if (!ask) {
        // Its question is further back than what is held, or it wrote back a second time: the answer stands by itself.
        asks.set(id, { at: id, bot: data.bot ?? { id: '', name: 'Another bot' }, answer })
        continue
      }
      open.delete(data.answers)
      asks.delete(ask.at)
      within.add(ask.question!.id)
      asks.set(id, { ...ask, at: id, answer })
    }
  }
  return { asks, within }
}

const questionOf = (id: number, data: Sent) => ({ id, text: data.text, threadId: data.threadId, withWords: !!data.userSaid, latest: true, ...(data.attachments?.length ? { files: data.attachments } : {}) })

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

/** What is said beside the name of the bot that was asked, while there is no answer. Nothing once there is one. */
export const ASK_WORDS: Record<AskState, string> = {
  answered: '',
  working: 'is working on it',
  waiting: 'has not read it yet',
  held: 'was stopped before it read it',
  silent: 'has not written back',
}

/** Whether the steps of the bot that was asked are worth asking the server for: it has read the question. */
export const hasWork = (state: AskState) => state === 'answered' || state === 'working' || state === 'silent'
