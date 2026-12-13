// Google Calendar's tools: what a bot sees of its owner's calendars and what it may change there,
// as the owner set it (PowerSettings), the same choices Apple Calendar has (apple/calendar.ts). A
// calendar the bot does not see does not exist for it. Adding, changing, deleting, inviting and
// answering an invitation are actions the owner decides about (approvals.ts).
//
// The calendars are reached through Google's own server for Calendar (call.ts), which has a say of
// its own: it asks its owner before an app reads an event someone else made, and every time an
// event is deleted. A yes the owner gave on a card of OpenKumi's stands for Google's "once".
import type { CallToolResult } from '@modelcontextprotocol/client'
import type { CalendarChoice, EventCard, PowerSettings, SuperpowerStatus } from '@openkumi/shared'
import { colourOf, startDayOf, whenOf, withCalendars as withFound } from '../apple/calendar.ts'
import * as dav from '../apple/caldav.ts'
import type { Plan } from '../approvals.ts'
import type { ServiceTool } from '../mcp.ts'
import type { ToolContext } from '../tools.ts'
import * as account from './account.ts'
import { Asks, type At, call, earlierNow, Withheld } from './call.ts'

export { changed } from '../apple/calendar.ts'

export interface Setup extends At {
  botName: string
  /** The Google Account the bot is signed in with. */
  account: string
  settings: PowerSettings
  report(status: SuperpowerStatus): void
}

/** Google's tool that lists events. Until its owner told Google to always allow it, Google asks before each use that turns up an event someone else made. */
export const READS = ['list_events']

/** Google's calendar colours, given out in turn: its server does not say which a calendar has. */
const COLORS = ['#4285f4', '#33b679', '#f6bf26', '#e67c73', '#8e24aa', '#039be5', '#f4511e', '#7986cb', '#0b8043', '#616161']

const zone = () => dav.zone()

/** The roles Google lets an account change a calendar's events with; the last sees private events without their details. */
const WRITES = ['owner', 'writer', 'writerWithoutPrivateAccess']

/** A calendar the account has, and whether Google said what the account may do in it (`known`): when it did not, what was known before stands. */
export interface Found extends dav.CalendarInfo {
  known: boolean
}

/**
 * A second long ago, with nothing in it: what the account may do in a calendar comes with a look at
 * its events, and a look at none of them is one Google cannot refuse over an event it keeps back.
 */
const NO_TIME = { startTime: '2000-01-01T00:00:00', endTime: '2000-01-01T00:00:01' }

/** The account's calendars, and whether each can be changed. Looked at quietly: Google is not to ask the owner about what is in them. */
export async function calendarsOf(at: At): Promise<Found[]> {
  const found = await call<{ calendars?: { id?: string; summary?: string }[] }>(at, 'list_calendars', {}, { quiet: true })
  const listed = (found?.calendars ?? []).filter((c) => typeof c.id === 'string' && c.id)
  return Promise.all(
    listed.map(async (c, i) => {
      const role = await call<{ accessRole?: string }>(at, 'list_events', { calendarId: c.id, ...NO_TIME, pageSize: 1 }, { quiet: true }).then(
        (events) => (typeof events?.accessRole === 'string' ? events.accessRole : undefined),
        () => undefined,
      )
      return { id: c.id!, name: c.summary || c.id!, color: COLORS[i % COLORS.length], readOnly: !WRITES.includes(role ?? ''), events: true, known: role !== undefined }
    }),
  )
}

/** Signs in and looks, which is all a check of the account is. */
export const check = async (at: At) => void (await call(at, 'list_calendars', {}, { quiet: true }))

/**
 * The settings, with the calendars the account has now (as Apple Calendar's are kept). One whose
 * role Google did not give this time stays as it was: a look that failed takes away nothing the
 * owner allowed. A new one is taken as read-only until Google says otherwise.
 */
export const withCalendars = (settings: PowerSettings, found: Found[]): PowerSettings =>
  withFound(
    settings,
    found.map(({ known, ...c }) => (known ? c : { ...c, readOnly: settings.calendars?.find((b) => b.id === c.id)?.readOnly ?? true })),
  )

// ---- events, as Google gives them

interface Moment {
  date?: string
  dateTime?: string
}
interface Person {
  email?: string
  displayName?: string
  self?: boolean
  organizer?: boolean
  responseStatus?: string
}
interface GoogleEvent {
  id?: string
  iCalUID?: string
  summary?: string
  description?: string
  location?: string
  start?: Moment
  end?: Moment
  attendees?: Person[]
  organizer?: Person
  recurringEventId?: string
  recurrence?: string[]
  status?: string
  updated?: string
  overrideReminders?: { method?: string; minutes?: number }[]
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
/** A day on the owner's clock, in words ("Thu 3 Dec"). */
const dayOf = (instant: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone() }).format(instant).replace(',', '')
const dayAfter = (date: string, days: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10)

