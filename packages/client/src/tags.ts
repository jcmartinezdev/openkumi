// The people and bots named in a channel's draft. A draft is its plain text, "@Chef plan Friday",
// and where in it someone is named (its tags): the text is what is sent and kept, and the tags are
// how both apps draw a name apart from the words around it, and know who was meant when two share
// a name. A tag is one thing: it is put in whole and taken out whole.
import type { Bot, ChannelBot, ChannelMention } from '@openkumi/shared'
import { literalRanges, within } from './markdown'

/** Someone a draft can name, and what comes of it. */
export interface Named {
  mention: ChannelMention
  label: string
  /** A bot of the writer's own: naming it sets it to work. */
  wakes: boolean
  /** Someone else's bot: it can be named, and that starts nothing. */
  off: boolean
  bot?: ChannelBot | Bot
}

/** Where a draft names someone: its text from the @ to the end of the name, [from, to). */
export interface Tag {
  from: number
  to: number
  named: Named
}

export interface Draft {
  text: string
  tags: Tag[]
}

export const EMPTY: Draft = { text: '', tags: [] }

/** The same person or bot, whoever wrote the mention down. */
export const sameMention = (a: ChannelMention, b: ChannelMention) =>
  a.kind === 'person' ? b.kind === 'person' && a.person === b.person : b.kind === 'bot' && a.owner === b.owner && a.botId === b.botId

/** A draft with [from, to) replaced by other words: a tag the change touches is gone, the others stay on their names. */
function spliced({ text, tags }: Draft, from: number, to: number, words: string): Draft {
  const by = words.length - (to - from)
  return {
    text: text.slice(0, from) + words + text.slice(to),
    tags: tags.flatMap((t) => (t.to <= from ? [t] : t.from >= to ? [{ ...t, from: t.from + by, to: t.to + by }] : [])),
  }
}

// Not after a letter, or in an address or a package's name (me@home, site.com/@chef).
const BEFORE = '(?<![\\p{L}\\p{N}_@/])'
const WRITING = new RegExp(`${BEFORE}@([^@\\n]{0,80})$`, 'u')
const AT = new RegExp(`${BEFORE}@`, 'gu')
/** What may follow a whole name: not more of a word ("@Chefs", "@chef/tools", "@chef.io"). */
const ENDS = /^(?![\p{L}\p{N}_/]|[-.][\p{L}\p{N}])/u

/** The @ being written where the cursor is, and what is written after it: what the @ menu narrows to. Null when none is. */
export function typedAt({ text, tags }: Draft, caret: number | null): { from: number; typed: string } | null {
  const typed = caret === null ? undefined : WRITING.exec(text.slice(0, caret))?.[1]
  if (typed === undefined) return null
  const from = caret! - typed.length - 1
  return tags.some((t) => t.from === from) || within(literalRanges(text, true), from) ? null : { from, typed }
}

/** The whole names a text has after an @, however they came to be there. The longest is meant ("Chef Pro" over "Chef"), and the first of those who share one. */
export function namesIn(text: string, named: Named[]): Tag[] {
  if (!text.includes('@')) return []
  const longest = [...named].sort((a, b) => b.label.length - a.label.length)
  return [...text.matchAll(AT)].flatMap(({ index }) => {
    const rest = text.slice(index + 1)
    const one = longest.find(({ label }) => rest.slice(0, label.length).toLowerCase() === label.toLowerCase() && ENDS.test(rest.slice(label.length)))
    return one ? [{ from: index, to: index + 1 + one.label.length, named: one }] : []
  })
}

/** Everyone a draft names: its tags, and the whole names written by hand, but for one in code or an address. */
export function tagsOf({ text, tags }: Draft, named: Named[]): Tag[] {
  const written = namesIn(text, named).filter((t) => !tags.some((k) => t.from < k.to && k.from < t.to))
  if (!written.length) return tags
  const literal = literalRanges(text, true)
  return [...tags, ...written.filter((t) => !within(literal, t.from))].sort((a, b) => a.from - b.from)
}

