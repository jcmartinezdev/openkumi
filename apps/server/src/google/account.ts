// Signing a bot in with its owner's Google Account, for the superpowers that work in Google (Gmail,
// Google Calendar). There is one client for everybody who uses OpenKumi, so nobody registers
// anything with Google: the owner presses Activate, picks their account in their own browser, and is
// back. Google sends that browser only to the computer it is on (a "Desktop app" client), so the
// OpenKumi app there waits for it (apps/desktop/src/main.ts) and passes it on.
//
// What Google gives to stay signed in is kept as the bot's account for that superpower
// (accounts.ts): encrypted, in the bot's private folder, where the bot cannot read it. Each
// superpower has a sign-in of its own, asking Google only for what it needs.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import * as accounts from '../accounts.ts'
import { BASE, ROOT } from '../config.ts'

/** A test's stand-in for Google: where it listens. Everything said to Google is said there instead. */
const FAKE = process.env.OPENKUMI_FAKE_GOOGLE?.replace(/\/$/, '')
const AUTHORIZE = FAKE ? `${FAKE}/o/oauth2/v2/auth` : 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = FAKE ? `${FAKE}/token` : 'https://oauth2.googleapis.com/token'
/** Where the owner takes OpenKumi's access to their account away, at Google. */
export const MANAGE = 'https://myaccount.google.com/connections'

/** Where one of Google's servers for a product is (a test's stand-in answers for all of them, by their name). */
export const serverAt = (url: string) => (FAKE ? `${FAKE}/${new URL(url).hostname.split('.')[0]}${new URL(url).pathname}` : url)

/** Google no longer takes the bot's sign-in: the owner signs it in again. */
export class Refused extends Error {}

/**
 * OpenKumi's client at Google: the same for everyone, and no secret in the sense of a password
 * (Google does not treat a desktop app's as one, since every copy of the app holds it), but
 * Google's servers do want it said. It is not in the repository: a released app is given it when
 * it is built (google-client.json beside the server), and a copy run from the repository reads it
 * from its home folder, or from where OPENKUMI_GOOGLE_CLIENT says. Null in a build without one.
 */
export function client(): { id: string; secret: string } | null {
  const given = process.env.OPENKUMI_GOOGLE_CLIENT
  // Said where it is, it is looked for there alone.
  for (const file of given ? [given] : [path.join(ROOT, 'google-client.json'), path.join(BASE, 'google-client.json')]) {
    try {
      const json = JSON.parse(fs.readFileSync(file, 'utf8'))
      // As Google's console hands it out, or just the two values.
      const c = json.installed ?? json
      if (typeof c.client_id === 'string' && c.client_id && typeof c.client_secret === 'string' && c.client_secret) return { id: c.client_id, secret: c.client_secret }
    } catch {
      // Not there, or not readable: the next place.
    }
  }
  return null
}

/** What every build of OpenKumi says when it was not given the client. */
const NO_CLIENT = 'This copy of OpenKumi was built without what signing in with Google needs. Use a released version of OpenKumi.'

// ---- signing in

/** Sign-ins waiting for the browser to come back, by the `state` value sent with them. */
const pending = new Map<string, { botId: string; id: string; verifier: string; redirect: string; scopes: string[]; at: number }>()
/** How long a sign-in that was started may take to come back. */
const SIGN_IN_TIME = 15 * 60_000

/** Where Google may send the browser back to: this computer itself, at a port the app picked, and nowhere else. */
const LOOPBACK = /^http:\/\/127\.0\.0\.1:\d{2,5}\/$/

/** Who signed in, for Google to say; the rest is what the superpower asks for. */
const WHO = ['openid', 'email']

/**
 * Starts signing a bot in for a superpower: gives the page to open in the owner's browser. `redirect`
 * is where the OpenKumi app on that computer waits for Google to send the browser back.
 */
export function begin(botId: string, id: string, scopes: string[], redirect: string): string {
  const c = client()
  if (!c) throw new Error(NO_CLIENT)
  if (!LOOPBACK.test(redirect)) throw new Error('Signing in with Google comes back to the OpenKumi app on the computer you are at. Start it from there.')
  const now = Date.now()
  for (const [state, p] of pending) if (now - p.at > SIGN_IN_TIME || (p.botId === botId && p.id === id)) pending.delete(state)
  // One that came back and is just being finished gives way to this one too.
  finishing.delete(key(botId, id))
  const verifier = crypto.randomBytes(48).toString('base64url')
  const state = crypto.randomBytes(18).toString('base64url')
  pending.set(state, { botId, id, verifier, redirect, scopes, at: now })
  const url = new URL(AUTHORIZE)
  url.search = new URLSearchParams({
    client_id: c.id,
    redirect_uri: redirect,
    response_type: 'code',
    scope: [...WHO, ...scopes].join(' '),
    state,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    // To stay signed in, and asked afresh each time: a sign-in again picks the account again.
    access_type: 'offline',
    prompt: 'consent',
  }).toString()
  return url.href
}

