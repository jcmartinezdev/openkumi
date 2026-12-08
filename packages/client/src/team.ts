// What the Team View of both apps shares (Stats › Team View): fetching how the owner and their bots
// worked together (the server's team.ts), where each of them stands in the picture, the lines
// between them and how thick, the order a replay plays things in, what moves when nothing new is
// happening, and the fun facts. The pages only draw and move things.
//
// The picture is a drawing 1000 wide and 600 high: the main assistant in the middle with the owner
// under it, and the other bots on a ring around them, neighbours being the bots that write to each
// other most. A line joins any two who wrote to each other, thicker the more they did.
import { useEffect, useRef, useState } from 'react'
import type { Team, TeamBot, TeamEvent } from '@openkumi/shared'
import { locale, t } from '@openkumi/shared/i18n'
import { ApiError, api, useStore } from './store'

/** The owner, where the picture has a bot's id. No bot's id begins with a dash. */
export const YOU = '-you'
/** The size of the drawing everything is placed on: wide on a computer, tall on a phone. */
export const STAGE = { width: 1000, height: 600 }
export const SHAPES = {
  wide: { ...STAGE, centre: { x: 500, y: 300 }, ring: { rx: 405, ry: 212 }, main: { x: 500, y: 244 }, owner: { x: 500, y: 396 } },
  tall: { width: 600, height: 760, centre: { x: 300, y: 386 }, ring: { rx: 222, ry: 312 }, main: { x: 300, y: 318 }, owner: { x: 300, y: 462 } },
}
export type Shape = keyof typeof SHAPES

// ---- fetching

export interface FetchedTeam {
  team: Team | null
  error: string
  busy: boolean
  /** What happened since the last answer, for a page to show as it arrives. */
  fresh: TeamEvent[]
  /** Asks again. */
  refresh: () => void
}

/**
 * How the owner and their bots worked together over the last `days` days. Fetched when the page
 * opens, when the range changes, when the connection comes back, whenever a bot starts or finishes
 * working, and when a call starts or ends (one with nothing to go over after it starts no work),
 * which is when something new may have happened.
 */
export function useTeam(days: number): FetchedTeam {
  const connected = useStore((s) => s.connected)
  const working = useStore((s) => s.threads.filter((thread) => thread.status === 'running').length)
  const calling = useStore((s) => s.call?.id ?? '')
  const [state, setState] = useState<Omit<FetchedTeam, 'refresh'>>({ team: null, error: '', busy: false, fresh: [] })
  const [again, setAgain] = useState(0)
  /** Counts the requests, so that an answer to one made before the last is dropped. */
  const asked = useRef(0)
  const shown = useRef<{ days: number; to: number } | null>(null)

  useEffect(() => {
    if (!connected) return
    const mine = ++asked.current
    setState((s) => ({ ...s, busy: true }))
    api<Team>('GET', `/api/team?days=${days}`).then(
      (team) => {
        if (mine !== asked.current) return
        const before = shown.current
        // Only what is new to the same stretch of time is news; a different stretch is a new picture.
        const fresh = before && before.days === days ? team.events.filter((event) => event.at > before.to) : []
        shown.current = { days, to: team.to }
        setState({ team, error: '', busy: false, fresh })
      },
      (e: Error) => {
        if (mine !== asked.current) return
        // A server from before Team View has no such address.
        const error = e instanceof ApiError && e.status === 404 ? t('The OpenKumi on that computer is an older version, which cannot show your team yet. Update it to see it here.') : e.message
        setState((s) => ({ ...s, error, busy: false, fresh: [] }))
      },
    )
  }, [days, connected, working, calling, again])

  return { ...state, refresh: () => setAgain((n) => n + 1) }
}

// ---- who is who

/** The main assistant: the first bot there is. */
export const mainOf = (team: Team): TeamBot | undefined => team.bots.find((bot) => !bot.gone)

/** The bots and the owner an event is between, the one it comes from first. */
export function endsOf(event: TeamEvent): [string, string] | null {
  switch (event.kind) {
    case 'message':
      return [event.from, event.to]
    case 'mine':
      return [YOU, event.to]
    case 'question':
      return [event.from, YOU]
    case 'call':
      return [YOU, event.bot]
    default:
      return null
  }
}

