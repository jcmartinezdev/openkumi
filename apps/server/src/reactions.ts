// Emoji put on messages (ItemData 'reaction'): the owner's on a bot's replies, as a quiet word of
// how one landed, and a bot's on what its owner said, now and then. Each is an item of the bot's
// conversation, kept where it happened, so that it reaches every app as the rest does. The owner's
// start nothing: the bot is told of them with what is said to it next (history.ts reactionNotes).
import type { Thread } from '@openkumi/shared'
import * as db from './db.ts'
import { track } from './telemetry.ts'

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })

/** One emoji, as a person picks it: a single picture, with what tints or joins it (👍🏽, ❤️, 🇵🇹, 👩‍💻). Throws for anything else. */
export function oneEmoji(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : ''
  const one = text.length <= 32 && [...graphemes.segment(text)].length === 1
  if (!one || !/\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(text)) throw new Error('Give one emoji, such as 👍 or 🎉.')
  return text
}

/** Where reactions go: a bot's conversation with its owner that is still going on. */
function open(thread: Thread) {
  if (thread.kind !== 'chat') throw new Error('Only a conversation with the owner takes reactions.')
  if (thread.archivedAt) throw new Error('This conversation was set aside: it can only be read.')
}

/**
 * The owner puts an emoji on a reply of the bot's, replacing the one they had put there, or takes
 * it off with an empty one. Nothing is added when nothing changes.
 */
export function ownerReacts(thread: Thread, on: unknown, emoji: unknown) {
  open(thread)
  const item = typeof on === 'number' && Number.isSafeInteger(on) ? db.getItem(on) : undefined
  if (!item || item.threadId !== thread.id || item.data.type !== 'message' || item.data.role !== 'assistant' || !item.data.text.trim()) {
    throw new Error('Only a reply of the bot’s in this conversation takes a reaction.')
  }
  const chosen = emoji === '' ? '' : oneEmoji(emoji)
  if (db.reactionOn(thread.id, item.id, 'user') === chosen) return
  db.addItem(thread.id, { type: 'reaction', on: item.id, emoji: chosen, by: 'user' })
  if (chosen) track('reaction added', { by: 'user' })
}

/** A bot puts an emoji on a message of its owner's (agent.react says which). Gives whether it changed anything. */
export function botReacts(thread: Thread, on: number, emoji: unknown): boolean {
  open(thread)
  const chosen = oneEmoji(emoji)
  if (db.reactionOn(thread.id, on, 'bot') === chosen) return false
  db.addItem(thread.id, { type: 'reaction', on, emoji: chosen, by: 'bot' })
  track('reaction added', { by: 'bot' })
  return true
}
