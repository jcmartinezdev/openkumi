// A mailbox over IMAP and SMTP: how a bot reads, sorts and sends its owner's mail, at iCloud Mail
// and at any provider that lets a mail app in (find.ts finds where its servers are). It signs in
// with the owner's address and a password, which is one made for this alone wherever the provider
// has such. A mailbox keeps one IMAP connection, opened with it and opened again on the next call
// when it dropped; SMTP is only spoken for the moment a mail is sent. Mails are named by folder and
// UID, and reading one never marks it as read. The password goes to the two servers and nowhere
// else: not into an error, not into a log, and never over a connection that is not encrypted with
// the server's own certificate. fakeMailbox stands in for the servers in tests: a JSON file that a
// test, or another process, can look into.
import crypto from 'node:crypto'
import fs from 'node:fs'
import { domainToASCII } from 'node:url'
import { ImapFlow, type FetchMessageObject, type ListResponse, type MessageAddressObject, type MessageStructureObject, type SearchObject } from 'imapflow'
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser'
import nodemailer from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer'

/** One server of a provider. `secure` is TLS from the start; without it the connection has to turn to TLS (STARTTLS) before signing in. */
export interface MailServer {
  host: string
  port: number
  secure: boolean
  /** No TLS at all: for a test server on this computer, and refused for any other host. */
  cleartext?: boolean
}

/** Where a provider's IMAP and SMTP servers are. */
export interface MailServers {
  imap: MailServer
  smtp: MailServer
}

/** Who signs in, where: the name the servers know the account by (nearly always the full email address), and its password. */
export interface MailAccount {
  user: string
  password: string
  servers: MailServers
}

/** The server turned the address or the password away. */
export class AuthError extends Error {
  constructor() {
    super('The mail server did not accept the account or its password.')
    this.name = 'AuthError'
  }
}

/** What a folder is for, as the server marks it (special use) or its name says. */
export type FolderUse = 'inbox' | 'sent' | 'drafts' | 'trash' | 'junk' | 'archive' | 'flagged' | 'all'

/** A folder of the mailbox. `path` is what the other calls take. */
export interface Folder {
  path: string
  name: string
  use?: FolderUse
}

/** Somebody on a mail: a display name (it may be empty) and an address. */
export interface Address {
  name: string
  address: string
}

/** A mail in a list: enough to choose which to read. */
export interface MessageSummary {
  folder: string
  uid: number
  /** When it was written, as an ISO date: its Date line, or when it arrived if it has none. */
  date: string
  from: Address[]
  to: Address[]
  cc: Address[]
  subject: string
  /** The first words of its text, on one line. */
  snippet: string
  unread: boolean
  flagged: boolean
  attachments: number
  messageId: string
}

/** A mail as read: its text, and the files that came with it. */
export interface Message extends MessageSummary {
  replyTo: Address[]
  /** The plain text; made from the HTML when there is no plain text. Cut at TEXT_LIMIT characters. */
  text: string
  /** The files attached, `index` being what file() takes. */
  files: { index: number; name: string; type: string; size: number }[]
  inReplyTo: string
  references: string[]
}

/** What to look for in one folder. Every condition given has to hold; text ones ignore case. */
export interface Search {
  folder: string
  /** Anywhere in the mail: its header lines or its text. */
  text?: string
  from?: string
  to?: string
  subject?: string
  /** Arrived on or after this day (the time of day is not looked at, as IMAP does). */
  since?: Date
  /** Arrived before this day. */
  before?: Date
  unread?: boolean
  flagged?: boolean
  limit: number
}

/** A mail to send or keep as a draft. */
export interface Outgoing {
  from: Address
  to: Address[]
  cc: Address[]
  bcc: Address[]
  subject: string
  text: string
  /** The Message-ID of the mail this answers. */
  inReplyTo?: string
  references?: string[]
}

/** What became of a mail sent. */
export interface Sent {
  messageId: string
  /** A copy was put in the Sent folder. */
  inSent: boolean
  /** Recipients the server would not take, when it took the others. */
  refused: string[]
}

/** One account's mail, open. */
export interface Mailbox {
  /** Every folder that can hold mail. INBOX is always 'inbox'. */
  folders(): Promise<Folder[]>
  /** The mails that match, newest first (the last to arrive in the folder), at most `limit`. */
  search(q: Search): Promise<MessageSummary[]>
  /** One mail in full. It stays unread if it was. */
  read(folder: string, uid: number): Promise<Message>
  /** A file attached to a mail, by its index in Message.files. */
  file(folder: string, uid: number, index: number): Promise<{ name: string; type: string; content: Buffer }>
  /** Marks mails read or unread, flagged or not. */
  mark(folder: string, uids: number[], change: { seen?: boolean; flagged?: boolean }): Promise<void>
  /** Moves mails to another folder. They get new UIDs there. */
  move(folder: string, uids: number[], to: string): Promise<void>
  /** Moves mails to the Trash; with no Trash folder, deletes them (and only them) for good. */
  trash(folder: string, uids: number[]): Promise<void>
  /** Keeps a mail in Drafts, without sending it. */
  saveDraft(mail: Outgoing): Promise<void>
  /** Sends a mail, and keeps a copy in Sent when there is a Sent folder. */
  send(mail: Outgoing): Promise<Sent>
  /** The addresses mail was sent from lately (the newest 200 in Sent), the most used first. */
  sentFrom(): Promise<Address[]>
  /** Signs out. The mailbox can't be used after. */
  close(): Promise<void>
}