/** The one a run, a subagent or a call is about. */
export const botOf = (event: TeamEvent): string | null => (event.kind === 'run' || event.kind === 'helper' || event.kind === 'call' ? event.bot : null)

/** The line two are on, the same whichever way round: their ids with a space between, as no id has one. */
export const pairOf = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`)
/** The two on a line. */
export const onLine = (key: string) => key.split(' ') as [string, string]

// ---- adding up

export interface Tally {
  /** Messages and calls along each line (pairOf). */
  lines: Record<string, number>
  /** Messages each bot wrote to other bots, and got from them. */
  sent: Record<string, number>
  got: Record<string, number>
  /** Questions each bot asked other bots, wanting a reply. */
  asked: Record<string, number>
  /** What the owner wrote to each bot, called it, and was asked by it. */
  mine: Record<string, number>
  calls: Record<string, number>
  questions: Record<string, number>
  /** Automation runs by bot, and by bot and title together ("bot\ntitle"). */
  runs: Record<string, number>
  byAutomation: Record<string, number>
  helpers: Record<string, number>
  totals: { messages: number; mine: number; calls: number; questions: number; runs: number; helpers: number }
}

const bump = (to: Record<string, number>, key: string, by = 1) => (to[key] = (to[key] ?? 0) + by)
/** A record keyed by ids, with nothing inherited: a bot may be called "constructor". */
const counts = (): Record<string, number> => Object.create(null)

/** Everything in `events`, added up. */
export function tally(events: Iterable<TeamEvent>): Tally {
  const s: Tally = { lines: counts(), sent: counts(), got: counts(), asked: counts(), mine: counts(), calls: counts(), questions: counts(), runs: counts(), byAutomation: counts(), helpers: counts(), totals: { messages: 0, mine: 0, calls: 0, questions: 0, runs: 0, helpers: 0 } }
  for (const event of events) {
    const ends = endsOf(event)
    if (ends) bump(s.lines, pairOf(...ends))
    switch (event.kind) {
      case 'message':
        s.totals.messages++
        bump(s.sent, event.from)
        bump(s.got, event.to)
        if (event.ask) bump(s.asked, event.from)
        break
      case 'mine':
        s.totals.mine++
        bump(s.mine, event.to)
        break
      case 'question':
        s.totals.questions++
        bump(s.questions, event.from)
        break
      case 'call':
        s.totals.calls++
        bump(s.calls, event.bot)
        break
      case 'run':
        s.totals.runs++
        bump(s.runs, event.bot)
        bump(s.byAutomation, `${event.bot}\n${event.title}`)
        break
      case 'helper':
        s.totals.helpers++
        bump(s.helpers, event.bot)
        break
    }
  }
  return s
}

/** All a bot did with the owner and the other bots: what its plate counts. */
export const busyness = (s: Tally, id: string) =>
  id === YOU ? s.totals.mine + s.totals.calls + s.totals.questions : (s.sent[id] ?? 0) + (s.got[id] ?? 0) + (s.mine[id] ?? 0) + (s.calls[id] ?? 0) + (s.questions[id] ?? 0)

/** The key that is counted most, and its count. */
export const most = (counts: Record<string, number>): [string, number] | null => Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? null

// ---- where everyone stands

export interface Spot {
  x: number
  y: number
  /** The width the bot is drawn at, on the drawing. */
  size: number
}

export interface Layout {
  /** The drawing's size. */
  width: number
  height: number
  spots: Record<string, Spot>
  /** The lines to draw, each with its bend: a curve through `c`, from the first of the pair to the second. */
  lines: Record<string, { a: string; b: string; c: { x: number; y: number } }>
}

/** How wide the owner is drawn. */
export const YOU_SIZE = 62

/**
 * Where everyone stands: the main assistant and the owner in the middle, the other bots on a ring,
 * each next to the bot it writes to most among those still to be placed, so lines stay short.
 * `keep` is the ring's order as it was shown: while the same bots are on it, they stay where they
 * are, so nobody jumps about when something new happens.
 */
export function layout(team: Team, s: Tally, keep?: string[], shape: Shape = 'wide'): Layout & { order: string[] } {
  const { width, height, centre: CENTRE, ring: RING, main: MAIN, owner: OWNER } = SHAPES[shape]
  const main = mainOf(team)?.id
  const others = team.bots.filter((bot) => bot.id !== main)
  const weight = (a: string, b: string) => s.lines[pairOf(a, b)] ?? 0
  const activity = (id: string) => busyness(s, id)
  const same = keep && keep.length === others.length && others.every((bot) => keep.includes(bot.id))
  const order: string[] = same ? [...keep] : []
  const left = new Set(same ? [] : others.map((bot) => bot.id))
  const byActivity = () => [...left].sort((a, b) => activity(b) - activity(a) || a.localeCompare(b))
  while (left.size) {
    const last = order.at(-1)
    const linked = last ? byActivity().filter((id) => weight(last, id) > 0).sort((a, b) => weight(last, b) - weight(last, a))[0] : undefined
    const next = linked ?? byActivity()[0]
    order.push(next)
    left.delete(next)
  }
  // Fewer bots, more room each; never more than looks good next to the main assistant.
  const room = (2 * Math.PI * Math.sqrt((RING.rx ** 2 + RING.ry ** 2) / 2)) / Math.max(order.length, 1)
  const cap = Math.max(40, Math.min(124, room * 0.7))
  const sized = (id: string) => Math.min(cap, 60 + 5 * Math.sqrt(activity(id)))
  const spots: Record<string, Spot> = {}
  if (main) spots[main] = { ...MAIN, size: Math.max(84, Math.min(124, 60 + 5 * Math.sqrt(activity(main)))) }
  spots[YOU] = { ...OWNER, size: YOU_SIZE }
  order.forEach((id, i) => {
    // Half a step round from the top, so that no bot stands right over the main assistant or under
    // the owner; one or two bots go to the sides.
    const angle = order.length <= 2 ? (i === 0 ? 0 : Math.PI) : -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / order.length
    spots[id] = { x: CENTRE.x + RING.rx * Math.cos(angle), y: CENTRE.y + RING.ry * Math.sin(angle), size: sized(id) }
  })
  const lines: Layout['lines'] = {}
  for (const key of Object.keys(s.lines)) {
    const [a, b] = onLine(key)
    if (!spots[a] || !spots[b]) continue
    const hub = [a, b].find((id) => id === main || id === YOU)
    const other = hub === a ? b : a
    lines[key] = { a, b, c: bendOf(CENTRE, spots[a], spots[b], hub ? { from: spots[hub], to: spots[other], owner: hub === YOU, middle: other === main || other === YOU } : null) }
  }
  return { width, height, spots, lines, order }
}

/**
 * Where a line between two bends through. Lines from the middle bend a little, the owner's the
 * other way from the main assistant's, so the two sets keep apart; the one between the owner and
 * the main assistant is straight; a line between two bots on the ring bows outwards, around the middle.
 */
function bendOf(CENTRE: { x: number; y: number }, p: Spot, q: Spot, hub: { from: Spot; to: Spot; owner: boolean; middle: boolean } | null) {
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
  if (!hub) return { x: mid.x + (mid.x - CENTRE.x) * 0.32, y: mid.y + (mid.y - CENTRE.y) * 0.32 }
  if (hub.middle) return mid
  const k = hub.owner ? -0.1 : 0.07
  return { x: mid.x - (hub.to.y - hub.from.y) * k, y: mid.y + (hub.to.x - hub.from.x) * k }
}

/** The point a share `f` of the way along a line from `p` to `q`, bending through `c`. */
export function along(p: { x: number; y: number }, c: { x: number; y: number }, q: { x: number; y: number }, f: number) {
  const u = 1 - f
  return { x: u * u * p.x + 2 * u * f * c.x + f * f * q.x, y: u * u * p.y + 2 * u * f * c.y + f * f * q.y }
}

/** How thick a line is drawn for so many messages; the owner's a little thinner, as there are more of them. */
export const thickness = (count: number, owner: boolean) => (count ? 1.4 + Math.sqrt(count) * (owner ? 1.1 : 1.5) : 0)

// ---- the replay

/** Something that happens in a replay: what happened, or a bot joining or being deleted. */
export type Moment = TeamEvent | { at: number; kind: 'joined' | 'left'; bot: string }

export interface Replay {
  /** What happens, in order, each at `play`: milliseconds into the replay at its usual speed. */
  moments: (Moment & { play: number })[]
  /** The days (or, over a day, the hours) it is told in, each with as long as the others. */
  stretches: { start: number; label: string }[]
  /** How long each stretch takes, and the whole, at the usual speed. */
  each: number
  length: number
  /** The bots on the team from the start; the others join on the way. */
  first: Set<string>
}

/**
 * The replay of a stretch of time. It tells a story rather than keeping time: every day (every
 * hour, over a day) gets as long as the others, and what happened in it is spread evenly over
 * that, in order. A month takes under a minute.
 */
export function replay(team: Team): Replay {
  const hourly = team.to - team.from <= 25 * 3600e3
  const stretches: Replay['stretches'] = []
  const day = new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short' })
  const hour = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' })
  if (hourly) {
    for (let at = Math.floor(team.from / 3600e3) * 3600e3; at < team.to; at += 3600e3) stretches.push({ start: at, label: hour.format(at) })
  } else {
    const first = new Date(team.from)
    for (let d = new Date(first.getFullYear(), first.getMonth(), first.getDate()); d.getTime() < team.to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      stretches.push({ start: d.getTime(), label: day.format(d) })
    }
  }
  const each = Math.max(600, Math.min(4000, 48_000 / Math.max(stretches.length, 1)))
  const last = new Map<string, number>()
  const seen = new Map<string, number>()
  for (const event of team.events) {
    for (const id of [...(endsOf(event) ?? []), botOf(event)]) {
      if (!id) continue
      last.set(id, event.at)
      if (!seen.has(id)) seen.set(id, event.at)
    }
  }
  // A bot joins when it was made, or when it first did something, if that was before (its folder was made again since).
  const joined = (bot: TeamBot) => Math.min(bot.joined, (seen.get(bot.id) ?? Infinity) - 1)
  const first = new Set(team.bots.filter((bot) => joined(bot) <= team.from).map((bot) => bot.id))
  const moments: Moment[] = [
    ...team.events,
    ...team.bots.filter((bot) => !first.has(bot.id)).map((bot) => ({ at: joined(bot), kind: 'joined' as const, bot: bot.id })),
    // A deleted bot leaves after the last thing it took part in.
    ...team.bots.filter((bot) => bot.gone).map((bot) => ({ at: (last.get(bot.id) ?? team.from) + 1, kind: 'left' as const, bot: bot.id })),
  ].sort((a, b) => a.at - b.at)
  const into = (at: number) => {
    let i = stretches.length - 1
    while (i > 0 && stretches[i].start > at) i--
    return Math.max(0, i)
  }
  const groups = stretches.map(() => [] as Moment[])
  for (const moment of moments) groups[into(moment.at)].push(moment)
  const timed = groups.flatMap((group, i) => group.map((moment, n) => ({ ...moment, play: i * each + ((n + 0.5) / group.length) * each * 0.94 })))
  return { moments: timed, stretches, each, length: stretches.length * each, first }
}

/** Who is on the team at a point of a replay: bots join when they were made and leave when deleted. */
export function presentAt({ moments, first }: Replay, play: number): { here: Set<string>; left: Set<string> } {
  const here = new Set(first)
  const left = new Set<string>()
  for (const moment of moments) {
    if (moment.play > play) break
    if (moment.kind === 'joined') here.add(moment.bot)
    if (moment.kind === 'left') left.add(moment.bot)
  }
  return { here, left }
}

/**
 * What moves while nothing new is happening: what really happened, drawn from at random among the
 * bots still on the team, so each line moves about as often as those two really write. Half the
 * automation runs are left out, so their clocks do not crowd out the rest.
 */
export function pool(team: Team): TeamEvent[] {
  const gone = new Set(team.bots.filter((bot) => bot.gone).map((bot) => bot.id))
  let runs = 0
  return team.events.filter((event) => {
    const ids = [...(endsOf(event) ?? []), botOf(event)].filter((id): id is string => !!id)
    if (ids.some((id) => gone.has(id))) return false
    return event.kind !== 'run' || runs++ % 2 === 0
  })
}

/** How many things move a second while nothing new is happening, at the usual speed. */
export const PACE = 3.2

/** The speeds a page can play at. */
export const SPEEDS = [1, 2, 4] as const
export type Speed = (typeof SPEEDS)[number]

// ---- fun facts

export interface Fact {
  key: string
  label: string
  title: string
  detail: string
  /** Who it is about, to show their faces: bots' ids, and YOU for the owner. */
  faces: string[]
}

const BUILT_IN = ['browser', 'web-search', 'web-pages']

/** The name of a superpower, or of the browser or the web. */
export function powerName(power: { power: string; name?: string }): string {
  if (power.power === 'browser') return t('Browser')
  if (power.power === 'web-search') return t('Web search')
  if (power.power === 'web-pages') return t('Web pages')
  return power.name ?? power.power
}

/** What stands out about how the team worked: up to nine things, those there is something to say about. */
export function facts(team: Team, s: Tally): Fact[] {
  const name = (id: string) => team.bots.find((bot) => bot.id === id)?.name ?? id
  const out: Fact[] = []
  const pair = most(Object.fromEntries(Object.entries(s.lines).filter(([key]) => !onLine(key).includes(YOU))))
  if (pair) {
    const [a, b] = onLine(pair[0])
    out.push({ key: 'friends', label: t('Best friends'), title: t('{first} & {second}', { first: name(a), second: name(b) }), detail: t('{count, plural, one {# message to each other} other {# messages to each other}}', { count: pair[1] }), faces: [a, b] })
  }
  const favourite = most(s.mine)
  if (favourite) {
    const calls = s.calls[favourite[0]] ?? 0
    out.push({
      key: 'go-to',
      label: t('Your go-to bot'),
      title: name(favourite[0]),
      detail: calls
        ? t('{count, plural, one {# message} other {# messages}} and {calls, plural, one {# call} other {# calls}} from you', { count: favourite[1], calls })
        : t('{count, plural, one {# message from you} other {# messages from you}}', { count: favourite[1] }),
      faces: [YOU, favourite[0]],
    })
  }
  const asker = most(s.questions)
  if (asker) out.push({ key: 'asks-you', label: t('Asks you the most'), title: name(asker[0]), detail: t('{count, plural, one {# question for you} other {# questions for you}}', { count: asker[1] }), faces: [asker[0]] })
  const curious = most(s.asked)
  if (curious) out.push({ key: 'curious', label: t('Most curious'), title: name(curious[0]), detail: t('{count, plural, one {asked other bots # question} other {asked other bots # questions}}', { count: curious[1] }), faces: [curious[0]] })
  const top = (power: string) => team.powers.filter((p) => p.power === power).sort((a, b) => b.uses - a.uses)[0]
  const pilot = top('browser')
  if (pilot) out.push({ key: 'browser', label: t('Browser pilot'), title: name(pilot.bot), detail: t('{count, plural, one {# step in its browser} other {# steps in its browser}}', { count: pilot.uses }), faces: [pilot.bot] })
  const explorer = top('web-search') ?? top('web-pages')
  if (explorer) {
    out.push({
      key: 'web',
      label: t('Web explorer'),
      title: name(explorer.bot),
      detail: explorer.power === 'web-search' ? t('{count, plural, one {searched the web once} other {searched the web # times}}', { count: explorer.uses }) : t('{count, plural, one {read # page on the web} other {read # pages on the web}}', { count: explorer.uses }),
      faces: [explorer.bot],
    })
  }
  const uses = counts()
  for (const p of team.powers) if (!BUILT_IN.includes(p.power)) bump(uses, p.power, p.uses)
  const power = most(uses)
  if (power) {
    const by = top(power[0])
    out.push({ key: 'superpower', label: t('Favourite superpower'), title: powerName(by), detail: t('used {count, plural, one {once} other {# times}}, mostly by {bot}', { count: power[1], bot: name(by.bot) }), faces: [by.bot] })
  }
  const automation = most(s.byAutomation)
  if (automation) {
    const [bot, title] = automation[0].split('\n')
    out.push({ key: 'automation', label: t('Hardest-working automation'), title, detail: t('{bot} · {count, plural, one {ran once} other {ran # times}}', { bot: name(bot), count: automation[1] }), faces: [bot] })
  }
  const main = mainOf(team)?.id
  const newest = team.bots.filter((bot) => !bot.gone && bot.id !== main).sort((a, b) => b.joined - a.joined)[0]
  if (newest) {
    const when = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', ...(new Date(newest.joined).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }).format(newest.joined)
    out.push({ key: 'newest', label: t('Newest on the team'), title: newest.name, detail: t('joined {date}', { date: when }), faces: [newest.id] })
  }
  return out
}