/** Whether an address is the way back from a sign-in with Google that was started here. */
export const returned = (address: string) => /^http:\/\/127\.0\.0\.1:\d{2,5}\/\?/.test(address)

/** The sign-in of each bot and superpower that came back and is being finished with Google: one that is given up meanwhile keeps nothing. */
const finishing = new Map<string, object>()

/** A sign-in that was started is given up, also one that Google is just being asked to finish. */
export function cancel(botId: string, id: string) {
  for (const [state, p] of pending) if (p.botId === botId && p.id === id) pending.delete(state)
  finishing.delete(key(botId, id))
}

/** Whether one of a bot's sign-ins with Google is under way. */
export const signingIn = (botId: string) => [...pending.values()].some((p) => p.botId === botId && Date.now() - p.at <= SIGN_IN_TIME) || [...finishing.keys()].some((k) => k.startsWith(`${botId}\n`))

interface Kept {
  /** What Google gave to get a fresh hour's key with, for as long as the owner leaves OpenKumi its access. */
  refresh: string
  scopes: string[]
  /** Its tools the owner told Google to always allow, and until when Google keeps that. */
  allowed?: Record<string, number>
}

const read = (botId: string, id: string): Kept => {
  const kept = JSON.parse(accounts.credentials(botId, id).password)
  if (typeof kept?.refresh !== 'string') throw new Error('The sign-in kept for this superpower is not one with Google. The user activates it again.')
  return kept
}

async function ask(body: Record<string, string>): Promise<{ ok: boolean; status: number; json: any }> {
  const answer = await fetch(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body), signal: AbortSignal.timeout(30_000) })
  return { ok: answer.ok, status: answer.status, json: await answer.json().catch(() => ({})) }
}

/**
 * The browser came back from Google with `address`: the sign-in is finished and kept as the bot's
 * account for the superpower, in place of any it had. `active` says whether the superpower already
 * is (a sign-in again); one that is being activated is kept apart until it is.
 */
export async function finish(address: string, active: (botId: string, id: string) => boolean): Promise<{ botId: string; id: string; account: string }> {
  const back = new URL(address)
  const state = back.searchParams.get('state') ?? ''
  const waiting = pending.get(state)
  // Only a sign-in that was started here, where it was told to come back, and only once.
  if (!waiting || `${back.origin}/` !== waiting.redirect || Date.now() - waiting.at > SIGN_IN_TIME) throw new Error('This sign-in has expired. Start it again from the bot’s Superpowers.')
  pending.delete(state)
  const code = back.searchParams.get('code')
  if (!code) throw new Error(back.searchParams.get('error') === 'access_denied' ? 'The sign-in with Google was not allowed.' : back.searchParams.get('error_description') || 'The sign-in with Google was not completed.')
  const c = client()
  if (!c) throw new Error(NO_CLIENT)
  // Given up, replaced by another, or its bot or superpower gone while Google is asked: then nothing of it is kept.
  const k = key(waiting.botId, waiting.id)
  const mine = {}
  finishing.set(k, mine)
  let ok: boolean
  let json: any
  try {
    ;({ ok, json } = await ask({ grant_type: 'authorization_code', code, redirect_uri: waiting.redirect, client_id: c.id, client_secret: c.secret, code_verifier: waiting.verifier }))
  } catch (e) {
    if (finishing.get(k) === mine) finishing.delete(k)
    throw e
  }
  if (finishing.get(k) !== mine) throw new Error('This sign-in was given up. Start it again from the bot’s Superpowers.')
  finishing.delete(k)
  if (!ok) throw new Error(`Google did not finish the sign-in: ${String(json.error_description ?? json.error ?? 'no reason given').slice(0, 200)}`)
  if (typeof json.refresh_token !== 'string' || typeof json.access_token !== 'string') throw new Error('Google signed in without what it takes to stay signed in. Start it again.')
  // Google lets a person untick what an app asks for: the superpower needs all of it.
  const granted = new Set(String(json.scope ?? '').split(/\s+/))
  const missing = waiting.scopes.filter((s) => !granted.has(s))
  if (missing.length) throw new Error('Google was not allowed everything this superpower needs. Sign in again and leave every box ticked.')
  let account = ''
  try {
    account = String(JSON.parse(Buffer.from(String(json.id_token).split('.')[1], 'base64url').toString()).email ?? '')
  } catch {
    // Said below.
  }
  if (!account.includes('@')) throw new Error('Google did not say which account signed in. Start it again.')
  const before = accounts.accountOf(waiting.botId, waiting.id) === account ? allowedOf(waiting.botId, waiting.id) : undefined
  accounts.keep(waiting.botId, waiting.id, account, JSON.stringify({ refresh: json.refresh_token, scopes: waiting.scopes, ...(before ? { allowed: before } : {}) } satisfies Kept), active(waiting.botId, waiting.id))
  // A key that is just being renewed is for the sign-in before this one.
  renewing.delete(k)
  keys.set(k, { token: json.access_token, account, until: Date.now() + (Number(json.expires_in) || 3600) * 1000 })
  return { botId: waiting.botId, id: waiting.id, account }
}

