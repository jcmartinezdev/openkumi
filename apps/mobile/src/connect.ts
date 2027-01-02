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
// is open. The sign-in is kept in the keychain only for that, with the key it was made for, until
// it runs out (the identity provider says when; 30 days at most), then thrown away.
import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import Constants from 'expo-constants'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import * as WebBrowser from 'expo-web-browser'
import { type BotsAt, type ConnectService, type DeviceKey, type SignIn, SignInOver, findService, found, getIn, goodUntil, placeId, placeName, renewed, signInRequest, signedIn, whereBotsAre } from '@openkumi/client/connect'
import { t } from '@openkumi/client/i18n'
import { ANDROID } from './platform'
import { keepSignedIn, keyLeft, sessionNow, settleKept } from './session'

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
 * - `waiting`: the computer picked is not on this network, and is looked for again, until the sign-in runs out (`until`);
 * - `in`: the phone has its key, and `open` shows its bots.
 */
export type Phase =
  | { at: 'idle' }
  | { at: 'working'; on: 'browser' | 'service' | 'computer' }
  | { at: 'none'; email?: string }
  | { at: 'choosing'; email?: string; places: { place: BotsAt; near: boolean }[] }
  | { at: 'waiting'; email?: string; place: BotsAt; until: number }
  | { at: 'in'; email?: string; place: BotsAt; open: () => void }

let state: { phase: Phase; error: string } = { phase: { at: 'idle' }, error: '' }
/** What was said with the phase that is shown, by whatever showed it. */
let said = ''
const listeners = new Set<() => void>()
const show = (phase: Phase, error = '') => {
  said = error
  tell(phase)
}
/**
 * Puts together what is shown: the phase, what was said with it, and after that what the keychain
 * is behind with (`owes`), for as long as it is. Called again whenever that may have changed, it
 * adds the sentence or takes it back, and leaves what was said with the phase as it is.
 */
function tell(phase: Phase = state.phase) {
  const error = [said, owes(phase)].filter((text, n, all) => text && all.indexOf(text) === n).join(' ')
  if (phase === state.phase && error === state.error) return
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
  /** Renews what the service is shown, for asking it where the computer is now. */
  refresh: string
  email?: string
  at: number
  waiting: BotsAt
  /** What gets the phone in at the computer: the ID token, the key it names, and when it runs out. */
  id: string
  key: DeviceKey
  expires: number
}
let kept: Kept | null = null
/** The keychain is behind what is held here: writing it did not work, and is tried again while the app is open (`look`). */
let behind = false
/** What is written to the keychain is written in the order it was asked for. */
let writing: Promise<void> = Promise.resolve()

/**
 * Keeps what waits, or with null throws it away: here at once, and in the keychain. Rejects when
 * the keychain did not take it. What is held here is then ahead of it, for this run of the app,
 * and the keychain is tried again: a sign-in is not said to be kept, or gone, on the strength of
 * a write that failed.
 */
function keep(next: Kept | null): Promise<void> {
  kept = next
  const write = () => (next ? SecureStore.setItemAsync(SAVED, JSON.stringify(next), { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }) : SecureStore.deleteItemAsync(SAVED))
  const mine = writing
    .catch(() => {})
    .then(write)
    .then(
      () => {
        behind = false
        tell()
      },
      (e) => {
        behind = true
        tell()
        throw e
      },
    )
  writing = mine
  return mine
}

/** Where things stand with nothing under way: waiting for a computer, or nothing at all. */
const rest = (): Phase => (kept ? { at: 'waiting', place: kept.waiting, until: goodUntil(kept, kept.at), ...(kept.email ? { email: kept.email } : {}) } : { at: 'idle' })

const unsaved = () => t('This phone could not save the sign-in just now. It goes on waiting while this app is open, and tries to save it again.')
const unthrown = () => t('This phone could not throw the sign-in away just now. It tries again while this app is open.')
/**
 * What the keychain is behind with, as it is said where it matters. Where a computer is waited
 * for: the keychain does not have the sign-in as it is held here (what renews it is new each time
 * it is used, and the one before may no longer be taken when the app is next opened). Where
 * nothing waits: it still has a sign-in that was thrown away here, or the key of one that was
 * given up while it was written (session.ts). '' when it is behind with nothing, and while
 * something is under way.
 */
function owes(phase: Phase): string {
  if (phase.at === 'waiting') return behind ? unsaved() : keyLeft() ? unthrown() : ''
  return phase.at === 'idle' && (behind || keyLeft()) ? unthrown() : ''
}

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

/**
 * The phone got in: its key is kept, and its bots are shown once the screen that says so has been
 * read. Not when this is no longer `wanted` by the time the key would be kept (forgotten, started
 * over, or paired with a code meanwhile): then nothing the phone has is changed.
 */
