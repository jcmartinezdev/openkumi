// Registering this computer with OpenKumi Connect, and taking it out again. Both are done at the
// computer and nowhere else: in Settings › Connect of the app there, or with "openkumi connect" in
// a terminal.
//
// Nobody signs in on the computer. It makes a key pair, asks the service for a code and shows it;
// an admin who is signed in on the service's web page types the code there. Whoever registers says
// first which person here they are. When the code was typed, the computer checks for itself who
// typed it (the identity provider signed that), shows the email, and ties that person to the
// account only on a yes at the computer: the service saw the code, so a service someone broke into
// could approve a registration with an account of its own, but it cannot forge that signature.
import crypto from 'node:crypto'
import type { ConnectStatus } from '@openkumi/shared'
import { computerName } from '../computer.ts'
import { PERSON, VERSION, displayOf, people } from '../config.ts'
import { Gone, Unreachable, call, discover } from './calls.ts'
import { nudge } from './here.ts'
import { type Kept, NAMED, folderOf, keep, kept, newKey, tie, tieOf, touched } from './kept.ts'
import { checked } from './tokens.ts'

/** How this computer stands with the service, for its owner to read. */
export function status(now = kept()): ConnectStatus {
  if (!now) return { state: 'unregistered' }
  const at = touched(now)
  const common = { web: now.web, key: now.key.public, ...(at ? { touchedAt: at } : {}) }
  if (now.state === 'gone') return { state: 'gone', why: now.why ?? 'forgotten', ...common }
  if (now.state === 'registered') {
    // The account the person this server runs for is tied to, when the identity provider this computer registered under vouches for it.
    const tied = tieOf(PERSON)
    return {
      state: 'registered',
      ...common,
      computer: now.computer?.name,
      group: now.group?.name,
      registeredAt: now.registeredAt,
      ...(now.by ? { by: now.by } : {}),
      ...(tied && tied.issuer === now.auth.issuer ? { account: tied.email || tied.sub } : {}),
      ...(now.claim ? { claim: { id: now.claim.id, person: now.claim.person, email: now.claim.email } } : {}),
      ...(now.unchecked ? { unchecked: now.unchecked } : {}),
    }
  }
  if (now.asking && now.asking.expiresAt > Date.now()) return { state: 'asking', ...common, code: now.asking.code, expiresAt: now.asking.expiresAt, claims: now.asking.claims }
  return { state: 'unregistered', ...common, ...(now.ended || now.asking ? { ended: now.ended ?? 'expired' } : {}) }
}

/**
 * Asks the service for a code to show. `claims` is the person here the one registering said they
 * are, or null for nobody. Asked again while a code waits, it gives a new one in its place.
 */
export async function register(claims: string | null): Promise<ConnectStatus> {
  if (claims !== null && !people().some((p) => p.name === claims)) throw new Error(`Nobody called “${claims}” has bots on this computer.`)
  const registered = () => new Error('This computer is registered with OpenKumi Connect already.')
  /** The first time, after the service let it go, or when the setting names another service: a new key, and what that service says of itself. */
  const anew = (k: Kept | null) => !k || k.state === 'gone' || (!!NAMED && k.service !== NAMED)
  const before = kept()
  if (before?.state === 'registered') throw registered()
  let now: Kept
  if (before && !anew(before)) now = before
  else {
    if (!NAMED) throw new Error('No setting names where OpenKumi Connect is (OPENKUMI_CONNECT_URL).')
    const found = await discover(NAMED)
    // Decided on what is kept now, not on what was before the service was asked about itself: a registration made meanwhile, at the window or in a terminal, is never written over.
    now = keep((k) => (k && (k.state === 'registered' || !anew(k)) ? k : { service: NAMED, key: newKey(), ...found, state: 'asking' }))!
    if (now.state === 'registered') throw registered()
  }
  const { status: answered, said } = await call(now, 'POST', '/api/computer/registration', {
    name: computerName().slice(0, 60),
    platform: process.platform,
    version: VERSION,
    people: people().slice(0, 50).map((p) => ({ name: p.name, display: displayOf(p.name) })),
    claims,
  })
  // The code from before was typed meanwhile: that is what there is to say.
  if (answered === 409) {
    keep((k) => (k?.state === 'asking' && !k.asking ? { ...k, asking: { code: '', expiresAt: Date.now() + 60_000, claims } } : k))
    return check()
  }
  if (answered !== 201 || typeof said.code !== 'string' || !Number.isFinite(said.expiresAt)) throw new Error(String(said.message ?? `OpenKumi Connect answered ${answered}.`))
  const key = now.key.public
  keep((k) => (k?.state === 'asking' && k.key.public === key ? { ...k, asking: { code: said.code, expiresAt: said.expiresAt, claims }, ended: undefined } : k))
  void nudge()
  return status()
}

