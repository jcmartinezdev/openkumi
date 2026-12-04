// Proactive updates as their owner meets them in the apps: the line over a message a bot wrote
// unasked, and what a bot's settings show of its looks (when it looked, what it keeps an eye on,
// how its updates were taken). The words are the same in every app.
import { useEffect, useState } from 'react'
import type { Bot, Item, ProactiveLook, ProactiveMark, ProactivePace, ProactiveState, ProactiveThing, ProactiveVerdict } from '@openkumi/shared'
import { moment } from './automations'
import { api, useStore } from './store'

const path = (botId: string, rest = '') => `/api/bots/${encodeURIComponent(botId)}/proactive${rest}`

/** What a bot's proactive updates are called, wherever they are named. */
export const PROACTIVE = 'Proactive updates'
/** What stands over one, in the conversation. */
export const PROACTIVE_UPDATE = 'Proactive update'

/** What they are, said under the switch. */
export const aboutProactive = (botName: string) =>
  `${botName} looks over your conversation and its notes on its own, and writes to you when something is worth your attention: a deadline coming up, something left unfinished, news on something you asked about. It only reads; it changes nothing.`

/** What Automatic does, said under How often. */
export const ABOUT_AUTOMATIC = (botName: string) =>
  `Automatic starts at twice a day. Once a week ${botName} looks at which updates you picked up and which you passed over, then looks a little more often, a little less often, or as often as before.`

/** Whether a server knows of proactive updates: one from before them says nothing of them on a bot. */
export const hasProactive = (bot: Pick<Bot, 'proactive'> | undefined): bot is { proactive: NonNullable<Bot['proactive']> } => !!bot?.proactive

/**
 * Everything about a bot's proactive updates, fetched again whenever something about them changes.
 * Null until it has come.
 */
export function useProactive(botId: string): { data: ProactiveState | null; error: string } {
  const version = useStore((s) => s.proactiveVersion[botId] ?? 0)
  const connected = useStore((s) => s.connected)
  const [fetched, setFetched] = useState<(ProactiveState & { botId: string }) | null>(null)
  const [error, setError] = useState<{ botId: string; message: string } | null>(null)
  useEffect(() => {
    if (!connected) return
    let current = true
    api<ProactiveState>('GET', path(botId)).then(
      (r) => current && (setError(null), setFetched({ botId, ...r })),
      (e: Error) => current && setError({ botId, message: e.message }),
    )
    return () => {
      current = false
    }
  }, [botId, version, connected])
  return { data: fetched?.botId === botId ? fetched : null, error: error?.botId === botId ? error.message : '' }
}

/** The looks older than one, for "Show more". */
export const olderLooks = (botId: string, before: number) => api<ProactiveState>('GET', path(botId, `?before=${before}`))
/** Switches a bot's proactive updates on or off, or sets how often it looks. */
export const setProactive = (botId: string, change: { on?: boolean; pace?: ProactivePace }) => api<Bot>('PATCH', `/api/bots/${encodeURIComponent(botId)}`, { proactive: change })
/** Has the bot look now. Resolves once it has, with how things then stand. */
export const lookNow = (botId: string) => api<ProactiveState>('POST', path(botId, '/look'))
/** Has the bot stop following something it keeps an eye on. */
export const stopFollowing = (botId: string, thingId: string) => api('DELETE', path(botId, `/things/${encodeURIComponent(thingId)}`))

// ---- how often

/** So many looks a day, in words: "2 looks a day", "a look every other day". */
export const looksADay = (pace: number) => (pace === 0.5 ? 'a look every other day' : pace === 1 ? '1 look a day' : `${pace} looks a day`)

const PACE_WORDS: Record<string, string> = { '0.5': 'Every other day', '1': 'Once a day', '2': 'Twice a day', '3': '3 times a day', '4': '4 times a day' }

/** The choices under How often. Automatic says where it stands: "Automatic · twice a day". */
export function paceOptions(current: number | undefined): [ProactivePace, string][] {
  const stands = current === undefined ? '' : ` · ${PACE_WORDS[String(current)]?.toLowerCase() ?? looksADay(current)}`
  return [['auto', `Automatic${stands}`], [0.5, PACE_WORDS['0.5']], [1, PACE_WORDS['1']], [2, PACE_WORDS['2']], [3, PACE_WORDS['3']], [4, PACE_WORDS['4']]]
}

// ---- when

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const daysBetween = (time: number, now: number) => Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000)