async function arrived(place: BotsAt, got: NonNullable<Awaited<ReturnType<typeof getIn>>>, email: string | undefined, wanted: () => boolean): Promise<boolean> {
  const open = await keepSignedIn(got, placeName(place), wanted)
  // Not kept. Where its key could not be taken out of the keychain again, that is said.
  if (!open) return (tell(), false)
  held = null
  // Nothing waits any more. That is not waited for: from the key being kept to its bots being shown nothing can come between, a Forget least of all. Were the keychain not to take it, it is told again (`look`).
  void keep(null).catch(() => {})
  const done = () => (show({ at: 'idle' }), open())
  if (watched) show({ at: 'in', place, open: done, ...(email ? { email } : {}) })
  else done()
  return true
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
    const sign = await signedIn(service, { code, verifier: request.verifier, redirect: BACK, key: request.key })
    let places = await whereBotsAre(service, sign)
    // Someone who was invited a moment ago: their computer may not have made them yet.
    for (let tries = 0; tries < 4 && !places.length; tries++) {
      await sleep(3000)
      places = await whereBotsAre(service, sign)
    }
    if (mine !== turn) return
    const email = sign.email ? { email: sign.email } : {}
    // With nowhere to get in, nothing of the sign-in is held on to.
    if (!places.length) return show({ at: 'none', ...email })
    held = { service, sign, at: Date.now() }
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
    const { sign } = held
    const got = await getIn(place, sign, device(), random)
    // Started over while the computer was asked: what is shown now is not this any more.
    if (mine !== turn) return
    // Paired with a code meanwhile, or being paired: the phone shows one computer, and that is it. Nothing of the sign-in is held on to, and signing in can be started again once the phone has no computer.
    if (sessionNow().server || (got && !(await arrived(place, got, sign.email, () => mine === turn)))) {
      if (mine !== turn) return
      held = null
      return show(rest())
    }
    if (got) return
    if (!sign.refresh) return show(back(), t('{computer} cannot be reached from the network this phone is on. Sign in again when it is on the same network.', { computer: place.computer.name }))
    held = null
    // Kept to wait with: what gets the phone in there, and what renews the asking where it is. Never what the service takes.
    // Were the keychain not to take it, that is said with it (`owes`), and it is written again at the next look.
    await keep({ service: CONNECT, refresh: sign.refresh, at: Date.now(), waiting: place, id: sign.id, key: sign.key, expires: sign.expires, ...(sign.email ? { email: sign.email } : {})}).catch(() => {})
    if (mine === turn) show(rest())
  } catch (e) {
    if (mine === turn) show(back(), (e as Error).message)
  }
}

// ---- the computer that waits

let looking = false
/** Looks whether the computer that waits answers now, and gets in when it does. `asked` says so when it does not. */
export async function look(asked = false) {
  // What the keychain did not take the last time is written again first: a sign-in that was forgotten here is not left in it, nor the key of one that was given up.
  if (behind) await keep(kept).catch(() => {})
  if (keyLeft()) await settleKept()
  tell()
  const waits = kept
  if (!waits || looking || state.phase.at === 'working') return
  // What the phone is paired with is not read yet, or cannot be while it is locked: nothing is looked for until it is known, and what waits stays.
  if (!sessionNow().ready) return
  // Paired with a code meanwhile: the phone shows one computer, and it has it.
  if (sessionNow().server) return void forgetWaiting()
  const mine = turn
  /**
   * Whether this is still what waits, and still wanted. While a computer is asked it may be
   * forgotten, a sign-in may be started afresh, or the phone may be paired with a code: what comes
   * back then changes nothing, and above all does not take the place of what the phone has now.
   */
  const still = () => turn === mine && kept?.at === waits.at && !sessionNow().server
  const computer = waits.waiting.computer.name
  const over = () => keep(null).then(() => {}, () => {}).then(() => show({ at: 'idle' }, t('The sign-in ran out before {computer} could be reached. Sign in again.', { computer })))
  looking = true
  try {
    // What gets the phone in has run out: there is nothing to wait with.
    if (Date.now() >= goodUntil(waits, waits.at)) return await over()
    // The service is not asked while nothing answers, except on request: the computer's addresses may have changed.
    if (!asked && !(await found(waits.waiting, random))) return
    const service = await findService(waits.service)
    const sign = await renewed(service, { refresh: waits.refresh })
    if (!still()) return
    // What renews it may be new each time, and then the one before is no longer taken. Were the keychain not to take the new one, it is written again the next time.
    if (sign.refresh && sign.refresh !== waits.refresh) await keep({ ...waits, refresh: sign.refresh }).catch(() => {})
    const place = (await whereBotsAre(service, sign)).find((now) => placeId(now) === placeId(waits.waiting))
    if (!still()) return
    // No longer this account's: there is nothing to wait for.
    if (!place) {
      await keep(null).catch(() => {})
      return show({ at: 'idle' }, t('{computer} no longer has bots of this account.', { computer }))
    }
    await keep({ ...kept!, waiting: place }).catch(() => {})
    const got = await getIn(place, waits, device(), random)
    if (!still()) return
    if (got) return await arrived(place, got, waits.email, still)
    if (asked) show(rest(), t('{computer} does not answer from the network this phone is on.', { computer }))
  } catch (e) {
    if (!still()) return
    // The provider no longer renews it: the sign-in was taken back, or ran out.
    if (e instanceof SignInOver) return await over()
    if (asked) show(rest(), (e as Error).message)
  } finally {
    looking = false
    // What renews the sign-in, or where the computer is now, was not taken by the keychain: said, after whatever else was, and written again at the next look.
    tell()
  }
}

/** Stops waiting, and throws the sign-in away. */
export async function forgetWaiting() {
  const mine = ++turn
  held = null
  // Were the keychain not to take that, it is said (`owes`), and tried again at the next look.
  await keep(null).catch(() => {})
  // Pressed twice, or signed in afresh, while the keychain was asked: what is shown by now is not written over.
  if (mine === turn) show({ at: 'idle' })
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
      if (!saved?.refresh || !saved.waiting?.computer?.key || saved.service !== CONNECT || typeof saved.id !== 'string' || !saved.key?.private || !Number.isFinite(saved.expires)) return
      // Forgotten, or signed in afresh, before the keychain answered: what it held is not taken up.
      if (kept || behind || turn) return
      kept = saved
      if (state.phase.at === 'idle') show(rest())
      void look()
    })
    .catch(() => {})
  setInterval(() => AppState.currentState === 'active' && void look(), 20_000)
  AppState.addEventListener('change', (now) => now === 'active' && void look())
}