/** The longest text read() gives of a mail, in characters. */
export const TEXT_LIMIT = 60_000
/** How long a snippet is, in characters. */
const SNIPPET = 160
/** How much of a mail's text part is fetched to make its snippet, in bytes. */
const SNIPPET_BYTES = 4096
/** How many mails in Sent sentFrom() looks at. */
const SENT_LOOKED_AT = 200
/** The most mails one search gives, whatever limit it was asked for. */
const MOST_FOUND = 500

// ---- checking what goes into a mail's header

/** Control characters other than a tab: a line break in a header line would start a new one. */
const CONTROL = /[\u0000-\u0008\u000a-\u001f\u007f]/
/** One address, without a name, angle brackets, spaces or a second address after it. */
const ADDRESS = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+$/
/** A Message-ID, with or without its angle brackets. */
const MESSAGE_ID = /^<?[^\s<>]+>?$/

function oneLine(value: string, what: string) {
  if (typeof value !== 'string') throw new Error(`The ${what} must be text.`)
  if (CONTROL.test(value)) throw new Error(`The ${what} can't have a line break or another control character in it.`)
}

function checkAddress(a: Address, what: string) {
  if (!a || typeof a !== 'object') throw new Error(`The ${what} must be an address.`)
  oneLine(a.name ?? '', `${what}'s name`)
  oneLine(a.address, `${what}'s address`)
  if (!ADDRESS.test(a.address)) throw new Error(`"${a.address}" is not an email address (${what}).`)
}

/** Refuses a mail that would put a line of its own into the header, or that goes nowhere. */
export function checkOutgoing(mail: Outgoing) {
  checkAddress(mail.from, 'sender')
  for (const [list, what] of [
    [mail.to, 'recipient'],
    [mail.cc, 'Cc recipient'],
    [mail.bcc, 'Bcc recipient'],
  ] as const) {
    if (!Array.isArray(list)) throw new Error(`The ${what}s must be a list.`)
    for (const a of list) checkAddress(a, what)
  }
  if (!mail.to.length && !mail.cc.length && !mail.bcc.length) throw new Error('A mail needs at least one recipient.')
  oneLine(mail.subject, 'subject')
  if (typeof mail.text !== 'string') throw new Error('The text of the mail must be text.')
  for (const id of [mail.inReplyTo ?? '', ...(mail.references ?? [])]) {
    oneLine(id, 'Message-ID it answers')
    if (id && !MESSAGE_ID.test(id)) throw new Error(`"${id}" is not a Message-ID.`)
  }
}

// ---- writing a mail

/** A mail written out: as it goes over SMTP (no Bcc line), and as it is kept in Sent or Drafts (with it). */
export interface Composed {
  messageId: string
  wire: Buffer
  kept: Buffer
  /** Every address it goes to: To, Cc and Bcc, each once. */
  recipients: string[]
}

/** Writes a mail out once, with a Date and a Message-ID on the sender's domain. */
export async function composeMail(mail: Outgoing, date = new Date()): Promise<Composed> {
  checkOutgoing(mail)
  const domain = domainToASCII(mail.from.address.split('@').pop() ?? '') || 'localhost'
  const messageId = `<${crypto.randomUUID()}@${domain}>`
  const node = new MailComposer({
    from: mail.from,
    to: mail.to,
    cc: mail.cc,
    bcc: mail.bcc,
    subject: mail.subject,
    text: mail.text,
    date,
    messageId,
    inReplyTo: mail.inReplyTo || undefined,
    references: mail.references?.length ? mail.references : undefined,
  }).compile()
  // The copy kept in Sent shows who had a blind copy, as Mail's own does; the one sent does not.
  node.keepBcc = true
  const kept = await node.build()
  const wire = mail.bcc.length ? withoutBcc(kept) : kept
  const recipients = [...new Set([...mail.to, ...mail.cc, ...mail.bcc].map((a) => a.address))]
  return { messageId, wire, kept, recipients }
}

/** The same mail without its Bcc line (and the lines that carry it on). */
function withoutBcc(raw: Buffer): Buffer {
  const text = raw.toString('latin1')
  const end = text.indexOf('\r\n\r\n')
  const lines = text.slice(0, end).split('\r\n')
  const kept: string[] = []
  let dropping = false
  for (const line of lines) {
    if (/^[ \t]/.test(line)) {
      if (!dropping) kept.push(line)
      continue
    }
    dropping = /^bcc:/i.test(line)
    if (!dropping) kept.push(line)
  }
  return Buffer.from(kept.join('\r\n') + text.slice(end), 'latin1')
}

