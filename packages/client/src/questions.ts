// What a bot asked its owner with ask_user, as both apps show and answer it. The questions stand
// on the bot's conversation with its "Needs you" mark (Thread.flag.questions), so every device
// shows the same card, as the last thing in the conversation, and answering on one closes it on the
// others: the answers go to the bot as a message from the owner, which clears the mark like
// anything they write. Once answered, the question and the answer are drawn as one record, where
// the answer is: the app reads the answers back from the message (see questionsIn).
import { useEffect, useMemo, useState } from 'react'
import type { Item, Question, Thread } from '@openkumi/shared'
import { t } from './i18n'
import { parse } from './steps'
import { api } from './store'
import { remembered, useRemembered } from './unsent'

const NONE: Question[] = []

/** The questions that wait for the owner in a conversation: none in a subagent's thread, or one that was set aside. */
export const openQuestions = (thread: Thread | undefined): Question[] =>
  thread && !thread.parentId && !thread.archivedAt && thread.flag?.kind === 'answer' && thread.flag.questions?.length ? thread.flag.questions : NONE

const line = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')

/**
 * What an ask_user call asked: its questions with their options, tidied as the server tidied them
 * for the card (apps/server/src/questions.ts), so that they read the same and the answers to them
 * can be found. None when the call cannot be read.
 */
export function askedIn(call: { arguments: string }): Question[] {
  const { questions } = parse(call.arguments)
  if (!Array.isArray(questions)) return []
  return questions.flatMap((one): Question[] => {
    const question = line(one?.question)
    if (!question) return []
    const listed: unknown[] = Array.isArray(one?.options) ? one.options : []
    const options = listed
      .map((option: any) => ({ label: line(typeof option === 'string' ? option : option?.label), description: line(option?.description).slice(0, 200) }))
      .filter((option) => option.label)
    return [{ header: line(one?.header).slice(0, 24), question, options, multiple: one?.multiple === true && options.length > 0 }]
  })
}

/** What the owner answered to one question: the options they chose, and what they wrote themselves. */
export interface Reply {
  chosen: string[]
  written: string
}

const NO_REPLY: Reply = { chosen: [], written: '' }

/** What was answered, in a line: the options chosen, in the bot's order, and the owner's own words in quotes. Empty for none. */
export function answerWords(question: Question, reply: Reply | undefined): string {
  if (!reply) return ''
  const picked = question.options.map((option) => option.label).filter((label) => reply.chosen.includes(label))
  const written = reply.written.trim()
  return [...picked, ...(written ? [t('“{words}”', { words: written })] : [])].join(', ')
}

/** Whether a question was answered at all. */
export const replied = (reply: Reply | undefined) => !!reply && (reply.chosen.length > 0 || !!reply.written.trim())

/** A reply after one of the question's options was pressed: among several it goes on or off, otherwise it is the answer, in place of anything written. */
export function choose(question: Question, reply: Reply = NO_REPLY, label: string): Reply {
  const on = reply.chosen.includes(label)
  if (question.multiple) return { ...reply, chosen: on ? reply.chosen.filter((l) => l !== label) : [...reply.chosen, label] }
  return { chosen: on ? [] : [label], written: '' }
}

/** A reply after the owner wrote an answer of their own: with several to choose from it is one more, otherwise it is the answer. */
export function write(question: Question, reply: Reply = NO_REPLY, text: string): Reply {
  return { chosen: question.multiple || !text.trim() ? reply.chosen : [], written: text }
}

/**
 * The owner's answers as the message that goes to the bot, which is also how they read it back in
 * the conversation: each question, and under it what they chose or wrote. The question is said
 * again so that the bot knows which answer is to what, also once its own record of asking is gone
 * (a summary took its place, or it moved to another model).
 */
export function answerText(questions: Question[], replies: (Reply | undefined)[]): string {
  return questions
    .map((q, at) => {
      const reply = replies[at] ?? NO_REPLY
      // In the order the bot offered them, whatever order they were chosen in.
      const picked = q.options.map((option) => option.label).filter((label) => reply.chosen.includes(label))
      const written = reply.written.trim()
      const lines = [...picked, ...(written ? [written] : [])]
      return `${q.question}\n${(lines.length ? lines : ['(no answer)']).map((text) => `→ ${text}`).join('\n')}`
    })
    .join('\n\n')
}

/**
 * The answers again, read back from the message they went as (answerText), one for each question;
 * null when the message is not the answers to these questions (the owner wrote something else).
 * One choice is an option or words of one's own, never both. Of several, the lines that are the
 * question's options, in their order, were chosen; what follows them was written.
 */