/** A day gone by, as a few words after "from": "earlier today", "yesterday", "Tuesday", "26 Nov". */
export function dayAgo(time: number, now = Date.now()): string {
  const days = daysBetween(time, now)
  if (days <= 0) return 'earlier today'
  if (days === 1) return 'yesterday'
  const d = new Date(time)
  if (days < 7) return DAYS[d.getDay()]
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`
  return `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })}${year}`
}

/**
 * What a proactive update goes back to, for the line over it: "from Tuesday", and the message to
 * go to when it is pressed. `at` finds when a message was written, among what the app holds of
 * the conversation; one it does not hold is "from earlier". Null when the update names none.
 */
export function goesBackTo(mark: ProactiveMark, at: (itemId: number) => number | undefined, now = Date.now()): { text: string; itemId: number } | null {
  const [itemId] = mark.because
  if (itemId === undefined) return null
  const written = at(itemId)
  return { text: written === undefined ? 'from earlier' : `from ${dayAgo(written, now)}`, itemId }
}

/** When each message of what an app holds of a conversation was written, by its id. */
export const writtenAt = (items: Item[] | undefined) => {
  const times = new Map((items ?? []).map((item) => [item.id, item.createdAt]))
  return (itemId: number) => times.get(itemId)
}

// ---- what the settings say

const cut = (text: string, most = 70) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text)
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const VERDICTS: Record<ProactiveVerdict, string> = { taken_up: 'You took it up', passed_over: 'You passed over it', pushed_back: 'You did not want it', unread: 'You had not read it' }
/** How an update was taken, as a weekly review read it. */
export const verdictWords = (verdict: ProactiveVerdict) => VERDICTS[verdict]

/** One look in a line, and what there is to add under it. */
export function lookWords(look: ProactiveLook): { line: string; sub: string; quiet: boolean } {
  const searched = look.searches ? `Looked up ${look.searches === 1 ? '1 thing' : `${look.searches} things`}` : ''
  const sub = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ')
  if (look.outcome === 'said') return { line: `Wrote: “${cut(look.text ?? '')}”`, sub: sub(searched, look.verdict && VERDICTS[look.verdict]), quiet: false }
  if (look.outcome === 'dropped') return { line: `Not passed on: “${cut(look.text ?? '', 50)}”`, sub: sub(look.why, searched), quiet: false }
  if (look.outcome === 'failed') return { line: 'Could not look', sub: sub(look.why), quiet: false }
  return { line: 'Nothing to say', sub: sub(searched), quiet: true }
}

/** How a look went, in a few words after its time: "nothing to say", "wrote to you". */
const outcomeWords = (look: ProactiveLook) => (look.outcome === 'said' ? 'wrote to you' : look.outcome === 'dropped' ? 'what it found was not passed on' : look.outcome === 'failed' ? 'could not look' : 'nothing to say')

/** How things stand, under the switch: "Last looked today 09:12 · nothing to say · next look about 17:00". */
export function standing(state: ProactiveState, botName: string, now = Date.now()): string {
  if (!state.on) return ''
  if (state.trouble) return state.trouble
  const last = state.lastLook ? `Last looked ${moment(state.lastLook.at, now)} · ${outcomeWords(state.lastLook)}` : `${botName} has not looked yet`
  // Later today is said by its time alone: "next look about 17:00".
  const next = state.nextLookAt ? ` · next look ${state.nextLookAt <= now ? 'in a moment' : `about ${moment(state.nextLookAt, now).replace(/^today /, '')}`}` : ''
  return `${last}${next}`
}

/** What the last weekly review came to, under How often: "Last week: 9 updates, you took up 6 · staying at 2 looks a day". */
export function reviewed(state: ProactiveState, now = Date.now()): string {
  const { review } = state
  if (!review) return state.on && state.nextReviewAt ? `The first weekly review is ${moment(state.nextReviewAt, now)}.` : ''
  const count = review.total === 0 ? 'no updates' : `${review.total} ${review.total === 1 ? 'update' : 'updates'}, you took up ${review.taken}`
  const pace = review.after > review.before ? `up to ${looksADay(review.after)}` : review.after < review.before ? `down to ${looksADay(review.after)}` : `staying at ${looksADay(review.after)}`
  // A pace the owner set does not follow the review, so nothing is said of it.
  return `Last review, ${moment(review.at, now)}: ${count}${state.pace === 'auto' ? ` · ${pace}` : ''}`
}

/** A date a thing is due, as its bot noted it ("2026-12-05", "2026-12-05T18:30"), in a few words. */
function dueWords(due: string, now: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(due)
  if (!m) return ''
  const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), m[4] ? Number(m[4]) : 12, m[5] ? Number(m[5]) : 0).getTime()
  const days = -daysBetween(at, now)
  const time = m[4] ? ` ${m[4]}:${m[5]}` : ''
  if (days === 0) return `Due today${time}`
  if (days === 1) return `Due tomorrow${time}`
  if (days === -1) return `Was due yesterday${time}`
  const d = new Date(at)
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`
  const day = days > 1 && days < 7 ? DAYS[d.getDay()] : `${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })}${year}`
  return `${days < 0 ? 'Was due' : 'Due'} ${day}${time}`
}

/** What is said under something a bot keeps an eye on: when it is due, when it is looked at again, where it comes from. `soon` is for a date that is close. */
export function thingWords(thing: ProactiveThing, now = Date.now()): { due: string; soon: boolean; rest: string } {
  const due = dueWords(thing.due, now)
  const soon = /^Due (today|tomorrow)|^Was due/.test(due)
  const again = thing.lookAt ? `looks again ${moment(thing.lookAt, now)}` : ''
  const from = thing.since ? `from ${dayAgo(thing.since, now)}` : thing.because.length ? 'from earlier' : 'from its notes'
  const rest = [thing.note, again, from].filter(Boolean).join(' · ')
  return { due, soon, rest: due ? rest : upper(rest) }
}
