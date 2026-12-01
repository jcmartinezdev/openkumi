// The CalDAV client in src/apple/caldav.ts against a fake server that behaves like iCloud: the
// well-known address redirects, the account's principal is on one host and its calendars on
// another (here two ports of 127.0.0.1), files have ETags, a stale If-Match gets 412, and a wrong
// password gets 401. The owner's zone is Europe/Berlin; one repeating event is kept in New York
// time, so times go through the file's own VTIMEZONE.
process.env.TZ = 'Europe/Berlin'

import assert from 'node:assert/strict'
import http from 'node:http'
import { after, before, test } from 'node:test'
import * as dav from '../src/apple/caldav.ts'

const USER = 'owner@icloud.com'
const PASSWORD = 'abcd-efgh-ijkl-mnop'
const BASIC = `Basic ${Buffer.from(`${USER}:${PASSWORD}`).toString('base64')}`

const NEW_YORK = `BEGIN:VTIMEZONE
TZID:America/New_York
BEGIN:DAYLIGHT
TZOFFSETFROM:-0500
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
DTSTART:20070311T020000
TZNAME:EDT
TZOFFSETTO:-0400
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:-0400
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
DTSTART:20071104T020000
TZNAME:EST
TZOFFSETTO:-0500
END:STANDARD
END:VTIMEZONE`

const BERLIN = `BEGIN:VTIMEZONE
TZID:Europe/Berlin
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
DTSTART:19810329T020000
TZNAME:CEST
TZOFFSETTO:+0200
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
DTSTART:19961027T030000
TZNAME:CET
TZOFFSETTO:+0100
END:STANDARD
END:VTIMEZONE`

const ics = (...parts) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Apple Inc.//macOS 26.1//EN', 'CALSCALE:GREGORIAN', ...parts, 'END:VCALENDAR', ''].join('\r\n').replace(/\r?\n/g, '\r\n')

// Every Wednesday at 9:00 in New York from 28 October 2026, not on 18 November, 25 November moved
// to 11:00, and 9 December moved early, to Tuesday 1 December.
const STANDUP = ics(
  NEW_YORK,
  `BEGIN:VEVENT
UID:STANDUP-1
DTSTAMP:20261001T120000Z
SEQUENCE:0
SUMMARY:Standup
DTSTART;TZID=America/New_York:20261028T090000
DTEND;TZID=America/New_York:20261028T093000
RRULE:FREQ=WEEKLY;BYDAY=WE
EXDATE;TZID=America/New_York:20261118T090000
END:VEVENT`,
  `BEGIN:VEVENT
UID:STANDUP-1
DTSTAMP:20261001T120000Z
SEQUENCE:1
SUMMARY:Standup (moved)
RECURRENCE-ID;TZID=America/New_York:20261125T090000
DTSTART;TZID=America/New_York:20261125T110000
DTEND;TZID=America/New_York:20261125T113000
END:VEVENT`,
  `BEGIN:VEVENT
UID:STANDUP-1
DTSTAMP:20261001T120000Z
SEQUENCE:1
SUMMARY:Standup (early)
RECURRENCE-ID;TZID=America/New_York:20261209T090000
DTSTART;TZID=America/New_York:20261201T100000
DTEND;TZID=America/New_York:20261201T103000
END:VEVENT`,
)

const DENTIST = ics(
  BERLIN,
  `BEGIN:VEVENT
UID:DENTIST-1
DTSTAMP:20261001T120000Z
SEQUENCE:2
SUMMARY:Dentist
DTSTART;TZID=Europe/Berlin:20261120T100000
DTEND;TZID=Europe/Berlin:20261120T110000
LOCATION:Praxis Dr. Weiss\\nHauptstraße 1
X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-TITLE=Praxis Dr. Weiss:geo:52.52,13.40
X-APPLE-TRAVEL-ADVISORY-BEHAVIOR:AUTOMATIC
BEGIN:VALARM
ACTION:DISPLAY
DESCRIPTION:Reminder
TRIGGER:-PT30M
END:VALARM
BEGIN:VALARM
ACTION:NONE
TRIGGER;VALUE=DATE-TIME:19760401T005545Z
END:VALARM
END:VEVENT`,
)

const TRIP = ics(`BEGIN:VEVENT
UID:TRIP-1
DTSTAMP:20261001T120000Z
SUMMARY:Trip
DTSTART;VALUE=DATE:20261126
DTEND;VALUE=DATE:20261129
END:VEVENT`)

