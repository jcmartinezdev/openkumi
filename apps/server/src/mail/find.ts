// Finding the mailbox of an email address: who runs it, where its two servers are, and how one
// signs in there, so that the owner types an address and a password and nothing else. Only the part
// after the @ is ever used, and no password goes anywhere from here. The sources, in the order they
// are believed:
//   list      OpenKumi's own list of providers (providers.json), by the address's domain
//   mx        the same list, by the name of the server the domain's mail goes to (an own domain at a known provider)
//   domain    the settings the domain itself publishes (Thunderbird's autoconfig file, over https)
//   database  Mozilla's database of providers, a copy of which is shipped (ispdb.json), by domain and by that server's name
//   dns       the domain's service records (RFC 6186 and RFC 8314)
//   guess     imap., mail. and smtp. before the domain, on the usual ports, when they answer encrypted
// What the list says is OpenKumi's own word. Everything else is somebody else's: it is shown to the
// owner with where it came from before a password is typed, and the mailbox itself (mailbox.ts)
// only ever signs in over a connection that is encrypted and whose certificate is the server's.
// A provider is taken to refuse passwords only on the list's word, or Mozilla's: a domain's own
// file may leave the password out although one works.
import dns from 'node:dns/promises'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import tls from 'node:tls'
import { domainToASCII } from 'node:url'
import type { MailFound, MailServerAt, MailServersAt } from '@openkumi/shared'
import { type Config, HOST, parseAutoconfig } from './autoconfig.ts'

/** A provider of the list. */
export interface Provider {
  id: string
  name: string
  domains: string[]
  mx: string[]
  imap?: MailServerAt
  smtp?: MailServerAt
  signIn: MailFound['signIn']
  superpower?: string
  password?: string
  steps?: string[]
  link?: { label: string; url: string }
  /** What the owner is told when the provider cannot be signed in to here, or has a superpower of its own. */
  note?: string
  /** What the owner is told when the provider turns the password down: what usually is the matter there. */
  refused?: string
}

interface Database {
  providers: { name: string; imap: [string, number, boolean]; smtp: [string, number, boolean]; localUser?: boolean; noPassword?: boolean }[]
  domains: Record<string, number>
}

const read = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), 'utf8'))
let list: Provider[] | undefined
let database: Database | undefined
export const providers = () => (list ??= read<{ providers: Provider[] }>('providers.json').providers)
const ispdb = () => (database ??= read<Database>('ispdb.json'))

/** A provider of the list, by its id. */
export const providerOf = (id: string) => providers().find((p) => p.id === id)

/** What looking things up needs of the outside, so a test can stand in for all of it. */
export interface Lookups {
  /** The names of the servers a domain's mail goes to, the preferred first. */
  mx(domain: string): Promise<string[]>
  /** A service record's targets, the preferred first. */
  srv(name: string): Promise<{ name: string; port: number }[]>
  /** The text at a public https address, or null when there is none. */
  get(url: string, signal: AbortSignal): Promise<string | null>
  /** Whether a mail server answers there, encrypted, with a certificate that is its own. */
  answers(server: MailServerAt, greeting: string, signal: AbortSignal): Promise<boolean>
}

/** How long each source may take. */
const WITHIN = 5000

/** A server that says its greeting at host:port, over TLS with a certificate checked for that name, or in the open when it turns to TLS later. Nothing is sent to it. */
function answers(server: MailServerAt, greeting: string, signal: AbortSignal, lookup?: net.LookupFunction): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = server.secure ? tls.connect({ host: server.host, port: server.port, servername: server.host, lookup }) : net.connect({ host: server.host, port: server.port, lookup })
    let heard = ''
    const done = (ok: boolean) => {
      socket.destroy()
      signal.removeEventListener('abort', stop)
      resolve(ok)
    }
    const stop = () => done(false)
    signal.addEventListener('abort', stop)
    socket.on('error', () => done(false))
    socket.on('close', () => done(false))
    socket.on('data', (chunk: Buffer) => {
      heard += chunk.toString('latin1')
      if (heard.includes('\n') || heard.length > 512) done(heard.startsWith(greeting))
    })
  })
}