/** A moment as Google's tools want it said: the time on the owner's clock, with no offset, beside the name of their zone. */
const wall = (instant: Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zone(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(instant).replace(' ', 'T')

/** An event as the rest of this file reads it: when it is, as Apple Calendar's are said. Google's all-day events end on the day after their last. */
function timesOf(e: GoogleEvent): { allDay: boolean; start: dav.EventTime; end: dav.EventTime } {
  if (e.start?.date) {
    const last = e.end?.date && e.end.date > e.start.date ? dayAfter(e.end.date, -1) : e.start.date
    return { allDay: true, start: { date: e.start.date }, end: { date: last } }
  }
  const at = e.start?.dateTime ?? new Date(0).toISOString()
  return { allDay: false, start: { at }, end: { at: e.end?.dateTime ?? at } }
}
const guests = (e: GoogleEvent) => (e.attendees ?? []).filter((a) => !a.self && typeof a.email === 'string')

/** A stretch of time the owner is busy in, as Google's free times leave it. */
interface Busy {
  start: Date
  end: Date
}
/**
 * A calendar Google would not list for the time asked, as it was read around what it keeps back:
 * when the owner is busy there (null when Google does not say), the busy stretches looked into that
 * Google kept back too (`held`), and those past the most that are looked into (`unlooked`).
 */
interface Kept {
  calendar: CalendarChoice
  busy: { stretches: Busy[]; upTo?: Date } | null
  held: Busy[]
  unlooked: Busy[]
}
/** The most busy stretches of one calendar looked into one by one, each a call to Google. */
const LOOKS = 12
/** Google no longer takes the bot's sign-in: the owner signs it in again. */
class SignedOut extends Error {}

const text = (value: string): CallToolResult => ({ content: [{ type: 'text', text: value }] })
const str = (description: string) => ({ type: 'string', description })

export function tools(setup: Setup): ServiceTool[] {
  const { settings, name, botName } = setup
  const calendars = (settings.calendars ?? []).filter((c) => c.sees)
  const changeable = calendars.filter((c) => c.changes)
  const may = (action: string) => settings.actions[action] !== 'never'
  const busyOnly = !!settings.busyOnly
  const toolName = (own: string) => `mcp__${setup.id}__${own}`

  /** Calls Google Calendar, and says plainly when Google no longer takes the sign-in. */
  async function google<T = any>(tool: string, args: Record<string, unknown>, how: { approved?: boolean; quiet?: boolean; signal?: AbortSignal } = {}): Promise<T> {
    try {
      return await call<T>(setup, tool, args, how)
    } catch (e) {
      if (e instanceof account.Refused) {
        setup.report({ state: 'needs-login', tools: 0 })
        throw new SignedOut(`${name} is not signed in any more. The user signs you in again, under Superpowers in your settings.`)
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

  /** How an event is named to the bot: its calendar, then Google's id for it. */
  const idOf = (calendar: CalendarChoice, event: string) => `${calendar.id}/${event}`
  /** The event the bot named, in a calendar it sees (and, to change it, may change). */
  function eventOf(given: unknown, changing: boolean): { event: string; calendar: CalendarChoice } {
    const said = typeof given === 'string' ? given.trim() : ''
    const cut = said.lastIndexOf('/')
    const calendar = cut > 0 ? calendars.find((c) => c.id === said.slice(0, cut)) : undefined
    const event = said.slice(cut + 1)
    if (!calendar || !/^[A-Za-z0-9_-]{1,1024}$/.test(event)) throw new Error('There is no such event among the calendars you see. Give its id as find_events gives it.')
    if (changing && !calendar.changes) throw new Error(`The user does not let you change the calendar “${calendar.name}”.`)
    return { event, calendar }
  }

  /** An event as it is now, read before it is changed, deleted or answered: what the owner is shown is what is there. */
  async function now(calendar: CalendarChoice, event: string, signal?: AbortSignal): Promise<GoogleEvent> {
    const found = await google<GoogleEvent>('get_event', { calendarId: calendar.id, eventId: event }, { signal })
    if (!found?.id || found.status === 'cancelled') throw new Error('That event is not there any more. Find it again with find_events.')
    return found
  }

  type Shown = { title: string; allDay: boolean; start: dav.EventTime; end: dav.EventTime; location?: string; people?: string[]; notes?: string; alerts?: number[] }
  const shownOf = (e: GoogleEvent): Shown => ({
    title: e.summary ?? '',
    ...timesOf(e),
    ...(e.location ? { location: e.location } : {}),
    ...(guests(e).length ? { people: guests(e).map((a) => (a.displayName ? `${a.displayName} <${a.email}>` : a.email!)) } : {}),
    ...(e.description ? { notes: e.description } : {}),
    ...(e.overrideReminders?.length ? { alerts: e.overrideReminders.map((r) => Number(r.minutes) || 0) } : {}),
  })
  /** An event as a plan's key holds it: as its card shows it, without the day that only helps to draw it, as keys were before it was there. */
  const keyedCard = (e: Shown) => {
    const { day: _day, ...card } = cardOf(e)
    return card
  }
  const cardOf = (e: Shown): EventCard => {
    const details = [...(e.notes?.trim() ? [`Notes: ${e.notes.trim().slice(0, 4000)}`] : []), ...(e.alerts?.length ? [`Alerts: ${e.alerts.map((n) => `${n} min`).join(', ')} before`] : [])]
    return { title: e.title || '(no title)', when: whenOf(e), ...(startDayOf(e) ? { day: startDayOf(e) } : {}), ...(e.location ? { where: e.location } : {}), ...(e.people?.length ? { people: e.people } : {}), ...(details.length ? { details } : {}) }
  }

  /** A time the bot gave: a day ("2026-12-04") for an all-day event, otherwise a time, in the owner's zone unless it says its offset. */
  function timeOf(given: unknown, allDay: boolean, what: string): dav.EventTime {
    if (typeof given !== 'string' || !given.trim()) throw new Error(`Give the ${what}.`)
    const said = given.trim()
    if (allDay) {
      const day = said.slice(0, 10)
      if (!DATE.test(day)) throw new Error(`An all-day event's ${what} is a day, like 2026-12-04.`)
      return { date: day }
    }
    if (DATE.test(said)) throw new Error(`The ${what} needs a time, like 2026-12-04T09:00, or set all_day.`)
    return { at: dav.toInstant(said).toISOString() }
  }
  /** A start and an end as Google's tools take them. An all-day event ends, for Google, at the start of the day after its last. */
  const timesFor = (allDay: boolean, start: dav.EventTime, end: dav.EventTime) =>
    allDay ? { allDay: true, startTime: `${start.date}T00:00:00`, endTime: `${dayAfter(end.date ?? start.date!, 1)}T00:00:00`, timeZone: zone() } : { startTime: wall(new Date(start.at!)), endTime: wall(new Date(end.at!)), timeZone: zone() }
  const rangeEdge = (given: unknown, end: boolean): Date | undefined => {
    if (typeof given !== 'string' || !given.trim()) return undefined
    const said = given.trim()
    return DATE.test(said) ? dav.toInstant(`${said}T${end ? '23:59:59' : '00:00:00'}`) : dav.toInstant(said)
  }
  function peopleOf(given: unknown): { email: string; displayName?: string }[] | undefined {
    if (given === undefined) return undefined
    if (!Array.isArray(given)) throw new Error('invite is a list of people, each with an email.')
    return given.map((p) => {
      const email = typeof p === 'string' ? p : p?.email
      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error(`“${email}” is not an email address.`)
      return { email: email.trim().toLowerCase(), ...(typeof p?.name === 'string' && p.name.trim() ? { displayName: p.name.trim() } : {}) }
    })
  }
  const notesOf = (given: string) => {
    if (given.length > 4000) throw new Error('Notes are at most 4000 characters.')
    return given
  }
  const alertsOf = (given: unknown): { method: string; minutes: number }[] | undefined => {
    if (given === undefined) return undefined
    if (!Array.isArray(given) || given.some((n) => typeof n !== 'number' || n < 0 || n > 40_320)) throw new Error('alerts is a list of minutes before the event, like [15].')
    return given.map((n) => ({ method: 'popup', minutes: Math.round(n) }))
  }

  const line = (calendar: CalendarChoice, e: GoogleEvent) => {
    const times = timesOf(e)
    if (busyOnly) return `- ${whenOf(times)} · busy`
    const where = e.location ? ` · at ${e.location}` : ''
    const from = e.organizer && !e.organizer.self && e.organizer.email ? ` · organised by ${e.organizer.displayName || e.organizer.email}` : ''
    // Whoever organised it is named as that, not among the guests as well.
    const others = guests(e).filter((a) => !from || a.email!.toLowerCase() !== e.organizer!.email!.toLowerCase())
    const who = others.length ? ` · with ${others.map((a) => a.displayName || a.email).join(', ')}` : ''
    const mine = (e.attendees ?? []).find((a) => a.self)
    const asked = mine?.responseStatus === 'needsAction' ? ' · you have not answered this invitation' : ''
    const repeats = e.recurringEventId ? ` · repeats (the whole series: id ${idOf(calendar, e.recurringEventId)})` : e.recurrence?.length ? ' · repeats' : ''
    const notes = e.description?.trim() ? `\n  notes: ${e.description.trim().replace(/\s+/g, ' ').slice(0, 300)}` : ''
    return `- ${whenOf(times)} · ${e.summary || '(no title)'} — ${calendar.name}${where}${who}${from}${asked}${repeats} · id ${idOf(calendar, e.id ?? '')}${notes}`
  }

  /** A calendar's events between two times; or, where Google keeps some back, what it lets be read around them (`kept`). */
  async function listOrAround(calendar: CalendarChoice, start: Date, end: Date, wanted: string, signal?: AbortSignal, quiet = false): Promise<{ events: GoogleEvent[] } | { events: GoogleEvent[]; kept: Kept }> {
    try {
      const page = await google<{ events?: GoogleEvent[] }>('list_events', listing(calendar, start, end, wanted), { signal, quiet })
      return { events: page?.events ?? [] }
    } catch (e) {
      if (!(e instanceof Withheld)) throw e
    }
    const busy = await busyIn(calendar, start, end, signal, quiet)
    // Busy times are all the owner lets the bot see here anyway, or all Google says.
    if (busyOnly || !busy) return { events: [], kept: { calendar, busy, held: busy?.stretches ?? [], unlooked: [] } }
    // Each busy stretch looked into on its own: one without an event Google keeps back is read as usual. A few at a time, and
    // what comes of them taken in order, so a question of Google's about one of them is the same one each time this is done.
    const looked = busy.stretches.slice(0, LOOKS)
    const events = new Map<string, GoogleEvent>()
    const held: Busy[] = []
    for (let i = 0; i < looked.length; i += 4) {
      const batch = looked.slice(i, i + 4)
      const pages = await Promise.allSettled(batch.map((b) => google<{ events?: GoogleEvent[] }>('list_events', listing(calendar, b.start, b.end, wanted), { signal, quiet })))
      pages.forEach((page, j) => {
        if (page.status === 'fulfilled') for (const event of page.value?.events ?? []) events.set(event.id ?? `${events.size}`, event)
        else if (page.reason instanceof Withheld) held.push(batch[j])
        else {
          // Asked while an answered call beside it was still under way: what that call got goes with the question.
          if (page.reason instanceof Asks) page.reason.earlier = earlierNow()
          throw page.reason
        }
      })
    }
    return { events: [...events.values()], kept: { calendar, busy, held, unlooked: busy.stretches.slice(LOOKS) } }
  }
  const listing = (calendar: CalendarChoice, start: Date, end: Date, wanted: string) => ({
    calendarId: calendar.id,
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    pageSize: 250,
    orderBy: 'startTime',
    ...(wanted ? { fullText: wanted } : {}),
  })

  /**
   * When the owner is busy in a calendar between two times, from the free times Google suggests
   * (a few at a time, so asked again from the last one), or null when Google does not say.
   * `upTo`: where it stopped looking, when that is before the end.
   */
  async function busyIn(calendar: CalendarChoice, start: Date, end: Date, signal?: AbortSignal, quiet = false): Promise<{ stretches: Busy[]; upTo?: Date } | null> {
    const stretches: Busy[] = []
    let at = start
    for (let round = 0; at < end; round++) {
      if (round === 20) return { stretches, upTo: at }
      let got: { timeSlots?: { start?: Moment; end?: Moment; startTime?: string; endTime?: string }[]; omittedAttendees?: string[] }
      try {
        got = await google('suggest_time', { attendeeEmails: [calendar.id], startTime: at.toISOString(), endTime: end.toISOString(), durationMinutes: 1 }, { signal, quiet })
      } catch (e) {
        // Signed out meanwhile is said as that: signing in again is then what helps.
        if (e instanceof Asks || e instanceof SignedOut || signal?.aborted) throw e
        return null
      }
      if (got?.omittedAttendees?.some((a) => String(a).toLowerCase() === calendar.id.toLowerCase())) return null
      const free = (got?.timeSlots ?? [])
        .map((slot) => ({ start: new Date(slot.start?.dateTime ?? slot.startTime ?? ''), end: new Date(slot.end?.dateTime ?? slot.endTime ?? '') }))
        .filter((slot) => slot.start.getTime() < slot.end.getTime())
        .sort((a, b) => a.start.getTime() - b.start.getTime())
      if (!free.length) {
        stretches.push({ start: at, end })
        break
      }
      const was = at
      for (const slot of free) {
        if (slot.start > at) stretches.push({ start: at, end: slot.start < end ? slot.start : end })
        if (slot.end > at) at = slot.end
      }
      // Google said nothing past where this look started: what is left is not known.
      if (at <= was) return { stretches, upTo: at }
    }
    return { stretches }
  }

  const stretchWhen = (b: Busy) => whenOf({ allDay: false, start: { at: b.start.toISOString() }, end: { at: b.end.toISOString() } })
  /** A calendar's busy times that stand for what Google kept back, as rows among its events. With a text to find, they are in the note instead: most of them are not about it. */
  function busyRows(k: Kept, finding: boolean): { at: number; text: string }[] {
    if (busyOnly) return k.held.map((b) => ({ at: b.start.getTime(), text: `- ${stretchWhen(b)} · busy` }))
    if (finding) return []
    return [
      ...k.held.map((b) => ({ at: b.start.getTime(), text: `- ${stretchWhen(b)} · busy, with something Google will not show you — ${k.calendar.name}` })),
      ...k.unlooked.map((b) => ({ at: b.start.getTime(), text: `- ${stretchWhen(b)} · busy (not looked into: ask for a shorter time to see what) — ${k.calendar.name}` })),
    ]
  }
  /** What the bot is told about a calendar Google kept events of back: what that means, and that signing in again does not help. */
  function keptNote(k: Kept, finding: boolean): string {
    const why = `(Google's words: “restricted by DLP or grounding policies”). Most likely they were made by someone at an organisation whose rules keep its events from assistants. Signing in again or changing OpenKumi's settings does not change this: do not suggest it.`
    if (!k.busy) return `Google would not list the events in “${k.calendar.name}” for this time, nor say when the user is busy there ${why}`
    const later = k.busy.upTo ? ` Busy times after ${dayOf(k.busy.upTo)} ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone() }).format(k.busy.upTo)} were not looked at: ask for a shorter time.` : ''
    // Only busy times are the bot's to see here anyway, and those Google gave in full.
    if (busyOnly) return later.trim()
    const times = (list: Busy[]) => `${list.slice(0, 20).map(stretchWhen).join('; ')}${list.length > 20 ? '; …' : ''}`
    // None of the busy times looked into was kept back: what was is in those not looked into, or leaves the user free (all-day events, most likely).
    const where = !k.held.length
      ? k.unlooked.length
        ? ' Where they are is not known: in the busy times not looked into, or among events that leave the user free.'
        : ' The ones it keeps back leave the user free (most likely all-day events), so when they are is not known; what else is in the calendar was read as usual.'
      : finding
        ? ` It would not show what is at: ${times(k.held)}. Any of these could be what you are looking for.`
        : ' Where they are is shown as busy; what else is in the calendar was read as usual, except events that leave the user free (most all-day ones).'
    // In a search the busy times not looked into are not among the events either: they are named here.
    const unlooked = finding && k.unlooked.length ? ` Not searched, too many to look into at once: ${times(k.unlooked)}. Ask for a shorter time to search there.` : ''
    return `Google keeps some events in “${k.calendar.name}” from you and will not list them ${why}${where}${unlooked}${later}`
  }

  const read = (own: string, description: string, parameters: Record<string, unknown>, work: (args: Record<string, any>, signal?: AbortSignal) => Promise<string>): ServiceTool => ({
    name: toolName(own),
    own,
    description: `[${name}] ${description}`,
    parameters: { type: 'object', properties: parameters, required: [], additionalProperties: false },
    app: name,
    readOnly: true,
    call: async (args, signal) => text(await work(args, signal)),
    run: (args, ctx) => work(args, ctx.signal),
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
    plan,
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
        : `The events in the user’s calendars you can see, between two times: repeating events are given once for each time they happen. Each comes with its id, which change, delete and answer use. Times are in ${zone()} unless an offset is given.`,
      {
        start: str('From when: a day (2026-12-04) or a time (2026-12-04T09:00). Now when not given.'),
        end: str('Until when: a day (its end) or a time. A week after the start when not given.'),
        calendar: str('Only this calendar, by its name'),
        ...(busyOnly ? {} : { text: str('Only events with this in their title, place, notes or guests') }),
      },
      async (args, signal) => {
        const start = rangeEdge(args.start, false) ?? new Date()
        const end = rangeEdge(args.end, true) ?? new Date(start.getTime() + 7 * 86_400_000)
        if (end <= start) throw new Error('The end is before the start.')
        if (end.getTime() - start.getTime() > 366 * 86_400_000) throw new Error('Ask for at most a year at a time.')
        const which = args.calendar ? [calendarOf(args.calendar, false)] : calendars
        if (!which.length) return 'The user lets you see none of their calendars.'
        const wanted = typeof args.text === 'string' && !busyOnly ? args.text.trim() : ''
        const found: { calendar: CalendarChoice; event: GoogleEvent }[] = []
        const kept: Kept[] = []
        // One calendar after the other: Google asks the user about each, and one question at a time is what they can answer.
        try {
          for (const calendar of which) {
            const page = await listOrAround(calendar, start, end, wanted, signal)
            if ('kept' in page) kept.push(page.kept)
            for (const event of page.events) if (event.status !== 'cancelled') found.push({ calendar, event })
          }
        } catch (e) {
          // Asked again once the user answered, it is for the same times, written out: "from now" is then not a later now, and the
          // calendars that already answered are the same calls as before.
          if (e instanceof Asks) e.again = { ...args, start: start.toISOString(), end: end.toISOString() }
          throw e
        }
        const startOf = (e: GoogleEvent) => new Date(e.start?.dateTime ?? `${e.start?.date}T00:00:00Z`).getTime()
        const rows = [
          ...found.map(({ calendar, event }) => ({ at: startOf(event), text: line(calendar, event) })),
          ...kept.flatMap((k) => busyRows(k, !!wanted)),
        ].sort((a, b) => a.at - b.at)
        const head = `${busyOnly ? 'Busy' : 'Events'} from ${dayOf(start)} to ${dayOf(end)} (times in ${zone()}):`
        const notes = kept.map((k) => keptNote(k, !!wanted)).filter(Boolean)
        if (!rows.length) return [head, notes.length ? 'Nothing Google let you read.' : 'Nothing.', ...notes].join('\n')
        const shown = rows.slice(0, 300)
        return [head, ...shown.map((r) => r.text), ...(rows.length > shown.length ? [`… and ${rows.length - shown.length} more: ask for a shorter time.`] : []), ...notes].join('\n')
      },
    ),
  ]

  all.find(tool => tool.own === 'find_events')!.agenda = async (id, start, end, signal) => {
    const calendar = calendars.find(c => c.id === id)
    if (!calendar) throw new Error('Calendar unavailable')
    const page = await listOrAround(calendar, start, end, '', signal, true)
    const events = page.events.filter(e => e.status !== 'cancelled').map(e => ({
      ...timesOf(e), ...(!busyOnly && { uid: e.iCalUID ?? e.id, title: e.summary, location: e.location }),
    }))
    if ('kept' in page) {
      if (!page.kept.busy || page.kept.busy.upTo) throw new Error('Calendar unavailable')
      for (const stretch of [...page.kept.held, ...page.kept.unlooked]) {
        events.push({ allDay: false, start: { at: stretch.start.toISOString() }, end: { at: stretch.end.toISOString() } })
      }
    }
    return events
  }

  if (!changeable.length) return all
  const invites = may('invite')
  const inviteParam = invites
    ? { invite: { type: 'array', description: 'People to invite, who get an invitation from the user’s address: each { "email", "name" }', items: { type: 'object', properties: { email: { type: 'string' }, name: { type: 'string' } }, required: ['email'], additionalProperties: false } } }
    : {}
  const eventParams = {
    title: str('What it is'),
    start: str('A time (2026-12-04T09:00), or a day (2026-12-04) for an all-day event'),
    end: str('A time, or for an all-day event its last day. An hour after the start (or the same day) when not given.'),
    all_day: { type: 'boolean', description: 'It takes whole days' },
    location: str('Where'),
    notes: str('Notes'),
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
        async (args, ctx) => {
          const calendar = calendarOf(args.calendar, true)
          const allDay = !!args.all_day
          const start = timeOf(args.start, allDay, 'start')
          const end = args.end ? timeOf(args.end, allDay, 'end') : allDay ? { date: start.date } : { at: new Date(new Date(start.at!).getTime() + 3_600_000).toISOString() }
          const title = typeof args.title === 'string' ? args.title.trim() : ''
          if (!title) throw new Error('Give the event a title.')
          const attendees = peopleOf(args.invite)
          if (attendees?.length && !invites) throw new Error('The user does not let you invite people.')
          const alerts = alertsOf(args.alerts)
          const event = {
            calendarId: calendar.id,
            summary: title,
            ...timesFor(allDay, start, end),
            ...(typeof args.location === 'string' && args.location.trim() ? { location: args.location.trim() } : {}),
            ...(typeof args.notes === 'string' && args.notes.trim() ? { description: notesOf(args.notes) } : {}),
            ...(alerts ? { overrideReminders: alerts } : {}),
            ...(attendees?.length ? { attendees } : {}),
          }
          const shown: Shown = {
            title,
            allDay,
            start,
            end,
            ...(event.location ? { location: event.location } : {}),
            ...(attendees?.length ? { people: attendees.map((a) => (a.displayName ? `${a.displayName} <${a.email}>` : a.email)) } : {}),
            ...(event.description ? { notes: event.description } : {}),
            ...(alerts ? { alerts: alerts.map((a) => a.minutes) } : {}),
          }
          const when = whenOf(shown)
          return {
            actions: attendees?.length ? ['add', 'invite'] : ['add'],
            what: `Add “${title}” on ${when} to ${calendar.name}${attendees?.length ? `, inviting ${attendees.map((a) => a.email).join(', ')}` : ''}`,
            key: JSON.stringify({ account: setup.account, add: event }),
            card: () => ({ kind: 'event' as const, question: `Add “${title}” on ${when}?`, calendar: calendar.name, ...colourOf(calendar), after: cardOf(shown) }),
            run: async ({ approved }) => {
              const made = await google<GoogleEvent>('create_event', event, { approved, signal: ctx.signal })
              const is = made?.start?.date || made?.start?.dateTime ? timesOf(made) : shown
              return `Added “${title}” on ${whenOf(is)} to ${calendar.name}. Its id: ${idOf(calendar, made?.id ?? '')}`
            },
          }
        },
      ),
    )
  }

  if (busyOnly) return all
  const eventId = { event: str('The event’s id, as find_events gives it. For a repeating event that is one time it happens; the whole series has an id of its own there.') }

  if (may('change')) {
    all.push(
      planned(
        'change_event',
        'Change an event in one of the user’s calendars: give only what changes. Moving it is changing its start (and end).',
        { ...eventId, ...eventParams, title: str('A new title') },
        ['event'],
        async (args, ctx) => {
          const { event, calendar } = eventOf(args.event, true)
          const before = await now(calendar, event, ctx.signal)
          const was = shownOf(before)
          const allDay = args.all_day === undefined ? was.allDay : !!args.all_day
          const change: Record<string, unknown> = {}
          let start = was.start
          let end = was.end
          if (args.start !== undefined) start = timeOf(args.start, allDay, 'start')
          if (args.end !== undefined) end = timeOf(args.end, allDay, 'end')
          // Moved without a new end, it keeps its length.
          if (args.start !== undefined && args.end === undefined) {
            if (!allDay && was.start.at && was.end.at) end = { at: new Date(new Date(start.at!).getTime() + (new Date(was.end.at).getTime() - new Date(was.start.at).getTime())).toISOString() }
            if (allDay && was.start.date && was.end.date) end = { date: dayAfter(start.date!, (new Date(`${was.end.date}T00:00:00Z`).getTime() - new Date(`${was.start.date}T00:00:00Z`).getTime()) / 86_400_000) }
          }
          const moved = args.start !== undefined || args.end !== undefined || args.all_day !== undefined
          if (moved) {
            if ((allDay && !start.date) || (!allDay && !start.at)) throw new Error('Give the start (and end) again when you change whether it takes whole days.')
            Object.assign(change, timesFor(allDay, start, end))
          }
          if (typeof args.title === 'string' && args.title.trim()) change.summary = args.title.trim()
          if (typeof args.location === 'string') change.location = args.location.trim()
          if (typeof args.notes === 'string') change.description = notesOf(args.notes)
          const alerts = alertsOf(args.alerts)
          if (alerts) change.overrideReminders = alerts
          const attendees = peopleOf(args.invite)
          if (attendees && !invites) throw new Error('The user does not let you invite people.')
          const newPeople = (attendees ?? []).filter((a) => !guests(before).some((b) => b.email!.toLowerCase() === a.email))
          if (newPeople.length) change.addedAttendees = newPeople
          if (!Object.keys(change).length) throw new Error('Nothing to change: give what changes.')
          const after: Shown = {
            ...was,
            allDay,
            start,
            end,
            title: (change.summary as string) ?? was.title,
            ...(typeof change.location === 'string' ? { location: change.location } : {}),
            ...(typeof change.description === 'string' ? { notes: change.description } : {}),
            ...(alerts ? { alerts: alerts.map((a) => a.minutes) } : {}),
            ...(newPeople.length ? { people: [...(was.people ?? []), ...newPeople.map((a) => (a.displayName ? `${a.displayName} <${a.email}>` : a.email))] } : {}),
          }
          const title = was.title || '(no title)'
          const where = before.recurrence?.length ? ' (every time it repeats)' : before.recurringEventId ? ' (this time only)' : ''
          const reallyMoved = whenOf(after) !== whenOf(was)
          return {
            actions: newPeople.length ? ['change', 'invite'] : ['change'],
            what: reallyMoved ? `Move “${title}”${where} to ${whenOf(after)}` : `Change “${title}”${where} on ${whenOf(was)}`,
            // As it was read: changed anywhere since, it is something else, asked about anew.
            key: JSON.stringify({ account: setup.account, change, calendar: calendar.id, event, version: before.updated ?? null, was: keyedCard(was) }),
            card: () => ({ kind: 'event' as const, question: reallyMoved ? `Move “${title}”${where} to ${whenOf(after)}?` : `Change “${title}”${where}?`, calendar: calendar.name, ...colourOf(calendar), before: cardOf(was), after: cardOf(after) }),
            run: async ({ approved }) => {
              const done = await google<GoogleEvent>('update_event', { calendarId: calendar.id, eventId: event, ...change }, { approved, signal: ctx.signal })
              const is = done?.start ? shownOf(done) : after
              return `Changed “${is.title || title}”${where}: now ${whenOf(is)}${is.location ? ` at ${is.location}` : ''}.`
            },
          }
        },
      ),
    )
  }

  if (may('delete')) {
    all.push(
      planned('delete_event', 'Delete an event from one of the user’s calendars. The user is always asked first.', eventId, ['event'], async (args, ctx) => {
        const { event, calendar } = eventOf(args.event, true)
        const before = await now(calendar, event, ctx.signal)
        const was = shownOf(before)
        const title = was.title || '(no title)'
        const where = before.recurrence?.length ? ' (and every time it repeats)' : before.recurringEventId ? ' (this time only)' : ''
        return {
          actions: ['delete'],
          what: `Delete “${title}”${where} on ${whenOf(was)}`,
          key: JSON.stringify({ account: setup.account, delete: event, calendar: calendar.id, version: before.updated ?? null, was: keyedCard(was) }),
          card: () => ({ kind: 'event' as const, question: `Delete “${title}”${where}?`, calendar: calendar.name, ...colourOf(calendar), before: cardOf(was) }),
          run: async ({ approved }) => {
            await google('delete_event', { calendarId: calendar.id, eventId: event }, { approved, signal: ctx.signal })
            return `Deleted “${title}”${where} on ${whenOf(was)} from ${calendar.name}.`
          },
        }
      }),
    )
  }

  if (may('respond')) {
    const ANSWERS: Record<string, { status: string; said: string }> = { yes: { status: 'accepted', said: 'Yes' }, no: { status: 'declined', said: 'No' }, maybe: { status: 'tentative', said: 'Maybe' } }
    all.push(
      planned(
        'answer_invitation',
        'Answer an invitation to an event in the user’s name: yes, no or maybe. Whoever invited them is told.',
        { ...eventId, answer: { type: 'string', enum: ['yes', 'no', 'maybe'], description: 'The answer' }, note: str('A line to go with the answer') },
        ['event', 'answer'],
        async (args, ctx) => {
          const { event, calendar } = eventOf(args.event, true)
          const answer = ANSWERS[String(args.answer)]
          if (!answer) throw new Error('The answer is "yes", "no" or "maybe".')
          const note = typeof args.note === 'string' ? args.note.trim().slice(0, 500) : ''
          const before = await now(calendar, event, ctx.signal)
          const was = shownOf(before)
          const title = was.title || '(no title)'
          const host = before.organizer?.displayName || before.organizer?.email || 'whoever invited you'
          return {
            actions: ['respond'],
            what: `Answer “${answer.said}” to “${title}” on ${whenOf(was)}`,
            // With the event as the card shows it: Google does not count every change (an alert, say) as a new version.
            key: JSON.stringify({ account: setup.account, respond: event, calendar: calendar.id, status: answer.status, note, version: before.updated ?? null, was: keyedCard(was) }),
            card: () => ({ kind: 'event' as const, question: `Answer “${answer.said}” to “${title}”?`, calendar: calendar.name, ...colourOf(calendar), after: { ...cardOf(was), details: [`From ${host}`, ...(note ? [`With the note: ${note}`] : []), ...(cardOf(was).details ?? [])] } }),
            run: async ({ approved }) => {
              await google('respond_to_event', { calendarId: calendar.id, eventId: event, responseStatus: answer.status, ...(note ? { responseComment: note } : {}) }, { approved, signal: ctx.signal })
              return `Answered “${answer.said}” to “${title}” on ${whenOf(was)}.`
            },
          }
        },
      ),
    )
  }
  return all
}

/**
 * What it takes for Google to stop asking before the bot reads events other people made: a look at
 * the coming weeks, then at one event of it that someone else made, as changing or answering one
 * looks at it first.
 */
export const permissionSteps: { tool: string; args(before: any): Record<string, unknown> | null }[] = [
  { tool: 'list_events', args: () => ({ startTime: new Date().toISOString(), endTime: new Date(Date.now() + 30 * 86_400_000).toISOString(), pageSize: 10 }) },
  {
    tool: 'get_event',
    args: (found: { events?: GoogleEvent[] }) => {
      const theirs = found?.events?.find((e) => e.id && e.organizer && !e.organizer.self)
      return theirs ? { eventId: theirs.id } : null
    },
  },
]
