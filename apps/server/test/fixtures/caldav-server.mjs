// A small CalDAV server for the tests, shaped like iCloud's: the well-known address leads to the
// account's principal, which names its calendar home; the home has "Personal", which can be
// changed, and "Holidays", a subscription nobody can change. Files have ETags, a stale If-Match is
// refused, and a wrong password gets 401. Every file is kept in `files`, by path, for a test to read.
import http from 'node:http'

const multistatus = (body) => `<?xml version="1.0" encoding="UTF-8"?>\n<multistatus xmlns="DAV:">${body}</multistatus>`
const ok = (props) => `<propstat><prop>${props}</prop><status>HTTP/1.1 200 OK</status></propstat>`
const xmlText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;')

/** A calendar file holding one event, as Apple writes them. */
export const icsEvent = ({ uid, title, start, end, extra = [] }) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Apple Inc.//macOS 26.1//EN', 'BEGIN:VEVENT', `UID:${uid}`, 'DTSTAMP:20261101T090000Z', `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${title}`, 'SEQUENCE:0', ...extra, 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n')

/**
 * `onLook` is called each time the calendar home is listed (a look at what calendars the account
 * has), with `looks` counted so far and `more`, calendars beyond the two, which it may add to.
 */
export async function startCalDav({ user, password, onLook }) {
  const basic = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`
  const files = new Map()
  const listing = { looks: 0, more: [] }
  let etags = 0
  const put = (path, data) => files.set(path, { data, etag: `"${++etags}"` })
  const home = '/1/calendars/'
  const calendar = (name, title, props) =>
    `<response><href>${home}${name}/</href>${ok(
      `<displayname>${title}</displayname><resourcetype><collection/><calendar xmlns="urn:ietf:params:xml:ns:caldav"/>${props.subscribed ? '<subscribed xmlns="http://calendarserver.org/ns/"/>' : ''}</resourcetype>` +
        '<supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp name="VEVENT"/></supported-calendar-component-set>' +
        `<current-user-privilege-set><privilege><read/></privilege>${props.subscribed ? '' : '<privilege><write/></privilege>'}</current-user-privilege-set>` +
        `<calendar-color xmlns="http://apple.com/ns/ical/">${props.color}</calendar-color>`,
    )}</response>`

  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
      if (path === '/.well-known/caldav') return res.writeHead(301, { location: '/' }).end()
      if (req.headers.authorization !== basic) return res.writeHead(401, { 'www-authenticate': 'Basic realm="x"' }).end()
      const reply = (xml) => res.writeHead(207, { 'content-type': 'application/xml' }).end(multistatus(xml))
      if (req.method === 'PROPFIND' && path === '/') return reply(`<response><href>/</href>${ok('<current-user-principal><href>/1/principal/</href></current-user-principal>')}</response>`)
      if (req.method === 'PROPFIND' && path === '/1/principal/') {
        return reply(
          `<response><href>/1/principal/</href>${ok(
            `<calendar-home-set xmlns="urn:ietf:params:xml:ns:caldav"><href xmlns="DAV:">${home}</href></calendar-home-set>` +
              `<calendar-user-address-set xmlns="urn:ietf:params:xml:ns:caldav"><href xmlns="DAV:">mailto:${user}</href></calendar-user-address-set>`,
          )}</response>`,
        )
      }
      if (req.method === 'PROPFIND' && path === home) {
        listing.looks++
        onLook?.(listing)
        const more = listing.more.map((c) => calendar(c.name, c.title, { color: c.color ?? '#34C759' })).join('')
        return reply(`<response><href>${home}</href>${ok('<resourcetype><collection/></resourcetype>')}</response>` + calendar('personal', 'Personal', { color: '#FF3B30FF' }) + calendar('holidays', 'Holidays', { color: '#8E8E93', subscribed: true }) + more)
      }
      if (req.method === 'REPORT') {
        const inside = [...files].filter(([p]) => p.startsWith(path))
        return reply(inside.map(([p, f]) => `<response><href>${p}</href>${ok(`<getetag>${xmlText(f.etag)}</getetag><calendar-data xmlns="urn:ietf:params:xml:ns:caldav">${xmlText(f.data)}</calendar-data>`)}</response>`).join(''))
      }
      const file = files.get(path)
      if (req.method === 'GET') {
        if (!file) return res.writeHead(404).end()
        return res.writeHead(200, { 'content-type': 'text/calendar', etag: file.etag }).end(file.data)
      }
      if (req.method === 'PUT' || req.method === 'DELETE') {
        if (path.startsWith(`${home}holidays/`)) return res.writeHead(403).end()
        if (req.headers['if-none-match'] === '*' && file) return res.writeHead(412).end()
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
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}`
  return { url, files, listing, put: (name, data, calendar = 'personal') => put(`${home}${calendar}/${name}.ics`, data), close: () => new Promise((r) => server.close(r)) }
}
