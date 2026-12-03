// Finding the mailbox of an address (src/mail/find.ts) with nothing outside asked: the name
// servers, the web and the mail servers are all stood in for. What is tried: each source and the
// order they are believed in, that only the domain ever leaves, that an answer that is not a host
// name is not taken, and that a slow source is not waited for. And the reader of the settings files
// (src/mail/autoconfig.ts), which gets its text from anyone.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseAutoconfig } from '../src/mail/autoconfig.ts'
import { checkedServers, domainOf, find, providers } from '../src/mail/find.ts'

const FILE = (imap = 'mail.nordwind.example', more = '') => `<?xml version="1.0"?>
<clientConfig version="1.1"><emailProvider id="nordwind.example">
  <domain>nordwind.example</domain><displayName>Nordwind &amp; Co</displayName>
  <!-- <incomingServer type="imap"><hostname>commented.out.example</hostname><port>993</port><socketType>SSL</socketType></incomingServer> -->
  <incomingServer type="pop3"><hostname>pop.nordwind.example</hostname><port>995</port><socketType>SSL</socketType></incomingServer>
  <incomingServer type="imap"><hostname>open.nordwind.example</hostname><port>143</port><socketType>plain</socketType></incomingServer>
  <incomingServer type="imap"><hostname>${imap}</hostname><port>993</port><socketType>SSL</socketType><username>%EMAILLOCALPART%</username><authentication>password-cleartext</authentication></incomingServer>
  <outgoingServer type="smtp"><hostname>mail.%EMAILDOMAIN%</hostname><port>587</port><socketType>STARTTLS</socketType><authentication>password-cleartext</authentication></outgoingServer>
  ${more}
</emailProvider></clientConfig>`

/** Stand-ins for the outside that have nothing, and note what was asked of them. */
function outside(over = {}) {
  const asked = []
  return {
    asked,
    mx: async (domain) => (asked.push(`mx ${domain}`), []),
    srv: async (name) => (asked.push(`srv ${name}`), []),
    get: async (url) => (asked.push(`get ${url}`), null),
    answers: async (server) => (asked.push(`answers ${server.host}:${server.port}`), false),
    ...over,
  }
}
const name = (id) => ({ gmail: 'Gmail', 'icloud-mail': 'iCloud Mail' })[id] ?? id

test('a settings file gives its first encrypted IMAP and SMTP servers, and nothing that is not a server', () => {
  const config = parseAutoconfig(FILE(), 'nordwind.example')
  assert.deepEqual(config, { name: 'Nordwind & Co', domains: ['nordwind.example'], imap: { host: 'mail.nordwind.example', port: 993, secure: true }, smtp: { host: 'mail.nordwind.example', port: 587, secure: false }, localUser: true, noPassword: false })
  assert.deepEqual(parseAutoconfig(FILE().replaceAll('type="imap"', "type = 'imap'"), 'nordwind.example')?.imap.host, 'mail.nordwind.example', 'however the kind is quoted')
  assert.equal(parseAutoconfig(FILE('not a host'), 'nordwind.example'), null)
  assert.equal(parseAutoconfig(FILE('mail.nordwind.example\r\nA1 LOGOUT'), 'nordwind.example'), null)
  assert.equal(parseAutoconfig(FILE('127.0.0.1'), 'nordwind.example'), null, 'a number is no host name')
  assert.equal(parseAutoconfig('<html>Not found</html>', 'nordwind.example'), null)
  assert.equal(parseAutoconfig('x'.repeat(64_001), 'nordwind.example'), null)
  // A file made to be read slowly is not: every tag left open, as long as a file may be.
  const started = Date.now()
  for (const piece of ['<incomingServer type="imap">', '<incomingServer type="imap" ', '<hostname ', '<outgoingServer type="smtp"><hostname>', '<!--', '<domain>']) assert.equal(parseAutoconfig(piece.repeat(Math.floor(64_000 / piece.length)), 'nordwind.example'), null, piece)
  assert.ok(Date.now() - started < 500, `read in ${Date.now() - started} ms`)
  const windowOnly = FILE().replaceAll('password-cleartext', 'OAuth2')
  assert.equal(parseAutoconfig(windowOnly, 'nordwind.example').noPassword, true)
})

