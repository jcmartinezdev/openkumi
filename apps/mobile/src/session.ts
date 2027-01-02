// The server this phone is paired with, and the connection to it. The key the server gave this
// phone is kept in the phone's keychain, with the addresses the server can be reached at: on the
// home network, on Tailscale, or ones put in by hand. The connection and the state kept from it
// are the same code the desktop app uses (packages/client); here the connection runs where the app does.
import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import Constants from 'expo-constants'
import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { type SavedAddress, checkNew, ordered, refusal, useRandom, withFound } from '@openkumi/client/addresses'
import { type Picture, createConnection } from '@openkumi/client/connection'
import { forgetCopy, keepCopies, saveCopyNow } from '@openkumi/client/copies'
import { pair, parseAddress } from '@openkumi/client/pair'
import { forgetUnsent, saveUnsentNow } from '@openkumi/client/unsent'
import { type State, follow, onLearn, onState, receive, recheck, send, stateNow, useApp, useStore, useTransport } from '@openkumi/client/store'
import { ANDROID } from './platform'
import { shelf } from './shelf'
import { removeAllKept, startUnsent } from './unsent'
import { t } from '@openkumi/client/i18n'

export interface Server {
  name: string
  /** Where it can be reached, tried in the order `ordered` gives. */
  addresses: SavedAddress[]
  key: string
  /** The server's own id, once known: another server answering at one of the addresses is not it. */
  serverId?: string
  /** Kept the way a locked phone can read it too (`KEPT`). What an earlier version saved is not, until it is saved again. */
  open?: true
}

useRandom(() => Crypto.getRandomBytes(16))

/** The server's first address, as the phone shows it when it has no name of its own. */
export const hostOf = (server: Server) => new URL(ordered(server.addresses)[0]).host

const SAVED = 'openkumi.server'
// In a car the app shows while the phone is locked in a pocket, so what it needs to reach the
// server can be read from when the phone was first unlocked after it was switched on, rather than
// only while it is unlocked.
const KEPT = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }
/** What the store calls the paired server; its copy on the phone is kept under this name. */
const PAIRED = 'paired'

// A copy of what the server sent is kept on the phone, to show at once next time and while the
// server cannot be reached. It is written when the app goes to the background, which iOS may
// end it from, rather than within the next few seconds.
keepCopies(shelf)
// What is written here and not sent is kept too, apart from that copy (src/unsent.ts).
startUnsent()
AppState.addEventListener('change', (now) => {
  // Before the copy, which takes longer: iOS may not wait for it.
  if (now !== 'active') saveUnsentNow()
  if (now === 'background') void saveCopyNow()
})
let server: Server | null = null
/** False until the keychain has been read, so the first screen is not drawn on a guess. */
let ready = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((fn) => fn())
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn))
/** `locked`: the keychain could not be read because the phone is locked, so whether there is a server is not known yet. */
let snapshot: { server: Server | null; ready: boolean; locked: boolean } = { server, ready, locked: false }
const set = (next: Server | null) => {
  server = next
  ready = true
  snapshot = { server, ready, locked: false }
  // The store shows this server from now on, or nothing.
  follow(next && { id: PAIRED, name: next.name, addresses: ordered(next.addresses), token: next.key, local: false, serverId: next.serverId })
  changed()
}

/**
 * A sign-in's key was given up while it was written, and the keychain did not take it out again:
 * it still has a key the phone does not go by (`settleKept`). Whatever the keychain takes for the
 * server after that is there in that key's place, so nothing is owed from then on.
 */
let owed = false

/**
 * What is written to the keychain for the server is written in the order it was asked for, each
 * once the one before is done: a pairing, a sign-in that got in and one that is taken out again
 * never land the other way round.
 */
let writing: Promise<unknown> = Promise.resolve()
function inTurn<T>(write: () => Promise<T>): Promise<T> {
  const mine = writing
    .catch(() => {})
    .then(write)
    .then((done) => ((owed = false), done))
  writing = mine
  return mine
}
const write = (kept: Server) => inTurn(() => SecureStore.setItemAsync(SAVED, JSON.stringify(kept), KEPT))

