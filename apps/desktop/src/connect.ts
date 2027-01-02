// Signing in to OpenKumi Connect, as another way to add environments beside a pairing code: for
// someone who has an account there, or was invited. Offered only when a setting names where the
// service is (OPENKUMI_CONNECT_URL); nothing of it is there otherwise.
//
// The person signs in at the identity provider in the computer's own browser, which comes back to
// an address on this computer alone. The app then asks the service where that account's bots are,
// and gets in at each computer that can be reached (packages/client/src/connect.ts): the computer
// shows who it is first, checks the sign-in itself, and gives this app a key, so what is added is
// an environment like one paired with a code. A computer on another network waits, and is added by
// itself the first time it answers. The sign-in is kept only for that, with the key it was made
// for, until it runs out (the identity provider says when; 30 days at most).
import crypto from 'node:crypto'
import http from 'node:http'
import os from 'node:os'
import { shell } from 'electron'
import { ordered, probe } from '@openkumi/client/addresses'
import { type BotsAt, type ConnectService, type DeviceKey, SignInOver, findService, found, getIn, goodUntil, placeId, placeName, renewed, signInRequest, signedIn, whereBotsAre } from '@openkumi/client/connect'
import type { DesktopState, SignedInPlace } from '@openkumi/shared/desktop'
import { t } from '@openkumi/shared/i18n'
import { type Environment, config } from './environments.ts'
import { CONNECT_LOOKS_EVERY } from './paths.ts'

/** The service's address, as the setting names it: https, or plain http on this computer while working on it. '' when none is set. */
export const SERVICE = (() => {
  try {
    const url = new URL((process.env.OPENKUMI_CONNECT_URL ?? '').trim())
    const fine = url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
    return fine && !url.search && !url.hash && !url.username ? url.origin + url.pathname.replace(/\/+$/, '') : ''
  } catch {
    return ''
  }
})()

/** The ports the way back from a sign-in may be at: the identity provider takes these addresses and no others. */
const PORTS = [42817, 42818, 42819]
/** How long the app waits for the browser to come back. */
const WAITS_FOR = 10 * 60_000
const random = (bytes: number) => new Uint8Array(crypto.randomBytes(bytes))
/** What a computer lists this one as, without the network's part ("mac-mini", not "mac-mini.fritz.box"). */
const device = () => os.hostname().split('.')[0] || 'Computer'
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

interface Around {
  /** Saves the environments and tells the window. */
  changed(): void
  /** The key OpenKumi Connect knows this computer by, when it is registered there: its own bots are not added as another environment. */
  here(): Promise<string | null>
  /** The page the browser shows once it is back. */
  page(signedIn: boolean): string
}
let around: Around | null = null

/** What the window is told of it. Nothing, unless the setting names the service. */
export function connectState(): DesktopState['connect'] | undefined {
  if (!SERVICE) return undefined
  const kept = config.connect
  return {
    ...(kept?.email ? { email: kept.email } : {}),
    ...(kept ? { until: goodUntil(kept, kept.at) } : {}),
    waiting: (kept?.waiting ?? []).map((at) => ({ id: placeId(at), name: placeName(at), computer: at.computer.name, group: at.group.name })),
  }
}

// ---- the way back from the browser

/** The sign-in that waits for the browser, if one does. A new one takes its place. */
let waiting: { server: http.Server; give(up: Error): void } | null = null

/**
 * Opens the browser to sign in, and resolves with what it came back with. `still`: this is still
 * the sign-in that was started last. One that was started before it, and gets here late (the
 * service was slow to say where people sign in), opens no browser and does not take the place of
 * the one that waits.
 */
async function throughBrowser(service: ConnectService, still: () => boolean): Promise<{ code: string; verifier: string; redirect: string; key: DeviceKey }> {
  const again = () => new Error(t('Signing in was started again.'))
  if (!still()) throw again()
  waiting?.give(again())
  const server = http.createServer()
  let port = 0
  for (const candidate of PORTS) {
    // On this computer alone: nothing on the network can reach it.
    const free = await new Promise<boolean>((resolve) => server.once('error', () => resolve(false)).listen(candidate, '127.0.0.1', () => resolve(true)))
    server.removeAllListeners('error')
    if (free && (port = candidate)) break
  }
  if (!port) throw new Error(t('OpenKumi could not wait for the sign-in on this computer: something else has the ports it comes back to ({ports}).', { ports: PORTS.join(', ') }))
  // Started again while a port was looked for.
  if (!still()) {
    server.close()
    throw again()
  }
  const redirect = `http://127.0.0.1:${port}/callback`
  const request = signInRequest(service, redirect, random)
  return new Promise((resolve, reject) => {
    const end = () => {
      clearTimeout(late)
      server.close()
      server.closeAllConnections()
      if (waiting?.server === server) waiting = null
    }
    const late = setTimeout(() => (end(), reject(new Error(t('The sign-in was not finished in the browser. Start it again.')))), WAITS_FOR)
    waiting = { server, give: (up) => (end(), reject(up)) }
    server.on('request', (req, res) => {
      let url: URL | null = null
      try {
        url = new URL(req.url ?? '/', redirect)
      } catch {
        // Not an address at all.
      }
      // Anything on this computer can knock here: only what carries the value this sign-in was started with is taken, once.
      if (!url || req.method !== 'GET' || url.pathname !== '/callback' || url.searchParams.get('state') !== request.state) return void res.writeHead(404).end()
      const code = url.searchParams.get('code')
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }).end(around!.page(!!code))
      end()
      if (code) resolve({ code, verifier: request.verifier, redirect, key: request.key })
      else reject(new Error(t('The sign-in was not completed in the browser.')))
    })
    // No browser opened: nothing can come back, so nothing is waited for.
    shell.openExternal(request.url).catch(() => waiting?.server === server && waiting.give(new Error(t('The browser could not be opened to sign in. Try again.'))))
  })
}