/** Where the @ is that the cursor is still writing a name after, even when it is a whole one already ("Chef", when there is a "Chef Pro" too). Null when none is. */
export function namingAt(text: string, named: Named[], caret: number | null): number | null {
  const at = typedAt({ text, tags: [] }, caret)
  return at && named.some((n) => n.label.toLowerCase().startsWith(at.typed.toLowerCase())) ? at.from : null
}

/** A draft whose whole names written by hand are tags like the picked ones, but for the one still being written. */
export function adopted(draft: Draft, named: Named[], caret: number | null): Draft {
  const writing = namingAt(draft.text, named, caret)
  const tags = tagsOf(draft, named).filter((t) => draft.tags.includes(t) || t.from !== writing)
  return tags.length === draft.tags.length ? draft : { text: draft.text, tags }
}

/** Where a cursor put down within a tag belongs: before it from beside its @, where a tap in front of a name lands on the phone, and after it from anywhere else. */
export function besideTag({ tags }: Draft, caret: number): number {
  const at = tags.find((t) => t.from < caret && caret < t.to)
  return !at ? caret : caret === at.from + 1 ? at.from : at.to
}

/** A text cut into what names someone and the words around it. */
export function inPieces(text: string, tags: Tag[]): { words: string; tag?: Tag }[] {
  let done = 0
  const pieces: { words: string; tag?: Tag }[] = []
  for (const tag of tags) {
    pieces.push({ words: text.slice(done, tag.from) }, { words: text.slice(tag.from, tag.to), tag })
    done = tag.to
  }
  return [...pieces, { words: text.slice(done) }].filter((p) => p.words)
}

/**
 * A draft whose text was changed from outside what keeps its tags (typed in the phone's text field,
 * spoken in), and where the change ends. Taking a letter off a tag takes the tag out whole; writing
 * into one leaves its words as text.
 */
export function edited(draft: Draft, text: string): Draft & { caret: number } {
  const was = draft.text
  const most = Math.min(was.length, text.length)
  let from = 0
  while (from < most && was[from] === text[from]) from++
  let tail = 0
  while (tail < most - from && was[was.length - 1 - tail] === text[text.length - 1 - tail]) tail++
  let to = was.length - tail
  const words = text.slice(from, text.length - tail)
  if (!words) for (const t of draft.tags) if (t.from < to && from < t.to) [from, to] = [Math.min(from, t.from), Math.max(to, t.to)]
  return { ...spliced(draft, from, to, words), caret: from + words.length }
}

/** A space, where what comes next would otherwise run into the word (or the comma) before it. */
const gap = (text: string, at: number) => (/[\p{L}\p{N}_.,;:!?)]$/u.test(text.slice(0, at)) ? ' ' : '')

