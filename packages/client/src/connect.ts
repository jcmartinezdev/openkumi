// Signing in on a device, as another way in beside a pairing code: for someone who has an
// OpenKumi Connect account, or was invited to one. Connect is a service apart from OpenKumi, and
// none of this is offered unless a setting names its address.
//
// The device signs in at the identity provider in the system's own browser (`signInRequest`, then
// `signedIn`), and asks the service where this account's bots are (`whereBotsAre`). The service
// only says where to look. At each computer it names, the device then (`getIn`):
//   1. has whatever answers at the address sign a value made up here with the computer's key,
//      which the service told it, before it shows that address anything;
//   2. shows its sign-in to the person's server there, which checks it for itself;
//   3. is given a key of its own, as pairing gives one.
// From then on it is a paired device like any other, and needs neither the sign-in nor the service.
// A computer that cannot be reached from where the device is waits, and is tried again later.
// The server's side is in apps/server/src/connect/sign-in.ts.
import { ed25519 } from '@noble/curves/ed25519.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { t } from '@openkumi/shared/i18n'
import { plainAllowed } from './addresses'

/** What the service says of itself, and where its identity provider signs people in. */
export interface ConnectService {
  /** The service's address, as the setting names it. */
  address: string
  web: string
  issuer: string
  audience: string
  clientId: string
  /** Where the browser is sent to sign in, and where what it comes back with is exchanged. */
  authorize: string
  token: string
}

/** Somewhere an account has bots: a person on a computer, as the service knows them. */
export interface BotsAt {
  computer: { id: string; name: string; key: string }
  group: { id: string; name: string }
  person: { name: string; display: string; port: number }
  /** The computer's addresses on its own network, without a port. */
  addresses: string[]
}

/** A sign-in: the token a computer is shown, and what renews it while a computer still waits to be reached. */
export interface SignIn {
  access: string
  refresh?: string
  /** Who signed in, for showing. */
  email?: string
}

const text = (s: string) => new TextEncoder().encode(s)
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
/** Bytes as base64url, which neither the phone nor the window's pages have a ready way to write. */
export function base64url(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += CHARS[n >> 18] + CHARS[(n >> 12) & 63] + (i + 1 < bytes.length ? CHARS[(n >> 6) & 63] : '') + (i + 2 < bytes.length ? CHARS[n & 63] : '')
  }
  return out
}
function fromBase64url(given: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(given) || given.length % 4 === 1) return null
  const out = new Uint8Array(Math.floor((given.length * 3) / 4))
  for (let i = 0, o = 0; i < given.length; i += 4) {
    const n = [0, 1, 2, 3].reduce((sum, k) => (sum << 6) | Math.max(0, CHARS.indexOf(given[i + k] ?? 'A')), 0)
    if (o < out.length) out[o++] = n >> 16
    if (o < out.length) out[o++] = (n >> 8) & 255
    if (o < out.length) out[o++] = n & 255
  }
  return out
}

/** Plain http is only for a service on this computer, while working on it. */
const secure = (url: string) => /^https:\/\//i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url)

async function ask(url: string, init: RequestInit = {}, ms = 15_000): Promise<{ status: number; said: any } | null> {
  const stop = new AbortController()
  const late = setTimeout(() => stop.abort(), ms)
  try {
    const res = await fetch(url, { ...init, signal: stop.signal })
    return { status: res.status, said: await res.json().catch(() => null) }
  } catch {
    return null
  } finally {
    clearTimeout(late)
  }
}

/** Asks the service at `address` about itself, and its identity provider where people sign in. */
export async function findService(address: string): Promise<ConnectService> {
  const away = t('OpenKumi Connect cannot be reached right now. Check this device’s connection and try again.')
  const found = await ask(`${address}/.well-known/openkumi-connect`)
  if (!found) throw new Error(away)
  const { said } = found
  const auth = said?.auth
  if (said?.version !== 1 || ![said?.web, auth?.issuer, auth?.audience, auth?.appClientId].every((part) => typeof part === 'string' && part) || !secure(auth.issuer)) throw new Error(t('OpenKumi Connect answered in a way this version of OpenKumi does not know. Update OpenKumi and try again.'))
  const provider = await ask(`${auth.issuer.replace(/\/*$/, '/')}.well-known/openid-configuration`)
  if (!provider) throw new Error(away)
  const { authorization_endpoint: authorize, token_endpoint: token } = provider.said ?? {}
  if (typeof authorize !== 'string' || typeof token !== 'string' || !secure(authorize) || !secure(token)) throw new Error(t('OpenKumi Connect answered in a way this version of OpenKumi does not know. Update OpenKumi and try again.'))
  return { address, web: said.web, issuer: auth.issuer, audience: auth.audience, clientId: auth.appClientId, authorize, token }
}

