// The iCloud Mail mailbox (src/mail/mailbox.ts) without iCloud. The fake mailbox, which the app's
// end-to-end tests stand on, is tried through its file: what it finds, what it changes, what it
// keeps. Mails written out are checked line by line: a name or a subject must never carry a line of
// its own into the header, and a blind copy must not show on the mail that goes out. The real IMAP
// and SMTP code is tried against small servers in this process that say just enough: an account
// turned away is an AuthError, and an account is never sent to a server that would not turn to TLS.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { AuthError, attachmentsIn, checkSmtp, composeMail, fakeMailbox, openMailbox, snippetOf } from '../src/mail/mailbox.ts'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openkumi-mailbox-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

let files = 0
/** A fake mailbox in a file of its own, set up with `data` when given. */
function fake(data) {
  const file = path.join(tmp, `mailbox-${++files}.json`)
  if (data) fs.writeFileSync(file, JSON.stringify(data))
  return { box: fakeMailbox(file), file, disk: () => JSON.parse(fs.readFileSync(file, 'utf8')) }
}

const me = { name: 'Ada Lovelace', address: 'ada@example.com' }
const outgoing = (more = {}) => ({ from: me, to: [{ name: 'Bob', address: 'bob@example.org' }], cc: [], bcc: [], subject: 'Hello', text: 'Hi Bob', ...more })

const FOLDERS = [
  { path: 'INBOX', name: 'INBOX', use: 'inbox' },
  { path: 'Drafts', name: 'Drafts', use: 'drafts' },
  { path: 'Sent Messages', name: 'Sent Messages', use: 'sent' },
  { path: 'Deleted Messages', name: 'Deleted Messages', use: 'trash' },
  { path: 'Receipts', name: 'Receipts' },
]
const mail = (uid, more = {}) => ({
  folder: 'INBOX',
  uid,
  date: `2026-11-${String(uid).padStart(2, '0')}T09:00:00.000Z`,
  from: [{ name: 'Shop', address: 'orders@shop.example' }],
  to: [me],
  subject: `Mail ${uid}`,
  text: `Text of mail ${uid}`,
  unread: false,
  flagged: false,
  ...more,
})
const INBOX = [
  mail(1, { subject: 'Your ORDER has shipped', unread: true }),
  mail(2, { from: [{ name: 'Grace Hopper', address: 'grace@navy.example' }], text: 'Lunch on Friday?', flagged: true }),
  mail(3, { to: [{ name: 'Team', address: 'team@example.com' }], unread: true, text: 'Minutes of the meeting' }),
  mail(4, { subject: 'Invoice', files: [{ index: 0, name: 'invoice.pdf', type: 'application/pdf', size: 3, content: Buffer.from('PDF').toString('base64') }] }),
]

test('a fake mailbox with no file yet has iCloud’s folders and nothing in them', async () => {
  const { box } = fake()
  const folders = await box.folders()
  assert.deepEqual(folders.find((f) => f.use === 'inbox'), { path: 'INBOX', name: 'INBOX', use: 'inbox' })
  for (const use of ['sent', 'drafts', 'trash', 'junk', 'archive']) assert.ok(folders.some((f) => f.use === use), use)
  assert.deepEqual(await box.search({ folder: 'INBOX', limit: 10 }), [])
  assert.deepEqual(await box.sentFrom(), [])
})

test('the fake mailbox searches like IMAP: every condition, any case, newest first, at most the limit', async () => {
  const { box } = fake({ folders: FOLDERS, messages: INBOX, sent: [] })
  const uids = async (q) => (await box.search({ folder: 'INBOX', limit: 50, ...q })).map((m) => m.uid)
  assert.deepEqual(await uids({}), [4, 3, 2, 1])
  assert.deepEqual(await uids({ limit: 2 }), [4, 3])
  assert.deepEqual(await uids({ subject: 'order' }), [1])
  assert.deepEqual(await uids({ text: 'LUNCH' }), [2])
  assert.deepEqual(await uids({ text: 'grace' }), [2], 'text looks at who it is from too')
  assert.deepEqual(await uids({ from: 'hopper' }), [2])
  assert.deepEqual(await uids({ to: 'team@' }), [3])
  assert.deepEqual(await uids({ unread: true }), [3, 1])
  assert.deepEqual(await uids({ unread: false }), [4, 2])
  assert.deepEqual(await uids({ flagged: true }), [2])
  assert.deepEqual(await uids({ since: new Date('2026-11-02T00:00:00Z'), before: new Date('2026-11-04T00:00:00Z') }), [3, 2])
  assert.deepEqual(await uids({ unread: true, text: 'minutes' }), [3])
  assert.deepEqual(await uids({ folder: 'inbox' }), [4, 3, 2, 1], 'INBOX is INBOX in any case')
  await assert.rejects(box.search({ folder: 'Nowhere', limit: 5 }), /no folder called "Nowhere"/)

  const [summary] = await box.search({ folder: 'INBOX', limit: 1 })
  assert.equal(summary.attachments, 1)
  assert.equal(summary.snippet, 'Text of mail 4')
  assert.equal('text' in summary, false, 'a summary is not the whole mail')
})