// ---- getting in

/** Adds what a sign-in got into as an environment, or gives the key to the one that is that server already. */
function addEnvironment(at: BotsAt, got: { url: string; key: string; serverId: string }, email: string | undefined): Environment {
  const listed = config.environments.find((e) => e.serverId === got.serverId) ?? config.environments.find((e) => e.signedIn?.place === placeId(at))
  const environment: Environment = {
    id: listed?.id ?? `remote-${Date.now().toString(36)}${crypto.randomBytes(2).toString('hex')}`,
    name: listed?.name ?? placeName(at),
    addresses: listed?.addresses.some((a) => a.url === got.url) ? listed.addresses : [...(listed?.addresses ?? []), { url: got.url, found: true }],
    token: got.key,
    enabled: true,
    serverId: got.serverId,
    person: at.person.name,
    signedIn: { place: placeId(at), ...(email ? { email } : {}), at: Date.now() },
  }
  config.environments = [...config.environments.filter((e) => e.id !== environment.id), environment]
  return environment
}

/**
 * Whether an environment that a sign-in added before is still good as it is: its computer answers
 * at an address the app has, and still knows this app's key (it says so without being sent the
 * key). One whose key was taken away is not, and neither is one that answers somewhere else now
 * with another server: those get in again. One that does not answer at all stays as it is, as any
 * environment that cannot be reached from here; when the service has a new address for it where
 * it does answer, and its key is still known there, that address is added to it.
 */
async function stillIn(environment: Environment, at: BotsAt): Promise<boolean> {
  const said = await Promise.all(ordered(environment.addresses).map((url) => probe(url, environment.token, environment.serverId)))
  if (said.some((answer) => answer.proven)) return true
  if (said.some((answer) => answer.answer === 'refused')) return false
  const there = await found(at, random)
  if (!there) return true
  const moved = await probe(there.url, environment.token, environment.serverId)
  if (!moved.proven) return false
  if (!environment.addresses.some((address) => address.url === there.url)) environment.addresses = [...environment.addresses, { url: there.url, found: true }]
  return true
}

let going: Promise<{ email?: string; places: SignedInPlace[] }> | null = null
/** Sign-ins are numbered as they start; `saved` is the one that last said what waits. */
let runs = 0
let saved = 0

/** Signs in, and adds every computer with bots of that account that can be reached from here. */
export function signIn(): Promise<{ email?: string; places: SignedInPlace[] }> {
  if (!SERVICE || !around) return Promise.reject(new Error(t('Signing in is not set up in this OpenKumi.')))
  const { changed, here } = around
  const run = ++runs
  const mine = (async () => {
    const service = await findService(SERVICE)
    const sign = await signedIn(service, await throughBrowser(service, () => run === runs))
    let places = await whereBotsAre(service, sign)
    // Someone who was invited a moment ago: their computer may not have made them yet.
    for (let tries = 0; tries < 4 && !places.length; tries++) {
      await sleep(3000)
      places = await whereBotsAre(service, sign)
    }
    const own = await here().catch(() => null)
    const found = await Promise.all(
      places.map(async (at): Promise<SignedInPlace> => {
        const place = { id: placeId(at), name: placeName(at), computer: at.computer.name, group: at.group.name }
        // This computer's own bots are the local environment already: the window shows them, whoever's they are.
        if (own && at.computer.key === own) return { ...place, state: 'here' }
        // Added by a sign-in before, and still let in there: it stays as it is. One whose key was taken away gets in again.
        const listed = config.environments.find((e) => e.signedIn?.place === place.id)
        // Unless it was removed in the window while it was asked: it is no longer there to open, and is got into like one that was never added.
        if (listed && (await stillIn(listed, at)) && config.environments.some((e) => e.id === listed.id)) return { ...place, name: listed.name, state: 'added', environment: listed.id }
        try {
          const got = await getIn(at, sign, device(), random)
          // It is waited for with what renews the asking where it is. A provider that gave none leaves nothing to wait with, and that is said of the computer.
          if (!got) return sign.refresh ? { ...place, state: 'waiting' } : { ...place, state: 'failed', error: t('{computer} cannot be reached from the network this computer is on. Sign in again when it is on the same network.', { computer: at.computer.name }) }
          return { ...place, state: 'added', environment: addEnvironment(at, got, sign.email).id }
        } catch (e) {
          return { ...place, state: 'failed', error: (e as Error).message }
        }
      }),
    )
    // The sign-in is kept only while something waits for it: what gets this app in there, and what renews the asking where it is. Never what the service takes.
    // Two sign-ins may be under way at once (started again in the window): the one started last has the say on what waits, whichever finishes last.
    const unreached = places.filter((at) => found.some((place) => place.id === placeId(at) && place.state === 'waiting'))
    if (run > saved) {
      saved = run
      if (unreached.length && sign.refresh) {
        config.connect = { service: SERVICE, refresh: sign.refresh, ...(sign.email ? { email: sign.email } : {}), at: Date.now(), waiting: unreached, id: sign.id, key: sign.key, expires: sign.expires }
        // The service was asked just now, for this sign-in.
        listed = { of: config.connect, at: Date.now() }
      } else delete config.connect
    }
    // With nothing else to look at, what was just added is shown at once.
    const first = found.find((place) => place.environment)?.environment
    if (first && !config.current) config.current = first
    changed()
    watch()
    return { ...(sign.email ? { email: sign.email } : {}), places: found }
  })()
  going = mine
  return mine.finally(() => going === mine && (going = null))
}