test('an address is a name at a host name, and only that', () => {
  assert.equal(domainOf(' Jordan@Fastmail.COM '), 'fastmail.com')
  assert.equal(domainOf('jordan@bücher.example'), 'xn--bcher-kva.example')
  for (const bad of ['jordan', 'jordan@', 'jordan@localhost', 'jordan@127.0.0.1', 'a@b@c.example', 'jordan@ex ample.com', 'jordan@example.com/x', undefined]) assert.equal(domainOf(bad), '', String(bad))
})

test('a provider OpenKumi knows by name is answered at once, and nothing outside is asked', async () => {
  const out = outside()
  const fastmail = await find('jordan@fastmail.com', name, out)
  assert.deepEqual([fastmail.provider, fastmail.source, fastmail.signIn, fastmail.user], ['Fastmail', 'list', 'app-password', 'jordan@fastmail.com'])
  assert.deepEqual(fastmail.servers, { imap: { host: 'imap.fastmail.com', port: 993, secure: true }, smtp: { host: 'smtp.fastmail.com', port: 465, secure: true } })
  const gmail = await find('jordan@gmail.com', name, out)
  assert.deepEqual([gmail.signIn, gmail.servers, gmail.superpower], ['superpower', null, { id: 'gmail', name: 'Gmail' }])
  for (const address of ['jordan@outlook.com', 'jordan@proton.me', 'jordan@hey.com']) assert.equal((await find(address, name, out)).servers, null, address)
  assert.deepEqual(out.asked, [])
})

test('every provider of the list that takes a password has both servers, and every other says why not', () => {
  for (const p of providers()) {
    if (p.signIn === 'app-password' || p.signIn === 'password') assert.ok(p.imap?.host && p.smtp?.host, p.id)
    else assert.ok(p.note, p.id)
    if (p.signIn === 'app-password') assert.ok(p.steps?.length && p.link?.url.startsWith('https://'), p.id)
    if (p.signIn === 'superpower') assert.ok(p.superpower, p.id)
  }
})

test('an own domain is known by where its mail goes: at a provider of the list, the most exactly named one', async () => {
  const at = (hosts) => find('jordan@jcm.example', name, outside({ mx: async () => hosts }))
  const fastmail = await at(['in1-smtp.messagingengine.com', 'in2-smtp.messagingengine.com'])
  assert.deepEqual([fastmail.provider, fastmail.source, fastmail.servers.imap.host, fastmail.user], ['Fastmail', 'mx', 'imap.fastmail.com', 'jordan@jcm.example'])
  assert.deepEqual([(await at(['aspmx.l.google.com'])).superpower?.id], ['gmail'])
  assert.equal((await at(['jcm-example.mail.protection.outlook.com'])).provider, 'Microsoft 365')
  assert.equal((await at(['outlook-com.olc.protection.outlook.com'])).provider, 'Outlook.com')
  assert.equal((await at(['evil-messagingengine.com'])).source, 'none', 'a name that only ends alike is not under it')
})

