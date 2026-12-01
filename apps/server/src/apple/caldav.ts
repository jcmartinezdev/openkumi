// A small CalDAV client for the owner's calendars on iCloud (caldav.icloud.com), which also works
// with other CalDAV servers. It finds the calendars, lists the events in a stretch of time (the
// days a repeating event falls on are worked out here, not on the server) and adds, changes and
// deletes events. It signs in with an Apple Account and an app-specific password, which it sends
// only to the server it was given and that server's sister hosts (see mayAuth). Events are changed
// in place: whatever else the owner's apps keep in one, such as travel time or a map pin, stays.
import crypto from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'
import ICAL from 'ical.js'

/** A CalDAV account: where its server starts (such as https://caldav.icloud.com) and what to sign in with. */
export interface DavAccount {
  url: string
  user: string
  password: string
}

/** The server refused the account's name or password (HTTP 401). */
export class AuthError extends Error {
  constructor() {
    super('The Apple Account or app-specific password was not accepted.')
    this.name = 'AuthError'
  }
}

/** One of the owner's calendars. */
export interface CalendarInfo {
  /** The calendar's absolute URL, which is also how it is named to the other functions here. */
  id: string
  name: string
  /** '#rrggbb', or '' when the calendar has none. */
  color: string
  readOnly: boolean
  /** It holds events; a list of reminders does not. */
  events: boolean
}

/** When an event starts or ends: a day for an all-day event, else a moment. */
export interface EventTime {
  /** 'YYYY-MM-DD', for an all-day event. */
  date?: string
  /** ISO 8601 with an offset, such as 2026-12-04T09:00:00+01:00. */
  at?: string
}

/** Someone invited to an event. */
export interface Attendee {
  email: string
  name?: string
  status?: 'accepted' | 'declined' | 'tentative' | 'needs-action'
}

/** An event, or one occurrence of a repeating event. */
export interface CalEvent {
  /** The absolute URL of the event's .ics file. */
  href: string
  /** Which version of the file it was read from (its ETag), when read on its own (getEvent). */
  etag?: string
  /** The calendar it is in (CalendarInfo.id). */
  calendar: string
  uid: string
  /** For an occurrence of a repeating event, which one: 'YYYY-MM-DD' for all-day events, else the time it was due to start, in UTC. */
  occurrence?: string
  repeating: boolean
  title: string
  allDay: boolean
  start: EventTime
  /** For an all-day event, the last day it covers. */
  end: EventTime
  location: string
  notes: string
  url: string
  attendees: Attendee[]
  /** The organizer's email address, or ''. */
  organizer: string
  /** Minutes before the start that the owner is reminded. */
  alerts: number[]
}

/** What a new event is made of. A timed event without an end lasts an hour; an all-day one without an end lasts one day. */
export interface NewEvent {
  title: string
  allDay?: boolean
  start: EventTime
  /** For an all-day event, the last day it covers. */
  end?: EventTime
  location?: string
  notes?: string
  url?: string
  attendees?: Attendee[]
  /** The owner's own address, needed when there are attendees. */
  organizer?: string
  alerts?: number[]
}

/** What to change in an event: only the fields given change, and '' or [] clears one. */
export type EventChange = Partial<Omit<NewEvent, 'organizer'>>

// ---- talking to the server

/** How long a request may take, redirects included. */
const TIMEOUT = 30_000
/** How many redirects a request may follow. */
const HOPS = 5
/** The only hosts plain http is allowed to: this computer. */
const LOOPBACK = new Set(['127.0.0.1', '[::1]', 'localhost'])
/** Labels that many unrelated people register names under (example.co.uk): hosts that share only those are strangers. */
const SHARED_SECOND_LEVEL = new Set(['ac', 'co', 'com', 'edu', 'gov', 'ne', 'net', 'or', 'org'])

/** What came back from the server, and the address that answered after any redirects. */
interface Reply {
  status: number
  headers: Headers
  body: string
  url: string
}

/** The address an account's server starts at, checked. */
function startOf(account: DavAccount): URL {
  let url: URL
  try {
    url = new URL(account.url)
  } catch {
    throw new Error('The calendar server address is not a web address.')
  }
  if (url.username || url.password) throw new Error('The account and password go in their own fields, not in the server address.')
  if (!account.user || !account.password) throw new Error('Both the Apple Account and the app-specific password are needed.')
  allowed(url)
  return url
}

/** Refuses anything but https, except to this computer, so the password never travels in the clear. */
function allowed(url: URL): void {
  if (url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK.has(url.hostname))) return
  throw new Error(`OpenKumi talks to calendar servers over https only, and ${url.protocol}//${url.host} is not.`)
}

/**
 * Whether the password may go to `target`: the host the account names, a host that shares its last
 * two labels (iCloud keeps each account's calendars on a host such as p12-caldav.icloud.com), or,
 * on this computer, any port of the same host name. Anywhere else, the request goes without it.
 */
function mayAuth(start: URL, target: URL): boolean {
  if (start.protocol === 'https:' && target.protocol !== 'https:') return false
  if (target.host === start.host) return true
  if (LOOPBACK.has(start.hostname)) return target.hostname === start.hostname
  if (target.protocol !== 'https:' || /^[\d.]+$|^\[/.test(start.hostname)) return false
  const labels = start.hostname.split('.')
  if (labels.length < 2) return false
  const [second, top] = labels.slice(-2)
  if (SHARED_SECOND_LEVEL.has(second) && top.length === 2) return false
  const parent = `${second}.${top}`
  return target.hostname === parent || target.hostname.endsWith(`.${parent}`)
}

/**
 * Sends one request and follows its redirects (keeping the method and body), with the password
 * only where mayAuth allows it. `doing` says what the request is for, to finish "Could not …" in
 * an error. A 401 is an AuthError; any other status is the caller's to judge.
 */
async function call(
  account: DavAccount,
  method: string,
  url: string,
  doing: string,
  opts: { body?: string; headers?: Record<string, string>; signal?: AbortSignal } = {},
): Promise<Reply> {
  const start = startOf(account)
  const signal = opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(TIMEOUT)]) : AbortSignal.timeout(TIMEOUT)
  let at: URL
  try {
    at = new URL(url)
  } catch {
    throw new Error(`Could not ${doing}: "${String(url).slice(0, 200)}" is not a web address.`)
  }
  // A request about one event stays in that event's calendar: a redirect elsewhere is not followed, so a calendar
  // the bot was not let near cannot be reached by way of one it was.
  const fence = /^(GET|PUT|DELETE)$/.test(method)
  for (let hop = 0; ; hop++) {
    allowed(at)
    const auth = mayAuth(start, at)
    const headers: Record<string, string> = { ...opts.headers }
    if (auth) headers.authorization = `Basic ${Buffer.from(`${account.user}:${account.password}`).toString('base64')}`
    let res: Response
    let body: string
    try {
      res = await fetch(at, { method, headers, body: opts.body, redirect: 'manual', signal })
      const location = res.headers.get('location')
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel()
        if (hop >= HOPS) throw new Error(`Could not ${doing}: the calendar server kept sending OpenKumi elsewhere.`)
        // An event is where it was found: one that is said to be elsewhere is not followed, not even within its calendar.
        if (fence) throw new Error(`Could not ${doing}: the calendar server sent OpenKumi outside the event's calendar.`)
        at = new URL(location, at)
        continue
      }
      body = await res.text()
    } catch (e) {
      throw unreachable(e, doing, at, opts.signal)
    }
    if (res.status === 401) {
      if (auth) throw new AuthError()
      throw new Error(`Could not ${doing}: the calendar server sent OpenKumi to ${at.host}, which it does not trust with the password.`)
    }
    return { status: res.status, headers: res.headers, body, url: at.href }
  }
}

