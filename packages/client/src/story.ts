// The story of a month with your bots, which the phone tells a page at a time (apps/mobile/app/story.tsx):
// who did the most, who asked whom for help, when you wrote most. Here is what is in it: which
// month, which pages there is enough to fill, and the numbers on them. The app has the words.
//
// It is worked out on the phone from what Stats shows already (the server's team.ts and usage.ts):
// who, when and how much, never what anyone wrote and never what it cost. Those count back from
// today, and every event says when it was, so a calendar month is cut out of them here, and a
// server from before the story was made tells it too. Only the uses of superpowers come added up:
// those of a month that is over are the uses since it began less the uses since it ended.
//
// Nothing is claimed that is not so: a page with too little to go by, or with two in the first
// place, is left out, and a month with too few pages has no story.
import { useEffect, useState } from 'react'
import type { Team, TeamBot, TeamEvent, Usage } from '@openkumi/shared'
import { api, useStore } from './store'
import { mainOf, tally } from './team'

const DAY = 864e5
/** A story needs as many things that happened, and as many pages with something to tell. */
const ENOUGH = { events: 20, pages: 3 }
/** How long a month still under way, or one begun partway, has to have gone on for. */
const LONG_ENOUGH = 7 * DAY

// ---- months, on this device's calendar

export interface Month {
  /** "2026-12", as the days of the usage page begin. */
  key: string
  /** Its first moment, and the first of the month after. */
  start: number
  end: number
  days: number
}

/** The month `at` is in, or the one so many before it. */
export function monthAt(at: number, before = 0): Month {
  const now = new Date(at)
  const first = new Date(now.getFullYear(), now.getMonth() - before, 1)
  const next = new Date(first.getFullYear(), first.getMonth() + 1, 1)
  return {
    key: `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`,
    start: first.getTime(),
    end: next.getTime(),
    days: new Date(next.getTime() - 1).getDate(),
  }
}

/** How many days of the calendar there are from `start` to today, both counted: what the server is asked for. */
export function daysSince(start: number, now: number): number {
  const date = (at: number) => {
    const d = new Date(at)
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  }
  return Math.round((date(now) - date(start)) / DAY) + 1
}

// ---- what a story has in it

/** One of several counted side by side: a bot, a superpower or a model, by its id. */
export interface Count {
  id: string
  count: number
}

export type Page =
  /** Everyone, the busiest first. */
  | { kind: 'cover'; bots: string[] }
  /** The bot that was given the most to do (messages from you and from other bots, calls, automation runs), and those after it. */
  | { kind: 'most'; top: Count; all: Count[] }
  /** The bot that asked another for help most often, and how often others did. */
  | { kind: 'asked'; from: string; to: string; count: number; all: { from: string; to: string; count: number }[] }
  /** Automation runs, by the day of the month, and the bot that had the most, if one had. */
  | { kind: 'runs'; count: number; days: number[]; top?: Count }
  /** The hour of the day you wrote and called most in, out of all 24. */
  | { kind: 'hour'; hour: number; count: number; hours: number[] }
  /** The day the most happened on, out of all of the month's. */
  | { kind: 'day'; at: number; count: number; days: number[] }
  /** The superpower used most. `atLeast` when a little of it cannot be told from what came after the month. */
  | { kind: 'power'; id: string; name: string; count: number; atLeast: boolean; all: (Count & { name: string })[] }
  /** The bots that joined, in the order they did. */
  | { kind: 'joined'; bots: { id: string; at: number }[] }
  /** The model that used the most of the tokens, and every model's share of them, out of 100. */
  | { kind: 'model'; share: number; top: { provider: string; model: string }; all: { provider: string; model: string; share: number }[] }

export interface Story {
  month: Month
  /** The month is not over: it tells of it so far. */
  soFar: boolean
  /** When it all began, if that was partway through the month. */
  began: number | null
  bots: TeamBot[]
  pages: Page[]
  /** For the card to share: the bots on the team, what you wrote to them, what they wrote to each other, and automation runs. */
  totals: { bots: number; mine: number; messages: number; runs: number }
}

/** What the server is asked for: everything since the last month began, and since this one did. */
export interface Told {
  since: Team
  lately: Team
  /** What the models used since the last month began; null when it could not be had. */
  usage: Usage | null
}

const byCount = (counts: Record<string, number>): Count[] => Object.entries(counts).map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
/** The first of them, when nothing else has as many. */
const ahead = <T extends { count: number }>(all: T[]): T | undefined => (all[0] && all[0].count > (all[1]?.count ?? 0) ? all[0] : undefined)

/** The last month that is over, or, when that has too little to tell, this month so far; null when there is no story yet. */
export function storyOf(told: Told, now: number): Story | null {
  return tell(told, monthAt(now, 1), now) ?? tell(told, monthAt(now), now)
}