// ---- staying signed in

const key = (botId: string, id: string) => `${botId}\n${id}`
/** What a call to Google is made with: this hour's key, and the account it is the key of. The two always go together. */
export interface Session {
  token: string
  account: string
}

/** This hour's key of each sign-in, with whose it is, and the fetching of a fresh one that is under way. */
const keys = new Map<string, Session & { until: number }>()
const renewing = new Map<string, Promise<Session>>()

/**
 * What a call to Google is made with: this hour's key, or a fresh one when it has run out, and the
 * account it belongs to, so that what Google answers is never taken for another account's. `fresh`
 * gets a new key whatever the clock says, for when Google turned the kept one down.
 */
export async function session(botId: string, id: string, fresh = false): Promise<Session> {
  const k = key(botId, id)
  const now = keys.get(k)
  if (!fresh && now && Date.now() < now.until - 60_000) return { token: now.token, account: now.account }
  const under = renewing.get(k)
  if (under) return under
  // Its own, to tell later whether it is still this sign-in's renewal.
  const mine: { renewal?: Promise<Session> } = {}
  mine.renewal = (async () => {
    const c = client()
    if (!c) throw new Error(NO_CLIENT)
    // Whose sign-in it is, read with what renews it.
    const account = accounts.accountOf(botId, id) ?? ''
    const kept = read(botId, id)
    const { ok, status, json } = await ask({ grant_type: 'refresh_token', refresh_token: kept.refresh, client_id: c.id, client_secret: c.secret })
    if (!ok) {
      // The owner took OpenKumi's access away, changed their password, or Google let it lapse.
      if (status === 400 || status === 401) throw new Refused(`Google no longer takes the sign-in (${String(json.error_description ?? json.error ?? status).slice(0, 120)}).`)
      throw new Error(`Google could not be asked for a fresh key (${status}).`)
    }
    // Only while this is still the sign-in's own renewal: signed in again or forgotten meanwhile, its key is for nobody to use,
    // not even for the call that waited for it.
    if (renewing.get(k) !== mine.renewal) throw new Error('The sign-in with Google changed while this was under way. Try again.')
    keys.set(k, { token: json.access_token, account, until: Date.now() + (Number(json.expires_in) || 3600) * 1000 })
    return { token: json.access_token as string, account }
  })().finally(() => renewing.get(k) === mine.renewal && renewing.delete(k))
  renewing.set(k, mine.renewal)
  return mine.renewal
}

/** A bot's sign-in is gone, or replaced: what was remembered of it goes. */
export function forget(botId: string, id: string) {
  keys.delete(key(botId, id))
  renewing.delete(key(botId, id))
  cancel(botId, id)
}

/** A bot is deleted: nothing of its sign-ins is remembered. */
export function forgetBot(botId: string) {
  for (const k of [...keys.keys(), ...renewing.keys(), ...finishing.keys()]) if (k.startsWith(`${botId}\n`)) (keys.delete(k), renewing.delete(k), finishing.delete(k))
  for (const [state, p] of pending) if (p.botId === botId) pending.delete(state)
}

// ---- what the owner told Google to always allow

/** How long Google keeps an "always allow". */
const KEPT_FOR = 90 * 86_400_000

function allowedOf(botId: string, id: string): Record<string, number> {
  try {
    const { allowed } = read(botId, id)
    return allowed && typeof allowed === 'object' ? allowed : {}
  } catch {
    return {}
  }
}

/**
 * The owner told Google to always allow one of its tools for this bot: noted, with until when Google
 * keeps that. `account` is whose Google Account was told: signed in as someone else since, nothing is noted.
 */
export function noteAllowed(botId: string, id: string, tool: string, account: string) {
  try {
    if (!account || accounts.accountOf(botId, id) !== account) return
    const kept = read(botId, id)
    accounts.resecret(botId, id, JSON.stringify({ ...kept, allowed: { ...kept.allowed, [tool]: Date.now() + KEPT_FOR } } satisfies Kept))
  } catch {
    // Without an account there is nothing to note it with.
  }
}

/** Until when Google lets the bot use all of `tools` without asking, as far as OpenKumi was told; null when it asks for any of them. */
export function allowedUntil(botId: string, id: string, tools: string[]): number | null {
  const allowed = allowedOf(botId, id)
  const untils = tools.map((tool) => allowed[tool] ?? 0)
  const first = Math.min(...untils)
  return tools.length && first > Date.now() ? first : null
}