// ---- SMTP

/** A server may only go without TLS when it is on this computer. */
function cleartext(server: MailServer): boolean {
  if (!server.cleartext) return false
  if (!['127.0.0.1', '::1', 'localhost'].includes(server.host)) throw new Error('Mail without TLS is only for a test server on this computer.')
  return true
}

function smtpTransport(account: MailAccount) {
  const s = account.servers.smtp
  const plain = cleartext(s)
  return nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.secure,
    requireTLS: !s.secure && !plain,
    ignoreTLS: plain,
    auth: { user: account.user, pass: account.password },
    // A server that offers no sign-in is not taken for one that took the password, and the certificate is checked whatever the process was started with.
    forceAuth: true,
    tls: { rejectUnauthorized: true },
    logger: false,
    debug: false,
    connectionTimeout: 30_000,
    greetingTimeout: 30_000,
    socketTimeout: 120_000,
  })
}

/** An error from either server, as it may be shown: no password, nothing but a message. */
function mailError(e: any, account: MailAccount, host: string): Error {
  if (e instanceof AuthError) return e
  if (e?.authenticationFailed || e?.code === 'EAUTH') return new AuthError()
  const code = String(e?.code ?? '')
  let message = String(e?.responseText || e?.message || e).split('\n')[0]
  if (/^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ECONNRESET|CONNECT_TIMEOUT|GREETING_TIMEOUT|ETIMEOUT|ESOCKET|ECONNECTION)$/.test(code)) {
    message = `Could not reach the mail server ${host} (${code}).`
  } else if (e?.tlsFailed || code === 'ETLS' || /STARTTLS/i.test(message)) {
    message = `${host} would not turn the connection to TLS, so the account was not sent to it.`
  }
  if (account.password) message = message.split(account.password).join('•••')
  return new Error(message.slice(0, 500))
}

/** Signs in to the SMTP server and says goodbye: whether the account may send. */
export async function checkSmtp(account: MailAccount): Promise<void> {
  const transport = smtpTransport(account)
  try {
    await transport.verify()
  } catch (e) {
    throw mailError(e, account, account.servers.smtp.host)
  } finally {
    transport.close()
  }
}

async function smtpSend(account: MailAccount, from: string, to: string[], raw: Buffer): Promise<string[]> {
  const transport = smtpTransport(account)
  try {
    const info = await transport.sendMail({ envelope: { from, to }, raw })
    return (info.rejected ?? []).map((r: any) => (typeof r === 'string' ? r : r.address))
  } catch (e) {
    throw mailError(e, account, account.servers.smtp.host)
  } finally {
    transport.close()
  }
}

// ---- reading what IMAP gives

const USES: Record<string, FolderUse> = {
  '\\Inbox': 'inbox',
  '\\Sent': 'sent',
  '\\Drafts': 'drafts',
  '\\Trash': 'trash',
  '\\Junk': 'junk',
  '\\Archive': 'archive',
  '\\Flagged': 'flagged',
  '\\All': 'all',
}

function useOf(f: ListResponse): FolderUse | undefined {
  if (f.path.toUpperCase() === 'INBOX') return 'inbox'
  return f.specialUse ? USES[f.specialUse] : undefined
}

const selectable = (f: ListResponse) => !f.flags.has('\\Noselect') && !f.flags.has('\\NonExistent')

const sameFolder = (a: string, b: string) => a === b || (a.toUpperCase() === 'INBOX' && b.toUpperCase() === 'INBOX')

function isoOf(value: unknown): string | undefined {
  if (!value) return undefined
  const date = value instanceof Date ? value : new Date(String(value))
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

function fromEnvelope(list?: MessageAddressObject[]): Address[] {
  return (list ?? []).filter((a) => a.address).map((a) => ({ name: a.name ?? '', address: a.address! }))
}

function fromParsed(value?: AddressObject | AddressObject[]): Address[] {
  const objects = value ? (Array.isArray(value) ? value : [value]) : []
  const flat = (a: { name?: string; address?: string; group?: any[] }): Address[] =>
    a.group ? a.group.flatMap(flat) : a.address ? [{ name: a.name ?? '', address: a.address }] : []
  return objects.flatMap((o) => o.value).flatMap(flat)
}

/** How many files a mail carries, by its structure: parts sent as attachments or with a file name, and mails forwarded whole. */
export function attachmentsIn(node?: MessageStructureObject): number {
  if (!node) return 0
  if (node.type.startsWith('multipart/')) return (node.childNodes ?? []).reduce((n, child) => n + attachmentsIn(child), 0)
  const named = node.dispositionParameters?.filename || node.parameters?.name
  return node.disposition === 'attachment' || named || node.type === 'message/rfc822' ? 1 : 0
}

/** The part a snippet is made from: the first plain text that is not a file, or else the first HTML. */
function textPart(root?: MessageStructureObject): MessageStructureObject | undefined {
  const found: MessageStructureObject[] = []
  const walk = (node: MessageStructureObject) => {
    if (node.type.startsWith('multipart/')) return (node.childNodes ?? []).forEach(walk)
    if (node.disposition === 'attachment' || node.dispositionParameters?.filename) return
    if (node.type === 'text/plain' || node.type === 'text/html') found.push(node)
  }
  if (root) walk(root)
  return found.find((n) => n.type === 'text/plain') ?? found[0]
}

function fromQuotedPrintable(raw: Buffer): Buffer {
  const text = raw.toString('latin1').replace(/=\r?\n/g, '')
  const bytes: number[] = []
  for (let i = 0; i < text.length; i++) {
    const hex = text.slice(i + 1, i + 3)
    if (text[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16))
      i += 2
    } else bytes.push(text.charCodeAt(i) & 0xff)
  }
  return Buffer.from(bytes)
}

