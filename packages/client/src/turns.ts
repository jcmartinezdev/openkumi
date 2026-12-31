// A turn of a bot's as a conversation shows it: what set it off, one line for how the bot got to
// its answer, and the answer. Behind the line are its thoughts and tool calls, what it said in
// between, and what it and other bots wrote each other. What was made for its owner, or waits for
// them, never goes behind it. Each app draws the pieces its own way and says what each one is
// here; which of them go behind the line is decided once, for both.
import type { BotRef } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import type { ReactNode } from 'react'
import { richText } from '@openkumi/client/i18n'

/** What set a turn off when it was not its owner. */
export type Cause =
  | { kind: 'bot'; bot: BotRef; how: 'answered' | 'asked' | 'wrote' }
  | { kind: 'run'; title: string }
  | { kind: 'subagent'; title: string }
  /** Work the bot follows, in the words of its note. */
  | { kind: 'follow'; words: string }

/** One thing a conversation draws. `node` is how the app draws it: null for what it does not show, which may still begin a turn. */
export type Piece<T> = {
  id: number
  /** When it was; for a step, when it came back. */
  at: number
  node: T | null
  /** Another message that is found where this is drawn, by its id. */
  also?: number
} & (
  /** Begins a turn and stands in the conversation: what the owner wrote or answered, the task a subagent was given. */
  | { is: 'start' }
  /** Begins a turn, and goes behind its line once the bot has answered. */
  | { is: 'cause'; cause: Cause }
  /** What the bot said. `kept` when it stands whatever comes after it (its owner reacted to it). */
  | { is: 'words'; text: string; kept?: boolean }
  /** A tool call or a thought, in a few words. */
  | { is: 'step'; label: string }
  /** A message to another bot. */
  | { is: 'sent'; to: BotRef }
  /** Part of the work that is not a step of its own, such as the line of the subagents a step started. */
  | { is: 'work' }
  /** Made for the owner, or said to them: always in the conversation. */
  | { is: 'stays' }
)

/** The line of a turn, and what is behind it. */
export interface TurnLine<T> {
  /** The same for as long as the turn goes on. */
  key: string
  pieces: Piece<T>[]
  causes: Cause[]
  /** The other bots it wrote to, each once, but for the ones that set it off. */
  to: BotRef[]
  steps: number
  /** When it began (for a turn under way, when the bot was last set off), and how long it took. */
  began: number
  took: number
  /** While the bot is at it: what set it off last, what it said since, unless that stands in the conversation, and what it is doing. */
  live?: { cause?: Cause; said: string; step: string }
}

export type Entry<T> = { piece: Piece<T> & { node: T } } | { line: TurnLine<T> }

/**
 * What a bot says between two steps is a word on what comes next ("Now the prices:"), nearly
 * always under 200 characters. Longer than this it is something to read, which may be the answer
 * itself, before a last "I'm waiting for you to choose": it stays in the conversation.
 */
export const LONG_WORDS = 300

const begins = (p: Piece<unknown>) => p.is === 'start' || p.is === 'cause'
const works = (p: Piece<unknown>) => p.is === 'step' || p.is === 'sent' || p.is === 'work'

/** Whether it is what the bot left its work to when it ended the turn without a word: a subagent's report, or the answer to what it asked another bot. */
const awaited = (turn: Piece<unknown>[], next: Piece<unknown>) =>
  next.is === 'cause' &&
  turn.every((p) => p.is !== 'words' && p.is !== 'stays') &&
  (next.cause.kind === 'subagent' ? turn.some((p) => p.is === 'work') : next.cause.kind === 'bot' && next.cause.how === 'answered' && turn.some((p) => p.is === 'sent'))

/** What a conversation shows, in order: each turn's line stands after what its owner wrote, before everything else of the turn. */
export function inTurns<T>(pieces: Piece<T>[], running: boolean): Entry<T>[] {
  const turns: Piece<T>[][] = []
  for (const piece of pieces) {
    const turn = turns.at(-1)
    // Messages that come together (two bots' answers, say) are taken in by one turn. What the bot waited for in silence goes on with the turn: there is one answer to it all.
    if (!turn || (begins(piece) && !turn.every(begins) && !awaited(turn, piece))) turns.push([piece])
    else turn.push(piece)
  }
  return turns.flatMap((turn, at) => entriesOf(turn, running && at === turns.length - 1))
}

function entriesOf<T>(turn: Piece<T>[], live: boolean): Entry<T>[] {
  const lastWords = turn.findLastIndex((p) => p.is === 'words')
  // While the bot is at work, what it said last is its answer until it goes on to something else.
  const answered = lastWords >= 0 && !(live && turn.slice(lastWords + 1).some(works))
  const behind = turn.filter((p, i) => {
    if (p.is === 'words') return !(answered && i === lastWords) && !p.kept && p.text.length <= LONG_WORDS
    // What set the turn off stands by itself when nothing came of it: it is then all there is to read.
    if (p.is === 'cause') return answered || live
    return works(p)
  })
  const line = behind.some((p) => p.is !== 'words') ? lineOf(turn, behind, live) : null
  const lead = turn.findIndex((p) => !begins(p))
  const start = lead < 0 ? turn.length : lead
  const standing = (list: Piece<T>[]): Entry<T>[] => list.flatMap((piece) => (piece.node === null || (line && behind.includes(piece)) ? [] : [{ piece: piece as Piece<T> & { node: T } }]))
  return [...standing(turn.slice(0, start)), ...(line ? [{ line }] : []), ...standing(turn.slice(start))]
}