export function readAnswers(text: string, questions: Question[]): Reply[] | null {
  if (!questions.length) return null
  const replies: Reply[] = []
  let rest = text
  for (const [at, q] of questions.entries()) {
    const head = `${q.question}\n→ `
    if (!rest.startsWith(head)) return null
    rest = rest.slice(head.length)
    const next = questions[at + 1]
    const end = next ? rest.indexOf(`\n\n${next.question}\n→ `) : rest.length
    if (end < 0) return null
    const lines = rest.slice(0, end).split('\n→ ')
    rest = rest.slice(end + 2)
    // Nothing answered at all cannot be sent: one question alone with "(no answer)" was written so.
    if (lines.length === 1 && lines[0] === '(no answer)' && questions.length > 1) {
      replies.push({ chosen: [], written: '' })
      continue
    }
    // The options chosen come first, in the order the bot offered them: one out of that order was written.
    const labels = q.options.map((option) => option.label)
    const chosen: string[] = []
    const written: string[] = []
    if (q.multiple) for (const one of lines) (!written.length && labels.indexOf(one) > labels.indexOf(chosen.at(-1) ?? '') ? chosen : written).push(one)
    else (lines.length === 1 && labels.includes(lines[0]) ? chosen : written).push(...lines)
    replies.push({ chosen, written: written.join('\n→ ') })
  }
  return replies
}

/** What became of one ask_user call, as the conversation draws it where it was asked. */
export type AskedState =
  /** The bot is at work, maybe still in the turn that asked: the card comes once the turn is over. */
  | 'asking'
  /** Not answered by choosing: the owner cleared it, wrote to the bot instead, or it was asked again in its place. */
  | 'unanswered'

/** The questions a conversation's bot asked with ask_user, and what became of each time it asked. */
export interface QuestionsIn {
  /** The owner's answers, by the id of the message they went as: drawn as the questions with what was answered. */
  answers: Map<number, { questions: Question[]; replies: Reply[] }>
  /** Calls that are drawn elsewhere: with their answer, or as the card that waits for one. */
  hidden: Set<number>
  /** Calls that were not answered by choosing, by id: what they asked, drawn where it was asked. */
  unanswered: Map<number, { questions: Question[]; state: AskedState }>
}

/**
 * Pairs what a bot asked with ask_user with the owner's answers, in a conversation's items. An
 * answer is the owner's first message after the asking that reads as the answers to it (asked
 * twice in one turn, the questions add up, as on the card). What still waits (`open`, the
 * conversation's questions) is drawn as the card instead, and is left out of the conversation.
 */
export function questionsIn(items: Item[], open: Question[], running = false): QuestionsIn {
  const answers: QuestionsIn['answers'] = new Map()
  const hidden = new Set<number>()
  const unanswered: QuestionsIn['unanswered'] = new Map()
  const failed = new Set<string>()
  const done = new Set<string>()
  for (const { data } of items) {
    if (data.type !== 'function_call_output') continue
    done.add(data.call_id)
    if (data.output.startsWith('Error:')) failed.add(data.call_id)
  }
  /** What was asked since the owner last wrote. */
  let pending: { id: number; questions: Question[] }[] = []
  const left = (list: typeof pending, state: AskedState) => list.forEach(({ id, questions }) => unanswered.set(id, { questions, state }))
  for (const { id, data } of items) {
    if (data.type === 'function_call' && data.name === 'ask_user' && done.has(data.call_id) && !failed.has(data.call_id)) {
      const questions = askedIn(data)
      if (questions.length) pending.push({ id, questions })
    } else if (data.type === 'message' && data.role === 'user' && data.source === 'user' && !data.approval) {
      // The latest askings first: one asked again in another turn took the place of what came before. Answers go without files.
      const from = data.attachments?.length ? -1 : pending.findIndex((_, at) => {
        const questions = pending.slice(at).flatMap((p) => p.questions)
        const replies = readAnswers(data.text, questions)
        if (replies) answers.set(id, { questions, replies })
        return !!replies
      })
      if (from >= 0) {
        pending.slice(from).forEach((p) => hidden.add(p.id))
        left(pending.slice(0, from), 'unanswered')
      } else left(pending, 'unanswered')
      pending = []
    }
  }
  // Not written to since: what still waits is the card's. While the bot is at work, what it asked may
  // yet become the card, when the turn is over.
  const texts = open.map((q) => q.question).join('\n')
  const waits = open.length ? pending.findIndex((_, at) => pending.slice(at).flatMap((p) => p.questions.map((q) => q.question)).join('\n') === texts) : -1
  if (waits >= 0) pending.slice(waits).forEach((p) => hidden.add(p.id))
  left(waits >= 0 ? pending.slice(0, waits) : pending, running ? 'asking' : 'unanswered')
  return { answers, hidden, unanswered }
}

/**
 * Sends the answers to the bot, as a message from its owner in the conversation that asked. The
 * card stays as it is until the server says the mark is cleared, so nothing answered is lost when
 * the message does not get through.
 */
export const sendAnswers = (thread: Thread, questions: Question[], replies: (Reply | undefined)[]): Promise<unknown> =>
  api('POST', `/api/threads/${thread.id}/messages`, { text: answerText(questions, replies), ...(thread.flag?.artifactId && { artifactId: thread.flag.artifactId }) })

