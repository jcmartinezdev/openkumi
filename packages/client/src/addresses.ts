// Where a paired server can be reached, and making sure an address is that server before its key
// is sent there. A server can have several addresses: on the home network, which it reports itself,
// and https ones its owner put in front of it, on Tailscale or elsewhere. They are tried in that
// order, and the first that shows it is the server is used. Whatever answers at an address is
// asked who it is without being sent the key: it has to sign a value made up here with the key's
// hash, which only that server and this device know (the server's side is in
// apps/server/src/clients.ts). Something else, or another OpenKumi server, answering at a saved
// address is told nothing it could use.
import { hmac } from '@noble/hashes/hmac.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { msg, t } from '@openkumi/shared/i18n'
import { compatible } from '@openkumi/shared/protocol'

/** An address of a paired server, as a device keeps it. */
export interface SavedAddress {
  url: string
  /** Reported by the server itself, which keeps it up to date. The others were put in by hand. */
  found?: boolean
}

export type Kind = 'this computer' | 'home' | 'tailscale' | 'internet'
/** Each kind's name, to be put through `t` where it is shown (the desktop app's own process loads this before it has a language). */
export const KIND_NAMES: Record<Kind, string> = { 'this computer': msg('This computer'), home: msg('Home network'), tailscale: 'Tailscale', internet: msg('Internet') }

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '')
  } catch {
    return ''
  }
}

/** What kind of network an address is on. */
export function kindOf(url: string): Kind {
  const host = hostOf(url)
  const v4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)?.slice(1).map(Number)
  if (v4) {
    const [a, b] = v4
    if (a === 127) return 'this computer'
    if (a === 100 && b >= 64 && b < 128) return 'tailscale'
    if (a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254)) return 'home'
    return 'internet'
  }
  if (host === 'localhost' || host === '::1') return 'this computer'
  if (host.endsWith('.ts.net') || host.startsWith('fd7a:115c:a1e0:')) return 'tailscale'
  if (host.includes(':')) return /^f[cd]|^fe[89ab]/.test(host) ? 'home' : 'internet'
  // A computer's own name on the network ("mac-mini", "mac-mini.local").
  if (host && (!host.includes('.') || /\.(local|lan|home|internal|home\.arpa)$/.test(host))) return 'home'
  return 'internet'
}

/** Whether plain http may be used at this address: only on this computer and the home network. */
export const plainAllowed = (url: string) => ['this computer', 'home'].includes(kindOf(url))

/**
 * Why a key may never go to this address, or null. Plain http is only for this computer and the
 * home network. Anywhere else the address has to be https, however its owner gets that: Tailscale
 * gives a computer a certificate for its name, and any other way will do.
 */
