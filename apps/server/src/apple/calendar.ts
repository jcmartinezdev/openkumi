// Apple Calendar's tools: what a bot sees of its owner's iCloud calendars and what it may change
// there, as the owner set it (PowerSettings). A calendar the bot does not see does not exist for
// it: not its events, not its name. Adding, changing and deleting are actions the owner decides
// about (approvals.ts); the tools say which a call is, and what the owner is shown if they are asked.
import type { CalendarChoice, EventCard, PowerSettings, SuperpowerStatus } from '@openkumi/shared'
import type { CallToolResult } from '@modelcontextprotocol/client'
import type { Plan } from '../approvals.ts'
import type { ServiceTool } from '../mcp.ts'
import type { ToolContext } from '../tools.ts'
import * as dav from './caldav.ts'

/** The service turned the account's password down. */
export const Refused = dav.AuthError

export interface Setup {
  botId: string
  botName: string
  /** The superpower's id and name. */
  id: string
  name: string
  url: string
  account: string
  password: string
  settings: PowerSettings
  report(status: SuperpowerStatus): void
}

/** The account's calendars, as the server has them. */
export async function calendarsOf(url: string, account: string, password: string): Promise<dav.CalendarInfo[]> {
  return (await dav.discover({ url, user: account, password })).calendars.filter((c) => c.events)
}

/** Signs in and looks, which is all a check of the account is. */
export const check = async (url: string, account: string, password: string) => void (await calendarsOf(url, account, password))

/** The names calendars commonly have for the one new events go to, best first. */
const LIKELY_DEFAULT = ['personal', 'home', 'calendar', 'privat', 'persönlich']

/**
 * The settings, with the calendars the account has now. One seen for the first time (on activating)
 * is seen and changed when the service allows it; one that appears later is left out until the
 * owner ticks it. A calendar that is gone goes from the settings.
 */
export function withCalendars(settings: PowerSettings, found: dav.CalendarInfo[]): PowerSettings {
  const before = settings.calendars
  const first = !before?.length
  const calendars: CalendarChoice[] = found.map((c) => {
    const had = before?.find((b) => b.id === c.id)
    const sees = had ? had.sees : first
    return { id: c.id, name: c.name, color: c.color, readOnly: c.readOnly, sees, changes: !c.readOnly && sees && (had ? had.changes : first) }
  })
  const changeable = calendars.filter((c) => c.changes)
  const kept = changeable.find((c) => c.id === settings.newEventsTo)
  const likely = LIKELY_DEFAULT.map((name) => changeable.find((c) => c.name.toLowerCase() === name)).find(Boolean)
  return { ...settings, calendars, newEventsTo: (kept ?? likely ?? changeable[0])?.id, busyOnly: settings.busyOnly ?? false }
}

/** The owner's change to the calendar's own settings, checked against what there is. */
export function changed(now: PowerSettings, patch: Record<string, unknown>, bool: (value: unknown, name: string) => boolean): Partial<PowerSettings> {
  const out: Partial<PowerSettings> = {}
  let calendars = now.calendars ?? []
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'calendars') {
      if (!Array.isArray(value)) throw new Error('calendars is a list.')
      calendars = calendars.map((c) => {
        const given = value.find((v: any) => v?.id === c.id)
        if (!given) return c
        const sees = given.sees === undefined ? c.sees : bool(given.sees, 'sees')
        // A calendar it cannot see it cannot change, nor one the service lets nobody change.
        const changes = !c.readOnly && sees && (given.changes === undefined ? c.changes : bool(given.changes, 'changes'))
        return { ...c, sees, changes }
      })
      out.calendars = calendars
    } else if (key === 'newEventsTo') {
      if (typeof value !== 'string' || !calendars.some((c) => c.id === value && c.changes)) throw new Error('New events go to a calendar the bot can change.')
      out.newEventsTo = value
    } else if (key === 'busyOnly') {
      out.busyOnly = bool(value, 'busyOnly')
    } else throw new Error(`There is no setting “${key}” for a calendar.`)
  }
  // The calendar new events went to may no longer be one the bot changes.
  if (out.calendars && !calendars.some((c) => c.id === (out.newEventsTo ?? now.newEventsTo) && c.changes)) out.newEventsTo = calendars.find((c) => c.changes)?.id
  return out
}

