// Emoji on messages (a 'reaction' item, see ItemData): the owner's on a bot's replies, which the
// bot is told of with what is said to it next, and the bot's on what its owner said, now and then.
// Both apps work out from a conversation's items which stand, and let the owner put one on.
import { useEffect, useState } from 'react'
import type { Item, Thread } from '@openkumi/shared'
import { api } from './store'

/** What the owner picks from, under a reply: the first is what most replies get, if any. */
export const QUICK_REACTIONS = ['👍', '👎', '❤️', '😂', '🎉', '🙏'] as const

/** The reactions that stand on one message: the owner's, and the bot's. Missing when none stands. */
export interface Reactions {
  user?: string
  bot?: string
}

const NONE: Reactions = {}

/**
 * The reactions that stand on each message of a conversation, by its id: of each one's, the
 * latest, when it was not taken off again. A reaction is kept after the message it is on, so all
 * that stand on what is held are found among what is held, or come with what is fetched after.
 */
export function reactionsOf(items: Item[]): Map<number, Reactions> {
  const on = new Map<number, Reactions>()
  for (const { data } of items) {
    if (data.type !== 'reaction') continue
    const now = { ...on.get(data.on), [data.by]: data.emoji || undefined }
    if (now.user || now.bot) on.set(data.on, now)
    else on.delete(data.on)
  }
  return on
}

export const reactionsOn = (all: Map<number, Reactions>, id: number): Reactions => all.get(id) ?? NONE

/** Whether the owner can react in a conversation: the bot's own one that goes on, on a server that keeps reactions. */
export const canReact = (thread: Thread | undefined, server: { reactions?: boolean }) =>
  !!server.reactions && thread?.kind === 'chat' && !thread.archivedAt

/** What is on its way to the server for each reply: a later pick goes after it, so it cannot arrive first and be undone by the earlier one. */
const sending = new Map<string, Promise<unknown>>()

/** Puts the owner's emoji on a reply, or takes theirs off it with an empty one, after whatever was sent for that reply before. */
export function sendReaction(threadId: string, on: number, emoji: string): Promise<unknown> {
  const key = `${threadId}/${on}`
  const sent = (sending.get(key) ?? Promise.resolve())
    .catch(() => {})
    .then(() => api('POST', `/api/threads/${threadId}/reactions`, { on, emoji }))
  sending.set(key, sent)
  sent.then(
    () => sending.get(key) === sent && sending.delete(key),
    () => sending.get(key) === sent && sending.delete(key),
  )
  return sent
}

/** What the owner picked for a reply, and what stood on it by the server's word when they did. */
export interface Wanted {
  emoji: string
  over: string
}

/** What shows of the owner's reaction on a reply: what they picked, until the server's word on it changes from what it was then. */
export const shownReaction = (wanted: Wanted | null, standing: string) => (wanted && wanted.over === standing ? wanted.emoji : standing)

/**
 * The owner's reaction on one reply, as it is to be shown, and how they change it. What they
 * picked shows at once, and until the server's word on that reply changes (theirs came back, or
 * another device changed it meanwhile), or the server refused it. Picking the emoji that stands
 * takes it off.
 */
export function useReaction(threadId: string, on: number, standing: string | undefined) {
  const [wanted, setWanted] = useState<Wanted | null>(null)
  const now = standing ?? ''
  const emoji = shownReaction(wanted, now)
  // Once the server's word has changed, it is what shows from then on, whatever it comes back to.
  useEffect(() => {
    if (wanted && wanted.over !== now) setWanted(null)
  }, [wanted, now])
  const react = (picked: string) => {
    const next = picked === emoji ? '' : picked
    const asked: Wanted = { emoji: next, over: now }
    setWanted(asked)
    sendReaction(threadId, on, next).catch(() => setWanted((still) => (still === asked ? null : still)))
  }
  return { emoji, react }
}
