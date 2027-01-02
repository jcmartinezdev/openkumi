// What was written on this device and the environment does not have yet, kept until it does: what is
// being written in each chat (drafts.ts) and the answers chosen on a bot's card (questions.ts).
// Unlike the copy of what an environment sent (copies.ts), which can be fetched again, this is
// nowhere else. So it lives in a place of its own, no clearing of a copy takes it along, and it goes
// only when it was sent, when its owner takes it out, or with its environment (removed, or unpaired).
//
// Each app brings that place: a table of SQLite on the phone, localStorage in the window. Both answer
// at once, so what is kept is there when a chat is first drawn, and is written before the app is
// left. Each entry belongs to an environment and has a key of its kind and where it was written:
//   draft/<place>      what is being written there
//   outbox/<place>     the messages sent from there that have not arrived yet (outbox.ts)
//   answers/<place>    what was answered on the card there
import { useSyncExternalStore } from 'react'
import { botById } from './bots'
import { currentLink, onEnvironmentChange, onState, stateNow } from './store'

/** Where an app keeps it: text under keys, each environment's apart. */
export interface Shelf {
  all(environment: string): [key: string, value: string][]
  /** Keeps an entry; null removes it. */
  set(environment: string, key: string, value: string | null): void
  /** Removes everything of an environment. */
  clear(environment: string): void
  /** The environments something is kept for. */
  environments(): string[]
}

/** How long a change waits to be written, for more of the same: a word or two as they are typed. */
const SOON = 300

let shelf: Shelf | null = null
/** What changed and is not written yet, and whose it is. Made into text only when it is written. */
const changes = new Map<string, () => unknown>()
let whose: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined

/** The app's place to keep it. Without one it lasts as long as the app runs. */
export const keepUnsent = (place: Shelf) => void (shelf = place)

// ---- whose it is, and where it was written

/**
 * What the environment being shown is called here. One on this computer goes by its database, which
 * stays with its person when they are renamed, and is known once it has answered. Null until then.
 */
export function environmentNow(): string | null {
  const shown = currentLink()
  if (!shown) return null
  if (!shown.local) return shown.id
  const { database } = stateNow()
  return database ? LOCAL + database : null
}
const LOCAL = 'db:'

/** Where something is written: a bot's conversation, whichever thread that is now; a thread of its own (a subagent's), by its id; or a channel. */
export const botPlace = (botId: string) => `bot:${botId}`
export const channelPlace = (channelId: string) => `channel:${channelId}`

/** Where a message that waits to be sent is changed: apart from what else is being written there. */
export const changePlace = (place: string) => `${place}${CHANGE}`
const CHANGE = '#change'
/** The place itself, of one where a message is changed. */
export const homeOf = (place: string) => (place.endsWith(CHANGE) ? place.slice(0, -CHANGE.length) : place)

/** The same place by the name it has now: a bot's id may have changed since (Bot.formerIds). */
export function placeNow(place: string): string {
  const id = place.startsWith('bot:') ? place.slice(4) : ''
  return id ? botPlace(botById(stateNow().bots, id)?.id ?? id) : place
}

const movers = new Set<(from: string, to: string | null) => void>()
/** `fn` is told when a bot's conversation goes by another name, its id having changed, and when it is gone with its bot (`to` is null). */
export const onPlaceMoved = (fn: (from: string, to: string | null) => void) => void movers.add(fn)
let known: readonly { id: string }[] = []
onState(({ loaded, bots }) => {
  // Nothing is shown, or not yet: no bot is gone by not being there.
  if (!loaded) return void (known = [])
  if (bots === known) return
  const were = known
  known = bots
  for (const { id } of were) {
    const now = botById(bots, id)
    if (now?.id !== id) movers.forEach((fn) => fn(botPlace(id), now ? botPlace(now.id) : null))
  }
})

// ---- writing it down

function later(key: string, make: () => unknown) {
  const environment = environmentNow()
  if (!shelf || !environment) return
  if (whose !== environment) saveUnsentNow()
  whose = environment
  changes.set(key, make)
  timer ??= setTimeout(saveUnsentNow, SOON)
}