/** The error for a request that got no answer. A stop asked for by the caller is passed on as it came. */
function unreachable(e: any, doing: string, at: URL, caller?: AbortSignal): unknown {
  if (caller?.aborted) return caller.reason ?? e
  if (e instanceof Error && e.message.startsWith('Could not ')) return e
  if (e?.name === 'TimeoutError') return new Error(`Could not ${doing}: ${at.host} did not answer within ${TIMEOUT / 1000} seconds.`)
  let why = ''
  for (let c = e, depth = 0; c && depth < 5 && !why; c = c.cause, depth++) why = typeof c.code === 'string' ? c.code : ''
  return new Error(`Could not ${doing}: ${at.host} could not be reached${why ? ` (${why})` : ''}.`)
}

/** Whether a reply means it worked. */
const ok = (reply: Reply) => reply.status >= 200 && reply.status < 300

/** Throws the error for a reply that did not work. */
function refuse(reply: Reply, doing: string): never {
  if (reply.status === 404) throw new Error(`Could not ${doing}: it is not there (HTTP 404).`)
  throw new Error(`Could not ${doing} (HTTP ${reply.status}).`)
}

// ---- WebDAV replies

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  // Servers write a carriage return in calendar data as &#13;: this turns it back.
  htmlEntities: true,
})

/** What the XML parser gave as one node or several, as a list. */
const list = (x: any): any[] => (x == null || x === '' ? [] : Array.isArray(x) ? x : [x])

/** The text in a node, whether or not it also has attributes. */
const text = (x: any): string => (x == null ? '' : typeof x === 'object' ? String(x['#text'] ?? '') : String(x)).trim()

/** The first address in a property that holds addresses (such as current-user-principal), resolved against `base`. */
function hrefIn(prop: any, base: string): string {
  const href = text(list(prop?.href)[0])
  return href ? new URL(href, base).href : ''
}

/** One resource in a multistatus reply, with the properties the server found. */
interface DavResource {
  href: string
  props: Record<string, any>
}

/** The resources in a multistatus reply. Properties the server reported as missing or forbidden are left out. */
function multistatus(reply: Reply): DavResource[] {
  let doc: any
  try {
    doc = parser.parse(reply.body)
  } catch {
    throw new Error('The calendar server answered with something that is not XML.')
  }
  const out: DavResource[] = []
  for (const r of list(doc?.multistatus?.response)) {
    const href = text(list(r?.href)[0])
    if (!href) continue
    const props: Record<string, any> = {}
    for (const stat of list(r.propstat)) {
      const status = text(stat?.status)
      if (status && !/\s2\d\d(\s|$)/.test(status)) continue
      for (const p of list(stat?.prop)) if (typeof p === 'object') Object.assign(props, p)
    }
    out.push({ href: new URL(href, reply.url).href, props })
  }
  return out
}

const NAMESPACES = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/" xmlns:cs="http://calendarserver.org/ns/"'
const XML = 'application/xml; charset=utf-8'

/** Asks for properties of a resource (depth 0) or of it and what it holds (depth 1). */
async function propfind(account: DavAccount, url: string, depth: '0' | '1', props: string, doing: string, signal?: AbortSignal) {
  const body = `<?xml version="1.0" encoding="utf-8"?>\n<d:propfind ${NAMESPACES}><d:prop>${props}</d:prop></d:propfind>`
  const reply = await call(account, 'PROPFIND', url, doing, { body, headers: { depth, 'content-type': XML }, signal })
  if (reply.status !== 207) refuse(reply, doing)
  return { reply, resources: multistatus(reply) }
}

/** A collection's address always ends in a slash. */
const withSlash = (url: string) => (url.endsWith('/') ? url : `${url}/`)

/** The calendar an event's file is in. */
const parentOf = (href: string) => new URL('./', href).href

/** Calendar names by id, learned in discover, so errors can name the calendar. */
const names = new Map<string, string>()
const calendarName = (id: string) => (names.has(withSlash(id)) ? `the calendar “${names.get(withSlash(id))}”` : 'the calendar')

/** Apple's colors come as '#RRGGBBAA'; this keeps '#rrggbb'. */
function colorOf(value: string): string {
  const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value)
  return m ? `#${m[1].toLowerCase()}` : ''
}

// ---- finding the calendars