function lineOf<T>(turn: Piece<T>[], behind: Piece<T>[], live: boolean): TurnLine<T> {
  const causes = behind.flatMap((p) => (p.is === 'cause' ? [p.cause] : []))
  const seen = new Set(causes.flatMap((c) => (c.kind === 'bot' ? [c.bot.id] : [])))
  const to = behind.flatMap((p) => (p.is === 'sent' && !seen.has(p.to.id) ? (seen.add(p.to.id), [p.to]) : []))
  const steps = behind.filter((p) => p.is === 'step')
  // Under way, the time is counted from what set it off last, and only what came after that is what the bot is at: it may have been done for a day by then.
  const now = live ? turn.slice(Math.max(0, turn.findLastIndex(begins))) : turn
  const began = now[0].at
  const said = now.findLast((p) => p.is === 'words')
  const doing = now.findLast((p) => p.is === 'step' || p.is === 'sent')
  return {
    key: `turn-${turn[0].id}`,
    pieces: behind,
    causes,
    to,
    steps: steps.length,
    began,
    took: Math.max(...turn.map((p) => p.at)) - began,
    ...(live && { live: { ...(now[0].is === 'cause' && { cause: now[0].cause }), said: said && behind.includes(said) ? said.text.replace(/\s+/g, ' ').trim() : '', step: doing?.is === 'step' ? doing.label : doing?.is === 'sent' ? t('Write to {bot}', { bot: doing.to.name }) : '' } }),
  }
}

/** Whether a message, by its id, is behind the line. */
export const holds = (line: TurnLine<unknown>, id: number) => line.pieces.some((p) => p.id === id || p.also === id)

export const duration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? t('{s}s', { s }) : t('{m}m {s}s', { m: Math.floor(s / 60), s: String(s % 60).padStart(2, '0') })
}

export const stepsWords = (count: number) => t('{count, plural, one {# step} other {# steps}}', { count })

function causeWords(cause: Cause, b: (inside: ReactNode) => ReactNode): ReactNode {
  switch (cause.kind) {
    case 'follow': return cause.words
    case 'run': return richText('<b>{title}</b> ran', { title: cause.title, b })
    case 'subagent': return richText('<b>{title}</b> reported back', { title: cause.title, b })
    case 'bot': {
      const { name } = cause.bot
      if (cause.how === 'answered') return richText('<b>{name}</b> answered', { name, b })
      return cause.how === 'asked' ? richText('<b>{name}</b> asked', { name, b }) : richText('<b>{name}</b> wrote', { name, b })
    }
  }
}

/**
 * What a line says, a part each: what set the turn off, or whom the bot wrote to, how many steps
 * it took, and for how long the owner waited. `b` draws the names.
 */
export function lineParts(line: TurnLine<unknown>, b: (inside: ReactNode) => ReactNode): ReactNode[] {
  return [
    ...line.causes.map((cause) => causeWords(cause, b)),
    ...(line.to.length ? [richText('Wrote to <b>{bots}</b>', { bots: line.to.map((bot) => bot.name).join(', '), b })] : []),
    ...(line.steps ? [stepsWords(line.steps)] : []),
    ...(!line.causes.length && line.took >= 1000 ? [duration(line.took)] : []),
  ]
}

/** What stands before the words: the other bot's head, or a mark. */
export function lineMark(line: TurnLine<unknown>): { bot: BotRef } | { icon: 'clock' | 'agents' | 'steps' } {
  const [cause] = line.causes
  if (cause?.kind === 'bot') return { bot: cause.bot }
  if (cause) return { icon: cause.kind === 'run' ? 'clock' : cause.kind === 'subagent' ? 'agents' : 'steps' }
  return line.to.length ? { bot: line.to[0] } : { icon: 'steps' }
}

/**
 * What a line says while the bot is at it. `now` is the last thing it said, or else what it is
 * doing, or else what set it off; `then` is the rest, with how long it has been at it at `at`.
 */
export function liveParts(line: TurnLine<unknown>, doing: string, at: number, b: (inside: ReactNode) => ReactNode): { now: ReactNode; then: string[] } {
  const said = line.live?.said ?? ''
  const step = doing || line.live?.step || ''
  const cause = line.live?.cause
  const now = said || (cause ? causeWords(cause, b) : step)
  return { now: now || t('Working'), then: [...(now !== step && step ? [step] : []), ...(line.steps ? [stepsWords(line.steps)] : []), duration(at - line.began)] }
}