/** The start of a text part as fetched (in its transfer encoding and charset), as a string. */
function decodePart(raw: Buffer, node: MessageStructureObject): string {
  const encoding = (node.encoding ?? '').toLowerCase()
  let bytes = raw
  if (encoding === 'base64') {
    const clean = raw.toString('latin1').replace(/[^A-Za-z0-9+/]/g, '')
    bytes = Buffer.from(clean.slice(0, clean.length - (clean.length % 4)), 'base64')
  } else if (encoding === 'quoted-printable') bytes = fromQuotedPrintable(raw)
  let text: string
  try {
    text = new TextDecoder(node.parameters?.charset || 'utf-8').decode(bytes)
  } catch {
    text = new TextDecoder('utf-8').decode(bytes)
  }
  // A part cut short may end in half a character.
  text = text.replace(/�+$/, '')
  return node.type === 'text/html' ? htmlText(text) : text
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** HTML as text, roughly: enough for a snippet. */
function htmlText(html: string): string {
  return html
    .replace(/<(style|script|head|title)\b[\s\S]*?(<\/\1\s*>|$)/gi, ' ')
    .replace(/<!--[\s\S]*?(-->|$)/g, ' ')
    .replace(/<[^>]*>?/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' '
    })
}

/** Text on one line, cut at the snippet's length. */
export function snippetOf(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  const chars = Array.from(line)
  return chars.length > SNIPPET ? chars.slice(0, SNIPPET).join('') : line
}

/** A file name that can't climb out of a folder or carry control characters. */
function safeName(name: string | undefined, index: number): string {
  const clean = (name ?? '').replace(/[\u0000-\u001f\u007f/\\]/g, '_').replace(/^\.+/, '').trim()
  return clean || `attachment-${index + 1}`
}

function summaryOf(folder: string, m: FetchMessageObject, snippet: string): MessageSummary {
  const env = m.envelope ?? {}
  return {
    folder,
    uid: m.uid,
    date: isoOf(env.date) ?? isoOf(m.internalDate) ?? new Date(0).toISOString(),
    from: fromEnvelope(env.from),
    to: fromEnvelope(env.to),
    cc: fromEnvelope(env.cc),
    subject: env.subject ?? '',
    snippet,
    unread: !m.flags?.has('\\Seen'),
    flagged: !!m.flags?.has('\\Flagged'),
    attachments: attachmentsIn(m.bodyStructure),
    messageId: env.messageId ?? '',
  }
}

function messageOf(folder: string, uid: number, mail: ParsedMail, flags: Set<string> | undefined, arrived: unknown): Message {
  const text = (mail.text ?? (mail.html ? htmlText(mail.html) : '')).trim().slice(0, TEXT_LIMIT)
  const files = mail.attachments.map((a, index) => ({ index, name: safeName(a.filename, index), type: a.contentType, size: a.size }))
  const references = mail.references ? (Array.isArray(mail.references) ? mail.references : [mail.references]) : []
  return {
    folder,
    uid,
    date: isoOf(mail.date) ?? isoOf(arrived) ?? new Date(0).toISOString(),
    from: fromParsed(mail.from),
    to: fromParsed(mail.to),
    cc: fromParsed(mail.cc),
    replyTo: fromParsed(mail.replyTo),
    subject: mail.subject ?? '',
    snippet: snippetOf(text),
    unread: !flags?.has('\\Seen'),
    flagged: !!flags?.has('\\Flagged'),
    attachments: files.length,
    messageId: mail.messageId ?? '',
    text,
    files,
    inReplyTo: mail.inReplyTo ?? '',
    references,
  }
}

function checkUids(uids: number[]) {
  if (!Array.isArray(uids) || uids.some((u) => !Number.isInteger(u) || u < 1)) throw new Error('Mails are named by their UIDs: whole numbers from 1 up.')
}