/** Keeps a change to the server in the keychain, and shows it. */
async function keep(next: Server) {
  const kept: Server = { ...next, open: true }
  await write(kept)
  set(kept)
}

// What the connection learns about the server is kept with it: its id, and where else it can be
// reached, for when the address in use stops answering (away from home, say).
onLearn((_, learned) => {
  if (!server) return
  const next = { ...server, serverId: server.serverId ?? learned.serverId, addresses: learned.addresses ? withFound(server.addresses, learned.addresses) : server.addresses }
  if (JSON.stringify(next) !== JSON.stringify(server)) void keep(next)
})

// Back in the app, the addresses are asked again: the phone may have left home, or come back.
// And a keychain that was locked when the app started (in a car) can be read by now.
AppState.addEventListener('change', (now) => now === 'active' && (recheck(), void restore()))

export const useSession = () => useSyncExternalStore(subscribe, () => snapshot)
/** The same outside of any view (a car's screen). */
export const sessionNow = () => snapshot
export const onSession = subscribe

/**
 * What `look` finds in what the phone holds of its computer, for what is asked of the app while it
 * may only be starting (a bot tapped in a car, a widget): once the phone has read which computer it
 * is paired with, and has its copy of it or the computer itself. `look` says undefined to wait for
 * more. Undefined when there is no computer, or after ten seconds.
 */
export function known<T>(look: (state: State) => T | undefined): Promise<T | undefined> {
  const now = (): { found?: T } | undefined => {
    const { server, ready, locked } = snapshot
    if (locked || (ready && !server)) return {}
    const state = stateNow()
    const found = ready && state.loaded ? look(state) : undefined
    return found === undefined ? undefined : { found }
  }
  const first = now()
  if (first) return Promise.resolve(first.found)
  return new Promise((resolve) => {
    const done = (found?: T) => {
      clearTimeout(late)
      stops.forEach((stop) => stop())
      resolve(found)
    }
    const again = () => {
      const answer = now()
      if (answer) done(answer.found)
    }
    const stops = [onSession(again), onState(again)]
    const late = setTimeout(done, 10_000)
  })
}

/** How the connection to the server stands, in a few words and in one, and whether that is good. */
export function useServerStatus(): { text: string; word: string; ok: boolean } {
  const connected = useStore((s) => s.connected)
  const loaded = useStore((s) => s.loaded)
  const refused = useStore((s) => s.refused)
  const outdated = useStore((s) => s.outdated)
  const newer = useStore((s) => s.newer)
  const failures = useStore((s) => s.failures)
  const version = useStore((s) => s.about.version)
  if (refused) return { text: t('No longer lets this phone in'), word: t('Refused'), ok: false }
  if (outdated) return { text: t('Runs an older OpenKumi'), word: t('Needs update'), ok: false }
  if (newer) return { text: t('Runs a newer OpenKumi than this app'), word: t('Update the app'), ok: false }
  if (connected) return { text: version ? t('Connected · OpenKumi {version}', { version }) : t('Connected'), word: t('Connected'), ok: true }
  if (failures >= 2) return { text: t('Cannot be reached. Still trying…'), word: t('Unreachable'), ok: false }
  const word = loaded ? t('Reconnecting…') : t('Connecting…')
  return { text: word, word, ok: false }
}

// ---- pictures of a bot's browser: handed to every screen watching that tab (the chat's floating
// view and the browser screen can watch the same one). The server is asked for them while anyone watches.

const watchers = new Map<string, { fns: Set<(picture: Picture) => void>; last: Picture | null }>()
export function watch(botId: string, tabId: string, fn: (picture: Picture) => void) {
  const key = `${botId}:${tabId}`
  let watching = watchers.get(key)
  if (!watching) {
    watchers.set(key, (watching = { fns: new Set(), last: null }))
    send({ type: 'browser.subscribe', botId, tabId })
  }
  const mine = watching
  mine.fns.add(fn)
  // One who joins starts from the picture there is: a page that is not changing sends no new one.
  if (mine.last) fn(mine.last)
  return () => {
    mine.fns.delete(fn)
    if (mine.fns.size || watchers.get(key) !== mine) return
    watchers.delete(key)
    send({ type: 'browser.unsubscribe', botId, tabId })
  }
}