const real: Lookups = {
  mx: async (domain) => (await dns.resolveMx(domain)).sort((a, b) => a.priority - b.priority).map((r) => r.exchange.toLowerCase().replace(/\.$/, '')),
  srv: async (name) => (await dns.resolveSrv(name)).sort((a, b) => a.priority - b.priority || b.weight - a.weight).map((r) => ({ name: r.name.toLowerCase().replace(/\.$/, ''), port: r.port })),
  get: async (url, signal) => {
    // Fetched as a watch fetches a public page (watch.ts): https only, no private address, a size limit, every redirect held to the same.
    const { getPublic } = await import('../watch.ts')
    const page = await getPublic(url, signal)
    return page.status === 200 ? page.body : null
  },
  // A guessed name is tried only where it is out on the internet: nothing on this computer or its network is knocked at before the owner has seen a server.
  answers: async (server, greeting, signal) => answers(server, greeting, signal, (await import('../watch.ts')).publicLookup),
}

/** What was typed as a host name, in the letters name servers know, or '' when it is not one: nothing with a port, a path or a sign-in in it passes. */
function hostOf(typed: string): string {
  const name = typed.trim().toLowerCase()
  if (!name || /[\s/\\:?#@%[\]]/.test(name)) return ''
  const host = domainToASCII(name)
  return HOST.test(host) ? host : ''
}

/** The part of an address after the @, as a host name, or '' when the address is not one. */
export function domainOf(address: string): string {
  const at = typeof address === 'string' ? address.trim().match(/^[^\s@<>,;"]+@([^\s@<>,;"]+)$/) : null
  return at ? hostOf(at[1]) : ''
}

/** `host` is `name`, or under it. */
const under = (host: string, name: string) => host === name || host.endsWith(`.${name}`)

/** The provider of the list whose mail servers a domain's mail goes to: the one named most exactly. */
function byMx(hosts: string[]): Provider | undefined {
  let best: { provider: Provider; length: number } | undefined
  for (const provider of providers())
    for (const name of provider.mx) if (hosts.some((h) => under(h, name)) && name.length > (best?.length ?? 0)) best = { provider, length: name.length }
  return best?.provider
}

function fromList(p: Provider, address: string, source: MailFound['source'], superpowerName: (id: string) => string): MailFound {
  const works = p.signIn === 'app-password' || p.signIn === 'password'
  return {
    provider: p.name,
    source,
    servers: works && p.imap && p.smtp ? { imap: p.imap, smtp: p.smtp } : null,
    user: address,
    signIn: p.signIn,
    password: p.password ?? (p.signIn === 'app-password' ? 'App password' : 'Password'),
    steps: p.steps ?? [],
    link: p.link ?? null,
    note: p.note ?? '',
    superpower: p.signIn === 'superpower' && p.superpower ? { id: p.superpower, name: superpowerName(p.superpower) } : null,
  }
}

const plain = (address: string, provider: string, source: MailFound['source'], servers: MailServersAt | null, user = address): MailFound => ({
  provider,
  source,
  servers,
  user,
  signIn: 'password',
  password: 'Password',
  steps: [],
  link: null,
  note: '',
  superpower: null,
})

function fromDatabase(at: number | undefined, address: string): MailFound | null {
  const p = at === undefined ? undefined : ispdb().providers[at]
  if (!p) return null
  const servers: MailServersAt = { imap: { host: p.imap[0], port: p.imap[1], secure: p.imap[2] }, smtp: { host: p.smtp[0], port: p.smtp[1], secure: p.smtp[2] } }
  if (p.noPassword) return { ...plain(address, p.name, 'database', null), signIn: 'none', note: `${p.name} takes no password from mail apps, only its own sign-in window, which OpenKumi cannot open for it.` }
  return plain(address, p.name, 'database', servers, p.localUser ? address.split('@')[0] : address)
}

/** The names a server's name is under, from itself down to two labels: mx1.mail.example.com, mail.example.com, example.com. */
const parents = (host: string) => host.split('.').map((_, i, all) => all.slice(i).join('.')).filter((name) => name.split('.').length >= 2)

/** `work`, or `otherwise` when it fails or takes longer than a source may. */
async function tried<T>(work: (signal: AbortSignal) => Promise<T>, otherwise: T): Promise<T> {
  const signal = AbortSignal.timeout(WITHIN)
  const late = new Promise<T>((resolve) => signal.addEventListener('abort', () => resolve(otherwise)))
  return Promise.race([work(signal).catch(() => otherwise), late])
}

/** The settings a domain publishes for itself, at either of the two places such a file is kept. The address is not sent. */
async function ownFile(domain: string, lookups: Lookups): Promise<Config | null> {
  const places = [`https://autoconfig.${domain}/mail/config-v1.1.xml`, `https://${domain}/.well-known/autoconfig/mail/config-v1.1.xml`]
  const found = await Promise.all(places.map((url) => tried(async (signal) => parseAutoconfig((await lookups.get(url, signal)) ?? '', domain), null)))
  return found.find(Boolean) ?? null
}

/** The servers a domain's service records name: IMAP and sending, encrypted from the start where that is offered. */
async function records(domain: string, lookups: Lookups): Promise<MailServersAt | null> {
  const first = async (name: string, secure: boolean): Promise<MailServerAt | null> => {
    const [target] = await tried(() => lookups.srv(`${name}.${domain}`), [])
    // A target of "." says the service is not offered.
    return target && HOST.test(target.name) && target.port > 0 ? { host: target.name, port: target.port, secure } : null
  }
  const [imaps, imap, submissions, submission] = await Promise.all([first('_imaps._tcp', true), first('_imap._tcp', false), first('_submissions._tcp', true), first('_submission._tcp', false)])
  const reading = imaps ?? imap
  const sending = submissions ?? submission
  return reading && sending ? { imap: reading, smtp: sending } : null
}

/** Server names that were only guessed, each tried for an answer: the first that answers, for reading and for sending. */
async function guessed(domain: string, lookups: Lookups): Promise<MailServersAt | null> {
  const firstOf = async (servers: MailServerAt[], greeting: string) => {
    const which = await Promise.all(servers.map((s) => tried((signal) => lookups.answers(s, greeting, signal), false)))
    return servers[which.indexOf(true)] ?? null
  }
  const [imap, smtp] = await Promise.all([
    firstOf(['imap', 'mail'].map((name) => ({ host: `${name}.${domain}`, port: 993, secure: true })), '* '),
    firstOf(['smtp', 'mail'].flatMap((name) => [{ host: `${name}.${domain}`, port: 465, secure: true }, { host: `${name}.${domain}`, port: 587, secure: false }]), '220'),
  ])
  return imap && smtp ? { imap, smtp } : null
}

/**
 * What can be found out about the mailbox of an address. It always answers: with 'none' and no
 * servers when nothing was found, which leaves setting it up by hand. `superpowerName` gives what a
 * superpower is called, for a provider that has one of its own.
 */
export async function find(address: string, superpowerName: (id: string) => string = (id) => id, lookups: Lookups = real): Promise<MailFound> {
  const domain = domainOf(address)
  if (!domain) throw new Error('Give a whole email address, such as you@example.com.')
  const user = address.trim()
  const listed = providers().find((p) => p.domains.includes(domain))
  if (listed) return fromList(listed, user, 'list', superpowerName)

  // Everything that asks the outside is asked at once; what is believed first is decided after.
  const asked = Promise.all([ownFile(domain, lookups), records(domain, lookups)])
  const hosts = (await tried(() => lookups.mx(domain), [])).filter((h) => HOST.test(h))
  const hosted = byMx(hosts)
  // The list's word needs nothing else: the rest is not waited for.
  if (hosted) return fromList(hosted, user, 'mx', superpowerName)
  const [own, srv] = await asked
  if (own) return plain(user, own.name || domain, 'domain', { imap: own.imap, smtp: own.smtp }, own.localUser ? user.split('@')[0] : user)
  const known = fromDatabase(ispdb().domains[domain], user) ?? hosts.flatMap(parents).map((name) => fromDatabase(ispdb().domains[name], user)).find(Boolean)
  if (known) return known
  if (srv) return plain(user, domain, 'dns', srv)
  const guess = await guessed(domain, lookups)
  if (guess) return plain(user, domain, 'guess', guess)
  return plain(user, domain, 'none', null)
}

/** Servers the owner gave, or was shown and sent back, checked for what they are: two host names, two ports, and nothing unencrypted. */
export function checkedServers(given: unknown): MailServersAt {
  const one = (value: any, what: string): MailServerAt => {
    const host = typeof value?.host === 'string' ? hostOf(value.host) : ''
    const port = Number(value?.port)
    if (!host) throw new Error(`Give the ${what} server by its name, such as mail.example.com.`)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`The ${what} server’s port is a number, such as ${what === 'incoming' ? 993 : 587}.`)
    return { host, port, secure: value?.secure === true }
  }
  const servers = given as { imap?: unknown; smtp?: unknown } | null
  return { imap: one(servers?.imap, 'incoming'), smtp: one(servers?.smtp, 'outgoing') }
}