test('then the domain’s own file, then Mozilla’s database, then its service records, then a guess that answers', async () => {
  const records = { '_imaps._tcp.nordwind.example': [{ name: 'imap.nordwind.example', port: 993 }], '_submission._tcp.nordwind.example': [{ name: 'smtp.nordwind.example', port: 587 }], '_submissions._tcp.nordwind.example': [{ name: '.', port: 0 }] }
  const all = { get: async (url) => (url.startsWith('https://autoconfig.') ? FILE() : null), srv: async (n) => records[n] ?? [], answers: async () => true, mx: async () => ['mx00.kundenserver.de'] }

  const own = await find('jordan@nordwind.example', name, outside(all))
  assert.deepEqual([own.provider, own.source, own.signIn, own.user], ['Nordwind & Co', 'domain', 'password', 'jordan'])
  assert.deepEqual(own.servers, { imap: { host: 'mail.nordwind.example', port: 993, secure: true }, smtp: { host: 'mail.nordwind.example', port: 587, secure: false } })

  const database = await find('jordan@nordwind.example', name, outside({ ...all, get: async () => null }))
  assert.deepEqual([database.source, database.servers.imap.host], ['database', 'imap.1und1.de'], 'by the name of the server its mail goes to')
  assert.equal((await find('jordan@posteo.de', name, outside())).source, 'database', 'and by the domain itself')

  const dns = await find('jordan@nordwind.example', name, outside({ ...all, get: async () => null, mx: async () => [] }))
  assert.deepEqual([dns.source, dns.servers], ['dns', { imap: { host: 'imap.nordwind.example', port: 993, secure: true }, smtp: { host: 'smtp.nordwind.example', port: 587, secure: false } }])

  const out = outside({ answers: async (s) => s.host === 'mail.nordwind.example' && s.port !== 465 })
  const guess = await find('jordan@nordwind.example', name, out)
  assert.deepEqual([guess.source, guess.servers], ['guess', { imap: { host: 'mail.nordwind.example', port: 993, secure: true }, smtp: { host: 'mail.nordwind.example', port: 587, secure: false } }])

  const nothing = await find('jordan@nordwind.example', name, outside())
  assert.deepEqual([nothing.source, nothing.servers, nothing.provider], ['none', null, 'nordwind.example'])
})

test('only the domain ever leaves: the address is in nothing that is asked', async () => {
  const out = outside()
  await find('jordan.secret@nordwind.example', name, out)
  assert.ok(out.asked.length > 8)
  for (const asked of out.asked) assert.doesNotMatch(asked, /jordan|secret/, asked)
  assert.ok(out.asked.every((a) => !a.startsWith('get ') || a.startsWith('get https://')), 'and a file is only fetched over https')
})

test('a file that cannot be read, a record that is no host name, and a source that never answers are passed over', async () => {
  const bad = outside({
    get: async () => '<clientConfig><incomingServer type="imap"><hostname>a b</hostname></incomingServer></clientConfig>',
    srv: async () => [{ name: 'not a host', port: 993 }],
    mx: () => new Promise(() => {}),
  })
  const started = Date.now()
  const found = await find('jordan@nordwind.example', name, bad)
  assert.equal(found.source, 'none')
  assert.ok(Date.now() - started < 9000, 'a source is given a few seconds, not for ever')
})

test('a database entry that takes no password is said to take none', async () => {
  const office = await find('jordan@office365.com', name, outside())
  assert.deepEqual([office.source, office.signIn, office.servers], ['database', 'none', null])
})

test('servers given by hand are two host names and two ports, encrypted one way or the other', () => {
  const ok = { imap: { host: ' Mail.Example.com ', port: '993', secure: true }, smtp: { host: 'mail.example.com', port: 587 } }
  assert.deepEqual(checkedServers(ok), { imap: { host: 'mail.example.com', port: 993, secure: true }, smtp: { host: 'mail.example.com', port: 587, secure: false } })
  assert.equal('cleartext' in checkedServers({ ...ok, imap: { ...ok.imap, cleartext: true } }).imap, false, 'there is no way to ask for no encryption')
  for (const host of ['localhost', '127.0.0.1', 'mail.example.com:993', 'mail.example.com/x', 'a b.example', '']) assert.throws(() => checkedServers({ ...ok, imap: { ...ok.imap, host } }), /incoming server/, host)
  for (const port of [0, 70000, 'x', 1.5]) assert.throws(() => checkedServers({ ...ok, smtp: { ...ok.smtp, port } }), /port/, String(port))
  assert.throws(() => checkedServers(null), /incoming server/)
})
