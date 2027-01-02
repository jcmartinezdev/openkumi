// Signing in to OpenKumi Connect on the phone, as another way in beside a pairing code: for someone
// who has an account there, or was invited. It is offered only in an app built with the service's
// address (EXPO_PUBLIC_OPENKUMI_CONNECT_URL); without one nothing of it is there.
//
// The person signs in at the identity provider in the phone's own sign-in sheet. The app then asks
// the service where that account's bots are, and gets in at the computer that has them
// (packages/client/src/connect.ts): the computer shows who it is first, checks the sign-in itself,
// and gives this phone a key, so from then on the phone is paired as a code would pair it. The phone
// shows one computer at a time, so someone with bots on several is asked which. A computer that is
// not on the phone's network waits: the phone gets in by itself the first time it is, while the app
// is open. The sign-in is kept in the keychain only for that, 30 days at most, then thrown away.
import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import Constants from 'expo-constants'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import * as WebBrowser from 'expo-web-browser'
import { type BotsAt, type ConnectService, KEPT_FOR, type SignIn, SignInOver, findService, found, getIn, placeId, placeName, renewed, signInRequest, signedIn, whereBotsAre } from '@openkumi/client/connect'
import { t } from '@openkumi/client/i18n'
import { ANDROID } from './platform'
import { keepSignedIn, sessionNow } from './session'

/** The service's address, as the app was built with it: https, or plain http on this device while working on it. '' when there is none. */
export const CONNECT = (() => {
  const given = (process.env.EXPO_PUBLIC_OPENKUMI_CONNECT_URL ?? '').trim().replace(/\/+$/, '')
  return /^https:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/i.test(given) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s?#]*)?$/i.test(given) ? given : ''
})()

/** Where the sign-in sheet comes back to: the identity provider takes this address and no other from a phone. */
const BACK = 'openkumi://connect/callback'
const random = (bytes: number) => Crypto.getRandomBytes(bytes)
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
/** What a computer lists this phone as. */
const device = () => Constants.deviceName ?? (ANDROID ? 'Android' : 'iPhone')

/**
 * How signing in stands:
 * - `idle`: nothing is under way;
 * - `working`: the sign-in sheet is open, the service is asked, or a computer is;
 * - `none`: signed in, and no computer has bots of that account;
 * - `choosing`: bots on several computers, of which the phone shows one (`near`: it answers from here);
 * - `waiting`: the computer picked is not on this network, and is looked for again;
 * - `in`: the phone has its key, and `open` shows its bots.
 */
export type Phase =
  | { at: 'idle' }
  | { at: 'working'; on: 'browser' | 'service' | 'computer' }
  | { at: 'none'; email?: string }
  | { at: 'choosing'; email?: string; places: { place: BotsAt; near: boolean }[] }
  | { at: 'waiting'; email?: string; place: BotsAt }
  | { at: 'in'; email?: string; place: BotsAt; open: () => void }

let state: { phase: Phase; error: string } = { phase: { at: 'idle' }, error: '' }
const listeners = new Set<() => void>()
const show = (phase: Phase, error = '') => {
  state = { phase, error }
  listeners.forEach((fn) => fn())
}
export const useSigningIn = () => useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), () => state)

/** The sign-in of this run of the app, while a computer is still to be picked. */
let held: { service: ConnectService; sign: SignIn; at: number } | null = null

// ---- what waits, kept in the keychain

const SAVED = 'openkumi.connect'
interface Kept {
  service: string
  refresh: string
  email?: string
  at: number
  waiting: BotsAt
}
let kept: Kept | null = null
const keep = async (next: Kept | null) => {
  kept = next
  await (next ? SecureStore.setItemAsync(SAVED, JSON.stringify(next), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }) : SecureStore.deleteItemAsync(SAVED)).catch(() => {})
}

/** Where things stand with nothing under way: waiting for a computer, or nothing at all. */
const rest = (): Phase => (kept ? { at: 'waiting', place: kept.waiting, ...(kept.email ? { email: kept.email } : {}) } : { at: 'idle' })

/** The screen that shows how signing in goes is open: what gets in while it is says so there first. */
let watched = 0
export function watching() {
  watched++
  return () => {
    watched--
    // Left with the key in hand: the bots are shown all the same.
    if (state.phase.at === 'in') state.phase.open()
  }
}

/** The phone got in: its key is kept, and its bots are shown once the screen that says so has been read. */
async function arrived(place: BotsAt, got: NonNullable<Awaited<ReturnType<typeof getIn>>>, email?: string) {
  const open = await keepSignedIn(got, placeName(place))
  held = null
  await keep(null)
  const done = () => (show({ at: 'idle' }), open())
  if (watched) show({ at: 'in', place, open: done, ...(email ? { email } : {}) })
  else done()
}

// ---- signing in

/** What the sign-in sheet came back with. */
const part = (url: string, name: string) => {
  const found = new RegExp(`[?&]${name}=([^&#]*)`).exec(url)?.[1]
  return found ? decodeURIComponent(found.replace(/\+/g, ' ')) : ''
}

let turn = 0