function tell({ since, lately, usage }: Told, month: Month, now: number): Story | null {
  const soFar = now < month.end
  const events = since.events.filter((event) => event.at >= month.start && event.at < month.end)
  // A bot made again since (moved to another computer, say) was there from when it first did something.
  const first = new Map<string, number>()
  for (const event of since.events) for (const id of idsIn(event)) if (!first.has(id)) first.set(id, event.at)
  const joined = (bot: TeamBot) => Math.min(bot.joined, first.get(bot.id) ?? Infinity)
  const bots = since.bots.filter((bot) => (bot.gone ? events.some((event) => idsIn(event).includes(bot.id)) : joined(bot) < month.end))
  const beginning = Math.min(...bots.map(joined), ...events.slice(0, 1).map((event) => event.at))
  const began = beginning >= month.start + DAY ? beginning : null
  if (events.length < ENOUGH.events || Math.min(now, month.end) - (began ?? month.start) < LONG_ENOUGH) return null

  const s = tally(events)
  const sum = (...counts: Record<string, number>[]) => {
    const all: Record<string, number> = Object.create(null)
    for (const one of counts) for (const [id, n] of Object.entries(one)) all[id] = (all[id] ?? 0) + n
    return all
  }
  const pages: Page[] = []

  const work = byCount(sum(s.mine, s.got, s.calls, s.runs))
  const hardest = ahead(work)
  if (hardest && work.length > 1) pages.push({ kind: 'most', top: hardest, all: work })

  const asked = new Map<string, number>()
  for (const event of events) if (event.kind === 'message' && event.ask) asked.set(`${event.from} ${event.to}`, (asked.get(`${event.from} ${event.to}`) ?? 0) + 1)
  const asks = byCount(Object.fromEntries(asked)).map(({ id, count }) => ({ from: id.split(' ')[0], to: id.split(' ')[1], count }))
  const helped = ahead(asks)
  if (helped && helped.count >= 3) pages.push({ kind: 'asked', ...helped, all: asks })

  const daily = (counts: (event: TeamEvent) => boolean) => {
    const days = Array.from({ length: month.days }, () => 0)
    for (const event of events) if (counts(event)) days[new Date(event.at).getDate() - 1]++
    return days
  }
  if (s.totals.runs >= 5) pages.push({ kind: 'runs', count: s.totals.runs, days: daily((event) => event.kind === 'run'), top: Object.keys(s.runs).length > 1 ? ahead(byCount(s.runs)) : undefined })

  const hours = Array.from({ length: 24 }, () => 0)
  for (const event of events) if (event.kind === 'mine' || event.kind === 'call') hours[new Date(event.at).getHours()]++
  const hour = ahead(hours.map((count, at) => ({ at, count })).sort((a, b) => b.count - a.count))
  if (hour && s.totals.mine + s.totals.calls >= 10 && hour.count >= 3) pages.push({ kind: 'hour', hour: hour.at, count: hour.count, hours })

  const days = daily((event) => event.kind !== 'helper')
  const day = ahead(days.map((count, at) => ({ at, count })).sort((a, b) => b.count - a.count))
  if (day && days.filter(Boolean).length >= 5) {
    const start = new Date(month.start)
    pages.push({ kind: 'day', at: new Date(start.getFullYear(), start.getMonth(), day.at + 1).getTime(), count: day.count, days })
  }

  const power = soFar ? powersOf(lately, null, month) : powersOf(since, lately, month)
  if (power) pages.push(power)

  // Who came first is who the others joined; a bot that was at work before it was made was made again.
  const main = mainOf(since)?.id
  const fresh = bots.filter((bot) => !bot.gone && bot.id !== main && bot.joined >= month.start && joined(bot) >= bot.joined).sort((a, b) => a.joined - b.joined)
  if (fresh.length) pages.push({ kind: 'joined', bots: fresh.map((bot) => ({ id: bot.id, at: bot.joined })) })

  // What was used before the counting began is not known, so it has to have begun with the month. And it is
  // counted by the day on the computer's calendar, whose month has to begin when this device's does.
  const same = (soFar ? lately : since).from === month.start
  const model = same && usage?.since && usage.since < (began ?? month.start) + DAY ? modelsOf(usage, month) : null
  if (model) pages.push(model)

  if (pages.length < ENOUGH.pages) return null
  const here = bots.filter((bot) => !bot.gone)
  const rank = new Map(work.map(({ id }, i) => [id, i]))
  const cover = here.map((bot) => bot.id).sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity) || 0)
  return {
    month,
    soFar,
    began,
    bots: since.bots,
    pages: [{ kind: 'cover', bots: cover }, ...pages],
    totals: { bots: here.length, mine: s.totals.mine, messages: s.totals.messages, runs: s.totals.runs },
  }
}

/** The bots an event is about. */
function idsIn(event: TeamEvent): string[] {
  const ids: string[] = []
  if ('from' in event) ids.push(event.from)
  if ('to' in event) ids.push(event.to)
  if ('bot' in event) ids.push(event.bot)
  return ids
}