test('reading a fake mail leaves it unread, and its files come out by index', async () => {
  const { box, disk } = fake({ folders: FOLDERS, messages: INBOX, sent: [] })
  const read = await box.read('INBOX', 1)
  assert.equal(read.subject, 'Your ORDER has shipped')
  assert.equal(read.unread, true)
  assert.equal(disk().messages.find((m) => m.uid === 1).unread, true)
  await assert.rejects(box.read('INBOX', 99), /no mail 99/)

  const invoice = await box.read('INBOX', 4)
  assert.deepEqual(invoice.files, [{ index: 0, name: 'invoice.pdf', type: 'application/pdf', size: 3 }])
  const file = await box.file('INBOX', 4, 0)
  assert.deepEqual(file, { name: 'invoice.pdf', type: 'application/pdf', content: Buffer.from('PDF') })
  await assert.rejects(box.file('INBOX', 4, 1), /no file number 1/)
})

test('a fake mail with its source gives its files from the source', async () => {
  const raw = [
    'From: a@example.com',
    'To: b@example.com',
    'Subject: With a file',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/plain',
    '',
    'See attached.',
    '--b1',
    'Content-Type: text/csv; name="../../etc/list.csv"',
    'Content-Disposition: attachment; filename="../../etc/list.csv"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from('a,b\n1,2\n').toString('base64'),
    '--b1--',
    '',
  ].join('\r\n')
  const { box } = fake({ folders: FOLDERS, messages: [mail(1, { raw, attachments: 1 })], sent: [] })
  const file = await box.file('INBOX', 1, 0)
  assert.equal(file.content.toString(), 'a,b\n1,2\n')
  assert.equal(file.type, 'text/csv')
  assert.ok(!file.name.includes('/') && file.name.endsWith('list.csv'), `a name that can't climb out of a folder: ${file.name}`)
})

test('marking, moving and trashing change the fake mailbox’s file', async () => {
  const { box, disk } = fake({ folders: FOLDERS, messages: INBOX, sent: [] })
  const at = (folder, uid) => disk().messages.find((m) => m.folder === folder && m.uid === uid)

  await box.mark('INBOX', [1, 3], { seen: true, flagged: true })
  assert.deepEqual([at('INBOX', 1).unread, at('INBOX', 1).flagged, at('INBOX', 3).unread], [false, true, false])
  await box.mark('INBOX', [2], { flagged: false })
  assert.equal(at('INBOX', 2).flagged, false)
  assert.equal(at('INBOX', 2).unread, false, 'what was not asked for stays as it was')
  await assert.rejects(box.mark('INBOX', [0], { seen: true }), /UIDs/)

  await box.move('INBOX', [2, 3], 'Receipts')
  assert.deepEqual(
    disk().messages.filter((m) => m.folder === 'Receipts').map((m) => [m.uid, m.subject]),
    [
      [1, 'Mail 2'],
      [2, 'Mail 3'],
    ],
    'moved mails get new UIDs in their new folder',
  )
  await assert.rejects(box.move('INBOX', [1], 'Nowhere'), /no folder called "Nowhere"/)

  await box.trash('INBOX', [1])
  assert.equal(at('Deleted Messages', 1).subject, 'Your ORDER has shipped')
  assert.equal(at('INBOX', 1), undefined)
  await assert.rejects(box.trash('Deleted Messages', [1]), /already in "Deleted Messages"/)
})

test('with no Trash folder, trashing a fake mail deletes that mail alone', async () => {
  const { box, disk } = fake({ folders: [{ path: 'INBOX', name: 'INBOX', use: 'inbox' }], messages: INBOX, sent: [] })
  await box.trash('INBOX', [2])
  assert.deepEqual(
    disk().messages.map((m) => m.uid),
    [1, 3, 4],
  )
})