/** Writes what changed now: the app calls it when it is being left. False when not all of it could be written. */
export function saveUnsentNow(): boolean {
  clearTimeout(timer)
  timer = undefined
  let written = true
  for (const [key, make] of changes) {
    try {
      const value = make()
      shelf?.set(whose!, key, value === null ? null : JSON.stringify(value))
    } catch {
      // No room for it, or no way to it: it lasts as long as the app runs.
      written = false
    }
  }
  changes.clear()
  return written
}

const kinds = new Set<{ forget(): void }>()

/** Removes everything kept for an environment, and what was about to be: it was removed, or this phone unpaired. */
export function forgetUnsent(environment: string) {
  if (whose === environment) changes.clear()
  if (environmentNow() === environment) kinds.forEach((kind) => kind.forget())
  try {
    shelf?.clear(environment)
  } catch {
    // Nothing can be reached there, now or later.
  }
}

/** Removes what is kept for environments on other computers that are no longer among these. */
export function keepOnlyUnsent(environments: string[]) {
  const gone = shelf?.environments().filter((id) => !id.startsWith(LOCAL) && !environments.includes(id)) ?? []
  gone.forEach(forgetUnsent)
}

// Another environment is about to be shown: what was written in this one is put down first.
onEnvironmentChange(() => {
  saveUnsentNow()
  kinds.forEach((kind) => kind.forget())
})

// ---- one kind of it

/** One kind of what is kept, by the place it was written in, for the environment being shown. */
export interface Remembered<T> {
  get(place: string): T | undefined
  /** Null takes it away. */
  set(place: string, value: T | null): void
  /** Everything of the kind. */
  all(): ReadonlyMap<string, T>
  /** `fn` is called after every change. */
  onChange(fn: () => void): () => void
}

/**
 * Keeps things of one kind (`kind` begins their keys). `save` says what is written of one, null for
 * nothing; `load` makes one from that again, null when it cannot. What `outlives` its place stays when the bot is deleted.
 */
export function remembered<T>(kind: string, { save, load, outlives = false }: { save: (value: T) => unknown; load: (saved: any, place: string) => T | null; outlives?: boolean }): Remembered<T> {
  const values = new Map<string, T>()
  const listeners = new Set<() => void>()
  /** The environment whose things are in `values`. */
  let of: string | null = null
  const changed = () => listeners.forEach((fn) => fn())

  /** Reads what is kept of the environment being shown, the first time something is asked of it. */
  const read = () => {
    const environment = environmentNow()
    if (environment === of) return
    if (of !== null) values.clear()
    of = environment
    if (!shelf || !environment) return
    let all: [string, string][] = []
    try {
      all = shelf.all(environment)
    } catch {
      // It cannot be read: nothing is kept, and the app works without it.
    }
    for (const [key, text] of all) {
      if (!key.startsWith(`${kind}/`)) continue
      const was = key.slice(kind.length + 1)
      const place = placeNow(was)
      if (values.has(place)) continue
      try {
        const value = load(JSON.parse(text), place)
        if (value === null) continue
        values.set(place, value)
        if (place !== was) (later(key, () => null), later(`${kind}/${place}`, () => save(value)))
      } catch {
        // Written by a version that wrote it another way: left as it is.
      }
    }
  }
  const put = (place: string, value: T | null) => {
    if (value === null) values.delete(place)
    else values.set(place, value)
    later(`${kind}/${place}`, () => (value === null ? null : save(value)))
  }

  kinds.add({
    forget() {
      values.clear()
      of = null
      // Once the environment that comes next is the one being shown.
      queueMicrotask(changed)
    },
  })
  onPlaceMoved((from, to) => {
    read()
    const value = values.get(from)
    if (value === undefined || (to === null && outlives)) return
    put(from, null)
    if (to !== null && !values.has(to)) put(to, value)
    changed()
  })

  return {
    get: (place) => (read(), values.get(place)),
    set: (place, value) => (read(), put(place, value), changed()),
    all: () => (read(), values),
    onChange: (fn) => (listeners.add(fn), () => void listeners.delete(fn)),
  }
}

/** What is kept of a kind at a place, drawn again when it changes. */
export const useRemembered = <T>(kept: Remembered<T>, place: string): T | undefined => useSyncExternalStore(kept.onChange, () => kept.get(place))