/** Finds the account's calendars and its own email addresses. */
export async function discover(account: DavAccount, signal?: AbortSignal): Promise<{ calendars: CalendarInfo[]; addresses: string[] }> {
  const start = startOf(account)
  const doing = 'find the calendars'

  // Who the account is: asked at the well-known address first, as iCloud expects, then at the start.
  let principal = ''
  let failure: unknown
  for (const where of [new URL('/.well-known/caldav', start).href, withSlash(start.href)]) {
    try {
      const { reply, resources } = await propfind(account, where, '0', '<d:current-user-principal/>', doing, signal)
      principal = resources.map((r) => hrefIn(r.props['current-user-principal'], reply.url)).find(Boolean) ?? ''
      if (principal) break
    } catch (e) {
      if (e instanceof AuthError || signal?.aborted) throw e
      failure = e
    }
  }
  if (!principal) throw failure ?? new Error(`Could not ${doing}: the server did not say whose calendars these are.`)

  // Where its calendars are, which on iCloud is another host, and its own addresses.
  const who = await propfind(account, principal, '0', '<c:calendar-home-set/><c:calendar-user-address-set/>', doing, signal)
  const props = who.resources.find((r) => r.props['calendar-home-set'])?.props ?? who.resources[0]?.props ?? {}
  const homeHref = hrefIn(props['calendar-home-set'], who.reply.url)
  if (!homeHref) throw new Error(`Could not ${doing}: the server did not say where the calendars are.`)
  const home = withSlash(homeHref)
  const hrefs = list(props['calendar-user-address-set']?.href)
  hrefs.sort((a, b) => Number(b?.['@_preferred'] === '1') - Number(a?.['@_preferred'] === '1'))
  const addresses: string[] = []
  for (const h of hrefs.map(text)) {
    const email = /^mailto:(.+)$/i.exec(h)?.[1]
    if (email && !addresses.some((a) => a.toLowerCase() === email.toLowerCase())) addresses.push(email)
  }

  // The calendars themselves.
  const wanted =
    '<d:displayname/><d:resourcetype/><c:supported-calendar-component-set/><d:current-user-privilege-set/><a:calendar-color/><a:calendar-order/>'
  const found = await propfind(account, home, '1', wanted, doing, signal)
  const calendars: (CalendarInfo & { order: number })[] = []
  for (const r of found.resources) {
    const kind = r.props.resourcetype
    if (withSlash(r.href) === home || !kind || typeof kind !== 'object' || !('calendar' in kind)) continue
    const id = withSlash(r.href)
    const segment = decodeURIComponent(new URL(id).pathname.split('/').filter(Boolean).pop() ?? '')
    const comps = r.props['supported-calendar-component-set']
    // A calendar that does not say what it holds may hold anything.
    const events = comps === undefined || list(comps?.comp).some((c) => String(c?.['@_name'] ?? '').toUpperCase() === 'VEVENT')
    const privileges = r.props['current-user-privilege-set']
    const granted = new Set(list(privileges?.privilege).flatMap((p) => (p && typeof p === 'object' ? Object.keys(p) : [])))
    const canWrite = privileges === undefined || ['all', 'write', 'write-content'].some((p) => granted.has(p))
    const order = Number(text(r.props['calendar-order']))
    calendars.push({
      id,
      name: text(r.props.displayname) || segment,
      color: colorOf(text(r.props['calendar-color'])),
      readOnly: !canWrite || 'subscribed' in kind,
      events,
      order: Number.isFinite(order) && text(r.props['calendar-order']) ? order : Infinity,
    })
  }
  calendars.sort((a, b) => a.order - b.order)
  for (const c of calendars) names.set(c.id, c.name)
  return { calendars: calendars.map(({ order: _, ...c }) => c), addresses }
}

// ---- times

/** The owner's time zone, as this computer has it. */
export function zone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

const formats = new Map<string, Intl.DateTimeFormat>()

/** The wall-clock time in a zone at a moment. */
function wallClock(ms: number, tz: string) {
  let format = formats.get(tz)
  if (!format) {
    const parts = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' } as const
    format = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', ...parts })
    formats.set(tz, format)
  }
  const got: Record<string, number> = {}
  for (const p of format.formatToParts(new Date(ms))) if (p.type !== 'literal') got[p.type] = Number(p.value)
  return { year: got.year, month: got.month, day: got.day, hour: got.hour, minute: got.minute, second: got.second }
}

/** How far ahead of UTC a zone is at a moment, in milliseconds. */
function offsetAt(ms: number, tz: string): number {
  const whole = Math.floor(ms / 1000) * 1000
  const w = wallClock(whole, tz)
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - whole
}

/** The moment a wall-clock time happens in a zone. A time skipped when the clocks go forward lands an hour later. */
function fromWall(year: number, month: number, day: number, hour: number, minute: number, second: number, tz: string): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second)
  const first = offsetAt(guess, tz)
  const second_ = offsetAt(guess - first, tz)
  return new Date(guess - (second_ === first ? first : second_))
}

/** Whether this computer knows a time zone by that name. */
const zonesKnown = new Map<string, boolean>()
function knownZone(tz: string): boolean {
  let known = zonesKnown.get(tz)
  if (known === undefined) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz })
      known = true
    } catch {
      known = false
    }
    zonesKnown.set(tz, known)
  }
  return known
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0')

/** A moment as ISO 8601 with the owner's offset, such as 2026-12-04T09:00:00+01:00. */
function isoIn(when: Date, tz = zone()): string {
  const ms = Math.floor(when.getTime() / 1000) * 1000
  const w = wallClock(ms, tz)
  const offset = Math.round(offsetAt(ms, tz) / 60_000)
  const sign = offset < 0 ? '-' : '+'
  const abs = Math.abs(offset)
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}T${pad(w.hour)}:${pad(w.minute)}:${pad(w.second)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}