test('a fake send is recorded, put in Sent, and told apart by a Message-ID on the sender’s domain', async () => {
  const { box, disk } = fake({ folders: FOLDERS, messages: [], sent: [] })
  const sent = await box.send(outgoing({ bcc: [{ name: '', address: 'boss@example.com' }], inReplyTo: '<earlier@example.org>', references: ['<first@example.org>', '<earlier@example.org>'] }))
  assert.match(sent.messageId, /^<[0-9a-f-]{36}@example\.com>$/)
  assert.equal(sent.inSent, true)
  assert.deepEqual(sent.refused, [])

  const data = disk()
  assert.equal(data.sent.length, 1)
  assert.equal(data.sent[0].subject, 'Hello')
  const copy = data.messages.find((m) => m.folder === 'Sent Messages')
  assert.equal(copy.uid, 1)
  assert.equal(copy.unread, false)
  assert.equal(copy.messageId, sent.messageId)
  assert.equal(copy.inReplyTo, '<earlier@example.org>')
  assert.match(copy.raw, /^Bcc: boss@example\.com\r$/m, 'the copy kept shows the blind copy')
  assert.match(copy.raw, /^In-Reply-To: <earlier@example\.org>\r$/m)

  await box.send(outgoing({ from: { name: 'Ada', address: 'ada@icloud.com' } }))
  await box.send(outgoing({ from: { name: 'Ada at home', address: 'ADA@icloud.com' } }))
  // The same address in any case is one, under the name and spelling it was last sent with.
  assert.deepEqual(await box.sentFrom(), [
    { name: 'Ada at home', address: 'ADA@icloud.com' },
    { name: 'Ada Lovelace', address: 'ada@example.com' },
  ])
})

test('a fake draft goes to Drafts, read and not sent', async () => {
  const { box, disk } = fake({ folders: FOLDERS, messages: [], sent: [] })
  await box.saveDraft(outgoing({ subject: 'Not yet' }))
  const data = disk()
  assert.equal(data.sent.length, 0)
  const [draft] = data.messages
  assert.deepEqual([draft.folder, draft.uid, draft.subject, draft.unread], ['Drafts', 1, 'Not yet', false])
  assert.deepEqual((await box.search({ folder: 'Drafts', limit: 5 })).map((m) => m.subject), ['Not yet'])
})

