// Reads a mail provider's settings as Thunderbird's "autoconfig" writes them (config-v1.1.xml): the
// file a provider or a company publishes for its own domain, and the files of Mozilla's database of
// providers (ISPDB). Only what a mailbox here needs is taken out: the first IMAP server and the
// first SMTP server that are encrypted, how the user name is made, and whether they take a password
// at all. The file comes from anyone, so nothing in it is trusted further than a host name, a port
// and a few words, each checked for what it is.

/** One server as such a file gives it. `secure` is TLS from the start; without it the connection turns to TLS (STARTTLS). */
export interface ConfigServer {
  host: string
  port: number
  secure: boolean
}

export interface Config {
  /** What the provider calls itself, if it says. */
  name: string
  /** The domains the file says it is for (Mozilla's also list the names of the provider's mail exchangers). */
  domains: string[]
  imap: ConfigServer
  smtp: ConfigServer
  /** The user name is only the part of the address before the @. */
  localUser: boolean
  /** Neither server lists a password among the ways to sign in: only a sign-in window (OAuth2). */
  noPassword: boolean
}

/** A host name: letters, digits, hyphens and dots, with at least two labels, the last of which starts with a letter (so an address written as numbers is none). */
export const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/

/**
 * The parts of `xml` between `<tag …>` and `</tag>`, with what the opening tag says. Found by
 * walking the text once, never by a pattern that would look through the rest of it again for every
 * tag left open: the text is anyone's, and one made for that must not hold the server up.
 */
function parts(xml: string, tag: string): { head: string; body: string }[] {
  const found: { head: string; body: string }[] = []
  const open = `<${tag}`
  const close = `</${tag}>`
  let at = 0
  while (found.length < 200) {
    const start = xml.indexOf(open, at)
    if (start < 0) break
    const after = xml[start + open.length]
    const end = xml.indexOf('>', start)
    if (end < 0) break
    at = end + 1
    // "<domainPurpose>" is not "<domain>".
    if (after !== '>' && !/\s/.test(after)) continue
    const stop = xml.indexOf(close, at)
    if (stop < 0) break
    found.push({ head: xml.slice(start + open.length, end), body: xml.slice(at, stop) })
    at = stop + close.length
  }
  return found
}

/** What each `<tag>` holds as text: one with another tag inside it holds none. */
const inner = (xml: string, tag: string): string[] => parts(xml, tag).filter((p) => !p.body.includes('<')).map((p) => p.body.trim())
const blocks = (xml: string, tag: string, type: string): string[] => parts(xml, tag).filter((p) => new RegExp(`\\stype\\s*=\\s*["']${type}["']`).test(p.head)).map((p) => p.body)

interface Read {
  server: ConfigServer
  user: string
  ways: string[]
}

/** The first server of a kind that is encrypted and has a host name and a port that can be ones. `domain` stands in where the file says "the address's domain". */
function server(xml: string, tag: string, type: string, domain: string): Read | null {
  for (const block of blocks(xml, tag, type)) {
    const host = (inner(block, 'hostname')[0] ?? '').toLowerCase().replaceAll('%emaildomain%', domain)
    const port = Number(inner(block, 'port')[0])
    const socket = (inner(block, 'socketType')[0] ?? '').toUpperCase()
    if (!HOST.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) continue
    if (socket !== 'SSL' && socket !== 'STARTTLS') continue
    return { server: { host, port, secure: socket === 'SSL' }, user: inner(block, 'username')[0] ?? '', ways: inner(block, 'authentication').map((a) => a.toLowerCase()) }
  }
  return null
}

/** The text without its comments, walked once. A comment left open takes the rest with it. */
function uncommented(xml: string): string {
  let out = ''
  let at = 0
  for (;;) {
    const start = xml.indexOf('<!--', at)
    if (start < 0) return out + xml.slice(at)
    out += xml.slice(at, start)
    const end = xml.indexOf('-->', start + 4)
    if (end < 0) return out
    at = end + 3
  }
}

/** What such a file says for a domain, or null when it names no encrypted IMAP and SMTP server. */
export function parseAutoconfig(xml: string, domain: string): Config | null {
  // Such a file is a few thousand characters. A long one is not read: it is searched part by part, which a file made for it could make slow.
  if (typeof xml !== 'string' || xml.length > 64_000) return null
  const clean = uncommented(xml)
  const imap = server(clean, 'incomingServer', 'imap', domain)
  const smtp = server(clean, 'outgoingServer', 'smtp', domain)
  if (!imap || !smtp) return null
  const password = (r: Read) => r.ways.some((w) => w.startsWith('password') || w === 'plain')
  return {
    name: (inner(clean, 'displayShortName')[0] || inner(clean, 'displayName')[0] || '')
      .replace(/&(amp|quot|apos);/g, (_, e: string) => ({ amp: '&', quot: '"', apos: "'" })[e] ?? '')
      .replace(/[\u0000-\u001f<>]|&\w+;/g, '')
      .slice(0, 60),
    domains: inner(clean, 'domain').map((d) => d.toLowerCase()).filter((d) => HOST.test(d)),
    imap: imap.server,
    smtp: smtp.server,
    localUser: imap.user.toUpperCase() === '%EMAILLOCALPART%',
    noPassword: imap.ways.length > 0 && !password(imap) && !(smtp.ways.length > 0 && password(smtp)),
  }
}