/** The card's state: which question is in front, and what was answered to each so far. */
export interface Answering {
  /** The question in front, counted from 0. */
  at: number
  question: Question
  reply: Reply
  replies: (Reply | undefined)[]
  /** It is the last one: what comes next is sending. */
  last: boolean
  /** Something was answered, so there is something to send. */
  ready: boolean
  go: (to: number) => void
  /** Presses one of the options of the question in front. */
  pick: (label: string) => void
  /** Takes what the owner writes as their own answer to the question in front. */
  write: (text: string) => void
}

/** How far the answering of a set of questions is. */
interface Answers {
  /** When they were asked: answers to others say nothing about these. */
  since: number
  at: number
  replies: (Reply | undefined)[]
}

/** What was answered so far and not sent, for each conversation, so that it is there after its owner looked elsewhere, or closed the app (unsent.ts). */
const unsent = remembered<Answers>('answers', { save: (answers) => answers, load: ({ since, at, replies }) => ({ since, at, replies: replies.map((r: Reply | null) => r ?? undefined) }) })

/**
 * Answering a conversation's questions, one in front at a time. It starts over when other
 * questions take their place (`since` is when they were asked).
 */
export function useAnswering(threadId: string, questions: Question[], since: number): Answering | null {
  const kept = useRemembered(unsent, threadId)
  return useMemo(() => {
    if (!questions.length) return null
    const state: Answers = kept?.since === since ? kept : { since, at: 0, replies: [] }
    const setState = (change: (now: Answers) => Answers) => {
      const now = unsent.get(threadId)
      unsent.set(threadId, change(now?.since === since ? now : { since, at: 0, replies: [] }))
    }
    const at = Math.min(state.at, questions.length - 1)
    const question = questions[at]
    const set = (reply: Reply) => setState((now) => ({ since, at, replies: Object.assign([...now.replies], { [at]: reply }) }))
    return {
      at,
      question,
      reply: state.replies[at] ?? NO_REPLY,
      replies: state.replies,
      last: at === questions.length - 1,
      ready: questions.some((_, i) => replied(state.replies[i])),
      go: (to) => setState((now) => ({ ...now, at: Math.max(0, Math.min(to, questions.length - 1)) })),
      pick: (label) => set(choose(question, state.replies[at], label)),
      write: (text) => set(write(question, state.replies[at], text)),
    }
  }, [threadId, questions, since, kept])
}

/**
 * A conversation's open questions, as both apps answer them: the card in the conversation, and the
 * composer under it, which writes an answer of the owner's own to the question in front when they
 * choose "Something else…" (`writing`), instead of a message.
 */
export interface Asking {
  questions: Question[]
  answering: Answering | null
  /** The answers are on their way: the card stays until the server clears the mark, and is not sent twice meanwhile. */
  sending: boolean
  send: () => void
  /** The composer writes an answer to the question in front. */
  writing: boolean
  setWriting: (on: boolean) => void
  /** Goes to another question, the composer back to writing a message. */
  go: (to: number) => void
  /** The composer's send while it writes an answer: on to the next question (in the composer still, when it has nothing to choose), or, after the last, the answers go. */
  next: () => void
}

export function useAsking(thread: Thread | undefined, connected: boolean, onError: (message: string) => void): Asking {
  const questions = openQuestions(thread)
  const since = thread?.flag?.at ?? 0
  const answering = useAnswering(thread?.id ?? '', questions, since)
  const [sending, setSending] = useState(false)
  /** Which question the composer writes to, by its place. One with nothing to choose from is answered there from when it is in front. */
  const [writing, setWriting] = useState<number | null>(null)
  const writtenOnly = (at: number) => (questions[at] && !questions[at].options.length ? at : null)
  useEffect(() => {
    setSending(false)
    // Come back to, it goes on with the question that was in front.
    setWriting(writtenOnly(answering?.at ?? 0))
  }, [since])
  // Answered by now, here or elsewhere, or asked something else: what was kept for it goes.
  useEffect(() => {
    if (connected && thread && unsent.get(thread.id) && unsent.get(thread.id)!.since !== since) unsent.set(thread.id, null)
  }, [connected, thread?.id, since])
  const submit = (replies: (Reply | undefined)[]) => {
    if (!thread || !replies.some(replied) || sending || !connected) return
    setSending(true)
    onError('')
    sendAnswers(thread, questions, replies)
      // It never left: what was answered is still here, to send again.
      .catch((e) => (onError((e as Error).message), setSending(false)))
  }
  const send = () => submit(answering?.replies ?? [])
  const go = (to: number) => {
    setWriting(writtenOnly(to))
    answering?.go(to)
  }
  return {
    questions,
    answering,
    sending,
    send,
    writing: !!answering && writing === answering.at,
    setWriting: (on) => setWriting(on && answering ? answering.at : null),
    go,
    next: () => {
      if (!answering) return
      if (answering.last) return send()
      go(answering.at + 1)
    },
  }
}
