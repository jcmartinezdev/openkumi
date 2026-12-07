// Proactive updates as their owner meets them in the apps: the line over a message a bot wrote
// unasked, and what a bot's settings show of its looks (when it looked, what it keeps an eye on,
// how its updates were taken). The words are the same in every app.
import { useEffect, useState } from 'react'
import type { Bot, Item, ProactiveLook, ProactiveMark, ProactivePace, ProactiveState, ProactiveThing, ProactiveVerdict } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'
import { moment, momentFromToday } from './automations'
import { api, useStore } from './store'

const path = (botId: string, rest = '') => `/api/bots/${encodeURIComponent(botId)}/proactive${rest}`

/** What a bot's proactive updates are called, wherever they are named. */
export const PROACTIVE = t('Proactive updates')
/** What stands over one, in the conversation. */
export const PROACTIVE_UPDATE = t('Proactive update')

/** What they are, said under the switch. */
export const aboutProactive = (botName: string) =>
  t('{bot} looks over your conversation and its notes on its own, and writes to you when something is worth your attention: a deadline coming up, something left unfinished, news on something you asked about.', { bot: botName })

/** That a look changes nothing, said at the foot of their box. */
export const ONLY_READS = t('It only reads; it changes nothing.')

/** What they are in a line, for the foot of their box on a phone. */
export const proactiveInShort = (botName: string) => t('{bot} writes when something needs you. It only reads; it changes nothing.', { bot: botName })

/** What Automatic does, said under How often. */
export const ABOUT_PACE = t('Automatic starts at twice a day and adjusts once a week to how you take the updates.')

/** What Automatic does, in full: said with the last weekly review. */
export const ABOUT_AUTOMATIC = (botName: string) =>
  t('Automatic starts at twice a day. Once a week {bot} looks at which updates you picked up and which you passed over, then looks a little more often, a little less often, or as often as before.', { bot: botName })

/** What the list of what a bot keeps an eye on is, said at its foot. */
export const aboutThings = (botName: string) => t('What {bot} has noted to come back to. It raises each one when it is due.', { bot: botName })

/** The names of the two pages behind a bot's Proactive updates. */
export const THINGS = t('Keeping an eye on')
export const LOOKS = t('Recent looks')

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
export const looksADay = (pace: number) => (pace === 0.5 ? t('a look every other day') : t('{pace, plural, one {# look a day} other {# looks a day}}', { pace }))

const PACE_WORDS: Record<string, string> = { '0.5': t('Every other day'), '1': t('Once a day'), '2': t('Twice a day'), '3': t('3 times a day'), '4': t('4 times a day') }

/** The choices under How often. Automatic says where it stands: "Automatic · twice a day". */
export function paceOptions(current: number | undefined): [ProactivePace, string][] {
  const automatic = current === undefined ? t('Automatic') : t('Automatic · {pace}', { pace: PACE_WORDS[String(current)]?.toLowerCase() ?? looksADay(current) })
  return [['auto', automatic], [0.5, PACE_WORDS['0.5']], [1, PACE_WORDS['1']], [2, PACE_WORDS['2']], [3, PACE_WORDS['3']], [4, PACE_WORDS['4']]]
}

// ---- when