/** Stops waiting for a place. With none left, the sign-in is thrown away. */
export function forget(id: string) {
  const kept = config.connect
  if (!kept) return
  kept.waiting = kept.waiting.filter((at) => placeId(at) !== id)
  if (!kept.waiting.length) delete config.connect
  around?.changed()
}

// ---- the places that wait

let timer: ReturnType<typeof setInterval> | null = null
let looking = false
/** When the service was last asked where the bots of the sign-in that waits are, and which sign-in that was: their addresses change, and so may whose they are. */
let listed: { of: object; at: number } | null = null
/** It is asked afresh this often at least while nothing answers, and four times in the life of a sign-in that does not last that long. */
const ASKED_AGAIN = 6 * 60 * 60_000

/** Looks whether a place that waits can be reached now, and gets in where it can. */
async function look() {
  const kept = config.connect
  if (!SERVICE || !kept || looking || going) return
  looking = true
  /** Still the sign-in that waits: all of it may be forgotten, or another sign-in may take its place, while something is asked. */
  const still = () => config.connect === kept
  try {
    // What gets this app in has run out: there is nothing to wait with, and the person signs in again.
    if (Date.now() >= goodUntil(kept, kept.at)) return void drop()
    const there = (await Promise.all(kept.waiting.map(async (at) => ((await found(at, random)) ? at : null)))).filter((at) => at)
    // Nothing answers: asked again in a while. Every few hours the service is asked afresh all the same, since a computer's addresses change, and in time before what gets this app in runs out.
    const asked = listed?.of === kept ? listed.at : 0
    const again = Math.min(ASKED_AGAIN, (goodUntil(kept, kept.at) - kept.at) / 4)
    if (!still() || (!there.length && Date.now() - asked < again)) return
    let places: BotsAt[]
    try {
      const service = await findService(kept.service)
      const sign = await renewed(service, { refresh: kept.refresh })
      if (!still()) return
      // What renews it may be new each time, and then the one before is no longer taken.
      if (sign.refresh && sign.refresh !== kept.refresh) {
        kept.refresh = sign.refresh
        around?.changed()
      }
      places = await whereBotsAre(service, sign)
      listed = { of: kept, at: Date.now() }
    } catch (e) {
      // The provider no longer renews it: the sign-in was taken back, or ran out. Only the one that was asked about is thrown away.
      if (e instanceof SignInOver && still()) drop()
      return
    }
    if (!still()) return
    // As the service has them now; one that is no longer this account's is not waited for.
    kept.waiting = kept.waiting.flatMap((at) => places.filter((now) => placeId(now) === placeId(at)))
    for (const at of [...kept.waiting]) {
      // Forgotten while another was asked: it is not added after all.
      const waits = () => still() && kept.waiting.includes(at)
      if (!waits()) continue
      const got = await getIn(at, kept, device(), random).catch(() => null)
      if (!got || !waits()) continue
      addEnvironment(at, got, kept.email)
      kept.waiting = kept.waiting.filter((other) => other !== at)
    }
    if (still() && !kept.waiting.length) delete config.connect
    around?.changed()
  } finally {
    looking = false
    if (!config.connect) unwatch()
  }
}

function drop() {
  delete config.connect
  around?.changed()
}
function unwatch() {
  if (timer) clearInterval(timer)
  timer = null
}
/** Looks every minute while something waits. */
function watch() {
  if (!config.connect) return unwatch()
  timer ??= setInterval(() => void look(), CONNECT_LOOKS_EVERY)
}

/** Takes up what waited when the app was last open. Without the setting that names the service, nothing of it runs. */
export function startConnect(given: Around) {
  around = given
  // A sign-in is not kept for what never runs: one that waited for a service the setting no longer names is thrown away.
  if (config.connect && config.connect.service !== SERVICE) drop()
  if (!SERVICE) return
  watch()
  void look()
}