// Which app this is, for the server to count: the phone app, its version and what it runs on.
useApp({ app: ANDROID ? 'android' : 'iphone', version: Constants.expoConfig?.version ?? '', os: ANDROID ? 'android' : 'ios' })

useTransport(
  createConnection(receive, (picture) => {
    const watching = watchers.get(picture.key)
    if (!watching) return
    watching.last = picture
    watching.fns.forEach((fn) => fn(picture))
  }),
)

let reading = false
/** Reads the paired server from the keychain, once, when the app starts. */
export async function restore() {
  if (ready || reading) return
  reading = true
  let text: string | null
  try {
    text = await SecureStore.getItemAsync(SAVED)
  } catch (e: any) {
    // The keychain does not open because the phone is locked, and what an earlier version saved can
    // only be read unlocked. That is not the same as nothing being saved, so the app does not ask
    // to be paired: it waits, and reads again when it is looked at. Anything else that goes wrong
    // with the keychain is as it was: nothing can be read, and the app asks to be paired.
    if (/interaction is not allowed/i.test(String(e?.message ?? e))) {
      if (!snapshot.locked) {
        snapshot = { ...snapshot, locked: true }
        changed()
      }
      return
    }
    text = null
  } finally {
    reading = false
  }
  // Read while a pairing was being made: that one stands.
  if (ready) return
  let saved: (Server & { url?: string }) | null = null
  try {
    saved = JSON.parse(text ?? 'null')
  } catch {
    // What is saved cannot be made out: the app asks to be paired.
  }
  // An earlier version kept a single address.
  const { url, ...rest } = saved ?? ({} as Partial<Server & { url: string }>)
  // An earlier version could keep the same address twice; one is enough.
  const addresses = (rest.addresses ?? (url ? [{ url }] : [])).filter((a, i, all) => all.findIndex((b) => b.url === a.url) === i)
  const found: Server | null = addresses.length && rest.key && rest.name ? { ...rest, name: rest.name, key: rest.key, addresses, open: true } : null
  set(found)
  // What an earlier version saved is saved again the way a locked phone can read it, once.
  if (found && !rest.open) void write(found).catch(() => {})
}

/** Throws away what was written here for the paired server and not sent, with its files. */
function forgetWritten() {
  forgetUnsent(PAIRED)
  try {
    removeAllKept()
  } catch {
    // What could not be removed is in the app's own folder, which goes with the app.
  }
}

/** A pairing with a code has its key and is being kept: it is what the phone has from here on, whatever else arrives meanwhile (`keepSignedIn`). */
let pairing = 0

/** Pairs this phone with a server, using the code its owner's computer shows, and remembers it. */
export async function pairWith(address: string, code: string, phone: string) {
  const url = parseAddress(address)
  const refused = refusal(url)
  if (refused) throw new Error(refused)
  const { key, serverId, called } = await pair(url, code, phone, () => Crypto.getRandomBytes(16))
  pairing++
  try {
    // Pairing again with the same server keeps its name and the addresses it had, and what is unsent; another server's goes.
    const again = server && serverId && server.serverId === serverId ? server : null
    if (!again) {
      await forgetCopy(PAIRED)
      forgetWritten()
    }
    // Called what it was called before, or what the server says it is: the computer it is on, and whose it is there.
    await keep({ name: again?.name ?? called ?? new URL(url).host, addresses: [...(again?.addresses.filter((a) => a.url !== url) ?? []), { url }], key, serverId })
  } finally {
    pairing--
  }
}

/** Whether the keychain still has a sign-in's key that was given up (`settleKept`). */
export const keyLeft = () => owed