/**
 * The page to open in the system's browser to sign in, as a program that can keep no secret does
 * it: with a value made up here that only this device can show again when the browser comes back
 * (`verifier`), and another the way back has to carry (`state`). `redirect` is where the browser
 * is sent back to: an address on this computer, or the phone app's own. `random` makes so many
 * unpredictable bytes, the platform's own way.
 */
export function signInRequest(service: ConnectService, redirect: string, random: (bytes: number) => Uint8Array): { url: string; state: string; verifier: string } {
  const verifier = base64url(random(32))
  const state = base64url(random(16))
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: service.clientId,
    redirect_uri: redirect,
    scope: 'openid profile email offline_access',
    audience: service.audience,
    code_challenge: base64url(sha256(text(verifier))),
    code_challenge_method: 'S256',
    state,
  })
  return { url: `${service.authorize}${service.authorize.includes('?') ? '&' : '?'}${query}`, state, verifier }
}

/** What a token says, read without checking it: only for showing who signed in. Computers check tokens themselves. */
function emailIn(idToken: unknown): string | undefined {
  try {
    const bytes = fromBase64url(String(idToken).split('.')[1] ?? '')
    const email = bytes && JSON.parse(new TextDecoder().decode(bytes)).email
    return typeof email === 'string' && email ? email : undefined
  } catch {
    return undefined
  }
}

/** The identity provider answered, and did not take what it was shown: a sign-in that ran out, or was taken back. Trying again will not help. */
export class SignInOver extends Error {}

async function tokens(service: ConnectService, form: Record<string, string>, before?: SignIn): Promise<SignIn> {
  const answered = await ask(service.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: service.clientId, ...form }).toString() })
  if (!answered) throw new Error(t('OpenKumi Connect cannot be reached right now. Check this device’s connection and try again.'))
  const { said } = answered
  if (answered.status >= 400 && answered.status < 500) throw new SignInOver(t('The sign-in did not finish. Try again.'))
  if (answered.status !== 200 || typeof said?.access_token !== 'string') throw new Error(t('The sign-in did not finish. Try again.'))
  // The provider may give a new one to renew with each time, and then the one before no longer works.
  const refresh = typeof said.refresh_token === 'string' && said.refresh_token ? said.refresh_token : before?.refresh
  const email = emailIn(said.id_token) ?? before?.email
  return { access: said.access_token, ...(refresh ? { refresh } : {}), ...(email ? { email } : {}) }
}

/** Exchanges what the browser came back with for the sign-in. */
export const signedIn = (service: ConnectService, back: { code: string; verifier: string; redirect: string }) => tokens(service, { grant_type: 'authorization_code', code: back.code, code_verifier: back.verifier, redirect_uri: back.redirect })

/** A sign-in made fresh again, for a computer that could not be reached when it was made. Throws when the provider no longer renews it. */
export const renewed = (service: ConnectService, signIn: SignIn) => tokens(service, { grant_type: 'refresh_token', refresh_token: signIn.refresh ?? '' }, signIn)