/** The most used addresses of a list of senders, newest first among equals, each with the name it was last sent under. */
function mostUsed(senders: Address[]): Address[] {
  const counted = new Map<string, { address: Address; count: number; first: number }>()
  senders.forEach((a, at) => {
    const key = a.address.toLowerCase()
    const seen = counted.get(key)
    if (!seen) counted.set(key, { address: { name: a.name, address: a.address }, count: 1, first: at })
    else {
      seen.count++
      if (!seen.address.name && a.name) seen.address.name = a.name
    }
  })
  return [...counted.values()].sort((a, b) => b.count - a.count || a.first - b.first).map((c) => c.address)
}

// ---- IMAP

function imapClient(account: MailAccount): ImapFlow {
  const s = account.servers.imap
  const plain = cleartext(s)
  const client = new ImapFlow({
    host: s.host,
    port: s.port,
    secure: s.secure,
    // Never sign in over a connection that did not turn to TLS.
    doSTARTTLS: s.secure ? undefined : !plain,
    auth: { user: account.user, pass: account.password },
    tls: { rejectUnauthorized: true },
    logger: false,
    connectionTimeout: 30_000,
  })
  // A dropped connection shows as `usable` turning false, and is opened again on the next call.
  // Without a listener an 'error' event would end the whole server.
  client.on('error', () => {})
  return client
}

async function signIn(account: MailAccount): Promise<ImapFlow> {
  const client = imapClient(account)
  try {
    await client.connect()
  } catch (e) {
    client.close()
    throw mailError(e, account, account.servers.imap.host)
  }
  return client
}