/**
 * The superpower used most in a month: the uses `since` it began, less those in `after` it, if it is
 * over. They come added up for the days asked for, so it is only told when those days begin with the
 * month. On the first of a month the server counts the last 24 hours instead of today, a few hours
 * of the month before among them; what is left is then the least it can have been.
 */
function powersOf(since: Team, after: Team | null, month: Month): Page | null {
  if (since.from !== month.start || (after && (after.from > month.end || after.from <= month.start))) return null
  // The browser and the web are no superpowers, and come without a name.
  const named = (team: Team) => team.powers.filter((p) => p.name)
  const names = new Map(named(since).map((p) => [p.power, p.name!]))
  const adding = (team: Team) => {
    const all: Record<string, number> = Object.create(null)
    for (const { power, uses } of named(team)) all[power] = (all[power] ?? 0) + uses
    return all
  }
  const upTo = adding(since)
  const later = after ? adding(after) : {}
  const all = byCount(upTo)
    .map(({ id, count }) => ({ id, name: names.get(id)!, count: count - (later[id] ?? 0) }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
  const top = all[0]
  const exact = !after || after.from === month.end
  // First for certain: even the most any other can have been is less.
  const rivals = Object.entries(upTo).filter(([id]) => id !== top?.id).map(([id, count]) => (exact ? count - (later[id] ?? 0) : count))
  if (!top || top.count < 5 || rivals.some((count) => count >= top.count)) return null
  // The others are only put beside it when theirs is known as well.
  const known = exact || all.every(({ id }) => !later[id])
  return { kind: 'power', id: top.id, name: top.name, count: top.count, atLeast: !exact && !!later[top.id], all: known ? all : [] }
}

/** The model most of a month's tokens went through, when there was more than one. */
function modelsOf(usage: Usage, month: Month): Page | null {
  const models = new Map<string, { provider: string; model: string; count: number }>()
  for (const row of usage.rows) {
    if (!usage.starts[row.at]?.startsWith(month.key)) continue
    const key = `${row.provider}\n${row.model}`
    const had = models.get(key) ?? { provider: row.provider, model: row.model, count: 0 }
    models.set(key, { ...had, count: had.count + row.input + row.output })
  }
  const all = [...models.values()].filter((m) => m.count > 0).sort((a, b) => b.count - a.count)
  const top = ahead(all)
  // "default" is what a provider that does not say is down as: no name to tell.
  if (!top || all.length < 2 || top.model === 'default') return null
  const whole = all.reduce((sum, m) => sum + m.count, 0)
  // Not all of it while another had some.
  const share = (count: number) => Math.min(99, Math.round((count / whole) * 100))
  return { kind: 'model', share: share(top.count), top: { provider: top.provider, model: top.model }, all: all.map(({ provider, model, count }) => ({ provider, model, share: share(count) })) }
}

// ---- fetching

async function fetchTold(now: number): Promise<Told> {
  const start = monthAt(now, 1).start
  const ask = (days: number) => api<Team>('GET', `/api/team?days=${days}`)
  const days = daysSince(start, now)
  const [since, lately, usage] = await Promise.all([
    ask(days),
    ask(daysSince(monthAt(now).start, now)),
    // A server that cannot say what was used still has the rest to tell.
    api<Usage>('GET', `/api/usage?days=${days}`).catch(() => null),
  ])
  // The computer's calendar can be a day behind the phone's: it is then asked for a day more, so none is missed.
  return { since: since.from > start ? await ask(days + 1) : since, lately, usage }
}

/** The story last worked out, so that opening it from where it is offered shows it at once. */
let kept: { of: string; at: number; story: Promise<Story | null> } | null = null
const FRESH = 10 * 60_000

/** The story there is to tell now: undefined until it is known, null when there is none (too little to tell, or a server too old to say). Not asked for while `wanted` is false. */
export function useStory(wanted = true): Story | null | undefined {
  const connected = useStore((s) => s.connected)
  const database = useStore((s) => s.database)
  const [story, setStory] = useState<Story | null | undefined>(undefined)
  useEffect(() => {
    if (!wanted || !connected) return
    const now = Date.now()
    const of = `${database} ${new Date(now).toDateString()}`
    if (kept?.of !== of || now - kept.at > FRESH) kept = { of, at: now, story: fetchTold(now).then((told) => storyOf(told, now)) }
    const mine = kept
    let gone = false
    mine.story.then(
      (found) => gone || setStory(found),
      () => {
        if (kept === mine) kept = null
        if (!gone) setStory((had) => had ?? null)
      },
    )
    return () => void (gone = true)
  }, [wanted, connected, database])
  return story
}

/** Whether a month that is over is new enough to be pointed at: in the first week of the next one. */
export const isNews = (story: Story, now = Date.now()) => !story.soFar && now - story.month.end < 7 * DAY