export function refusal(url: string): string | null {
  if (!/^https?:\/\//i.test(url) || !hostOf(url)) return t('{url} is not an address.', { url })
  if (!/^http:/i.test(url) || plainAllowed(url)) return null
  const host = new URL(url).host
  return kindOf(url) === 'tailscale'
    ? t('{host} is on Tailscale, where this device only uses https. Use the computer’s https address on Tailscale.', { host })
    : t('{host} is on the internet, where plain http would let others read this device’s key. Use an https address.', { host })
}

const RANK: Record<Kind, number> = { 'this computer': 0, home: 1, tailscale: 2, internet: 3 }

/** The addresses in the order they are tried: the home network first, then Tailscale, then the rest; within each, the server's own first. */
export function ordered(addresses: SavedAddress[]): string[] {
  return addresses
    .map((address, i) => ({ address, i }))
    .sort((x, y) => RANK[kindOf(x.address.url)] - RANK[kindOf(y.address.url)] || Number(!x.address.found) - Number(!y.address.found) || x.i - y.i)
    .map(({ address }) => address.url)
}

/**
 * The saved addresses with the ones the server reports now in place of the ones it reported before,
 * so an address it no longer has goes away. Those put in by hand are never touched. Only home
 * network addresses are taken from a server, and only a handful: an https address in front of it
 * is its owner's to add.
 */
export function withFound(saved: SavedAddress[], reported: unknown[]): SavedAddress[] {
  const typed = saved.filter((address) => !address.found)
  const found = reported
    .filter((url): url is string => typeof url === 'string' && !refusal(url) && kindOf(url) === 'home')
    .map((url) => url.replace(/\/+$/, ''))
    .filter((url, i, all) => all.indexOf(url) === i && !typed.some((address) => address.url === url))
    .slice(0, 8)
  const next = [...typed, ...found.map((url) => ({ url, found: true }))]
  // A server that reports nothing (one reached through a tunnel to this computer, say) does not take away the way to it.
  return next.length ? next : saved
}

// ---- asking an address who it is

const text = (value: string) => new TextEncoder().encode(value)
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const hashOf = (key: string) => hex(sha256(text(key)))
/** What this device is called when it asks who is at an address: made from its key in one direction only. */
export const deviceTag = (key: string) => hex(sha256(text(`device:${hashOf(key)}`)))
const signed = (key: string, server: string, challenge: string) => hex(hmac(sha256, text(hashOf(key)), text(`server:${server}:${challenge}`)))
/** Compares without stopping at the first difference, so how long it takes says nothing. */
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((diff, char, i) => diff | (char.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0

let random: () => Uint8Array = () => crypto.getRandomValues(new Uint8Array(16))
/** Sets how unpredictable values are made, where the platform has its own way (the phone). */
export function useRandom(fn: () => Uint8Array) {
  random = fn
}

/**
 * What answered at an address: the server (`ok`), the server, no longer letting this device in
 * (`refused`), something else (`other`), an OpenKumi this app cannot work with until it is updated
 * (`outdated`), or one so much newer that this app has to be (`newer`), nothing (`unreachable`),
 * or nothing was asked because the key may not go there (`blocked`).
 */
export type Answer = 'ok' | 'refused' | 'other' | 'outdated' | 'newer' | 'unreachable' | 'blocked'
export interface Probe {
  url: string
  answer: Answer
  /** The id the server there gave, when it was asked. */
  serverId?: string
  /**
   * It showed that it is this device's server, so the key may go there. Always so for `ok`. For
   * `outdated` and `newer` it says the server can at least be asked to update itself; one too old
   * to show who it is cannot.
   */
  proven?: boolean
  /** The version of OpenKumi there, when it said. */
  version?: string
}

/** Whether what answered at /api/hello is an OpenKumi server. One from before OpenKumi was renamed calls itself Open Bot. */
export const isServer = (said: { app?: unknown } | null | undefined) => said?.app === 'openkumi' || said?.app === 'open-bot'

/** How long an address has to answer: a home address answers at once or not at all. */
const PATIENCE: Record<Kind, number> = { 'this computer': 1500, home: 2500, tailscale: 5000, internet: 6000 }
export const patienceFor = (url: string) => PATIENCE[kindOf(url)]

/**
 * Asks who is at `url`, without sending the key. `serverId` is the id of the server the key came
 * from, once it is known: another one answering there is a different server.
 */
export async function probe(url: string, key: string, serverId?: string): Promise<Probe> {
  if (refusal(url)) return { url, answer: 'blocked' }
  const challenge = hex(random())
  const stop = new AbortController()
  const late = setTimeout(() => stop.abort(), patienceFor(url))
  try {
    // Whatever is at this address has to answer for itself. Were it allowed to send the question
    // on to the real server, it would come back with that server's proof, and be sent the key.
    const res = await fetch(`${url}/api/hello?challenge=${challenge}&device=${deviceTag(key)}`, { signal: stop.signal, redirect: 'error' })
    // Where being sent on cannot be refused (the phone follows it whatever is asked), the answer says where it came from.
    if (res.redirected || (res.url && new URL(res.url).origin !== new URL(url).origin)) return { url, answer: 'other' }
    const said = await res.json()
    if (!isServer(said)) return { url, answer: 'unreachable' }
    if (typeof said.id !== 'string' || !said.device) return { url, answer: 'outdated' }
    if (serverId && said.id !== serverId) return { url, answer: 'other', serverId: said.id }
    if (!said.device.known) return { url, answer: 'refused', serverId: said.id }
    // Says it knows this device, but cannot sign with the key's hash: it is not the server.
    if (!same(String(said.device.proof ?? ''), signed(key, said.id, challenge))) return { url, answer: 'other' }
    // It is the server. Whether this app can work with it is another matter (see @openkumi/shared/protocol).
    return { url, answer: compatible(said.protocol), serverId: said.id, proven: true, version: typeof said.version === 'string' ? said.version : undefined }
  } catch {
    return { url, answer: 'unreachable' }
  } finally {
    clearTimeout(late)
  }
}

/**
 * How long, when connecting, the addresses before one where the server answered are waited for.
 * Away from home, the home address does not answer at all, and waiting the whole of its patience
 * held every connection up by seconds (a phone in a car). At home it answers well within this. The
 * connection moves to an earlier address once it answers (`keep` in store.ts, which waits for all).
 */
export const HEAD_START = 700

/**
 * Asks every address at once, and gives the first, in their order, where the server answered, as
 * soon as the ones before it have answered too, or have had `headStart` to (Infinity: however long
 * they take). `answers` has what was heard up to there.
 */
export function reach(urls: string[], key: string, serverId?: string, headStart = HEAD_START): Promise<{ found: Probe | null; answers: Probe[] }> {
  const heard: (Probe | undefined)[] = urls.map(() => undefined)
  return new Promise((resolve) => {
    let late = false
    let done = false
    const look = () => {
      if (done) return
      const first = heard.findIndex((probe) => !probe || probe.answer === 'ok')
      const found = first === -1 ? undefined : (heard[first] ?? (late ? heard.slice(first).find((probe) => probe?.answer === 'ok') : undefined))
      if (first !== -1 && !found) return
      done = true
      clearTimeout(timer)
      const upTo = found ? heard.indexOf(found) + 1 : heard.length
      resolve({ found: found ?? null, answers: heard.slice(0, upTo).filter((probe): probe is Probe => !!probe) })
    }
    const timer = Number.isFinite(headStart)
      ? setTimeout(() => {
          late = true
          look()
        }, headStart)
      : undefined
    urls.forEach((url, i) =>
      void probe(url, key, serverId).then((answer) => {
        heard[i] = answer
        look()
      }),
    )
    if (!urls.length) look()
  })
}

/** How a server stands, from what its addresses said. */
export function verdict(answers: Probe[]): 'connected' | 'refused' | 'outdated' | 'newer' | 'unreachable' {
  const said = (answer: Answer) => answers.some((probe) => probe.answer === answer)
  return said('ok') ? 'connected' : said('refused') ? 'refused' : said('outdated') ? 'outdated' : said('newer') ? 'newer' : 'unreachable'
}

/**
 * Checks an address someone wants to add to a server before it is kept. It is kept when the server
 * answers there, or when nothing does yet (it gets the key only once it shows it is the server).
 * Throws, saying why, when something else answers there. `checked` says whether the server answered.
 */
export async function checkNew(url: string, key: string, server: { name: string; serverId?: string }): Promise<{ checked: boolean; serverId?: string }> {
  const refused = refusal(url)
  if (refused) throw new Error(refused)
  const { answer, serverId } = await probe(url, key, server.serverId)
  const host = new URL(url).host
  const name = server.name
  if (answer === 'other') throw new Error(t('Something else answers at {host}, not {name}. Its key was not sent there.', { host, name }))
  if (answer === 'refused')
    throw new Error(server.serverId ? t('{name} answers at {host}, but no longer lets this device in. Pair them again.', { host, name }) : t('The OpenKumi at {host} does not know this device, so it may be a different one. Its key was not sent there.', { host }))
  if (answer === 'outdated') throw new Error(t('The OpenKumi at {host} is older than this app. Update it there, then add the address.', { host }))
  if (answer === 'newer') throw new Error(t('The OpenKumi at {host} is newer than this app. Update the app, then add the address.', { host }))
  return { checked: answer === 'ok', serverId }
}