/** A draft with an @ begun at a place in it, for the menu's names; after the code, for a place within some. */
export function begun(draft: Draft, at: number): Draft & { caret: number } {
  if (within(literalRanges(draft.text), at)) at = draft.text.length
  // A block of code ends with a line of its own.
  const before = /(^|\n) {0,3}(`{3,}|~{3,})[^\n]*$/.test(draft.text.slice(0, at)) ? '\n' : gap(draft.text, at)
  return { ...spliced(draft, at, at, `${before}@`), caret: at + before.length + 1 }
}

/** A draft without the @ begun at the cursor, when nothing is written after it: what is left once nobody is picked for it. */
export function unbegun(draft: Draft, caret: number | null): Draft & { caret: number } {
  const at = typedAt(draft, caret)
  return at?.typed === '' ? { ...spliced(draft, at.from, at.from + 1, ''), caret: at.from } : { ...draft, caret: caret ?? draft.text.length }
}

/** A draft with someone named in place of [from, to), the @ being written, and the cursor after it. */
export function tagged(draft: Draft, from: number, to: number, named: Named): Draft & { caret: number } {
  const typed = draft.text.slice(from + 1, to)
  // The rest of the name too, when the cursor stood within it.
  const more = named.label.slice(typed.length)
  if (typed && (typed + draft.text.slice(to, to + more.length)).toLowerCase() === named.label.toLowerCase()) to += more.length
  const before = gap(draft.text, from)
  const rest = draft.text.slice(to)
  const after = /^[\s.,;:!?)"'’”]/.test(rest) ? '' : ' '
  const next = spliced(draft, from, to, `${before}@${named.label}${after}`)
  const start = from + before.length
  const end = start + named.label.length + 1
  return { text: next.text, tags: [...next.tags, { from: start, to: end, named }].sort((a, b) => a.from - b.from), caret: end + (after || /^\s/.test(rest) ? 1 : 0) }
}

/** A draft without someone it names, wherever it does, and where the cursor is then. */
export function untagged(draft: Draft, mention: ChannelMention, caret: number): Draft & { caret: number } {
  let next = draft
  for (const t of [...draft.tags].reverse()) {
    if (!sameMention(t.named.mention, mention)) continue
    // The space after it goes with it, where there is one before it too (or nothing).
    const to = next.text[t.to] === ' ' && (t.from === 0 || /\s/.test(next.text[t.from - 1])) ? t.to + 1 : t.to
    next = spliced(next, t.from, to, '')
    if (caret > t.from) caret = Math.max(t.from, caret - (to - t.from))
  }
  return { ...next, caret }
}

/**
 * The draft once another message is answered, or none: led by the bot that wrote it (`named`) in
 * place of the one the last choice put there (`led`, as it is in the text), with what was written
 * after it kept. A draft that names the bot already stays as it is.
 */
export function leadWith(draft: Draft, led: string, named: Named | null): { draft: Draft; led: string } {
  const own = led && draft.text.startsWith(led) ? spliced(draft, 0, led.length, '') : draft
  if (!named || tagsOf(own, [named]).some((t) => sameMention(t.named.mention, named.mention))) return { draft: own, led: '' }
  const lead = `@${named.label} `
  const { text, tags } = spliced(own, 0, 0, lead)
  return { draft: { text, tags: [{ from: 0, to: lead.length - 1, named }, ...tags] }, led: lead }
}

/** A message that could not be sent, put back in front of what was written since. */
export function putBack(sent: Draft, since: Draft): Draft {
  if (!since.text) return sent
  if (!sent.text) return { text: since.text, tags: since.tags }
  const { text, tags } = spliced(since, 0, 0, `${sent.text}\n\n`)
  return { text, tags: [...sent.tags, ...tags] }
}

/**
 * A draft from before, with the ones it names as they are by now: someone who is no longer there to
 * be named is left as plain words, and one called something else since goes by that name. `idNow`
 * gives the id one of the writer's own bots has now, which may have changed too.
 */
export function brought(draft: Draft, named: Named[], idNow: (botId: string) => string): Draft {
  let next: Draft = { text: draft.text, tags: [] }
  for (const t of [...draft.tags].reverse()) {
    const { mention, wakes } = t.named
    const meant = mention.kind === 'bot' && wakes ? { ...mention, botId: idNow(mention.botId) } : mention
    const now = named.find((n) => sameMention(n.mention, meant))
    if (!now) continue
    const words = `@${now.label}`
    next = draft.text.slice(t.from, t.to) === words ? next : spliced(next, t.from, t.to, words)
    next = { text: next.text, tags: [{ from: t.from, to: t.from + words.length, named: now }, ...next.tags] }
  }
  return next
}

/** What is sent of a draft: its text, each name written as its owner writes it, and who it names, once each. */
export function toSend(draft: Draft, named: Named[]): { text: string; mentions: ChannelMention[] } {
  const { text, mentions } = asSent(draft, named)
  return { text, mentions }
}

/** The same, with where the names are in it: a message that waits to be sent can still be changed. */
export function asSent(draft: Draft, named: Named[]): Draft & { mentions: ChannelMention[] } {
  const was = tagsOf(draft, named)
  let text = ''
  let at = 0
  const tags = was.map((t): Tag => {
    text += draft.text.slice(at, t.from)
    const from = text.length
    text += `@${t.named.label}`
    at = t.to
    return { ...t, from, to: text.length }
  })
  text += draft.text.slice(at)
  const before = text.length - text.trimStart().length
  const mentions = tags.map((t) => t.named.mention)
  return {
    text: text.trim(),
    tags: tags.map((t) => ({ ...t, from: t.from - before, to: t.to - before })),
    mentions: mentions.filter((m, i) => mentions.findIndex((o) => sameMention(o, m)) === i),
  }
}