/** Opens the account's mail: connects and signs in to IMAP now (AuthError when refused); SMTP waits for a send. */
export async function openMailbox(account: MailAccount): Promise<Mailbox> {
  const host = account.servers.imap.host
  let client: ImapFlow | undefined = await signIn(account)
  let opening: Promise<ImapFlow> | undefined
  let closed = false

  async function connection(): Promise<ImapFlow> {
    if (closed) throw new Error('This mailbox was closed.')
    if (client?.usable) return client
    client?.close()
    client = undefined
    opening ??= signIn(account).finally(() => (opening = undefined))
    const opened = await opening
    if (closed) {
      opened.close()
      throw new Error('This mailbox was closed.')
    }
    return (client = opened)
  }

  /** Runs `work` on a working connection. When the connection drops on the way, it runs once more on a new one if `again`. */
  async function run<T>(work: (c: ImapFlow) => Promise<T>, again: boolean): Promise<T> {
    const c = await connection()
    try {
      return await work(c)
    } catch (e) {
      if (again && !c.usable && !closed) return run(work, false)
      throw mailError(e, account, host)
    }
  }

  /** Runs `work` with `folder` open and nothing else using the connection. Read-only opens it so that nothing in it can change. */
  async function inFolder<T>(folder: string, readOnly: boolean, work: (c: ImapFlow) => Promise<T>): Promise<T> {
    if (typeof folder !== 'string' || !folder) throw new Error('Which folder?')
    return run(async (c) => {
      const lock = await c.getMailboxLock(folder, { readOnly }).catch((e) => {
        throw e?.mailboxMissing ? new Error(`There is no folder called "${folder}".`) : e
      })
      try {
        return await work(c)
      } finally {
        lock.release()
      }
    }, true)
  }

  // Not `listOnly`: that stops before the folders' special use is worked out.
  async function list(c: ImapFlow): Promise<ListResponse[]> {
    return (await c.list()).filter(selectable)
  }

  async function special(c: ImapFlow, use: FolderUse): Promise<string | undefined> {
    return (await list(c)).find((f) => useOf(f) === use)?.path
  }

  /** The source of one mail, parsed, with its flags: fetched with BODY.PEEK, which leaves \Seen alone. */
  async function fetchParsed(c: ImapFlow, folder: string, uid: number) {
    checkUids([uid])
    const m = await c.fetchOne(String(uid), { uid: true, flags: true, internalDate: true, source: true }, { uid: true })
    if (!m || !m.source) throw new Error(`There is no mail ${uid} in "${folder}".`)
    return { m, mail: await simpleParser(m.source) }
  }

  /** Snippets for the mails listed, by UID: the start of each one's text part, fetched by part, with mails sharing a part number fetched together. */
  async function snippets(c: ImapFlow, messages: FetchMessageObject[]): Promise<Map<number, string>> {
    const byPart = new Map<string, { uid: number; node: MessageStructureObject }[]>()
    for (const m of messages) {
      const node = textPart(m.bodyStructure)
      if (!node) continue
      // A mail that is not multipart has its text as part 1.
      const key = node.part ?? '1'
      byPart.set(key, [...(byPart.get(key) ?? []), { uid: m.uid, node }])
    }
    const found = new Map<number, string>()
    for (const [key, wanted] of byPart) {
      const nodes = new Map(wanted.map((w) => [w.uid, w.node]))
      const parts = await c.fetchAll([...nodes.keys()], { uid: true, bodyParts: [{ key, maxLength: SNIPPET_BYTES }] }, { uid: true })
      for (const p of parts) {
        const raw = p.bodyParts?.values().next().value
        const node = nodes.get(p.uid)
        if (raw && node) found.set(p.uid, snippetOf(decodePart(raw, node)))
      }
    }
    return found
  }

  return {
    folders: () =>
      run(async (c) => {
        const folders = (await list(c)).map((f): Folder => {
          const use = useOf(f)
          return use ? { path: f.path, name: f.name, use } : { path: f.path, name: f.name }
        })
        if (!folders.some((f) => f.use === 'inbox')) folders.unshift({ path: 'INBOX', name: 'INBOX', use: 'inbox' })
        return folders
      }, true),

    search: (q) =>
      inFolder(q.folder, true, async (c) => {
        const criteria: SearchObject = { deleted: false }
        if (q.text) criteria.text = q.text
        if (q.from) criteria.from = q.from
        if (q.to) criteria.to = q.to
        if (q.subject) criteria.subject = q.subject
        if (q.since) criteria.since = q.since
        if (q.before) criteria.before = q.before
        if (q.unread !== undefined) criteria.seen = !q.unread
        if (q.flagged !== undefined) criteria.flagged = q.flagged
        const found = await c.search(criteria, { uid: true })
        if (!found) throw new Error(`Could not search "${q.folder}".`)
        const uids = [...found].sort((a, b) => b - a).slice(0, Math.max(0, Math.min(q.limit, MOST_FOUND)))
        if (!uids.length) return []
        const messages = await c.fetchAll(uids, { uid: true, envelope: true, flags: true, bodyStructure: true, internalDate: true }, { uid: true })
        const texts = await snippets(c, messages)
        return messages.sort((a, b) => b.uid - a.uid).map((m) => summaryOf(q.folder, m, texts.get(m.uid) ?? ''))
      }),

    read: (folder, uid) =>
      inFolder(folder, true, async (c) => {
        const { m, mail } = await fetchParsed(c, folder, uid)
        return messageOf(folder, m.uid, mail, m.flags, m.internalDate)
      }),

    file: (folder, uid, index) =>
      inFolder(folder, true, async (c) => {
        const { mail } = await fetchParsed(c, folder, uid)
        const a = Number.isInteger(index) ? mail.attachments[index] : undefined
        if (!a) throw new Error(`Mail ${uid} has no file number ${index}.`)
        return { name: safeName(a.filename, index), type: a.contentType, content: a.content }
      }),

    mark: async (folder, uids, change) => {
      checkUids(uids)
      const add: string[] = []
      const remove: string[] = []
      if (change.seen !== undefined) (change.seen ? add : remove).push('\\Seen')
      if (change.flagged !== undefined) (change.flagged ? add : remove).push('\\Flagged')
      if (!uids.length || (!add.length && !remove.length)) return
      await inFolder(folder, false, async (c) => {
        if (add.length && !(await c.messageFlagsAdd(uids, add, { uid: true }))) throw new Error(`The mail server would not mark those mails in "${folder}".`)
        if (remove.length && !(await c.messageFlagsRemove(uids, remove, { uid: true }))) throw new Error(`The mail server would not mark those mails in "${folder}".`)
      })
    },

    move: async (folder, uids, to) => {
      checkUids(uids)
      if (!uids.length || sameFolder(folder, to)) return
      await inFolder(folder, false, async (c) => {
        if (await c.messageMove(uids, to, { uid: true })) return
        const there = (await list(c)).some((f) => sameFolder(f.path, to))
        throw new Error(there ? `The mail server would not move those mails to "${to}".` : `There is no folder called "${to}".`)
      })
    },

    trash: async (folder, uids) => {
      checkUids(uids)
      if (!uids.length) return
      await inFolder(folder, false, async (c) => {
        const trash = await special(c, 'trash')
        // Deleting from the Trash itself is for good: that is the owner's to do, in Mail.
        if (trash && sameFolder(trash, folder)) throw new Error(`Those mails are already in "${trash}".`)
        if (trash) {
          if (!(await c.messageMove(uids, trash, { uid: true }))) throw new Error(`The mail server would not move those mails to "${trash}".`)
          return
        }
        // No Trash: deleted for good. Without UIDPLUS the server can only expunge every mail
        // marked deleted in the folder at once, so that is only done when there are no others.
        if (!c.capabilities.has('UIDPLUS')) {
          const marked = await c.search({ deleted: true }, { uid: true })
          if (marked && marked.some((u) => !uids.includes(u))) throw new Error(`There is no Trash folder, and "${folder}" has other mails waiting to be deleted: nothing was deleted.`)
        }
        if (!(await c.messageDelete(uids, { uid: true }))) throw new Error(`The mail server would not delete those mails in "${folder}".`)
      })
    },

    saveDraft: async (mail) => {
      const { kept } = await composeMail(mail)
      // Not tried twice: an APPEND that got through before the connection dropped would leave two drafts.
      await run(async (c) => {
        const drafts = await special(c, 'drafts')
        if (!drafts) throw new Error('This mailbox has no Drafts folder.')
        if (!(await c.append(drafts, kept, ['\\Draft', '\\Seen']))) throw new Error(`The mail server would not keep the draft in "${drafts}".`)
      }, false)
    },

    send: async (mail) => {
      const { messageId, wire, kept, recipients } = await composeMail(mail)
      const refused = await smtpSend(account, mail.from.address, recipients, wire)
      let inSent = false
      try {
        await run(async (c) => {
          const sent = await special(c, 'sent')
          if (!sent) return
          // Some providers keep a copy of what goes out through them: a second one is not added.
          const lock = await c.getMailboxLock(sent, { readOnly: true })
          try {
            const there = await c.search({ header: { 'message-id': messageId } }, { uid: true })
            if (there && there.length) return void (inSent = true)
          } catch {
            // A server that cannot search by that line gets its copy as before.
          } finally {
            lock.release()
          }
          inSent = !!(await c.append(sent, kept, ['\\Seen']))
        }, false)
      } catch {
        // The mail went out: a copy that could not be kept is told in `inSent`, not thrown.
      }
      return { messageId, inSent, refused }
    },

    sentFrom: async () => {
      const sent = await run((c) => special(c, 'sent'), true)
      if (!sent) return []
      return inFolder(sent, true, async (c) => {
        const found = await c.search({ deleted: false }, { uid: true })
        const uids = [...(found || [])].sort((a, b) => b - a).slice(0, SENT_LOOKED_AT)
        if (!uids.length) return []
        const messages = await c.fetchAll(uids, { uid: true, envelope: true }, { uid: true })
        return mostUsed(messages.sort((a, b) => b.uid - a.uid).flatMap((m) => fromEnvelope(m.envelope?.from)))
      })
    },

    close: async () => {
      closed = true
      const c = client
      client = undefined
      if (!c) return
      try {
        await c.logout()
      } catch {
        c.close()
      }
    },
  }
}