/** Asks the service where this account has bots: every person tied to it, on any computer. None, for an account it has never seen. */
export async function whereBotsAre(service: ConnectService, signIn: SignIn): Promise<BotsAt[]> {
  const answered = await ask(`${service.address}/api/device/environments`, { headers: { Authorization: `Bearer ${signIn.access}` } })
  if (!answered) throw new Error(t('OpenKumi Connect cannot be reached right now. Check this device’s connection and try again.'))
  if (answered.status !== 200 || !Array.isArray(answered.said?.environments)) throw new Error(t('OpenKumi Connect did not take the sign-in. Try again.'))
  return (answered.said.environments as any[]).flatMap((e): BotsAt[] => {
    // A computer that was just set up again has not said its people's ports yet: such a place is not reachable for now, and waits.
    const port = Number.isInteger(e?.person?.port) && e.person.port > 0 && e.person.port < 65536 ? (e.person.port as number) : 0
    if (typeof e?.computer?.id !== 'string' || typeof e?.computer?.key !== 'string' || typeof e?.person?.name !== 'string') return []
    return [
      {
        computer: { id: e.computer.id, name: String(e.computer.name ?? ''), key: e.computer.key },
        group: { id: String(e.group?.id ?? ''), name: String(e.group?.name ?? '') },
        person: { name: e.person.name, display: String(e.person.display || e.person.name), port },
        addresses: Array.isArray(e.addresses) ? e.addresses.filter((a: unknown): a is string => typeof a === 'string' && /^[A-Za-z0-9.:-]+$/.test(a)).slice(0, 8) : [],
      },
    ]
  })
}

/** What marks a person on a computer, among the places an account has bots. */
export const placeId = (at: BotsAt) => `${at.computer.id}/${at.person.name}`
/** What it is called where it is listed: "Juan on Mac mini". */
export const placeName = (at: BotsAt) => t('{person} on {computer}', { person: at.person.display, computer: at.computer.name })
/** Where a person's server is, at each of its computer's addresses. For now that is its own network, over plain http. */
export const addressesOf = (at: BotsAt) => (at.person.port ? at.addresses.map((host) => `http://${host.includes(':') ? `[${host}]` : host}:${at.person.port}`).filter(plainAllowed) : [])

/** A device that got in: the address that answered, the key it was given there, and the server's own id and name. */
export interface GotIn {
  url: string
  key: string
  serverId: string
  called?: string
}

/**
 * Gets this device in at a person's server, with a sign-in. Each address is first asked to show
 * that it is the computer the service named: nothing is shown the sign-in before it has. Gives null
 * when no address did (the computer is on another network, or off): it waits. Throws when the
 * computer was there and did not take the sign-in, saying why. `device` is what the server lists
 * this device as.
 */
export async function getIn(at: BotsAt, signIn: SignIn, device: string, random: (bytes: number) => Uint8Array): Promise<GotIn | null> {
  const there = await found(at, random)
  if (!there) return null
  const answered = await post(`${there.url}/api/connect/sign-in`, { token: signIn.access, name: device }, 15_000)
  if (!answered) return null
  const { said } = answered
  if (answered.status !== 200 || typeof said?.key !== 'string' || !said.key || said.server !== there.server) throw new Error(typeof said?.error === 'string' && said.error ? said.error : t('{name} did not take the sign-in.', { name: at.computer.name }))
  return { url: there.url, key: said.key, serverId: there.server, ...(typeof said.name === 'string' && said.name.trim() ? { called: said.name.trim().slice(0, 60) } : {}) }
}

const post = (url: string, body: unknown, ms: number) => ask(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'error' }, ms)

/**
 * The address a person's server answers at, once what answers there has shown that it is the
 * computer the service named, and that person's server on it. Null when none does. Nothing of the
 * sign-in is needed for this, so a computer that waits is looked for without renewing anything.
 */
export async function found(at: BotsAt, random: (bytes: number) => Uint8Array): Promise<{ url: string; server: string } | null> {
  const key = fromBase64url(at.computer.key)
  if (!key || key.length !== 32) return null
  const shown = await Promise.all(
    addressesOf(at).map(async (url) => {
      const nonce = base64url(random(32))
      const said = (await post(`${url}/api/connect/hello`, { nonce }, 4000))?.said
      const signature = typeof said?.signature === 'string' ? fromBase64url(said.signature) : null
      if (!signature || said.key !== at.computer.key || said.person !== at.person.name || typeof said.server !== 'string') return null
      try {
        // Signed with the key the service knows the computer by: the value made up here, with the id of the server that answers and whose it is.
        return ed25519.verify(signature, text(['openkumi-connect:v1:device', nonce, said.server, at.person.name].join('\n')), key) ? { url, server: said.server as string } : null
      } catch {
        return null
      }
    }),
  )
  return shown.find((answer) => answer) ?? null
}

/** How long a sign-in is kept for computers that wait to be reached: after this it is thrown away, whatever still waits. */
export const KEPT_FOR = 30 * 24 * 60 * 60_000