/** Opens the phone's sign-in sheet, then finds where the account's bots are. */
export async function start() {
  if (!CONNECT || state.phase.at === 'working') return
  const mine = ++turn
  show({ at: 'working', on: 'service' })
  try {
    const service = await findService(CONNECT)
    const request = signInRequest(service, BACK, random)
    show({ at: 'working', on: 'browser' })
    const result = await WebBrowser.openAuthSessionAsync(request.url, BACK)
    if (mine !== turn) return
    // Closed by the person: nothing happened.
    if (result.type !== 'success') return show(rest())
    const code = part(result.url, 'code')
    if (!code || part(result.url, 'state') !== request.state) throw new Error(t('The sign-in was not completed in the browser.'))
    show({ at: 'working', on: 'service' })
    const sign = await signedIn(service, { code, verifier: request.verifier, redirect: BACK })
    let places = await whereBotsAre(service, sign)
    // Someone who was invited a moment ago: their computer may not have made them yet.
    for (let tries = 0; tries < 4 && !places.length; tries++) {
      await sleep(3000)
      places = await whereBotsAre(service, sign)
    }
    if (mine !== turn) return
    held = { service, sign, at: Date.now() }
    const email = sign.email ? { email: sign.email } : {}
    if (!places.length) return show({ at: 'none', ...email })
    if (places.length === 1) return await choose(places[0])
    const near = await Promise.all(places.map(async (place) => ({ place, near: !!(await found(place, random)) })))
    if (mine === turn) show({ at: 'choosing', places: near, ...email })
  } catch (e) {
    if (mine === turn) show(rest(), (e as Error).message)
  }
}

/** Gets in at one of the places the account has bots; one that does not answer from here waits. */
export async function choose(place: BotsAt) {
  if (!held) return
  const mine = ++turn
  // Where to go back to when it does not work: the list it was picked from, if there was one.
  const back = (): Phase => (state.phase.at === 'choosing' ? state.phase : before.at === 'choosing' ? before : rest())
  const before = state.phase
  show({ at: 'working', on: 'computer' })
  try {
    // A sign-in that has been held a while is made fresh first: what a computer is shown works for minutes.
    if (held.sign.refresh && Date.now() - held.at > 4 * 60_000) held = { ...held, sign: await renewed(held.service, held.sign), at: Date.now() }
    const { sign } = held
    const got = await getIn(place, sign, device(), random)
    if (mine !== turn) return
    if (got) return await arrived(place, got, sign.email)
    if (!sign.refresh) return show(back(), t('{computer} cannot be reached from the network this phone is on. Sign in again when it is on the same network.', { computer: place.computer.name }))
    await keep({ service: CONNECT, refresh: sign.refresh, at: Date.now(), waiting: place, ...(sign.email ? { email: sign.email } : {}) })
    held = null
    show({ at: 'waiting', place, ...(sign.email ? { email: sign.email } : {}) })
  } catch (e) {
    if (mine === turn) show(back(), (e as Error).message)
  }
}

// ---- the computer that waits

let looking = false
/** Looks whether the computer that waits answers now, and gets in when it does. `asked` says so when it does not. */
export async function look(asked = false) {
  const waits = kept
  if (!waits || looking || state.phase.at === 'working') return
  // Paired with a code meanwhile: the phone shows one computer, and it has it.
  if (sessionNow().server) return void forgetWaiting()
  /** Whether this is still what waits: it may be forgotten, or signed in afresh, while a computer is asked. */
  const still = () => kept?.at === waits.at
  const computer = waits.waiting.computer.name
  looking = true
  try {
    if (Date.now() - waits.at > KEPT_FOR) {
      await keep(null)
      return show({ at: 'idle' }, t('The sign-in was kept for 30 days and has been thrown away. Sign in again.'))
    }
    // The service is not asked while nothing answers, except on request: the computer's addresses may have changed.
    if (!asked && !(await found(waits.waiting, random))) return
    const service = await findService(waits.service)
    const sign = await renewed(service, { access: '', refresh: waits.refresh, email: waits.email })
    if (!still()) return
    // What renews it may be new each time, and then the one before is no longer taken.
    if (sign.refresh && sign.refresh !== waits.refresh) await keep({ ...waits, refresh: sign.refresh })
    const place = (await whereBotsAre(service, sign)).find((now) => placeId(now) === placeId(waits.waiting))
    if (!still()) return
    // No longer this account's: there is nothing to wait for.
    if (!place) {
      await keep(null)
      return show({ at: 'idle' }, t('{computer} no longer has bots of this account.', { computer }))
    }
    await keep({ ...kept!, waiting: place })
    const got = await getIn(place, sign, device(), random)
    if (!still()) return
    if (got) return await arrived(place, got, sign.email)
    if (asked) show(rest(), t('{computer} does not answer from the network this phone is on.', { computer }))
  } catch (e) {
    if (!still()) return
    // The provider no longer renews it: there is nothing to wait with.
    if (e instanceof SignInOver) {
      await keep(null)
      return show({ at: 'idle' }, t('The sign-in ran out before {computer} could be reached. Sign in again.', { computer }))
    }
    if (asked) show(rest(), (e as Error).message)
  } finally {
    looking = false
  }
}

/** Stops waiting, and throws the sign-in away. */
export async function forgetWaiting() {
  turn++
  held = null
  await keep(null)
  show({ at: 'idle' })
}

/** Back to the start, from a list of computers or from none. */
export function startOver() {
  turn++
  held = null
  show(rest())
}

// What waited when the app was last open is taken up again, and looked for while the app is in front.
if (CONNECT) {
  void SecureStore.getItemAsync(SAVED)
    .then((text) => {
      const saved = JSON.parse(text ?? 'null') as Kept | null
      if (!saved?.refresh || !saved.waiting?.computer?.key || saved.service !== CONNECT) return
      kept = saved
      if (state.phase.at === 'idle') show(rest())
      void look()
    })
    .catch(() => {})
  setInterval(() => AppState.currentState === 'active' && void look(), 20_000)
  AppState.addEventListener('change', (now) => now === 'active' && void look())
}