const OLD = ics(`BEGIN:VEVENT
UID:OLD-1
DTSTAMP:20261001T120000Z
SUMMARY:Long ago
DTSTART:20261001T080000Z
DTEND:20261001T090000Z
END:VEVENT`)

const xmlText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;')
const multistatus = (body) => `<?xml version="1.0" encoding="UTF-8"?>\n<multistatus xmlns="DAV:">${body}</multistatus>`
const ok = (props) => `<propstat><prop>${props}</prop><status>HTTP/1.1 200 OK</status></propstat>`
const missing = (props) => `<propstat><prop>${props}</prop><status>HTTP/1.1 404 Not Found</status></propstat>`

/** Starts a server on a free port of `host` and gives it with its port. */
function serve(handler, host = '127.0.0.1') {
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => handler(req, res, body))
  })
  return new Promise((resolve) => server.listen(0, host, () => resolve({ server, port: server.address().port })))
}

/** What each server was asked, for checking what went where. */
const seen = []

let principalHost // the host that starts it all, like caldav.icloud.com
let calendarHost // the calendars, on another port, like p12-caldav.icloud.com
let strangerHost // localhost, a host name the password must not go to
let lureHost // sends everything to the stranger
let account
let work

/** The fake iCloud's calendar files, by path. */
const files = new Map()
let etags = 0
const put = (path, data) => files.set(path, { data, etag: `"${++etags}"` })
/** How many coming writes to answer with 412, after changing the file as if another device had. */
let stale = 0