// ---- times, as the owner and the bot read them

const zone = () => dav.zone()
const thisYear = () => new Date().getFullYear()

/** A day, in words ("Thu 3 Dec"), with its year when it is not this one. */
function dayOf(date: Date, utc = false): string {
  const options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', timeZone: utc ? 'UTC' : zone() }
  const year = Number(new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone: utc ? 'UTC' : zone() }).format(date))
  return new Intl.DateTimeFormat('en-GB', year === thisYear() ? options : { ...options, year: 'numeric' }).format(date).replace(',', '')
}
const hourOf = (date: Date) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zone() }).format(date)
const dateOnly = (date: string) => new Date(`${date}T00:00:00Z`)

/** When an event is, in words: "Thu 3 Dec · 13:20–14:00", "Fri 4 Dec · all day". */
export function whenOf(e: { allDay: boolean; start: dav.EventTime; end: dav.EventTime }): string {
  if (e.allDay) {
    const from = dayOf(dateOnly(e.start.date!), true)
    const to = e.end.date && e.end.date !== e.start.date ? dayOf(dateOnly(e.end.date), true) : ''
    return to ? `${from} – ${to} · all day` : `${from} · all day`
  }
  const start = new Date(e.start.at!)
  const end = new Date(e.end.at ?? e.start.at!)
  return dayOf(start) === dayOf(end) ? `${dayOf(start)} · ${hourOf(start)}–${hourOf(end)}` : `${dayOf(start)} ${hourOf(start)} – ${dayOf(end)} ${hourOf(end)}`
}

/** A calendar's colour on a card about one of its events, when it is one an app can draw ("#ff9500"). */
export const colourOf = (calendar: { color?: string }): { color?: string } => (calendar.color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(calendar.color) ? { color: calendar.color } : {})

/** The day an event starts on, as its calendar reads it ("2026-12-03"): in the owner's zone, or the day itself for an all-day event. */
export function startDayOf(e: { allDay: boolean; start: dav.EventTime }): string | undefined {
  if (e.allDay) return e.start.date && DATE.test(e.start.date) ? e.start.date : undefined
  if (!e.start.at) return undefined
  const start = new Date(e.start.at)
  return Number.isNaN(start.getTime()) ? undefined : new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone() }).format(start)
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
/** Why an event whose version the server does not give is not changed: what is changed has to be the version that was read (and shown). */
const UNVERSIONED = 'The calendar server did not say which version of this event it gave, so it cannot be changed or deleted safely.'

/** A time the bot gave: a day ("2026-12-04") for an all-day event, otherwise a time, in the owner's zone unless it says its offset. */
function timeOf(given: unknown, allDay: boolean, what: string): dav.EventTime {
  if (typeof given !== 'string' || !given.trim()) throw new Error(`Give the ${what}.`)
  const text = given.trim()
  if (allDay) {
    const day = text.slice(0, 10)
    if (!DATE.test(day)) throw new Error(`An all-day event's ${what} is a day, like 2026-12-04.`)
    return { date: day }
  }
  if (DATE.test(text)) throw new Error(`The ${what} needs a time, like 2026-12-04T09:00, or set all_day.`)
  return { at: dav.toInstant(text).toISOString() }
}

/** The start or end of a range the bot asks about: a day means its start (or, for the end, its end). */
function rangeEdge(given: unknown, end: boolean): Date | undefined {
  if (typeof given !== 'string' || !given.trim()) return undefined
  const text = given.trim()
  return DATE.test(text) ? dav.toInstant(`${text}T${end ? '23:59:59' : '00:00:00'}`) : dav.toInstant(text)
}