/**
 * Takes a sign-in's key that was given up while it was written out of the keychain again, in its
 * turn after whatever was asked before it: what the phone is paired with by then is what the
 * keychain keeps, and nothing when that is nothing. Until the keychain has taken that, it is
 * owed, and this is called again while the app is open (src/connect.ts): a sign-in that was
 * forgotten is not what the phone finds itself paired with the next time the app is opened. True
 * when nothing is owed.
 *
 * Whether it is still owed is looked at when its turn comes. What the keychain took meanwhile is
 * left as it is: a pairing with a code, or the key of a sign-in made since, which the phone does
 * not go by until its bots are shown and which is not to be taken out in the other's place.
 */
export async function settleKept(): Promise<boolean> {
  if (!owed) return true
  try {
    await inTurn(() => (!owed ? Promise.resolve() : server ? SecureStore.setItemAsync(SAVED, JSON.stringify(server), KEPT) : SecureStore.deleteItemAsync(SAVED)))
  } catch {
    // Tried again.
  }
  return !owed
}

/**
 * Remembers the server this phone got into by signing in to OpenKumi Connect (src/connect.ts),
 * which gave it a key of its own as pairing does. It is kept at once; its bots are shown from when
 * what this gives back is called, so that the screen that says it worked comes first.
 *
 * Getting in takes a while, and the phone shows one computer: were it paired with a code
 * meanwhile, or is this no longer wanted (`wanted`: the wait was forgotten, or a sign-in started
 * afresh), nothing the phone has is touched, and this gives null. Neither is it while the phone
 * does not yet know what it is paired with. That is looked at before anything is thrown away, and
 * again once the key is written, which is then taken out again.
 */
export async function keepSignedIn(got: { url: string; key: string; serverId: string; called?: string }, name: string, wanted: () => boolean = () => true): Promise<(() => void) | null> {
  // Until the keychain was read (it cannot be while the phone is locked), no server here does not mean the phone has none. Nor does it while a pairing with a code is being kept.
  const still = () => ready && !server && !pairing && wanted()
  if (!still()) return null
  await forgetCopy(PAIRED)
  if (!still()) return null
  forgetWritten()
  const kept: Server = { name: got.called ?? name, addresses: [{ url: got.url }], key: got.key, serverId: got.serverId, open: true }
  await write(kept)
  if (!still()) {
    // Taken out again. Were the keychain not to take that, it is owed, and tried again (`settleKept`).
    owed = true
    await settleKept()
    return null
  }
  // A pairing made before its bots are shown stands, too.
  return () => void (server || set(kept))
}

/** What the phone calls the server. Empty goes back to its address. */
export async function rename(name: string) {
  if (!server) return
  await keep({ ...server, name: name.trim() || hostOf(server) })
}

/**
 * Adds an address the server can be reached at, once whatever answers there has shown it is the
 * server (or nothing answers yet: it is sent the key only once it has). Says whether it answered.
 */
export async function addAddress(address: string): Promise<{ checked: boolean }> {
  if (!server) throw new Error(t('This phone is not paired.'))
  const url = parseAddress(address)
  if (server.addresses.some((a) => a.url === url)) return { checked: true }
  const { checked, serverId } = await checkNew(url, server.key, server)
  // Asking takes a moment, in which it may have been added already.
  if (!server) throw new Error(t('This phone is not paired.'))
  if (server.addresses.some((a) => a.url === url)) return { checked }
  await keep({ ...server, serverId: server.serverId ?? serverId, addresses: [...server.addresses, { url }] })
  return { checked }
}

/** Forgets an address put in by hand. The server's own stay while it reports them. */
export async function removeAddress(url: string) {
  if (!server || server.addresses.length === 1) return
  await keep({ ...server, addresses: server.addresses.filter((a) => a.url !== url || a.found) })
}

/** Forgets the server. (The server still lists this phone until it is removed there.) */
export async function forget() {
  await inTurn(() => SecureStore.deleteItemAsync(SAVED))
  set(null)
  forgetWritten()
  await forgetCopy(PAIRED)
}