// ---- a mailbox in a file, for tests

/** A fake mail as kept in the file: a Message, its source if it has one, and file contents (base64) if wanted. */
type FakeMessage = Omit<Message, 'files'> & { raw?: string; files: (Message['files'][number] & { content?: string })[] }
/** What a fake mailbox's file holds. `sent` lists every mail sent, as it was given. */
interface FakeData {
  folders: Folder[]
  messages: FakeMessage[]
  sent: Outgoing[]
}

/** iCloud's folders, for a fake mailbox whose file does not say. */
const FAKE_FOLDERS: Folder[] = [
  { path: 'INBOX', name: 'INBOX', use: 'inbox' },
  { path: 'Drafts', name: 'Drafts', use: 'drafts' },
  { path: 'Sent Messages', name: 'Sent Messages', use: 'sent' },
  { path: 'Junk', name: 'Junk', use: 'junk' },
  { path: 'Deleted Messages', name: 'Deleted Messages', use: 'trash' },
  { path: 'Archive', name: 'Archive', use: 'archive' },
]

/** A fake mail with whatever the file left out filled in. */
function fakeMessage(m: Partial<FakeMessage>): FakeMessage {
  return {
    folder: 'INBOX',
    uid: 0,
    date: new Date(0).toISOString(),
    subject: '',
    snippet: snippetOf(m.text ?? ''),
    unread: false,
    flagged: false,
    messageId: '',
    text: '',
    inReplyTo: '',
    ...m,
    from: m.from ?? [],
    to: m.to ?? [],
    cc: m.cc ?? [],
    replyTo: m.replyTo ?? [],
    files: m.files ?? [],
    references: m.references ?? [],
    attachments: m.attachments ?? m.files?.length ?? 0,
  }
}

const has = (value: string | undefined, part: string) => (value ?? '').toLowerCase().includes(part.toLowerCase())
const hasAddress = (list: Address[], part: string) => list.some((a) => has(a.name, part) || has(a.address, part))

function summary(m: FakeMessage): MessageSummary {
  const { folder, uid, date, from, to, cc, subject, snippet, unread, flagged, attachments, messageId } = m
  return { folder, uid, date, from, to, cc, subject, snippet, unread, flagged, attachments, messageId }
}