/** A day of the week by its name: "Tuesday". */
const weekday = (d: Date) => d.toLocaleDateString(locale('en-GB'), { weekday: 'long' })
/** A day by its date: "26 Nov", "5 Jan 2027" in another year. */
const dateOf = (d: Date, now: number) => `${d.getDate()} ${d.toLocaleString(locale('en-GB'), { month: 'short' })}${d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`}`
const daysBetween = (time: number, now: number) => Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000)

/** A day gone by, as a few words after "from": "earlier today", "yesterday", "Tuesday", "26 Nov". */
export function dayAgo(time: number, now = Date.now()): string {
  const days = daysBetween(time, now)
  if (days <= 0) return t('earlier today')
  if (days === 1) return t('yesterday')
  const d = new Date(time)
  return days < 7 ? weekday(d) : dateOf(d, now)
}

/** Where something comes from, by the day: "from earlier today", "from yesterday", "from Tuesday", "from 26 Nov". */
function fromDay(time: number, now: number): string {
  const days = daysBetween(time, now)
  if (days <= 0) return t('from earlier today')
  if (days === 1) return t('from yesterday')
  return t('from {day}', { day: dayAgo(time, now) })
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
  return { text: written === undefined ? t('from earlier') : fromDay(written, now), itemId }
}

/** When each message of what an app holds of a conversation was written, by its id. */
export const writtenAt = (items: Item[] | undefined) => {
  const times = new Map((items ?? []).map((item) => [item.id, item.createdAt]))
  return (itemId: number) => times.get(itemId)
}

// ---- what the settings say

const cut = (text: string, most = 70) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text)
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const VERDICTS: Record<ProactiveVerdict, string> = { taken_up: t('You took it up'), passed_over: t('You passed over it'), pushed_back: t('You did not want it'), unread: t('You had not read it') }
/** How an update was taken, as a weekly review read it. */
export const verdictWords = (verdict: ProactiveVerdict) => VERDICTS[verdict]

/** One look in a line, and what there is to add under it. */
export function lookWords(look: ProactiveLook): { line: string; sub: string; quiet: boolean } {
  const searched = look.searches ? t('{count, plural, one {Looked up # thing} other {Looked up # things}}', { count: look.searches }) : ''
  const sub = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ')
  if (look.outcome === 'said') return { line: t('Wrote: “{text}”', { text: cut(look.text ?? '') }), sub: sub(searched, look.verdict && VERDICTS[look.verdict]), quiet: false }
  if (look.outcome === 'dropped') return { line: t('Not passed on: “{text}”', { text: cut(look.text ?? '', 50) }), sub: sub(look.why, searched), quiet: false }
  if (look.outcome === 'failed') return { line: t('Could not look'), sub: sub(look.why), quiet: false }
  return { line: t('Nothing to say'), sub: sub(searched), quiet: true }
}

/** How a look went, in a few words after its time: "nothing to say", "wrote to you". */
const outcomeWords = (look: ProactiveLook) => (look.outcome === 'said' ? t('wrote to you') : look.outcome === 'dropped' ? t('what it found was not passed on') : look.outcome === 'failed' ? t('could not look') : t('nothing to say'))

/** How things stand, under the switch: "Last looked today 09:12 · nothing to say · next look about 17:00". */
export function standing(state: ProactiveState, botName: string, now = Date.now()): string {
  if (!state.on) return ''
  if (state.trouble) return state.trouble
  const last = state.lastLook ? t('Last looked {when} · {outcome}', { when: moment(state.lastLook.at, now), outcome: outcomeWords(state.lastLook) }) : t('{bot} has not looked yet', { bot: botName })
  // Later today is said by its time alone: "next look about 17:00".
  const next = !state.nextLookAt ? '' : state.nextLookAt <= now ? t('next look in a moment') : t('next look about {when}', { when: momentFromToday(state.nextLookAt, now) })
  return next ? `${last} · ${next}` : last
}

/** What the last weekly review came to, under How often: "Last week: 9 updates, you took up 6 · staying at 2 looks a day". */
export function reviewed(state: ProactiveState, now = Date.now()): string {
  const { review } = state
  if (!review) return state.on && state.nextReviewAt ? t('The first weekly review is {when}.', { when: moment(state.nextReviewAt, now) }) : ''
  const count = t('{total, plural, =0 {no updates} one {# update, you took up {taken}} other {# updates, you took up {taken}}}', { total: review.total, taken: review.taken })
  const looks = looksADay(review.after)
  const pace = review.after > review.before ? t('up to {pace}', { pace: looks }) : review.after < review.before ? t('down to {pace}', { pace: looks }) : t('staying at {pace}', { pace: looks })
  // A pace the owner set does not follow the review, so nothing is said of it.
  const when = moment(review.at, now)
  return state.pace === 'auto' ? t('Last review, {when}: {count} · {pace}', { when, count, pace }) : t('Last review, {when}: {count}', { when, count })
}

/** When a thing is due, as its bot noted it ("2026-12-05", "2026-12-05T18:30"): the moment (noon when no time is given), and the time if one is. */
function dueOf(due: string): { at: number; time: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(due)
  if (!m) return null
  const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), m[4] ? Number(m[4]) : 12, m[5] ? Number(m[5]) : 0).getTime()
  return { at, time: m[4] ? `${m[4]}:${m[5]}` : '' }
}

/** A date a thing is due, as its bot noted it, in a few words; `soon` for today, tomorrow, or a date gone by. */
function dueWords(due: string, now: number): { text: string; soon: boolean } {
  const parsed = dueOf(due)
  if (!parsed) return { text: '', soon: false }
  const { at, time } = parsed
  const days = -daysBetween(at, now)
  const soon = days <= 1
  if (days === 0) return { text: time ? t('Due today {time}', { time }) : t('Due today'), soon }
  if (days === 1) return { text: time ? t('Due tomorrow {time}', { time }) : t('Due tomorrow'), soon }
  if (days === -1) return { text: time ? t('Was due yesterday {time}', { time }) : t('Was due yesterday'), soon }
  const d = new Date(at)
  const day = days > 1 && days < 7 ? weekday(d) : dateOf(d, now)
  if (days < 0) return { text: time ? t('Was due {day} {time}', { day, time }) : t('Was due {day}', { day }), soon }
  return { text: time ? t('Due {day} {time}', { day, time }) : t('Due {day}', { day }), soon }
}

// ---- the pages behind the rows

const WEEK = 7 * 86_400_000

/** When a thing comes up next: the sooner of when it is due and when the bot looks at it again (it may raise it then). */
const nextOf = (thing: ProactiveThing) => Math.min(dueOf(thing.due)?.at ?? Infinity, thing.lookAt ?? Infinity)

/**
 * What a bot keeps an eye on, in two groups: what comes up within a week (or is already due), and
 * the rest. Each is soonest first; a group with nothing in it is left out.
 */
export function thingGroups(things: ProactiveThing[], now = Date.now()): { title: string; things: ProactiveThing[] }[] {
  const sorted = [...things].sort((a, b) => nextOf(a) - nextOf(b) || a.createdAt - b.createdAt)
  const soon = sorted.filter((thing) => nextOf(thing) <= now + WEEK)
  const later = sorted.filter((thing) => nextOf(thing) > now + WEEK)
  return [
    ...(soon.length ? [{ title: t('Coming up'), things: soon }] : []),
    ...(later.length ? [{ title: t('Later'), things: later }] : []),
  ]
}

/** Something a bot keeps an eye on, in a line under its title: when it is due (or looked at again), and where it comes from. `soon` is for a date that is close. */
export function thingLine(thing: ProactiveThing, now = Date.now()): { when: string; soon: boolean; from: string } {
  const due = dueWords(thing.due, now)
  const when = due.text || (thing.lookAt ? t('Looks again {when}', { when: moment(thing.lookAt, now) }) : '')
  const from = thing.since ? fromDay(thing.since, now) : thing.because.length ? t('from earlier') : t('from its notes')
  return { when, soon: due.soon, from }
}

/** Something a bot keeps an eye on, in full, for its own page: when it is due, when the bot looks again, and where it was noted. */
export function thingFacts(thing: ProactiveThing, now = Date.now()): { due: string; soon: boolean; again: string; noted: string } {
  const parsed = dueOf(thing.due)
  const d = parsed && new Date(parsed.at)
  const due = d ? upper(`${weekday(d)} ${dateOf(d, now)}${parsed.time ? `, ${parsed.time}` : ''}`) : ''
  // When, for something from the conversation ("Go to the message" shows where); its notes, for the rest.
  const noted = thing.since ? upper(dayAgo(thing.since, now)) : thing.because.length ? t('In your conversation') : t('In its notes')
  return { due, soon: thingLine(thing, now).soon, again: thing.lookAt ? upper(moment(thing.lookAt, now)) : '', noted }
}

/** A bot's looks by the day they were taken: "Today", "Yesterday", "Tuesday", "26 Nov". */
export function looksByDay(looks: ProactiveLook[], now = Date.now()): { day: string; looks: ProactiveLook[] }[] {
  const groups: { day: string; looks: ProactiveLook[] }[] = []
  for (const look of looks) {
    const days = daysBetween(look.at, now)
    const d = new Date(look.at)
    const day = days <= 0 ? t('Today') : days === 1 ? t('Yesterday') : days < 7 ? upper(weekday(d)) : dateOf(d, now)
    if (groups.at(-1)?.day === day) groups.at(-1)!.looks.push(look)
    else groups.push({ day, looks: [look] })
  }
  return groups
}

/** The last weekly review, as the page of looks heads it: what it did to the pace, and how that week's updates were taken. Null before the first. */
export function reviewHeading(state: ProactiveState, now = Date.now()): { title: string; sub: string } | null {
  const { review } = state
  if (!review) return null
  // A pace the owner set does not follow the review.
  const pace = looksADay(review.after)
  const title = state.pace !== 'auto' ? t('Kept at the pace you set') : review.after > review.before ? t('Up to {pace}', { pace }) : review.after < review.before ? t('Down to {pace}', { pace }) : t('Staying at {pace}', { pace })
  const taken = t('{total, plural, =0 {no updates that week} one {you took up {taken} of # update} other {you took up {taken} of # updates}}', { total: review.total, taken: review.taken })
  return { title, sub: `${upper(moment(review.at, now))} · ${taken}` }
}