/** Who typed the code, as the identity provider signed it: the email is the true one, whatever the service says beside it. */
async function typedBy(now: Kept, idToken: unknown): Promise<{ email: string; sub: string } | null> {
  try {
    const claims = await checked(String(idToken ?? ''), now.auth.issuer, now.auth.webClientId)
    return claims.email_verified === true && typeof claims.email === 'string' && claims.email ? { email: claims.email, sub: claims.sub } : null
  } catch {
    return null
  }
}

/** Asks the service whether the code was typed yet, and takes note of what it says. Asked every few seconds while a code is shown. */
export async function check(): Promise<ConnectStatus> {
  const now = kept()
  if (now?.state !== 'asking' || !now.asking) return status(now)
  const { status: answered, said } = await call(now, 'GET', '/api/computer/registration')
  const asked = now.asking
  const mine = (k: Kept | null): k is Kept => k?.state === 'asking' && k.key.public === now.key.public && k.asking?.code === asked.code
  if (said.state === 'approved' && said.computer && said.group) {
    const who = await typedBy(now, said.approvedBy?.idToken)
    const next = keep((k) => {
      if (!mine(k)) return k
      const { asking: _, ended: __, ...rest } = k
      return {
        ...rest,
        state: 'registered',
        computer: { id: String(said.computer.id), name: String(said.computer.name) },
        group: { id: String(said.group.id), name: String(said.group.name) },
        registeredAt: Date.now(),
        ...(who ? { by: who.email } : {}),
        // Tied only on a yes at this computer (confirm).
        ...(asked.claims && who ? { claim: { id: crypto.randomBytes(9).toString('base64url'), person: asked.claims, ...who } } : {}),
        ...(asked.claims && !who ? { unchecked: asked.claims } : {}),
      }
    })
    void nudge()
    return status(next)
  }
  const ended = said.state === 'refused' ? 'refused' : said.state === 'expired' || answered === 404 ? 'expired' : null
  if (ended) {
    return status(
      keep((k) => {
        if (!mine(k)) return k
        const { asking: _, ...rest } = k
        return { ...rest, ended }
      }),
    )
  }
  return status()
}

/**
 * The answer, at this computer, to whether the account that typed the code is the person who said
 * they were registering. On yes their folder is tied to it, which the service learns from the next
 * report. On no nobody is tied, and the computer stays registered. `id` is the question that was
 * read (`claim.id` in the status): were the computer registered again meanwhile, with another
 * account's question in its place, a yes to the one before ties nobody.
 */
export function confirm(yes: boolean, id: string): ConnectStatus {
  const next = keep((k) => {
    if (!k?.claim || k.claim.id !== id) throw new Error('That question is no longer the one this computer asks. Look at how it stands, and answer again.')
    const { claim, ...rest } = k
    if (yes) {
      if (!folderOf(claim.person)) throw new Error(`${claim.person} no longer has bots on this computer.`)
      tie(claim.person, { issuer: k.auth.issuer, sub: claim.sub, email: claim.email })
    }
    return rest
  })
  void nudge()
  return status(next)
}

/**
 * Takes this computer out of its group, and forgets its key. No sign-in is asked for: it is done at
 * the computer. Everyone's bots, data and devices stay as they are, and so does the account each
 * folder is tied to. `told` is false when the service could not be told: it goes on listing the
 * computer, as one that has gone quiet, until an admin forgets it there.
 */
export async function unregister(): Promise<{ told: boolean; why: string }> {
  const now = kept()
  let told = true
  let why = ''
  if (now?.state === 'registered') {
    for (let tries = 0; tries < 2; tries++) {
      try {
        const { status: answered, said } = await call(now, 'DELETE', '/api/computer')
        // A computer the service does not know is as good as taken out.
        told = answered === 204 || answered === 200 || said.error === 'unknown-computer'
        why = told ? '' : String(said.message ?? `It answered ${answered}.`)
        break
      } catch (e) {
        if (e instanceof Gone) break
        told = false
        why = (e as Error).message
        if (!(e instanceof Unreachable)) break
      }
    }
  }
  // What is taken away is what was there when this began: a registration made anew while the service was told is another one, and stays.
  keep((k) => (k && k.key.public === now?.key.public ? null : k))
  return { told, why }
}