test('nothing that would add a line to the header is let into a mail', async () => {
  const { box, disk } = fake({ folders: FOLDERS, messages: [], sent: [] })
  const refused = [
    [outgoing({ subject: 'Hi\r\nBcc: everyone@example.com' }), /subject can't have a line break/],
    [outgoing({ subject: 'Hi\nX-Evil: 1' }), /subject can't have a line break/],
    [outgoing({ from: { name: 'Ada\r\nBcc: x@example.com', address: 'ada@example.com' } }), /sender's name/],
    [outgoing({ to: [{ name: 'Bob', address: 'bob@example.org\r\nBcc: x@example.com' }] }), /recipient's address/],
    [outgoing({ to: [{ name: 'Bob', address: 'bob@example.org, eve@example.net' }] }), /not an email address/],
    [outgoing({ cc: [{ name: 'Eve', address: '<eve@example.net>' }] }), /not an email address/],
    [outgoing({ bcc: [{ name: 'Eve\u0000', address: 'eve@example.net' }] }), /Bcc recipient's name/],
    [outgoing({ inReplyTo: '<a@b>\r\nBcc: x@example.com' }), /Message-ID it answers/],
    [outgoing({ references: ['<a@b> <c@d>'] }), /not a Message-ID/],
    [outgoing({ to: [], cc: [], bcc: [] }), /at least one recipient/],
  ]
  for (const [mail, why] of refused) {
    await assert.rejects(box.send(mail), why)
    await assert.rejects(box.saveDraft(mail), why)
    await assert.rejects(composeMail(mail), why)
  }
  assert.equal(disk().sent.length, 0, 'nothing refused was recorded as sent')
  // A tab is fine in a subject, and so is any language.
  await box.send(outgoing({ subject: 'Café\tmenu — 日本語' }))
})

test('a mail is written once: Date, Message-ID, threading, and no Bcc line on what goes out', async () => {
  const date = new Date('2026-12-01T10:00:00Z')
  const composed = await composeMail(
    outgoing({
      subject: 'Réunion demain',
      to: [{ name: 'Bob', address: 'bob@example.org' }],
      cc: [{ name: 'Carol', address: 'carol@example.org' }],
      bcc: [{ name: 'Boss', address: 'boss@example.com' }, { name: '', address: 'bob@example.org' }],
      inReplyTo: '<earlier@example.org>',
      references: ['<first@example.org>', 'earlier@example.org'],
    }),
    date,
  )
  const wire = composed.wire.toString()
  const kept = composed.kept.toString()
  const header = (raw) => raw.slice(0, raw.indexOf('\r\n\r\n'))
  assert.match(composed.messageId, /^<[0-9a-f-]{36}@example\.com>$/)
  assert.match(header(wire), new RegExp(`^Message-ID: ${composed.messageId}$`, 'm'))
  assert.match(header(wire), /^Date: Tue, 01 Dec 2026 10:00:00 \+0000$/m)
  assert.match(header(wire), /^In-Reply-To: <earlier@example\.org>$/m)
  assert.match(header(wire), /^References: <first@example\.org> <earlier@example\.org>$/m)
  assert.match(header(wire), /^Subject: =\?UTF-8\?/m, 'a subject that is not ASCII is encoded')
  assert.doesNotMatch(header(wire), /^bcc:/im)
  assert.doesNotMatch(wire, /boss@example\.com/)
  assert.match(header(kept), /^Bcc: Boss <boss@example\.com>, bob@example\.org$/m)
  assert.equal(wire, kept.replace(/^Bcc: .*\r\n/m, ''), 'the two differ only by the Bcc line')
  assert.deepEqual(composed.recipients, ['bob@example.org', 'carol@example.org', 'boss@example.com'])
  assert.doesNotMatch(header(wire), /[^\x00-\x7f]/, 'the header is plain ASCII')

  const plain = await composeMail(outgoing())
  assert.ok(plain.wire.equals(plain.kept), 'with no blind copy, what is sent and what is kept are the same bytes')
})

test('snippets are one line of the first words, and attachments are counted from the structure', () => {
  assert.equal(snippetOf('  Hello\r\n\r\n  there\tfriend  '), 'Hello there friend')
  assert.equal(snippetOf('x'.repeat(500)).length, 160)
  assert.equal(Array.from(snippetOf('😀'.repeat(200))).length, 160, 'not cut in the middle of a character')

  const structure = {
    type: 'multipart/mixed',
    childNodes: [
      { part: '1', type: 'multipart/alternative', childNodes: [{ part: '1.1', type: 'text/plain' }, { part: '1.2', type: 'text/html' }] },
      { part: '2', type: 'application/pdf', disposition: 'attachment', dispositionParameters: { filename: 'a.pdf' } },
      { part: '3', type: 'image/png', disposition: 'inline', parameters: { name: 'logo.png' } },
      { part: '4', type: 'message/rfc822', childNodes: [{ part: '4.1', type: 'text/plain' }] },
    ],
  }
  assert.equal(attachmentsIn(structure), 3)
  assert.equal(attachmentsIn({ type: 'text/plain' }), 0)
  assert.equal(attachmentsIn(undefined), 0)
})

// ---- the real IMAP and SMTP code, against servers in this process

const PASSWORD = 'Secret123pw'
const sockets = new Set()
after(() => sockets.forEach((s) => s.destroy()))

/** A server on this computer that answers each line with `reply`, keeping every line it was sent. */
async function server(greeting, reply) {
  const heard = []
  const srv = net.createServer((socket) => {
    sockets.add(socket)
    socket.write(greeting)
    let buffer = ''
    socket.on('data', (chunk) => {
      buffer += chunk.toString('latin1')
      let at
      while ((at = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, at)
        buffer = buffer.slice(at + 2)
        heard.push(line)
        const answer = reply(line)
        if (answer) socket.write(answer)
        if (/^(\S+ )?(LOGOUT|QUIT)\b/i.test(line)) socket.end()
      }
    })
    socket.on('error', () => {})
  })
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
  after(() => srv.close())
  return { port: srv.address().port, heard }
}

/** An IMAP server that turns every sign-in away. */
const imapServer = (capabilities) =>
  server(`* OK [CAPABILITY IMAP4rev1 ${capabilities}] Fake IMAP ready\r\n`, (line) => {
    const [tag, command = ''] = line.split(' ')
    if (/^(LOGIN|AUTHENTICATE)$/i.test(command)) return `${tag} NO [AUTHENTICATIONFAILED] Authentication failed.\r\n`
    if (/^CAPABILITY$/i.test(command)) return `* CAPABILITY IMAP4rev1 ${capabilities}\r\n${tag} OK done\r\n`
    if (/^LOGOUT$/i.test(command)) return `* BYE\r\n${tag} OK bye\r\n`
    return `${tag} OK done\r\n`
  })

/** An SMTP server that turns every sign-in away. */
const smtpServer = (extensions) =>
  server('220 fake ESMTP\r\n', (line) => {
    if (/^EHLO/i.test(line)) return ['250-fake', ...extensions.map((e) => `250-${e}`), '250 8BITMIME'].join('\r\n') + '\r\n'
    if (/^AUTH/i.test(line)) return '535 5.7.8 Authentication credentials invalid\r\n'
    if (/^STARTTLS/i.test(line)) return '502 5.5.1 Unrecognized command\r\n'
    if (/^QUIT/i.test(line)) return '221 bye\r\n'
    return '250 OK\r\n'
  })

const account = (imap, smtp) => ({
  user: 'ada@example.com',
  password: PASSWORD,
  servers: { imap: { host: '127.0.0.1', port: 1, secure: false, ...imap }, smtp: { host: '127.0.0.1', port: 1, secure: false, ...smtp } },
})

test('an IMAP server that turns the account away gives an AuthError, without the password in it', async () => {
  const imap = await imapServer('')
  const e = await openMailbox(account({ port: imap.port, cleartext: true })).catch((e) => e)
  assert.ok(e instanceof AuthError, String(e))
  assert.equal(e.message, 'The mail server did not accept the account or its password.')
  assert.ok(!JSON.stringify({ ...e, message: e.message, stack: e.stack }).includes(PASSWORD))
  assert.ok(imap.heard.some((l) => /LOGIN/i.test(l)), 'it did try to sign in')
})

test('the account is never sent to an IMAP server that will not turn to TLS', async () => {
  const imap = await imapServer('AUTH=PLAIN')
  const e = await openMailbox(account({ port: imap.port })).catch((e) => e)
  assert.ok(e instanceof Error && !(e instanceof AuthError), String(e))
  assert.ok(!e.message.includes(PASSWORD))
  assert.ok(!imap.heard.some((l) => /LOGIN|AUTHENTICATE/i.test(l)), `nothing about the account was sent: ${imap.heard.join(' | ')}`)
})

test('an SMTP server that turns the account away gives an AuthError', async () => {
  const smtp = await smtpServer(['AUTH PLAIN'])
  const e = await checkSmtp(account({}, { port: smtp.port, cleartext: true })).catch((e) => e)
  assert.ok(e instanceof AuthError, String(e))
  assert.ok(smtp.heard.some((l) => /^AUTH PLAIN/i.test(l)))
})

test('an SMTP server that offers no sign-in is not taken for one that took the password', async () => {
  const smtp = await smtpServer([])
  const e = await checkSmtp(account({}, { port: smtp.port, cleartext: true })).catch((e) => e)
  assert.ok(e instanceof Error, 'the check does not pass')
  assert.ok(smtp.heard.some((l) => /^EHLO/i.test(l)), 'it got as far as asking what the server offers')
  assert.ok(!String(e.message).includes(PASSWORD))
})

test('the account is never sent to an SMTP server that will not turn to TLS', async () => {
  const smtp = await smtpServer(['AUTH PLAIN'])
  const e = await checkSmtp(account({}, { port: smtp.port })).catch((e) => e)
  assert.ok(e instanceof Error && !(e instanceof AuthError), String(e))
  assert.match(e.message, /would not turn the connection to TLS/)
  assert.ok(!smtp.heard.some((l) => /^AUTH/i.test(l)), `nothing about the account was sent: ${smtp.heard.join(' | ')}`)
})

test('a server that is not there is said plainly, and cleartext is only for this computer', async () => {
  const free = net.createServer()
  await new Promise((resolve) => free.listen(0, '127.0.0.1', resolve))
  const port = free.address().port
  await new Promise((resolve) => free.close(resolve))
  const e = await openMailbox(account({ port, cleartext: true })).catch((e) => e)
  assert.match(e.message, /^Could not reach the mail server 127\.0\.0\.1 \(ECONNREFUSED\)\.$/)

  await assert.rejects(openMailbox(account({ host: 'imap.example.com', port: 143, cleartext: true })), /only for a test server on this computer/)
  await assert.rejects(checkSmtp(account({}, { host: 'smtp.example.com', port: 25, cleartext: true })), /only for a test server on this computer/)
})