/** The day a moment falls on in a zone, as YYYY-MM-DD. */
function dayIn(when: Date, tz = zone()): string {
  const w = wallClock(when.getTime(), tz)
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`
}

/** A moment in UTC, as a time ending in Z. */
const isoUtc = (when: Date) => when.toISOString().replace(/\.\d{3}Z$/, 'Z')

const WHEN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

/** Reads a time: without an offset it is wall-clock time in the owner's zone; with Z or an offset, it is that moment. */
export function toInstant(t: string): Date {
  const m = WHEN.exec(String(t ?? '').trim())
  const [year, month, day, hour, minute, second] = (m?.slice(1, 7) ?? []).map((v) => Number(v ?? 0))
  if (!m || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month) || hour > 23 || minute > 59 || second > 59) {
    throw new Error(`"${String(t).slice(0, 60)}" is not a time OpenKumi can read: use YYYY-MM-DDTHH:mm, with or without seconds and an offset such as Z or +01:00.`)
  }
  const offset = m[7]
  if (!offset) return fromWall(year, month, day, hour, minute, second, zone())
  if (offset.toUpperCase() === 'Z') return new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  const [, sign, hh, mm] = /^([+-])(\d{2}):?(\d{2})$/.exec(offset)!
  const ahead = (Number(hh) * 60 + Number(mm)) * 60_000 * (sign === '-' ? -1 : 1)
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second) - ahead)
}

/** Checks a day written as YYYY-MM-DD. */
function checkDay(day: string, what: string): string {
  const m = DAY.exec(String(day ?? '').trim())
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12 || Number(m[3]) < 1 || Number(m[3]) > daysInMonth(Number(m[1]), Number(m[2]))) {
    throw new Error(`The ${what} "${String(day).slice(0, 40)}" is not a day: use YYYY-MM-DD.`)
  }
  return m[0]
}

/** A day some days after another, both as YYYY-MM-DD. */
function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** How many days apart two days are. */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

// ---- reading iCalendar data

const UTC = ICAL.Timezone.utcTimezone
const FLOATING = ICAL.Timezone.localTimezone
const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

/** A moment as an iCalendar time in UTC. */
const utcTime = (when: Date) => ICAL.Time.fromJSDate(when, true)

/** Reads a calendar file. */
function parseIcs(ics: string): ICAL.Component {
  let root: ICAL.Component
  try {
    const parsed = ICAL.parse(ics)
    root = new ICAL.Component(Array.isArray(parsed[0]) ? parsed[0] : parsed)
  } catch {
    throw new Error('The event could not be read: its calendar data is broken.')
  }
  if (root.name !== 'vcalendar') throw new Error('The event could not be read: it is not calendar data.')
  return root
}

/** The calendar data to send for a calendar. */
const icsOf = (vcal: ICAL.Component) => `${vcal.toString()}\r\n`

/**
 * The IANA zone an event's floating times are read in: the zone its start names when the file
 * has no definition of it (iCloud always includes one), or else the owner's.
 */
function wallZone(comp: ICAL.Component): string {
  const tzid = comp.getFirstProperty('dtstart')?.getParameter('tzid')
  return typeof tzid === 'string' && knownZone(tzid) ? tzid : zone()
}

/** When an iCalendar time happens. Days are read in the owner's zone, floating times in `wz`. */
function instantOf(t: ICAL.Time, wz: string): Date {
  if (t.isDate) return fromWall(t.year, t.month, t.day, 0, 0, 0, zone())
  if (!t.zone || t.zone === FLOATING) return fromWall(t.year, t.month, t.day, t.hour, t.minute, t.second, wz)
  return t.toJSDate()
}

/** A time as a key that sorts and compares across zones: the day for days, else the moment in UTC. */
const keyOf = (t: ICAL.Time, wz: string) => (t.isDate ? t.toString().slice(0, 10) : instantOf(t, wz).toISOString())

/** A time as CalEvent.occurrence gives it. */
const occurrenceOf = (t: ICAL.Time, wz: string) => (t.isDate ? t.toString().slice(0, 10) : isoUtc(instantOf(t, wz)))

/** A moment written the way `like` is written: as a day, in UTC, in its zone, or floating. */
function timeLike(when: Date, like: ICAL.Time, likeTzid: unknown, wz: string): { time: ICAL.Time; tzid?: string } {
  if (like.isDate) return { time: ICAL.Time.fromDateString(dayIn(when)) }
  if (like.zone === UTC) return { time: utcTime(when) }
  if (like.zone && like.zone !== FLOATING) return { time: utcTime(when).convertToZone(like.zone), tzid: like.zone.tzid }
  const w = wallClock(when.getTime(), wz)
  return { time: new ICAL.Time({ ...w, isDate: false }, FLOATING), tzid: typeof likeTzid === 'string' ? likeTzid : undefined }
}

/** Sets a date or time property, with its TZID when it has one. */
function setTime(comp: ICAL.Component, name: string, t: { time: ICAL.Time; tzid?: string }): void {
  let prop = comp.getFirstProperty(name)
  if (!prop) prop = comp.addProperty(new ICAL.Property(name))
  if (t.tzid && !t.time.isDate) prop.setParameter('tzid', t.tzid)
  else prop.removeParameter('tzid')
  prop.setValue(t.time)
}

/** The events in a file that share a UID: the event itself, and the occurrences changed on their own. */
interface Series {
  master: ICAL.Component | null
  overrides: ICAL.Component[]
}

/** The series in a calendar file. A file normally holds one. */
function seriesIn(vcal: ICAL.Component): Series[] {
  const byUid = new Map<string, Series>()
  for (const ev of vcal.getAllSubcomponents('vevent')) {
    if (!ev.hasProperty('dtstart')) continue
    const uid = String(ev.getFirstPropertyValue('uid') ?? '')
    let s = byUid.get(uid)
    if (!s) byUid.set(uid, (s = { master: null, overrides: [] }))
    if (ev.hasProperty('recurrence-id')) s.overrides.push(ev)
    else s.master ??= ev
  }
  return [...byUid.values()]
}

/** The series an event's file is about. */
function onlySeries(vcal: ICAL.Component): Series {
  const s = seriesIn(vcal)[0]
  if (!s) throw new Error('That file holds no event.')
  return s
}

const isRepeating = (master: ICAL.Component) => master.hasProperty('rrule') || master.hasProperty('rdate')
const ridOf = (o: ICAL.Component) => o.getFirstPropertyValue('recurrence-id') as ICAL.Time
/** An event's start and end, with the end worked out from DURATION or the start when there is no DTEND. */
function spanOf(comp: ICAL.Component): { start: ICAL.Time; end: ICAL.Time } {
  const ev = new ICAL.Event(comp, { exceptions: [] })
  return { start: ev.startDate.clone(), end: ev.endDate.clone() }
}

/** How many times a repeating event may be stepped through before giving up on it. */
const MAX_STEPS = 100_000

/** The last day an all-day event covers: the day before its (exclusive) end, and never before its start. */
function lastDay(start: ICAL.Time, end: ICAL.Time): string {
  const first = start.toString().slice(0, 10)
  if (!end.isDate) return first
  const last = addDays(end.toString().slice(0, 10), -1)
  return last < first ? first : last
}

const STATUSES = new Set(['accepted', 'declined', 'tentative', 'needs-action'])
const stripMailto = (v: unknown) => String(v ?? '').replace(/^mailto:/i, '')

/** Minutes before the start of each alert. Apple's placeholder for "no alert" (ACTION:NONE) is not one. */
function alertsOf(comp: ICAL.Component, start: Date, end: Date): number[] {
  const out: number[] = []
  for (const alarm of comp.getAllSubcomponents('valarm')) {
    if (String(alarm.getFirstPropertyValue('action') ?? '').toUpperCase() === 'NONE') continue
    const trigger = alarm.getFirstProperty('trigger')
    const value = trigger?.getFirstValue()
    let at: number
    if (value instanceof ICAL.Duration) {
      const fromEnd = String(trigger!.getParameter('related') ?? '').toUpperCase() === 'END'
      at = (fromEnd ? end : start).getTime() + value.toSeconds() * 1000
    } else if (value instanceof ICAL.Time) {
      at = instantOf(value, zone()).getTime()
    } else continue
    out.push(Math.round((start.getTime() - at) / 60_000))
  }
  return out
}

/** An event, or an occurrence of one, as this module gives it out. */
function eventFrom(
  comp: ICAL.Component,
  where: { href: string; calendar: string },
  span: { start: ICAL.Time; end: ICAL.Time },
  occurrence: { rid: ICAL.Time; wz: string } | null,
  repeating: boolean,
): CalEvent {
  const wz = wallZone(comp)
  const allDay = span.start.isDate
  const from = instantOf(span.start, wz)
  const to = instantOf(span.end, wz)
  const attendees: Attendee[] = comp.getAllProperties('attendee').map((p) => {
    const name = p.getParameter('cn')
    const status = String(p.getParameter('partstat') ?? '').toLowerCase()
    return {
      email: stripMailto(p.getFirstValue()),
      ...(typeof name === 'string' && name ? { name } : {}),
      ...(STATUSES.has(status) ? { status: status as Attendee['status'] } : {}),
    }
  })
  return {
    href: where.href,
    calendar: where.calendar,
    uid: String(comp.getFirstPropertyValue('uid') ?? ''),
    ...(occurrence ? { occurrence: occurrenceOf(occurrence.rid, occurrence.wz) } : {}),
    repeating,
    title: String(comp.getFirstPropertyValue('summary') ?? ''),
    allDay,
    start: allDay ? { date: span.start.toString().slice(0, 10) } : { at: isoIn(from) },
    end: allDay ? { date: lastDay(span.start, span.end) } : { at: isoIn(to) },
    location: String(comp.getFirstPropertyValue('location') ?? ''),
    notes: String(comp.getFirstPropertyValue('description') ?? ''),
    url: String(comp.getFirstPropertyValue('url') ?? ''),
    attendees,
    organizer: stripMailto(comp.getFirstPropertyValue('organizer')),
    alerts: alertsOf(comp, from, to),
  }
}

/** Whether a stretch of time touches [from, to). An event with no length counts when it starts inside. */
function overlaps(span: { start: ICAL.Time; end: ICAL.Time }, wz: string, from: number, to: number): boolean {
  const start = instantOf(span.start, wz).getTime()
  const end = instantOf(span.end, wz).getTime()
  return start < to && (end > from || (end <= start && start >= from))
}

/** The events and occurrences in a calendar file that touch [from, to), with repeating events worked out here. */
function eventsIn(vcal: ICAL.Component, where: { href: string; calendar: string }, from: number, to: number): CalEvent[] {
  const out: CalEvent[] = []
  for (const s of seriesIn(vcal)) {
    if (!s.master) {
      // Only some occurrences were shared with the owner: each stands on its own.
      for (const o of s.overrides) {
        const span = spanOf(o)
        if (overlaps(span, wallZone(o), from, to)) out.push(eventFrom(o, where, span, { rid: ridOf(o), wz: wallZone(o) }, true))
      }
      continue
    }
    const master = s.master
    const wz = wallZone(master)
    const span = spanOf(master)
    if (!isRepeating(master)) {
      if (overlaps(span, wz, from, to)) out.push(eventFrom(master, where, span, null, false))
      continue
    }
    const overrides = new Map(s.overrides.map((o) => [keyOf(ridOf(o), wallZone(o)), o]))
    const length = span.end.subtractDate(span.start)
    const seen = new Set<string>()
    const steps = new ICAL.Event(master, { exceptions: [] }).iterator()
    for (let step = 0; step < MAX_STEPS; step++) {
      const next = steps.next()
      if (!next) break
      const rid = next.clone()
      if (instantOf(rid, wz).getTime() >= to) break
      const key = keyOf(rid, wz)
      seen.add(key)
      const override = overrides.get(key)
      if (override) {
        const moved = spanOf(override)
        if (overlaps(moved, wallZone(override), from, to)) out.push(eventFrom(override, where, moved, { rid, wz }, true))
        continue
      }
      const end = rid.clone()
      end.addDuration(length)
      const occurrence = { start: rid, end }
      if (overlaps(occurrence, wz, from, to)) out.push(eventFrom(master, where, occurrence, { rid, wz }, true))
    }
    // Occurrences moved into the stretch from a later day, which the steps above stopped short of.
    const excluded = new Set(master.getAllProperties('exdate').flatMap((p) => p.getValues().map((t: ICAL.Time) => keyOf(t, wz))))
    for (const [key, override] of overrides) {
      if (seen.has(key) || excluded.has(key)) continue
      const moved = spanOf(override)
      if (overlaps(moved, wallZone(override), from, to)) {
        out.push(eventFrom(override, where, moved, { rid: ridOf(override), wz: wallZone(override) }, true))
      }
    }
  }
  return out
}

/** Whether a repeating event has an occurrence due at `key` (see keyOf). */
function occursAt(master: ICAL.Component, key: string, wz: string): boolean {
  const steps = new ICAL.Event(master, { exceptions: [] }).iterator()
  for (let step = 0; step < MAX_STEPS; step++) {
    const next = steps.next()
    if (!next) return false
    const k = keyOf(next, wz)
    if (k === key) return true
    if (k > key) return false
  }
  return false
}

/** One occurrence of a series, as asked for by CalEvent.occurrence: the time it was due, written like the event's start, and its own changed copy if it has one. */
function findOccurrence(s: Series, occurrence: string): { rid: { time: ICAL.Time; tzid?: string }; wz: string; override: ICAL.Component | null } {
  const given = String(occurrence ?? '').trim()
  if (!s.master) {
    for (const o of s.overrides) {
      const wz = wallZone(o)
      const rid = ridOf(o)
      const asked = DAY.test(given) ? checkDay(given, 'occurrence') : rid.isDate ? '' : toInstant(given).toISOString()
      if (keyOf(rid, wz) === asked) return { rid: { time: rid }, wz, override: o }
    }
    throw new Error(`The event has no occurrence at ${given.slice(0, 40)}.`)
  }
  const master = s.master
  if (!isRepeating(master)) throw new Error('That event does not repeat, so it has no occurrences: leave the occurrence out.')
  const wz = wallZone(master)
  const startProp = master.getFirstProperty('dtstart')!
  const start = startProp.getFirstValue() as ICAL.Time
  let rid: { time: ICAL.Time; tzid?: string }
  if (start.isDate) {
    if (!DAY.test(given)) throw new Error('That event lasts all day: give the occurrence as YYYY-MM-DD.')
    rid = { time: ICAL.Time.fromDateString(checkDay(given, 'occurrence')) }
  } else {
    if (DAY.test(given)) throw new Error('Give the occurrence as the time it was due to start, as the event list shows it (such as 2026-12-09T08:00:00Z).')
    rid = timeLike(toInstant(given), start, startProp.getParameter('tzid'), wz)
  }
  const key = keyOf(rid.time, wz)
  const override = s.overrides.find((o) => keyOf(ridOf(o), wallZone(o)) === key) ?? null
  if (!override && !occursAt(master, key, wz)) throw new Error(`The event does not happen at ${given.slice(0, 40)}.`)
  return { rid, wz, override }
}

/** The event (or one occurrence of it) in a calendar file. */
function eventIn(vcal: ICAL.Component, href: string, calendar: string, occurrence?: string): CalEvent {
  const s = onlySeries(vcal)
  const where = { href, calendar }
  if (occurrence) {
    const at = findOccurrence(s, occurrence)
    if (at.override) return eventFrom(at.override, where, spanOf(at.override), { rid: at.rid.time, wz: at.wz }, true)
    const span = spanOf(s.master!)
    const end = at.rid.time.clone()
    end.addDuration(span.end.subtractDate(span.start))
    return eventFrom(s.master!, where, { start: at.rid.time, end }, { rid: at.rid.time, wz: at.wz }, true)
  }
  if (s.master) return eventFrom(s.master, where, spanOf(s.master), null, isRepeating(s.master))
  if (s.overrides.length > 1) throw new Error('Say which occurrence of the event you mean.')
  const o = s.overrides[0]
  return eventFrom(o, where, spanOf(o), { rid: ridOf(o), wz: wallZone(o) }, true)
}

// ---- writing iCalendar data

const EMAIL = /^[^\s@:;,<>"'()\\]+@[^\s@:;,<>"'()\\]+$/

/** An email address, checked, without "mailto:". */
function emailOf(value: unknown): string {
  const email = stripMailto(value).trim()
  if (!EMAIL.test(email)) throw new Error(`"${email.slice(0, 80)}" is not an email address.`)
  return email
}

/** A name fit for a CN parameter: one line, no double quotes. */
const cnOf = (name: unknown) => String(name ?? '').replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim()

/** Sets a text property, or removes it when the text is empty. ical.js escapes what needs escaping. */
function setText(comp: ICAL.Component, name: string, value: unknown): void {
  const v = String(value ?? '').trim()
  if (v) comp.updatePropertyWithValue(name, v)
  else comp.removeAllProperties(name)
}

/** The day an EventTime falls on: its date, or the day of its time in the owner's zone. */
function dayOf(t: EventTime | undefined, what: string): string {
  if (t?.date) return checkDay(t.date, what)
  if (t?.at) return dayIn(toInstant(t.at))
  throw new Error(`The ${what} needs a date (YYYY-MM-DD) or a time.`)
}

/** What apply needs to know besides the change. */
interface EditContext {
  isNew: boolean
  /** The series, when the whole of a repeating event is changed. */
  series?: Series
  /** The owner's address, for an event that gets attendees and has no organizer yet. */
  organizer?: string
}

/** Sets an event's start and end. Moving the start keeps the event's length unless a new end is given. */
function setTimes(vcal: ICAL.Component, comp: ICAL.Component, change: EventChange, ctx: EditContext): void {
  const old = ctx.isNew ? null : spanOf(comp)
  const wasAllDay = old ? old.start.isDate : false
  const allDay = change.allDay ?? (old ? wasAllDay : !change.start?.at)
  if (!old && !change.start) throw new Error('A new event needs a start.')
  if (old && allDay !== wasAllDay) {
    if (!change.start) throw new Error('To switch an event between all-day and timed, give its new start too.')
    if (ctx.series) throw new Error('A repeating event cannot be switched between all-day and timed; change one occurrence instead.')
  }
  const startProp = comp.getFirstProperty('dtstart')
  const tzid = old ? startProp?.getParameter('tzid') : undefined
  comp.removeAllProperties('duration')

  if (allDay) {
    const first = change.start ? dayOf(change.start, 'start') : old!.start.toString().slice(0, 10)
    let last = first
    if (change.end) last = dayOf(change.end, 'end')
    else if (old && wasAllDay) last = addDays(first, daysBetween(old.start.toString().slice(0, 10), lastDay(old.start, old.end)))
    if (last < first) throw new Error('The event cannot end before it starts.')
    setTime(comp, 'dtstart', { time: ICAL.Time.fromDateString(first) })
    setTime(comp, 'dtend', { time: ICAL.Time.fromDateString(addDays(last, 1)) })
  } else {
    if (change.start && !change.start.at) throw new Error('A timed event needs start.at (YYYY-MM-DDTHH:mm); for an all-day event, set allDay.')
    if (change.end && !change.end.at) throw new Error('A timed event needs end.at, not end.date.')
    const wz = wallZone(comp)
    const from = change.start ? toInstant(change.start.at!) : instantOf(old!.start, wz)
    let to = new Date(from.getTime() + 3_600_000)
    if (change.end) to = toInstant(change.end.at!)
    else if (old && !wasAllDay) to = new Date(from.getTime() + instantOf(old.end, wz).getTime() - instantOf(old.start, wz).getTime())
    if (to < from) throw new Error('The event cannot end before it starts.')
    // An event kept in a time zone stays in it, so it still moves with daylight saving time.
    const tz = typeof tzid === 'string' ? vcal.getTimeZoneByID(tzid) : null
    const place = (when: Date) => (tz ? { time: utcTime(when).convertToZone(tz), tzid: tz.tzid } : { time: utcTime(when) })
    setTime(comp, 'dtstart', place(from))
    setTime(comp, 'dtend', place(to))
  }
  if (ctx.series && old) shiftSeries(ctx.series, old.start, comp.getFirstPropertyValue('dtstart') as ICAL.Time, wallZone(comp))
}

/** Moves a time into a zone, reading a floating time in `wz`. */
const into = (t: ICAL.Time, z: ICAL.Timezone, wz: string) => (!t.zone || t.zone === FLOATING ? utcTime(instantOf(t, wz)) : t).convertToZone(z)

/**
 * When a repeating event moves, its skipped days (EXDATE) and its separately changed occurrences
 * (RECURRENCE-ID) move by the same wall-clock amount, so they still match the occurrences they
 * were about. A weekly event on one weekday that moves to another keeps repeating on the new one.
 */
function shiftSeries(s: Series, oldStart: ICAL.Time, newStart: ICAL.Time, wz: string): void {
  const master = s.master!
  if (oldStart.isDate !== newStart.isDate) return
  const props = [...master.getAllProperties('exdate'), ...s.overrides.map((o) => o.getFirstProperty('recurrence-id')!)]
  const shift = (move: (t: ICAL.Time) => ICAL.Time, z?: ICAL.Timezone) => {
    for (const p of props) {
      const moved = p.getValues().map((t: ICAL.Time) => move(t))
      if (z && moved.some((t: ICAL.Time) => !t.isDate)) {
        if (z === UTC) p.removeParameter('tzid')
        else p.setParameter('tzid', z.tzid)
      }
      if (p.name === 'exdate') p.setValues(moved)
      else p.setValue(moved[0])
    }
  }
  let before = oldStart
  if (oldStart.isDate) {
    const days = daysBetween(oldStart.toString(), newStart.toString())
    if (!days) return
    shift((t) => {
      const c = t.clone()
      c.adjust(days, 0, 0, 0)
      return c
    })
  } else {
    const z = newStart.zone && newStart.zone !== FLOATING ? newStart.zone : UTC
    before = into(oldStart, z, wz)
    const seconds = newStart.subtractDate(before).toSeconds()
    if (!seconds) return
    shift((t) => {
      if (t.isDate) return t
      const c = into(t, z, wz)
      c.adjust(0, 0, 0, seconds)
      return c
    }, z)
  }
  const rule = master.getFirstProperty('rrule')
  const recur = rule?.getFirstValue()
  if (rule && recur instanceof ICAL.Recur && recur.freq === 'WEEKLY') {
    const by = recur.parts.BYDAY
    const was = WEEKDAYS[before.dayOfWeek() - 1]
    const now = WEEKDAYS[newStart.dayOfWeek() - 1]
    if (Array.isArray(by) && by.length === 1 && by[0] === was && was !== now) {
      recur.parts.BYDAY = [now]
      rule.setValue(recur)
    }
  }
}

/** Gives an event its attendees. Someone already invited keeps their answer. */
function setAttendees(comp: ICAL.Component, attendees: Attendee[], organizer: string | undefined): void {
  if (!Array.isArray(attendees)) throw new Error('The attendees must be a list.')
  const before = new Map(comp.getAllProperties('attendee').map((p) => [stripMailto(p.getFirstValue()).toLowerCase(), p]))
  const wanted = attendees.map((a) => {
    const email = emailOf(a?.email)
    const status = a?.status === undefined ? undefined : String(a.status).toLowerCase()
    if (status !== undefined && !STATUSES.has(status)) throw new Error(`"${status.slice(0, 40)}" is not an answer: use accepted, declined, tentative or needs-action.`)
    return { email, name: a?.name ? cnOf(a.name) : '', status }
  })
  if (wanted.length && !comp.hasProperty('organizer')) {
    if (!organizer) throw new Error('An event with attendees needs an organizer: the owner’s own email address.')
    comp.addPropertyWithValue('organizer', `mailto:${emailOf(organizer)}`)
  }
  comp.removeAllProperties('attendee')
  for (const a of wanted) {
    let prop = before.get(a.email.toLowerCase())
    if (!prop) {
      prop = new ICAL.Property('attendee')
      prop.setParameter('partstat', 'NEEDS-ACTION')
      prop.setParameter('rsvp', 'TRUE')
      prop.setValue(`mailto:${a.email}`)
    }
    if (a.name) prop.setParameter('cn', a.name)
    if (a.status) prop.setParameter('partstat', a.status.toUpperCase())
    comp.addProperty(prop)
  }
}

/** Replaces an event's alerts with one display alert per number of minutes before the start. */
function setAlerts(comp: ICAL.Component, alerts: number[]): void {
  if (!Array.isArray(alerts)) throw new Error('The alerts must be a list of minutes before the start.')
  const minutes = alerts.map((m) => {
    const n = Number(m)
    if (!Number.isFinite(n)) throw new Error(`"${String(m).slice(0, 20)}" is not a number of minutes.`)
    return Math.round(n)
  })
  for (const alarm of [...comp.getAllSubcomponents('valarm')]) comp.removeSubcomponent(alarm)
  for (const m of minutes) {
    const alarm = new ICAL.Component('valarm')
    alarm.addPropertyWithValue('action', 'DISPLAY')
    alarm.addPropertyWithValue('description', 'Reminder')
    alarm.addPropertyWithValue('trigger', ICAL.Duration.fromSeconds(-m * 60))
    comp.addSubcomponent(alarm)
  }
}

/** Marks an event as changed now, so other apps take the new version. */
function stamp(comp: ICAL.Component, isNew: boolean): void {
  const now = utcTime(new Date())
  comp.updatePropertyWithValue('dtstamp', now)
  comp.updatePropertyWithValue('last-modified', now)
  if (isNew) {
    comp.updatePropertyWithValue('created', now)
    comp.updatePropertyWithValue('sequence', 0)
  } else {
    comp.updatePropertyWithValue('sequence', (Number(comp.getFirstPropertyValue('sequence')) || 0) + 1)
  }
}

/** Applies a change to one event in a calendar file, leaving everything it does not mention as it was. */
function apply(vcal: ICAL.Component, comp: ICAL.Component, change: EventChange & { organizer?: string }, ctx: EditContext): void {
  if (!change || typeof change !== 'object') throw new Error('Say what to change.')
  if (change.title !== undefined || ctx.isNew) {
    if (!String(change.title ?? '').trim()) throw new Error('An event needs a title.')
    setText(comp, 'summary', change.title)
  }
  if (change.location !== undefined) {
    // Apple's map pin belongs to the old place.
    if (String(change.location).trim() !== String(comp.getFirstPropertyValue('location') ?? '')) comp.removeAllProperties('x-apple-structured-location')
    setText(comp, 'location', change.location)
  }
  if (change.notes !== undefined) setText(comp, 'description', change.notes)
  if (change.url !== undefined) {
    const raw = String(change.url ?? '').trim()
    if (!raw) comp.removeAllProperties('url')
    else {
      let url: URL
      try {
        url = new URL(raw)
      } catch {
        throw new Error(`"${raw.slice(0, 80)}" is not a web address.`)
      }
      comp.updatePropertyWithValue('url', url.href)
    }
  }
  const wasAllDay = ctx.isNew ? undefined : (comp.getFirstPropertyValue('dtstart') as ICAL.Time | null)?.isDate
  if (ctx.isNew || change.start || change.end || (change.allDay !== undefined && change.allDay !== wasAllDay)) setTimes(vcal, comp, change, ctx)
  if (change.attendees !== undefined) setAttendees(comp, change.attendees, change.organizer ?? ctx.organizer)
  if (change.alerts !== undefined) setAlerts(comp, change.alerts)
  stamp(comp, ctx.isNew)
}

/** A changed copy of one occurrence of a repeating event, made from the event itself and added to its file. */
function makeOverride(vcal: ICAL.Component, master: ICAL.Component, rid: { time: ICAL.Time; tzid?: string }): ICAL.Component {
  const span = spanOf(master)
  const override = new ICAL.Component(structuredClone(master.toJSON()))
  for (const name of ['rrule', 'rdate', 'exdate', 'exrule']) override.removeAllProperties(name)
  setTime(override, 'recurrence-id', rid)
  setTime(override, 'dtstart', rid)
  if (!override.hasProperty('duration')) {
    const end = rid.time.clone()
    end.addDuration(span.end.subtractDate(span.start))
    setTime(override, 'dtend', { time: end, tzid: rid.tzid })
  }
  vcal.addSubcomponent(override)
  return override
}

// ---- reading and writing events on the server

const CALENDAR_DATA = 'text/calendar; charset=utf-8'

/** Reads an event's file and its ETag. */
async function read(account: DavAccount, href: string, doing: string, signal?: AbortSignal) {
  const reply = await call(account, 'GET', href, doing, { headers: { accept: 'text/calendar' }, signal })
  if (reply.status !== 200) refuse(reply, doing)
  return { vcal: parseIcs(reply.body), etag: reply.headers.get('etag') ?? '' }
}

/**
 * Reads an event's file, changes it and writes it back, only if nobody changed it in between (the
 * ETag still matches). If somebody did, it reads it again and makes the change once more. `change`
 * returns 'gone' when the whole file should go.
 */
async function edit(
  account: DavAccount,
  href: string,
  doing: string,
  signal: AbortSignal | undefined,
  change: (vcal: ICAL.Component) => ICAL.Component | 'gone',
  version?: string,
): Promise<ICAL.Component | null> {
  const changed = () => new Error(`Could not ${doing}: it was changed somewhere else meanwhile. Read it again and retry.`)
  for (let attempt = 1; ; attempt++) {
    const { vcal, etag } = await read(account, href, doing, signal)
    // Asked to change one version (one the owner said yes to as it was), any other is not changed.
    if (version && etag !== version) throw changed()
    const next = change(vcal)
    const only: Record<string, string> = etag ? { 'if-match': etag } : {}
    const reply =
      next === 'gone'
        ? await call(account, 'DELETE', href, doing, { headers: only, signal })
        : await call(account, 'PUT', href, doing, { body: icsOf(next), headers: { ...only, 'content-type': CALENDAR_DATA }, signal })
    if (reply.status === 412) {
      if (attempt < 2 && !version) continue
      throw changed()
    }
    if (!ok(reply)) refuse(reply, doing)
    return next === 'gone' ? null : next
  }
}

/** The events in a calendar that touch a stretch of time, with each occurrence of a repeating event on its own, sorted by start. */
export async function events(account: DavAccount, calendar: string, range: { start: Date; end: Date }, signal?: AbortSignal): Promise<CalEvent[]> {
  const from = range?.start?.getTime?.()
  const to = range?.end?.getTime?.()
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) throw new Error('The stretch of time to look in must have a start before its end.')
  const doing = `read ${calendarName(calendar)}`
  // A day more on each side, since a server may read all-day events in another zone than the owner's.
  const wide = (ms: number) => isoUtc(new Date(ms)).replace(/[-:]/g, '')
  const body =
    `<?xml version="1.0" encoding="utf-8"?>\n<c:calendar-query ${NAMESPACES}>` +
    '<d:prop><d:getetag/><c:calendar-data/></d:prop>' +
    '<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">' +
    `<c:time-range start="${wide(from - 86_400_000)}" end="${wide(to + 86_400_000)}"/>` +
    '</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>'
  const home = withSlash(calendar)
  const reply = await call(account, 'REPORT', home, doing, { body, headers: { depth: '1', 'content-type': XML }, signal })
  if (reply.status !== 207) refuse(reply, doing)
  const found: CalEvent[] = []
  for (const r of multistatus(reply)) {
    if (withSlash(r.href) === home) continue
    let vcal: ICAL.Component
    try {
      const data = text(r.props['calendar-data'])
      vcal = data ? parseIcs(data) : (await read(account, r.href, doing, signal)).vcal
    } catch (e) {
      // One broken event should not hide the rest.
      if (e instanceof AuthError || signal?.aborted) throw e
      continue
    }
    found.push(...eventsIn(vcal, { href: r.href, calendar }, from, to))
  }
  const startOfEvent = (e: CalEvent) => (e.allDay ? fromWall(...(e.start.date!.split('-').map(Number) as [number, number, number]), 0, 0, 0, zone()) : new Date(e.start.at!)).getTime()
  return found
    .map((e) => ({ e, at: startOfEvent(e) }))
    .sort((a, b) => a.at - b.at || a.e.title.localeCompare(b.e.title))
    .map(({ e }) => e)
}

/** One event, or one occurrence of a repeating event (as CalEvent.occurrence names it). */
export async function getEvent(account: DavAccount, href: string, occurrence?: string, signal?: AbortSignal): Promise<CalEvent> {
  const { vcal, etag } = await read(account, href, 'read the event', signal)
  return { ...eventIn(vcal, href, parentOf(href), occurrence), ...(etag ? { etag } : {}) }
}

/** Adds an event to a calendar. Times are written in UTC; days as days. */
export async function addEvent(account: DavAccount, calendar: string, event: NewEvent, signal?: AbortSignal): Promise<CalEvent> {
  if (!event || typeof event !== 'object') throw new Error('Say what the event is.')
  const uid = crypto.randomUUID().toUpperCase()
  const vcal = new ICAL.Component(['vcalendar', [], []])
  vcal.addPropertyWithValue('version', '2.0')
  vcal.addPropertyWithValue('prodid', '-//OpenKumi//OpenKumi//EN')
  vcal.addPropertyWithValue('calscale', 'GREGORIAN')
  const comp = new ICAL.Component('vevent')
  vcal.addSubcomponent(comp)
  comp.addPropertyWithValue('uid', uid)
  apply(vcal, comp, event, { isNew: true })
  const home = withSlash(calendar)
  const href = new URL(`${uid}.ics`, home).href
  const doing = `add the event to ${calendarName(calendar)}`
  const reply = await call(account, 'PUT', href, doing, { body: icsOf(vcal), headers: { 'if-none-match': '*', 'content-type': CALENDAR_DATA }, signal })
  if (reply.status === 412) throw new Error(`Could not ${doing}: an event with the same name is already there.`)
  if (!ok(reply)) refuse(reply, doing)
  return eventIn(vcal, href, calendar)
}

/**
 * Changes an event. For a repeating event, without `occurrence` the whole series changes (a new
 * start moves every occurrence); with it, only that occurrence. `organizer` is the owner's address,
 * used only when attendees are added to an event that has no organizer yet.
 */
export async function changeEvent(
  account: DavAccount,
  href: string,
  change: EventChange,
  opts: { occurrence?: string; signal?: AbortSignal; organizer?: string; version?: string } = {},
): Promise<CalEvent> {
  const doing = opts.occurrence ? 'change that occurrence of the event' : 'change the event'
  const vcal = await edit(account, href, doing, opts.signal, (vcal) => {
    const s = onlySeries(vcal)
    if (opts.occurrence) {
      const at = findOccurrence(s, opts.occurrence)
      const target = at.override ?? makeOverride(vcal, s.master!, at.rid)
      apply(vcal, target, change, { isNew: false, organizer: opts.organizer })
    } else if (s.master) {
      apply(vcal, s.master, change, { isNew: false, series: isRepeating(s.master) ? s : undefined, organizer: opts.organizer })
    } else {
      if (s.overrides.length > 1) throw new Error('Say which occurrence of the event to change.')
      apply(vcal, s.overrides[0], change, { isNew: false, organizer: opts.organizer })
    }
    return vcal
  }, opts.version)
  return eventIn(vcal!, href, parentOf(href), opts.occurrence)
}

/** Deletes an event. For a repeating event, without `occurrence` the whole series goes; with it, only that occurrence is skipped from then on. */
export async function deleteEvent(account: DavAccount, href: string, opts: { occurrence?: string; signal?: AbortSignal; version?: string } = {}): Promise<void> {
  if (!opts.occurrence) {
    const doing = 'delete the event'
    // Given a version, only that version goes: one changed since (someone invited, say) stays.
    const reply = await call(account, 'DELETE', href, doing, { signal: opts.signal, ...(opts.version ? { headers: { 'if-match': opts.version } } : {}) })
    if (reply.status === 412) throw new Error(`Could not ${doing}: it was changed somewhere else meanwhile. Read it again and retry.`)
    if (!ok(reply)) refuse(reply, doing)
    return
  }
  const occurrence = opts.occurrence
  await edit(account, href, 'delete that occurrence of the event', opts.signal, (vcal) => {
    const s = onlySeries(vcal)
    const at = findOccurrence(s, occurrence)
    if (!s.master) {
      if (s.overrides.length === 1) return 'gone'
      vcal.removeSubcomponent(at.override!)
      return vcal
    }
    const skip = new ICAL.Property('exdate')
    if (at.rid.tzid && !at.rid.time.isDate) skip.setParameter('tzid', at.rid.tzid)
    skip.setValue(at.rid.time)
    s.master.addProperty(skip)
    if (at.override) vcal.removeSubcomponent(at.override)
    stamp(s.master, false)
    return vcal
  }, opts.version)
}