/** A mailbox kept in a JSON file, read and written on every call, so that a test (or another process) can set it up and look into it. A file that is not there yet is an empty mailbox with iCloud's folders. */
export function fakeMailbox(file: string): Mailbox {
  const load = (): FakeData => {
    const data: Partial<FakeData> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
    return { folders: data.folders ?? FAKE_FOLDERS, messages: (data.messages ?? []).map(fakeMessage), sent: data.sent ?? [] }
  }
  const save = (data: FakeData) => {
    const temporary = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`
    fs.writeFileSync(temporary, JSON.stringify(data, null, 2))
    fs.renameSync(temporary, file)
  }
  const folderOf = (data: FakeData, path: string) => {
    const found = data.folders.find((f) => sameFolder(f.path, path))
    if (!found) throw new Error(`There is no folder called "${path}".`)
    return found.path
  }
  const nextUid = (data: FakeData, folder: string) => Math.max(0, ...data.messages.filter((m) => m.folder === folder).map((m) => m.uid)) + 1
  const find = (data: FakeData, folder: string, uid: number) => {
    const path = folderOf(data, folder)
    const m = data.messages.find((x) => x.folder === path && x.uid === uid)
    if (!m) throw new Error(`There is no mail ${uid} in "${folder}".`)
    return m
  }
  const picked = (data: FakeData, folder: string, uids: number[]) => {
    checkUids(uids)
    const path = folderOf(data, folder)
    return data.messages.filter((m) => m.folder === path && uids.includes(m.uid))
  }
  const special = (data: FakeData, use: FolderUse) => data.folders.find((f) => f.use === use)?.path
  const moveTo = (data: FakeData, messages: FakeMessage[], to: string) => {
    for (const m of messages) {
      m.uid = nextUid(data, to)
      m.folder = to
    }
  }
  /** A composed mail as a fake message in `folder`. */
  const added = (data: FakeData, folder: string, mail: Outgoing, composed: Composed) =>
    fakeMessage({
      folder,
      uid: nextUid(data, folder),
      date: new Date().toISOString(),
      from: [mail.from],
      to: mail.to,
      cc: mail.cc,
      subject: mail.subject,
      text: mail.text,
      messageId: composed.messageId,
      inReplyTo: mail.inReplyTo ?? '',
      references: mail.references ?? [],
      raw: composed.kept.toString('utf8'),
    })

  return {
    folders: async () => load().folders,

    search: async (q) => {
      const data = load()
      const folder = folderOf(data, q.folder)
      return data.messages
        .filter((m) => m.folder === folder)
        .filter((m) => !q.text || has(m.subject, q.text) || has(m.text, q.text) || has(m.snippet, q.text) || hasAddress([...m.from, ...m.to, ...m.cc], q.text))
        .filter((m) => !q.from || hasAddress(m.from, q.from))
        .filter((m) => !q.to || hasAddress(m.to, q.to))
        .filter((m) => !q.subject || has(m.subject, q.subject))
        .filter((m) => !q.since || new Date(m.date) >= q.since)
        .filter((m) => !q.before || new Date(m.date) < q.before)
        .filter((m) => q.unread === undefined || m.unread === q.unread)
        .filter((m) => q.flagged === undefined || m.flagged === q.flagged)
        .sort((a, b) => b.uid - a.uid)
        .slice(0, Math.max(0, Math.min(q.limit, MOST_FOUND)))
        .map(summary)
    },

    read: async (folder, uid) => {
      const { raw: _raw, files, ...m } = find(load(), folder, uid)
      return { ...m, files: files.map(({ content: _content, ...f }) => f) }
    },

    file: async (folder, uid, index) => {
      const m = find(load(), folder, uid)
      if (m.raw) {
        const a = (await simpleParser(m.raw)).attachments[index]
        if (a) return { name: safeName(a.filename, index), type: a.contentType, content: a.content }
      }
      const f = m.files[index]
      if (!f) throw new Error(`Mail ${uid} has no file number ${index}.`)
      return { name: f.name, type: f.type, content: Buffer.from(f.content ?? '', 'base64') }
    },

    mark: async (folder, uids, change) => {
      const data = load()
      for (const m of picked(data, folder, uids)) {
        if (change.seen !== undefined) m.unread = !change.seen
        if (change.flagged !== undefined) m.flagged = change.flagged
      }
      save(data)
    },

    move: async (folder, uids, to) => {
      const data = load()
      const messages = picked(data, folder, uids)
      const target = folderOf(data, to)
      if (sameFolder(folderOf(data, folder), target)) return
      moveTo(data, messages, target)
      save(data)
    },

    trash: async (folder, uids) => {
      const data = load()
      const messages = picked(data, folder, uids)
      const trash = special(data, 'trash')
      if (trash && sameFolder(trash, folderOf(data, folder))) throw new Error(`Those mails are already in "${trash}".`)
      if (trash) moveTo(data, messages, trash)
      else data.messages = data.messages.filter((m) => !messages.includes(m))
      save(data)
    },

    saveDraft: async (mail) => {
      const composed = await composeMail(mail)
      const data = load()
      const drafts = special(data, 'drafts')
      if (!drafts) throw new Error('This mailbox has no Drafts folder.')
      data.messages.push(added(data, drafts, mail, composed))
      save(data)
    },

    send: async (mail) => {
      const composed = await composeMail(mail)
      const data = load()
      data.sent.push(mail)
      const sent = special(data, 'sent')
      if (sent) data.messages.push(added(data, sent, mail, composed))
      save(data)
      return { messageId: composed.messageId, inSent: !!sent, refused: [] }
    },

    sentFrom: async () => {
      const data = load()
      const sent = special(data, 'sent')
      if (!sent) return []
      const newest = data.messages.filter((m) => m.folder === sent).sort((a, b) => b.uid - a.uid).slice(0, SENT_LOOKED_AT)
      return mostUsed(newest.flatMap((m) => m.from))
    },

    close: async () => {},
  }
}