before(async () => {
  calendarHost = await serve((req, res, body) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    seen.push({ host: 'calendars', method: req.method, path, auth: req.headers.authorization, headers: req.headers, body })
    if (req.headers.authorization !== BASIC) return res.writeHead(401, { 'www-authenticate': 'Basic realm="x"' }).end()
    if (req.method === 'PROPFIND' && path === '/123456/calendars/') {
      const collection = (name, props) => `<response><href>/123456/calendars/${name}/</href>${props}</response>`
      return res.writeHead(207, { 'content-type': 'application/xml' }).end(
        multistatus(
          `<response><href>/123456/calendars/</href>${ok('<resourcetype><collection/></resourcetype><displayname>Home</displayname>')}</response>` +
            collection(
              'work',
              ok(
                '<displayname>Work</displayname><resourcetype><collection/><calendar xmlns="urn:ietf:params:xml:ns:caldav"/></resourcetype>' +
                  '<supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp name="VEVENT"/></supported-calendar-component-set>' +
                  '<current-user-privilege-set><privilege><read/></privilege><privilege><write/></privilege></current-user-privilege-set>' +
                  '<calendar-color xmlns="http://apple.com/ns/ical/" symbolic-color="custom">#FF2968FF</calendar-color>' +
                  '<calendar-order xmlns="http://apple.com/ns/ical/">2</calendar-order>',
              ),
            ) +
            collection(
              'holidays',
              ok(
                '<displayname>Holidays</displayname><resourcetype><collection/><C:calendar xmlns:C="urn:ietf:params:xml:ns:caldav"/><CS:subscribed xmlns:CS="http://calendarserver.org/ns/"/></resourcetype>' +
                  '<C:supported-calendar-component-set xmlns:C="urn:ietf:params:xml:ns:caldav"><C:comp name="VEVENT"/></C:supported-calendar-component-set>' +
                  '<current-user-privilege-set><privilege><read/></privilege><privilege><write/></privilege></current-user-privilege-set>' +
                  '<A:calendar-color xmlns:A="http://apple.com/ns/ical/">#1BADF8</A:calendar-color><A:calendar-order xmlns:A="http://apple.com/ns/ical/">3</A:calendar-order>',
              ),
            ) +
            collection(
              'tasks',
              ok(
                '<displayname>Reminders</displayname><resourcetype><collection/><calendar xmlns="urn:ietf:params:xml:ns:caldav"/></resourcetype>' +
                  '<supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp name="VTODO"/></supported-calendar-component-set>' +
                  '<current-user-privilege-set><privilege><read/></privilege><privilege><write-content/></privilege></current-user-privilege-set>' +
                  '<calendar-order xmlns="http://apple.com/ns/ical/">1</calendar-order>',
              ) + missing('<calendar-color xmlns="http://apple.com/ns/ical/"/>'),
            ) +
            collection('inbox', ok('<displayname>Inbox</displayname><resourcetype><collection/><schedule-inbox xmlns="urn:ietf:params:xml:ns:caldav"/></resourcetype>')) +
            collection('notification', ok('<resourcetype><collection/><notification xmlns="http://calendarserver.org/ns/"/></resourcetype>')),
        ),
      )
    }
    if (req.method === 'REPORT' && path === '/123456/calendars/work/') {
      assert.match(body, /<c:time-range start="\d{8}T\d{6}Z" end="\d{8}T\d{6}Z"\/>/)
      const inside = [...files].filter(([p]) => p.startsWith(path))
      return res.writeHead(207, { 'content-type': 'application/xml' }).end(
        multistatus(
          inside
            .map(([p, f]) => `<response><href>${p}</href>${ok(`<getetag>${xmlText(f.etag)}</getetag><calendar-data xmlns="urn:ietf:params:xml:ns:caldav">${xmlText(f.data)}</calendar-data>`)}</response>`)
            .join(''),
        ),
      )
    }
    const file = files.get(path)
    if (req.method === 'GET') {
      if (!file) return res.writeHead(404).end()
      return res.writeHead(200, { 'content-type': 'text/calendar', etag: file.etag }).end(file.data)
    }
    if (req.method === 'PUT' || req.method === 'DELETE') {
      if (req.headers['if-none-match'] === '*' && file) return res.writeHead(412).end()
      if (stale > 0 && req.headers['if-match']) {
        stale--
        // Another device changes the notes meanwhile.
        put(path, file.data.replace('END:VEVENT', 'DESCRIPTION:Bring the X-rays\r\nEND:VEVENT'))
        return res.writeHead(412).end()
      }
      if (req.headers['if-match'] && req.headers['if-match'] !== file?.etag) return res.writeHead(412).end()
      if (req.method === 'DELETE') {
        if (!file) return res.writeHead(404).end()
        files.delete(path)
        return res.writeHead(204).end()
      }
      put(path, body)
      return res.writeHead(file ? 204 : 201, { etag: files.get(path).etag }).end()
    }
    res.writeHead(404).end()
  })

  principalHost = await serve((req, res, body) => {
    const path = new URL(req.url, 'http://x').pathname
    seen.push({ host: 'principal', method: req.method, path, auth: req.headers.authorization, body })
    if (path === '/.well-known/caldav') return res.writeHead(301, { location: '/' }).end()
    if (path === '/loop') return res.writeHead(302, { location: '/loop' }).end()
    if (req.headers.authorization !== BASIC) return res.writeHead(401, { 'www-authenticate': 'Basic realm="x"' }).end()
    if (req.method === 'PROPFIND' && path === '/') {
      return res
        .writeHead(207, { 'content-type': 'application/xml' })
        .end(multistatus(`<response><href>/</href>${ok('<current-user-principal><href>/123456/principal/</href></current-user-principal>')}</response>`))
    }
    if (req.method === 'PROPFIND' && path === '/123456/principal/') {
      return res.writeHead(207, { 'content-type': 'application/xml' }).end(
        multistatus(
          `<response><href>/123456/principal/</href>${ok(
            `<calendar-home-set xmlns="urn:ietf:params:xml:ns:caldav"><href xmlns="DAV:">http://127.0.0.1:${calendarHost.port}/123456/calendars/</href></calendar-home-set>` +
              '<calendar-user-address-set xmlns="urn:ietf:params:xml:ns:caldav"><href xmlns="DAV:">urn:uuid:ABC</href><href xmlns="DAV:">mailto:owner@me.com</href>' +
              '<href xmlns="DAV:" preferred="1">mailto:owner@icloud.com</href><href xmlns="DAV:">MAILTO:Owner@me.com</href><href xmlns="DAV:">/123456/principal/</href></calendar-user-address-set>',
          )}</response>`,
        ),
      )
    }
    res.writeHead(404).end()
  })

  // A host name other than 127.0.0.1, on this computer: it says no to anyone, and notes what it was sent.
  strangerHost = await serve((req, res) => {
    seen.push({ host: 'stranger', method: req.method, path: req.url, auth: req.headers.authorization })
    res.writeHead(401, { 'www-authenticate': 'Basic realm="x"' }).end()
  }, '::')
  lureHost = await serve((req, res) => res.writeHead(307, { location: `http://localhost:${strangerHost.port}${req.url}` }).end())

  account = { url: `http://127.0.0.1:${principalHost.port}`, user: USER, password: PASSWORD }
  work = `http://127.0.0.1:${calendarHost.port}/123456/calendars/work/`
  put('/123456/calendars/work/standup.ics', STANDUP)
  put('/123456/calendars/work/dentist.ics', DENTIST)
  put('/123456/calendars/work/trip.ics', TRIP)
  put('/123456/calendars/work/old.ics', OLD)
})

after(() => {
  for (const s of [principalHost, calendarHost, strangerHost, lureHost]) s?.server.close()
})

const href = (name) => `${work}${name}.ics`
/** A stored file with its long lines unfolded, as a reader sees them. */
const stored = (name) => files.get(`/123456/calendars/work/${name}.ics`)?.data.replace(/\r\n[ \t]/g, '')
const NOVEMBER = { start: new Date('2026-11-10T00:00:00+01:00'), end: new Date('2026-12-03T00:00:00+01:00') }
const brief = (e) => ({ title: e.title, start: e.start.at ?? e.start.date, end: e.end.at ?? e.end.date, ...(e.occurrence ? { occurrence: e.occurrence } : {}) })

test('discover finds the calendars on the other host, and the account’s addresses', async () => {
  const found = await dav.discover(account)
  const base = `http://127.0.0.1:${calendarHost.port}/123456/calendars/`
  assert.deepEqual(found.calendars, [
    { id: `${base}tasks/`, name: 'Reminders', color: '', readOnly: false, events: false },
    { id: `${base}work/`, name: 'Work', color: '#ff2968', readOnly: false, events: true },
    { id: `${base}holidays/`, name: 'Holidays', color: '#1badf8', readOnly: true, events: true },
  ])
  assert.deepEqual(found.addresses, ['owner@icloud.com', 'owner@me.com'], 'the preferred address first, each once, without mailto:')
  assert.ok(seen.some((r) => r.host === 'principal' && r.path === '/.well-known/caldav'), 'it starts at the well-known address')
  assert.ok(seen.some((r) => r.host === 'calendars' && r.method === 'PROPFIND' && r.auth === BASIC), 'the password goes to another port of the same host name')
})

test('events lists each occurrence of a repeating event, skipping an excluded day and taking changed ones', async () => {
  const list = await dav.events(account, work, NOVEMBER)
  assert.deepEqual(list.map(brief), [
    { title: 'Standup', start: '2026-11-11T15:00:00+01:00', end: '2026-11-11T15:30:00+01:00', occurrence: '2026-11-11T14:00:00Z' },
    { title: 'Dentist', start: '2026-11-20T10:00:00+01:00', end: '2026-11-20T11:00:00+01:00' },
    { title: 'Standup (moved)', start: '2026-11-25T17:00:00+01:00', end: '2026-11-25T17:30:00+01:00', occurrence: '2026-11-25T14:00:00Z' },
    { title: 'Trip', start: '2026-11-26', end: '2026-11-28' },
    { title: 'Standup (early)', start: '2026-12-01T16:00:00+01:00', end: '2026-12-01T16:30:00+01:00', occurrence: '2026-12-09T14:00:00Z' },
    { title: 'Standup', start: '2026-12-02T15:00:00+01:00', end: '2026-12-02T15:30:00+01:00', occurrence: '2026-12-02T14:00:00Z' },
  ])
  const dentist = list.find((e) => e.title === 'Dentist')
  assert.deepEqual(dentist, {
    href: href('dentist'),
    calendar: work,
    uid: 'DENTIST-1',
    repeating: false,
    title: 'Dentist',
    allDay: false,
    start: { at: '2026-11-20T10:00:00+01:00' },
    end: { at: '2026-11-20T11:00:00+01:00' },
    location: 'Praxis Dr. Weiss\nHauptstraße 1',
    notes: '',
    url: '',
    attendees: [],
    organizer: '',
    alerts: [30],
  })
  const trip = list.find((e) => e.title === 'Trip')
  assert.equal(trip.allDay, true)
  assert.ok(list.filter((e) => e.uid === 'STANDUP-1').every((e) => e.repeating && e.href === href('standup')))
})

test('getEvent reads one occurrence, and refuses one that was excluded', async () => {
  const moved = await dav.getEvent(account, href('standup'), '2026-11-25T14:00:00Z')
  assert.equal(moved.title, 'Standup (moved)')
  assert.equal(moved.start.at, '2026-11-25T17:00:00+01:00')
  const plain = await dav.getEvent(account, href('standup'), '2026-11-04T14:00:00Z')
  assert.deepEqual(brief(plain), { title: 'Standup', start: '2026-11-04T15:00:00+01:00', end: '2026-11-04T15:30:00+01:00', occurrence: '2026-11-04T14:00:00Z' })
  const series = await dav.getEvent(account, href('standup'))
  assert.equal(series.occurrence, undefined)
  assert.equal(series.repeating, true)
  assert.equal(series.start.at, '2026-10-28T14:00:00+01:00')
  await assert.rejects(dav.getEvent(account, href('standup'), '2026-11-18T14:00:00Z'), /does not happen/)
  await assert.rejects(dav.getEvent(account, href('dentist'), '2026-11-20T09:00:00Z'), /does not repeat/)
  await assert.rejects(dav.getEvent(account, href('nothing')), /Could not read the event: it is not there \(HTTP 404\)/)
})

test('addEvent writes a timed event in UTC, with attendees and alerts, and an all-day one as days', async () => {
  const lunch = await dav.addEvent(account, work, {
    title: 'Lunch, with "Ann"; ok',
    start: { at: '2026-12-04T12:00' },
    end: { at: '2026-12-04T13:15' },
    location: 'Café Einstein',
    notes: 'Line one\nLine two',
    url: 'https://example.com/menu?a=1,2',
    attendees: [{ email: 'ann@example.com', name: 'Ann "the boss"' }, { email: 'mailto:bob@example.com' }],
    organizer: 'owner@icloud.com',
    alerts: [10, 60],
  })
  assert.match(lunch.uid, /^[0-9A-F-]{36}$/)
  assert.equal(lunch.href, `${work}${lunch.uid}.ics`)
  assert.equal(lunch.calendar, work)
  assert.deepEqual(brief(lunch), { title: 'Lunch, with "Ann"; ok', start: '2026-12-04T12:00:00+01:00', end: '2026-12-04T13:15:00+01:00' })
  assert.deepEqual(lunch.attendees, [
    { email: 'ann@example.com', name: "Ann 'the boss'", status: 'needs-action' },
    { email: 'bob@example.com', status: 'needs-action' },
  ])
  assert.equal(lunch.organizer, 'owner@icloud.com')
  assert.deepEqual(lunch.alerts, [10, 60])
  const put = seen.findLast((r) => r.method === 'PUT')
  assert.equal(put.headers['if-none-match'], '*')
  const data = stored(lunch.uid)
  assert.match(data, /\r\nDTSTART:20261204T110000Z\r\n/)
  assert.match(data, /\r\nDTEND:20261204T121500Z\r\n/)
  assert.match(data, /\r\nSUMMARY:Lunch\\, with "Ann"\\; ok\r\n/)
  assert.match(data, /\r\nDESCRIPTION:Line one\\nLine two\r\n/)
  assert.match(data, /\r\nATTENDEE;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=Ann 'the boss':mailto:ann@example.com\r\n/)
  assert.match(data, /\r\nORGANIZER:mailto:owner@icloud.com\r\n/)
  assert.match(data, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:Reminder\r\nTRIGGER:-PT10M\r\nEND:VALARM/)
  assert.match(data, /\r\nSEQUENCE:0\r\n/)

  const holiday = await dav.addEvent(account, work, { title: 'Holiday', allDay: true, start: { date: '2026-12-24' }, end: { date: '2026-12-26' } })
  assert.deepEqual(brief(holiday), { title: 'Holiday', start: '2026-12-24', end: '2026-12-26' })
  assert.match(stored(holiday.uid), /\r\nDTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20261227\r\n/)

  const oneDay = await dav.addEvent(account, work, { title: 'Day off', start: { date: '2026-12-07' } })
  assert.deepEqual(brief(oneDay), { title: 'Day off', start: '2026-12-07', end: '2026-12-07' })
  const hour = await dav.addEvent(account, work, { title: 'Call', start: { at: '2026-12-07T09:00:00Z' } })
  assert.deepEqual(brief(hour), { title: 'Call', start: '2026-12-07T10:00:00+01:00', end: '2026-12-07T11:00:00+01:00' })

  const puts = seen.filter((r) => r.method === 'PUT').length
  await assert.rejects(dav.addEvent(account, work, { title: 'Party', start: { at: '2026-12-05T20:00' }, attendees: [{ email: 'ann@example.com' }] }), /needs an organizer/)
  await assert.rejects(dav.addEvent(account, work, { title: 'Party', start: { at: '2026-12-05T20:00' }, end: { at: '2026-12-05T19:00' } }), /cannot end before it starts/)
  await assert.rejects(dav.addEvent(account, work, { title: '  ', start: { at: '2026-12-05T20:00' } }), /needs a title/)
  await assert.rejects(dav.addEvent(account, work, { title: 'Party', start: { at: 'tomorrow' } }), /not a time/)
  await assert.rejects(dav.addEvent(account, work, { title: 'Party', start: { at: '2026-12-05T20:00' }, attendees: [{ email: 'x\r\nATTENDEE:mailto:evil@example.com' }], organizer: USER }), /not an email/)
  assert.equal(seen.filter((r) => r.method === 'PUT').length, puts, 'nothing was written for the refused events')

  const december = await dav.events(account, work, { start: new Date('2026-12-04T00:00:00+01:00'), end: new Date('2026-12-25T00:00:00+01:00') })
  assert.deepEqual(
    december.map((e) => e.title),
    ['Lunch, with "Ann"; ok', 'Day off', 'Call', 'Standup', 'Standup', 'Holiday'],
  )
})

test('changeEvent changes a single event in place: its time zone and everything else stay', async () => {
  const changed = await dav.changeEvent(account, href('dentist'), { title: 'Dentist (check-up)', start: { at: '2026-11-20T11:00' } })
  assert.deepEqual(brief(changed), { title: 'Dentist (check-up)', start: '2026-11-20T11:00:00+01:00', end: '2026-11-20T12:00:00+01:00' })
  assert.deepEqual(changed.alerts, [30])
  const data = stored('dentist')
  assert.match(data, /\r\nDTSTART;TZID=Europe\/Berlin:20261120T110000\r\n/)
  assert.match(data, /\r\nDTEND;TZID=Europe\/Berlin:20261120T120000\r\n/)
  assert.match(data, /\r\nX-APPLE-TRAVEL-ADVISORY-BEHAVIOR:AUTOMATIC\r\n/)
  assert.match(data, /\r\nX-APPLE-STRUCTURED-LOCATION;(?=[^\r]*VALUE=URI)(?=[^\r]*X-TITLE=Praxis Dr. Weiss)[^\r:]*:geo:52.52,13.40\r\n/)
  assert.match(data, /\r\nSEQUENCE:3\r\n/)
  assert.match(data, /BEGIN:VTIMEZONE\r\nTZID:Europe\/Berlin/)
  assert.match(data, /ACTION:NONE/)
  assert.doesNotMatch(data, /DTSTAMP:20261001T120000Z/, 'DTSTAMP is now')
  const write = seen.findLast((r) => r.method === 'PUT')
  assert.match(write.headers['if-match'], /^"\d+"$/)

  // A new place drops Apple's map pin for the old one.
  const moved = await dav.changeEvent(account, href('dentist'), { location: 'Praxis Dr. Klein', alerts: [] })
  assert.equal(moved.location, 'Praxis Dr. Klein')
  assert.deepEqual(moved.alerts, [])
  assert.doesNotMatch(stored('dentist'), /X-APPLE-STRUCTURED-LOCATION|VALARM/)
  assert.match(stored('dentist'), /X-APPLE-TRAVEL-ADVISORY-BEHAVIOR/)
})

test('a change that meets a newer version reads it again and changes that, once', async () => {
  const gets = seen.filter((r) => r.method === 'GET').length
  stale = 1
  const changed = await dav.changeEvent(account, href('dentist'), { title: 'Dentist again' })
  assert.equal(changed.title, 'Dentist again')
  assert.equal(changed.notes, 'Bring the X-rays', 'the other device’s change is kept')
  assert.equal(seen.filter((r) => r.method === 'GET').length - gets, 2)
  assert.match(stored('dentist'), /SUMMARY:Dentist again/)

  stale = 2
  await assert.rejects(dav.changeEvent(account, href('dentist'), { title: 'Never' }), /changed somewhere else meanwhile/)
  assert.doesNotMatch(stored('dentist'), /SUMMARY:Never/)
  stale = 0
})

test('changeEvent with an occurrence changes only that one', async () => {
  const one = await dav.changeEvent(account, href('standup'), { title: 'Standup with Bob', start: { at: '2026-12-02T16:00' } }, { occurrence: '2026-12-02T14:00:00Z' })
  assert.deepEqual(brief(one), { title: 'Standup with Bob', start: '2026-12-02T16:00:00+01:00', end: '2026-12-02T16:30:00+01:00', occurrence: '2026-12-02T14:00:00Z' })
  const data = stored('standup')
  assert.match(data, /RECURRENCE-ID;TZID=America\/New_York:20261202T090000\r\n/)
  assert.match(data, /DTSTART;TZID=America\/New_York:20261202T100000\r\n/)
  assert.equal(data.match(/BEGIN:VEVENT/g).length, 4)
  assert.equal(data.match(/RRULE:FREQ=WEEKLY/g).length, 1, 'the copy does not repeat')

  // An occurrence already changed is changed again, not copied twice.
  await dav.changeEvent(account, href('standup'), { notes: 'Room 4' }, { occurrence: '2026-11-25T14:00:00Z' })
  assert.equal(stored('standup').match(/BEGIN:VEVENT/g).length, 4)

  const list = await dav.events(account, work, NOVEMBER)
  assert.deepEqual(
    list.filter((e) => e.uid === 'STANDUP-1').map((e) => [e.title, e.start.at, e.notes]),
    [
      ['Standup', '2026-11-11T15:00:00+01:00', ''],
      ['Standup (moved)', '2026-11-25T17:00:00+01:00', 'Room 4'],
      ['Standup (early)', '2026-12-01T16:00:00+01:00', ''],
      ['Standup with Bob', '2026-12-02T16:00:00+01:00', ''],
    ],
  )
  const series = await dav.getEvent(account, href('standup'))
  assert.equal(series.title, 'Standup')
})

test('deleteEvent with an occurrence skips that day in the event’s own time zone', async () => {
  await dav.deleteEvent(account, href('standup'), { occurrence: '2026-11-11T14:00:00Z' })
  assert.match(stored('standup'), /EXDATE;TZID=America\/New_York:20261111T090000\r\n/)
  // An occurrence that had been changed goes with its copy.
  await dav.deleteEvent(account, href('standup'), { occurrence: '2026-11-25T14:00:00Z' })
  assert.doesNotMatch(stored('standup'), /Standup \(moved\)/)
  const list = await dav.events(account, work, NOVEMBER)
  assert.deepEqual(
    list.filter((e) => e.uid === 'STANDUP-1').map((e) => e.title),
    ['Standup (early)', 'Standup with Bob'],
  )
  await assert.rejects(dav.deleteEvent(account, href('standup'), { occurrence: '2026-11-11T14:00:00Z' }), /does not happen/)
})

test('moving a whole repeating event moves its skipped and changed days with it', async () => {
  // From Wednesdays at 9:00 to Thursdays at 10:00, New York time.
  const series = await dav.changeEvent(account, href('standup'), { start: { at: '2026-10-29T15:00' } })
  assert.equal(series.start.at, '2026-10-29T15:00:00+01:00')
  const data = stored('standup')
  assert.match(data, /DTSTART;TZID=America\/New_York:20261029T100000\r\n/)
  assert.match(data, /RRULE:FREQ=WEEKLY;BYDAY=TH\r\n/)
  // The days skipped so far (11, 18 and 25 November) are now the Thursdays after them.
  for (const day of ['12', '19', '26']) assert.match(data, new RegExp(`EXDATE;TZID=America/New_York:202611${day}T100000\\r\\n`))
  // The changed occurrences of 2 and 9 December now belong to 3 and 10 December, and keep their own times.
  const withBob = data.split('BEGIN:VEVENT').find((part) => part.includes('Standup with Bob'))
  assert.match(withBob, /RECURRENCE-ID;TZID=America\/New_York:20261203T100000\r\n/)
  assert.match(withBob, /DTSTART;TZID=America\/New_York:20261202T100000\r\n/)
  assert.match(data, /RECURRENCE-ID;TZID=America\/New_York:20261210T100000\r\n/)
  const list = await dav.events(account, work, { start: new Date('2026-11-01T00:00:00+01:00'), end: new Date('2026-12-18T00:00:00+01:00') })
  assert.deepEqual(
    list.filter((e) => e.uid === 'STANDUP-1').map((e) => [e.title, e.start.at, e.occurrence]),
    [
      ['Standup', '2026-11-05T16:00:00+01:00', '2026-11-05T15:00:00Z'],
      ['Standup (early)', '2026-12-01T16:00:00+01:00', '2026-12-10T15:00:00Z'],
      ['Standup with Bob', '2026-12-02T16:00:00+01:00', '2026-12-03T15:00:00Z'],
      ['Standup', '2026-12-17T16:00:00+01:00', '2026-12-17T15:00:00Z'],
    ],
  )
})

test('deleteEvent without an occurrence deletes the whole series', async () => {
  await dav.deleteEvent(account, href('standup'))
  assert.equal(stored('standup'), undefined)
  const list = await dav.events(account, work, NOVEMBER)
  assert.ok(!list.some((e) => e.uid === 'STANDUP-1'))
  await assert.rejects(dav.deleteEvent(account, href('standup')), /HTTP 404/)
})

test('a wrong password is an AuthError, and the password is in no message', async () => {
  const wrong = { ...account, password: 'wrong-password' }
  await assert.rejects(dav.discover(wrong), (e) => e instanceof dav.AuthError && e.message === 'The Apple Account or app-specific password was not accepted.')
  await assert.rejects(dav.events(wrong, work, NOVEMBER), dav.AuthError)
})

test('the password never goes to another host name, nor over plain http to another computer', async () => {
  const lured = { ...account, url: `http://127.0.0.1:${lureHost.port}` }
  await assert.rejects(dav.discover(lured), (e) => !(e instanceof dav.AuthError) && /does not trust/.test(e.message) && !e.message.includes(PASSWORD))
  const asked = seen.filter((r) => r.host === 'stranger')
  assert.ok(asked.length > 0, 'the stranger was asked')
  assert.ok(asked.every((r) => r.auth === undefined), 'without the password')
  await assert.rejects(dav.discover({ ...account, url: 'http://caldav.example.com' }), /https only/)
  await assert.rejects(dav.getEvent(account, 'http://caldav.example.com/a.ics'), /https only/)
  // An event is never looked for elsewhere: a redirect, even one going round in circles, is not followed at all.
  await assert.rejects(dav.getEvent(account, `http://127.0.0.1:${principalHost.port}/loop`), /outside the event's calendar/)
})

test('a request stops when the caller says so', async () => {
  const stop = new AbortController()
  stop.abort(new Error('stopped by the owner'))
  await assert.rejects(dav.events(account, work, NOVEMBER, stop.signal), /stopped by the owner/)
})

test('toInstant reads times without an offset in the owner’s zone', () => {
  assert.equal(dav.zone(), 'Europe/Berlin')
  assert.equal(dav.toInstant('2026-12-04T09:00').toISOString(), '2026-12-04T08:00:00.000Z')
  assert.equal(dav.toInstant('2026-07-04T09:00:30').toISOString(), '2026-07-04T07:00:30.000Z')
  assert.equal(dav.toInstant('2026-12-04T09:00:00Z').toISOString(), '2026-12-04T09:00:00.000Z')
  assert.equal(dav.toInstant('2026-12-04T09:00:00.250Z').toISOString(), '2026-12-04T09:00:00.000Z')
  assert.equal(dav.toInstant('2026-12-04T09:00+05:30').toISOString(), '2026-12-04T03:30:00.000Z')
  assert.equal(dav.toInstant('2026-12-04T09:00-0800').toISOString(), '2026-12-04T17:00:00.000Z')
  for (const bad of ['2026-12-04', '2026-02-30T09:00', '2026-12-04T24:00', 'next Friday', '2026-12-04 09:00', '']) {
    assert.throws(() => dav.toInstant(bad), /not a time OpenKumi can read/, bad)
  }
})

test('a request about one event is not followed out of its calendar', async () => {
  // A server that sends an event's address on to another calendar's file.
  const { server, port } = await serve((req, res) => {
    if (req.url === '/1/calendars/personal/a.ics') return res.writeHead(301, { location: '/1/calendars/hidden/b.ics' }).end()
    res.writeHead(200, { 'content-type': 'text/calendar', etag: '"1"' }).end(STANDUP)
  })
  try {
    const here = { url: `http://127.0.0.1:${port}`, user: USER, password: PASSWORD }
    await assert.rejects(dav.getEvent(here, `http://127.0.0.1:${port}/1/calendars/personal/a.ics`), /outside the event's calendar/)
  } finally {
    server.close()
  }
})

test('a change or delete of one version of an event leaves a newer one alone', async () => {
  put('/123456/calendars/work/pinned.ics', DENTIST.replace(/UID:[^\r\n]+/, 'UID:pinned'))
  const seenVersion = (await dav.getEvent(account, href('pinned'))).etag
  assert.ok(seenVersion, 'an event read on its own says which version it is')
  // Someone changes it elsewhere after the owner was shown it.
  put('/123456/calendars/work/pinned.ics', stored('pinned').replace('END:VEVENT', 'ATTENDEE;CN=New:mailto:new@example.com\r\nEND:VEVENT'))
  await assert.rejects(dav.changeEvent(account, href('pinned'), { title: 'Moved' }, { version: seenVersion }), /changed somewhere else meanwhile/)
  await assert.rejects(dav.deleteEvent(account, href('pinned'), { version: seenVersion }), /changed somewhere else meanwhile/)
  assert.match(stored('pinned'), /new@example\.com/, 'the newer version is still there')
  // The version it is now can be changed.
  const now = (await dav.getEvent(account, href('pinned'))).etag
  await dav.deleteEvent(account, href('pinned'), { version: now })
  assert.equal(stored('pinned'), undefined)
})