// ---- the tools

const text = (value: string): CallToolResult => ({ content: [{ type: 'text', text: value }] })
const str = (description: string) => ({ type: 'string', description })

export function tools(setup: Setup): ServiceTool[] {
  const { settings, name, botName } = setup
  const account: dav.DavAccount = { url: setup.url, user: setup.account, password: setup.password }
  const calendars = (settings.calendars ?? []).filter((c) => c.sees)
  const changeable = calendars.filter((c) => c.changes)
  const may = (action: string) => settings.actions[action] !== 'never'
  const busyOnly = !!settings.busyOnly
  const toolName = (own: string) => `mcp__${setup.id}__${own}`

  /** Calls the service, and says plainly when it no longer takes the password. */
  async function asking<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work()
    } catch (e) {
      if (e instanceof dav.AuthError) {
        setup.report({ state: 'needs-login', tools: 0 })
        throw new Error(`${name} did not accept its app-specific password. The user activates it again, with a new one, under Superpowers in your settings.`)
      }
      throw e
    }
  }

  /** A calendar the bot named, by its name or id; the one new events go to when it named none. */
  function calendarOf(given: unknown, changing: boolean): CalendarChoice {
    const among = changing ? changeable : calendars
    if (given === undefined || given === null || given === '') {
      const fallback = among.find((c) => c.id === settings.newEventsTo) ?? among[0]
      if (!fallback) throw new Error(changing ? 'The user lets you change none of their calendars.' : 'The user lets you see none of their calendars.')
      return fallback
    }
    const wanted = String(given).trim().toLowerCase()
    const found = among.find((c) => c.id.toLowerCase() === wanted || c.name.toLowerCase() === wanted)
    if (!found) {
      const seen = calendars.find((c) => c.name.toLowerCase() === wanted)
      throw new Error(seen && changing ? `The user does not let you change the calendar “${seen.name}”.` : `There is no calendar “${given}” among those you see: ${calendars.map((c) => c.name).join(', ') || 'none'}.`)
    }
    return found
  }

  /** The event the bot named by its id, in a calendar it may change. */
  function eventOf(given: unknown): { href: string; calendar: CalendarChoice } {
    if (typeof given !== 'string' || !given.trim()) throw new Error('Give the event’s id, as find_events gives it.')
    for (const c of calendars) {
      const base = new URL(c.id)
      let at: URL
      try {
        at = new URL(given.trim(), base)
      } catch {
        continue
      }
      const folder = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`
      // One file right inside the calendar, named plainly: nothing that a server could read as a way into another folder.
      const file = at.pathname.startsWith(folder) ? at.pathname.slice(folder.length) : ''
      if (at.origin === base.origin && file && !/[/\\]|%2f|%5c|%2e%2e|^\.\.?$/i.test(file) && !at.search) {
        if (!c.changes) throw new Error(`The user does not let you change the calendar “${c.name}”.`)
        return { href: at.href, calendar: c }
      }
    }
    throw new Error('There is no such event among the calendars you see. Find it again with find_events.')
  }

  type Shown = { title: string; allDay: boolean; start: dav.EventTime; end: dav.EventTime; location?: string; attendees?: dav.Attendee[]; notes?: string; url?: string; alerts?: number[] }
  /** What else an event has, a line each, as the owner checks it on a card. */
  const detailsOf = (e: Shown) => [
    // Whole, with its own lines: the owner reads what they say yes to.
    ...(e.notes?.trim() ? [`Notes: ${e.notes.trim().slice(0, 4000)}`] : []),
    ...(e.url ? [`Link: ${e.url}`] : []),
    ...(e.alerts?.length ? [`Alerts: ${e.alerts.map((n) => `${n} min`).join(', ')} before`] : []),
  ]
  const cardOf = (e: Shown): EventCard => ({
    title: e.title || '(no title)',
    when: whenOf(e),
    ...(startDayOf(e) ? { day: startDayOf(e) } : {}),
    ...(e.location ? { where: e.location } : {}),
    // Who would be invited, by address: where an invitation goes is what the owner checks.
    ...(e.attendees?.length ? { people: e.attendees.map((a) => (a.name ? `${a.name} <${a.email}>` : a.email)) } : {}),
    ...(detailsOf(e).length ? { details: detailsOf(e) } : {}),
  })

  /** The people the bot invites, as it gave them. */
  function peopleOf(given: unknown): dav.Attendee[] | undefined {
    if (given === undefined) return undefined
    if (!Array.isArray(given)) throw new Error('invite is a list of people, each with an email.')
    return given.map((p) => {
      const email = typeof p === 'string' ? p : p?.email
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error(`“${email}” is not an email address.`)
      return { email: email.trim().toLowerCase(), ...(typeof p?.name === 'string' && p.name.trim() ? { name: p.name.trim() } : {}) }
    })
  }

  /** An event's notes, short enough to be shown whole on the card the owner says yes to. */
  const notesOf = (given: string) => {
    if (given.length > 4000) throw new Error('Notes are at most 4000 characters.')
    return given
  }

  const alertsOf = (given: unknown): number[] | undefined => {
    if (given === undefined) return undefined
    if (!Array.isArray(given) || given.some((n) => typeof n !== 'number' || n < 0 || n > 40_320)) throw new Error('alerts is a list of minutes before the event, like [15].')
    return given.map((n) => Math.round(n))
  }

  const line = (e: dav.CalEvent) => {
    if (busyOnly) return `- ${whenOf(e)} · busy`
    const where = e.location ? ` · at ${e.location}` : ''
    const who = e.attendees.length ? ` · with ${e.attendees.map((a) => a.name || a.email).join(', ')}` : ''
    const which = calendars.find((c) => c.id === e.calendar)?.name ?? ''
    const id = ` · id ${new URL(e.href).pathname}${e.occurrence ? ` (occurrence ${e.occurrence})` : ''}`
    const notes = e.notes.trim() ? `\n  notes: ${e.notes.trim().replace(/\s+/g, ' ').slice(0, 300)}` : ''
    return `- ${whenOf(e)} · ${e.title || '(no title)'}${which ? ` — ${which}` : ''}${where}${who}${e.repeating ? ' · repeats' : ''}${id}${notes}`
  }

  const read = (own: string, description: string, parameters: Record<string, unknown>, work: (args: Record<string, any>, signal?: AbortSignal) => Promise<string>): ServiceTool => ({
    name: toolName(own),
    own,
    description: `[${name}] ${description}`,
    parameters: { type: 'object', properties: parameters, required: [], additionalProperties: false },
    app: name,
    readOnly: true,
    call: async (args, signal) => text(await asking(() => work(args, signal))),
    run: (args, ctx) => asking(() => work(args, ctx.signal)),
  })

  const planned = (own: string, description: string, parameters: Record<string, unknown>, required: string[], plan: (args: Record<string, any>, ctx: ToolContext) => Promise<Plan>): ServiceTool => ({
    name: toolName(own),
    own,
    description: `[${name}] ${description}`,
    parameters: { type: 'object', properties: parameters, required, additionalProperties: false },
    app: name,
    readOnly: false,
    power: setup.id,
    call: async () => text('Only the bot itself can call this.'),
    run: async () => 'Error: this goes through the user’s settings.',
    plan: (args, ctx) => asking(() => plan(args, ctx)),
  })

  const all: ServiceTool[] = [
    read('calendars', 'The calendars of the user’s you can see, and whether you may change each.', {}, async () =>
      calendars.length
        ? calendars.map((c) => `- ${c.name}${c.changes ? ' (you may add and change events)' : ' (you may only look)'}${c.id === settings.newEventsTo ? ' — where new events go' : ''}`).join('\n')
        : 'The user lets you see none of their calendars.',
    ),
    read(
      'find_events',
      busyOnly
        ? `When the user is busy, between two times, in the calendars you can see. The user lets you see only that they are busy, never what (no titles, places or people). Times are in ${zone()}.`
        : `The events in the user’s calendars you can see, between two times: repeating events are given once for each time they happen. Each comes with its id, which add, change and delete use. Times are in ${zone()} unless an offset is given.`,
      {
        start: str('From when: a day (2026-12-04) or a time (2026-12-04T09:00). Now when not given.'),
        end: str('Until when: a day (its end) or a time. A week after the start when not given.'),
        calendar: str('Only this calendar, by its name'),
        ...(busyOnly ? {} : { text: str('Only events with this in their title, place or notes') }),
      },
      async (args, signal) => {
        const start = rangeEdge(args.start, false) ?? new Date()
        const end = rangeEdge(args.end, true) ?? new Date(start.getTime() + 7 * 86_400_000)
        if (end <= start) throw new Error('The end is before the start.')
        if (end.getTime() - start.getTime() > 366 * 86_400_000) throw new Error('Ask for at most a year at a time.')
        const which = args.calendar ? [calendarOf(args.calendar, false)] : calendars
        if (!which.length) return 'The user lets you see none of their calendars.'
        let found = (await Promise.all(which.map((c) => dav.events(account, c.id, { start, end }, signal)))).flat()
        const wanted = typeof args.text === 'string' && !busyOnly ? args.text.trim().toLowerCase() : ''
        if (wanted) found = found.filter((e) => `${e.title}\n${e.location}\n${e.notes}`.toLowerCase().includes(wanted))
        found.sort((a, b) => (a.start.at ?? `${a.start.date}T00:00:00Z`).localeCompare(b.start.at ?? `${b.start.date}T00:00:00Z`))
        const head = `${busyOnly ? 'Busy' : 'Events'} from ${dayOf(start)} to ${dayOf(end)} (times in ${zone()}):`
        if (!found.length) return `${head}\nNothing.`
        const shown = found.slice(0, 300)
        return [head, ...shown.map(line), ...(found.length > shown.length ? [`… and ${found.length - shown.length} more: ask for a shorter time.`] : [])].join('\n')
      },
    ),
  ]

  all.find(tool => tool.own === 'find_events')!.agenda = async (id, start, end, signal) => {
    const calendar = calendars.find(c => c.id === id)
    if (!calendar) throw new Error('Calendar unavailable')
    const events = await asking(() => dav.events(account, calendar.id, { start, end }, signal))
    return events.map(e => ({ start: e.start, end: e.end, ...(!busyOnly && { uid: e.uid, title: e.title, location: e.location }) }))
  }

  if (!changeable.length) return all
  const invites = may('invite')
  const inviteParam = invites ? { invite: { type: 'array', description: 'People to invite, who get an invitation from the user’s address: each { "email", "name" }', items: { type: 'object', properties: { email: { type: 'string' }, name: { type: 'string' } }, required: ['email'], additionalProperties: false } } } : {}
  const eventParams = {
    title: str('What it is'),
    start: str('A time (2026-12-04T09:00), or a day (2026-12-04) for an all-day event'),
    end: str('A time, or for an all-day event its last day. An hour after the start (or the same day) when not given.'),
    all_day: { type: 'boolean', description: 'It takes whole days' },
    location: str('Where'),
    notes: str('Notes'),
    url: str('A link'),
    alerts: { type: 'array', items: { type: 'number' }, description: 'Alerts, in minutes before it starts, like [15]' },
    ...inviteParam,
  }

  if (may('add')) {
    all.push(
      planned(
        'add_event',
        `Add an event to one of the user’s calendars. Without a calendar it goes to “${changeable.find((c) => c.id === settings.newEventsTo)?.name ?? changeable[0].name}”.`,
        { ...eventParams, calendar: str(`Which calendar, by its name: ${changeable.map((c) => c.name).join(', ')}`) },
        ['title', 'start'],
        async (args) => {
          const calendar = calendarOf(args.calendar, true)
          const allDay = !!args.all_day
          const start = timeOf(args.start, allDay, 'start')
          const end = args.end ? timeOf(args.end, allDay, 'end') : allDay ? { date: start.date } : { at: new Date(new Date(start.at!).getTime() + 3_600_000).toISOString() }
          const title = typeof args.title === 'string' ? args.title.trim() : ''
          if (!title) throw new Error('Give the event a title.')
          const attendees = peopleOf(args.invite)
          if (attendees?.length && !invites) throw new Error('The user does not let you invite people.')
          const event: dav.NewEvent = {
            title,
            allDay,
            start,
            end,
            ...(typeof args.location === 'string' && args.location.trim() ? { location: args.location.trim() } : {}),
            ...(typeof args.notes === 'string' && args.notes.trim() ? { notes: notesOf(args.notes) } : {}),
            ...(typeof args.url === 'string' && args.url.trim() ? { url: args.url.trim() } : {}),
            ...(alertsOf(args.alerts) ? { alerts: alertsOf(args.alerts) } : {}),
            ...(attendees?.length ? { attendees, organizer: setup.account } : {}),
          }
          const shown = { ...event, end: end, allDay }
          const when = whenOf(shown)
          return {
            actions: attendees?.length ? ['add', 'invite'] : ['add'],
            what: `Add “${title}” on ${when} to ${calendar.name}${attendees?.length ? `, inviting ${attendees.map((a) => a.email).join(', ')}` : ''}`,
            key: JSON.stringify({ add: calendar.id, event }),
            card: () => ({ kind: 'event' as const, question: `Add “${title}” on ${when}?`, calendar: calendar.name, ...colourOf(calendar), after: cardOf({ ...shown, attendees }) }),
            run: async () => {
              const made = await asking(() => dav.addEvent(account, calendar.id, event))
              return `Added “${title}” on ${whenOf(made)} to ${calendar.name}. Its id: ${new URL(made.href).pathname}`
            },
          }
        },
      ),
    )
  }

  if (busyOnly) return all
  const eventId = {
    event: str('The event’s id, as find_events gives it'),
    occurrence: str('For a repeating event: only this occurrence, as find_events gives it. Without it, the whole series.'),
  }

  if (may('change')) {
    all.push(
      planned(
        'change_event',
        'Change an event in one of the user’s calendars: give only what changes. Moving it is changing its start (and end).',
        { ...eventId, ...eventParams, title: str('A new title') },
        ['event'],
        async (args, ctx) => {
          const { href, calendar } = eventOf(args.event)
          const occurrence = typeof args.occurrence === 'string' && args.occurrence.trim() ? args.occurrence.trim() : undefined
          const before = await asking(() => dav.getEvent(account, href, occurrence, ctx.signal))
          if (!before.etag) throw new Error(UNVERSIONED)
          const allDay = args.all_day === undefined ? before.allDay : !!args.all_day
          const change: dav.EventChange = {}
          if (typeof args.title === 'string' && args.title.trim()) change.title = args.title.trim()
          if (args.all_day !== undefined) change.allDay = allDay
          if (args.start !== undefined) change.start = timeOf(args.start, allDay, 'start')
          if (args.end !== undefined) change.end = timeOf(args.end, allDay, 'end')
          // Moved without a new end, it keeps its length.
          if (change.start && !change.end && !allDay && before.start.at && before.end.at) {
            const length = new Date(before.end.at).getTime() - new Date(before.start.at).getTime()
            change.end = { at: new Date(new Date(change.start.at!).getTime() + length).toISOString() }
          }
          if (change.start && !change.end && allDay && before.start.date && before.end.date) {
            const days = (dateOnly(before.end.date).getTime() - dateOnly(before.start.date).getTime()) / 86_400_000
            change.end = { date: new Date(dateOnly(change.start.date!).getTime() + days * 86_400_000).toISOString().slice(0, 10) }
          }
          if (typeof args.location === 'string') change.location = args.location.trim()
          if (typeof args.notes === 'string') change.notes = notesOf(args.notes)
          if (typeof args.url === 'string') change.url = args.url.trim()
          const alerts = alertsOf(args.alerts)
          if (alerts) change.alerts = alerts
          const attendees = peopleOf(args.invite)
          if (attendees && !invites) throw new Error('The user does not let you invite people.')
          if (attendees) change.attendees = attendees
          if (!Object.keys(change).length) throw new Error('Nothing to change: give what changes.')
          const newPeople = (attendees ?? []).filter((a) => !before.attendees.some((b) => b.email.toLowerCase() === a.email))
          const after = { ...before, ...change, start: change.start ?? before.start, end: change.end ?? before.end, allDay, attendees: attendees ?? before.attendees }
          const moved = whenOf(after) !== whenOf(before)
          const title = before.title || '(no title)'
          const where = occurrence ? ' (this time only)' : before.repeating ? ' (every time it repeats)' : ''
          return {
            actions: newPeople.length ? ['change', 'invite'] : ['change'],
            what: moved ? `Move “${title}”${where} to ${whenOf(after)}` : `Change “${title}”${where} on ${whenOf(before)}`,
            // The version it was read in: changed anywhere since, it is something else, asked about anew.
            key: JSON.stringify({ href, occurrence, change, version: before.etag ?? null, was: [before.title, whenOf(before), before.location, before.notes, before.repeating, before.attendees.map((a) => a.email)] }),
            card: () => ({
              kind: 'event' as const,
              question: moved ? `Move “${title}”${where} to ${whenOf(after)}?` : `Change “${title}”${where}?`,
              calendar: calendar.name,
              ...colourOf(calendar),
              before: cardOf(before),
              after: cardOf({ ...after, title: change.title ?? before.title }),
            }),
            run: async () => {
              const done = await asking(() => dav.changeEvent(account, href, change, { occurrence, signal: ctx.signal, organizer: setup.account, version: before.etag }))
              return `Changed “${done.title || title}”${where}: now ${whenOf(done)}${done.location ? ` at ${done.location}` : ''}.`
            },
          }
        },
      ),
    )
  }

  if (may('delete')) {
    all.push(
      planned('delete_event', 'Delete an event from one of the user’s calendars, or one time a repeating event happens.', eventId, ['event'], async (args, ctx) => {
        const { href, calendar } = eventOf(args.event)
        const occurrence = typeof args.occurrence === 'string' && args.occurrence.trim() ? args.occurrence.trim() : undefined
        const before = await asking(() => dav.getEvent(account, href, occurrence, ctx.signal))
        if (!before.etag) throw new Error(UNVERSIONED)
        const title = before.title || '(no title)'
        const where = occurrence ? ' (this time only)' : before.repeating ? ' (and every time it repeats)' : ''
        return {
          actions: ['delete'],
          what: `Delete “${title}”${where} on ${whenOf(before)}`,
          key: JSON.stringify({ delete: href, occurrence, version: before.etag ?? null, was: [before.title, whenOf(before), before.repeating, before.attendees.map((a) => a.email)] }),
          card: () => ({ kind: 'event' as const, question: `Delete “${title}”${where}?`, calendar: calendar.name, ...colourOf(calendar), before: cardOf(before) }),
          run: async () => {
            await asking(() => dav.deleteEvent(account, href, { occurrence, signal: ctx.signal, version: before.etag }))
            return `Deleted “${title}”${where} on ${whenOf(before)} from ${calendar.name}.`
          },
        }
      }),
    )
  }
  return all
}
