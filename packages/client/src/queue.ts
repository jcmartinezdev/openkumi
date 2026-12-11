// What waits for a bot, and the messages bots send each other: what both apps say and do about them.
// Everything said to a bot waits in a queue on the server and is read one message at a time; the
// owner can take a waiting message back, have it read now, or let a bot that was stopped go on.
import { useEffect, useMemo, useState } from 'react'
import type { Item, Queued, Said, Thread } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import { followNoteWords } from './follows'
import { parseReport, reportWord, subagentWord } from './reports'
import { api, useStore } from './store'

/** The messages waiting in a thread, in the order the bot will read them: the ones to be read now first. */
export function useWaiting(thread: Thread | undefined): Queued[] {
  const queue = useStore((s) => s.queue)
  const id = thread?.id
  // An answer to one of its cards, how an upload it started went, or a superpower activated from its card, is not something written to it: its card says it already.
  return useMemo(() => (id ? queue.filter((w) => w.threadId === id && !w.message.approval && w.message.source !== 'superpower').sort((a, b) => Number(b.now) - Number(a.now) || a.id - b.id) : []), [queue, id])
}

/** Who a message that was not written by the owner is from, in a few words. */
export function fromWhom(message: Said): string {
  switch (message.source) {
    case 'user': return t('You')
    case 'bot': return message.bot?.name ?? t('Another bot')
    case 'subagent': return t('A subagent')
    case 'automation': return t('An automation')
    case 'trigger': return t('Automation')
    case 'parent': return t('The conversation above')
    case 'follow': return message.follow?.powerName ?? t('Work it follows')
    case 'superpower': return message.power?.name ?? t('A superpower')
  }
}

/**
 * What a waiting message says, as shown while it waits. A report from the bot's own work is long and
 * wrapped in tags meant for the bot, so it is told in a line: "Subagent “Compare prices” completed".
 */
export function waitingText(message: Said): string {
  if (message.follow) return followNoteWords(message.follow)
  const report = parseReport(message.text)
  if (!report) return message.text
  return report.kind === 'subagent'
    ? t('Subagent “{name}” {what}', { name: report.name, what: subagentWord(report.status) })
    : t('Automation “{name}” {what}', { name: report.name, what: reportWord(report.status) })
}

/** Only what the owner or another bot wrote can be taken back: what the bot's own work reports is its to read. */
export const canTakeBack = (message: Said) => message.source === 'user' || message.source === 'bot'

/** Takes a waiting message back, so that the bot never reads it. */
export const takeBack = (id: number) => api('DELETE', `/api/queue/${id}`)
/** Has the bot read a waiting message now, as it works, instead of when its turn comes. */
export const sendNow = (id: number) => api('POST', `/api/queue/${id}/now`)
/** Lets a bot that was stopped go on with what was held back for it. */
export const letGo = (threadId: string) => api('POST', `/api/threads/${threadId}/queue/go`)

/** Where a message is: in which bot's thread, and which item of it. */
export interface Place {
  botId: string
  threadId: string
  itemId: number
}

/**
 * The two ends of a message between bots, by the key they share: the sender's record of it, and
 * the message as the other bot got it, which is missing while it still waits to be read.
 */
export const bothEnds = (key: string) => api<{ sent: Place | null; received: Place | null; /** The other bot's turn under way is the answer to it. Missing from older servers. */ answering?: boolean }>('GET', `/api/messages/${encodeURIComponent(key)}`)

/**
 * Whether the bot that was asked is answering this question now, asked of the server while
 * `maybe` holds (its conversation is at work, see asks.ts): when that begins, and each time what
 * waits in that conversation changes, since a bot at work takes the next message without stopping.
 */
export function useAnswering(key: string | undefined, maybe: boolean, threadId: string | undefined): boolean {
  const waiting = useStore((s) => s.queue).filter((w) => w.threadId === threadId).length
  const [answering, setAnswering] = useState(false)
  useEffect(() => {
    if (!key || !maybe) return setAnswering(false)
    let gone = false
    bothEnds(key).then((ends) => gone || setAnswering(!!ends.answering), () => undefined)
    return () => {
      gone = true
    }
  }, [key, maybe, waiting])
  return answering && maybe
}

/**
 * What the bot that was asked did before it wrote back, by the key of the question: the steps of
 * its turn, from its own conversation. Empty while the question still waits to be read.
 */
export const workOf = (key: string) => api<{ items: Item[] }>('GET', `/api/messages/${encodeURIComponent(key)}/work`)
