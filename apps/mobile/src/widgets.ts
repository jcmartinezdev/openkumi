// The app's widgets on the Home Screen and the Lock Screen (modules/widgets, and on Android
// modules/widgets-android), from the app's side.
// They ask the computer themselves, with the app closed. The app hands them how to reach it and what
// the bots look like, has them drawn anew when it sees something change while it is open, and does
// what a tap on one asks for. It runs from when the app starts (index.js).
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import { clearInitialURL } from 'expo-linking'
import { usePathname, useRouter, useSegments } from 'expo-router'
import { ordered, patienceFor, refusal } from '@openkumi/client/addresses'
import { botColor } from '@openkumi/client/artifacts'
import { botById } from '@openkumi/client/bots'
import { callingNow } from '@openkumi/client/calls'
import { language, locale } from '@openkumi/client/i18n'
import { type State, onState, stateNow } from '@openkumi/client/store'
import { type Tap, allowed, faceOf, tapOf, widgetNews } from '@openkumi/client/widgets'
import { widgets } from '../modules/widgets'
import { linkDone } from '../modules/widgets-android'
import { botPicture } from './botPicture'
import { startCall } from './calls'
import { known, onSession, sessionNow } from './session'

// ---- what they are handed

/** One thing after the other: a bot's picture is not to land after the computer it is of was forgotten. */
let queue: Promise<unknown> = Promise.resolve()
const next = (fn: () => Promise<unknown>) => (queue = queue.then(fn).catch(() => {}))

/** What a widget's tap comes with, for the computer the phone is paired with now. */
let pass = ''
/** What was handed over last, so that it is only handed over when it changed. */
let handed: string | undefined
/** The bots the widgets have pictures of, each with what they were drawn from. Not read yet, or of a computer that was left: null. */
let drawn: Record<string, string> | null = null

function handServer() {
  const { server, ready } = sessionNow()
  if (!widgets || !ready) return
  const { forget, pair } = widgets
  const now = server && {
    key: server.key,
    serverId: server.serverId,
    addresses: ordered(server.addresses).filter((url) => !refusal(url)).map((url) => ({ url, patience: patienceFor(url) / 1000 })),
    language: language(),
    // The one the app itself writes in, which in English is the phone's (`locale`), by its name.
    locale: new Intl.NumberFormat(locale()).resolvedOptions().locale,
  }
  const text = JSON.stringify(now)
  if (text === handed) return
  handed = text
  // Paired with anew, even with the same computer: its bots are drawn again, though none of them changed.
  news = ''
  if (!now) {
    // At once, whatever is waiting its turn: they are not to reach the computer any more, nor is one
    // more bot drawn. Once more in turn, for what was on its way.
    pass = ''
    void forget().catch(() => {})
  }
  void next(async () => {
    // Left since, or another: that has its own turn.
    if (text !== handed) return
    drawn = null
    pass = now ? await pair(now) : (await forget(), '')
  })
  handBots()
}

/** As many pixels as the largest place a picture goes, and as Skia draws it well: the phone makes it smaller. */
const FACE = 396

/** Draws the bots that changed, or are new, and takes away the ones that are gone. One at a time, with room in between for the app. */
function handBots() {
  void next(async () => {
    const { bots, connected } = stateNow()
    if (!widgets || !connected || !pass) return
    const have = (drawn ??= await widgets.drawn())
    for (const bot of bots) {
      if (!pass) return
      const label = faceOf(bot)
      if (have[bot.id] === label) continue
      const head = botPicture('head', bot.look, FACE)
      const whole = botPicture('whole', bot.look, FACE)
      if (!head || !whole) continue
      await widgets.draw(bot.id, label, botColor(bot.look), bot.emoji, head, whole)
      have[bot.id] = label
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    for (const id of Object.keys(have)) {
      if (bots.some((bot) => bot.id === id)) continue
      await widgets.erase(id)
      delete have[id]
    }
  })
}

// ---- having them drawn anew

/** At most this often while the app is open: a page may be refreshed again and again, and nobody looks at a widget behind the app. */
const EVERY = 20_000
let news = ''
let reloaded = 0
let waiting: ReturnType<typeof setTimeout> | undefined

function reload() {
  clearTimeout(waiting)
  waiting = undefined
  reloaded = Date.now()
  // After the pictures on their way.
  void next(async () => widgets?.reload())
}

let before: { bots: unknown; artifacts: unknown; automations: unknown; settings: unknown; connected: boolean } | undefined
function look() {
  const { bots, artifacts, automations, settings, connected } = stateNow()
  // What the app holds changes many times a second while a bot writes. These rarely do.
  if (before && before.bots === bots && before.artifacts === artifacts && before.automations === automations && before.settings === settings && before.connected === connected) return
  before = { bots, artifacts, automations, settings, connected }
  if (!connected) return
  const now = widgetNews({ bots, artifacts, automations, settings })
  if (now === news) return
  news = now
  handBots()
  if (!waiting) waiting = setTimeout(reload, Math.max(500, reloaded + EVERY - Date.now()))
}

// ---- what is tapped on them

interface Tapped {
  tap: Tap
  /** From the app's own control, rather than by a link. */
  ours: boolean
}
/** A tap the app has not done yet: it may only be starting, and not know its computer. */
let tapped: Tapped | null = null
/** The last tap there was, done or not, and when. */
let last: { of: Tapped | null; at: number } = { of: null, at: 0 }
/** Whether a tap is what brought the app back: it is not to start over then, which would lose what was tapped (src/appUpdates.ts). */
export const justTapped = () => Date.now() - last.at < 5_000
const watchers = new Set<() => void>()
const watch = (fn: () => void) => (watchers.add(fn), () => void watchers.delete(fn))
function setTapped(next: Tapped | null) {
  tapped = next
  if (next) last = { of: next, at: Date.now() }
  watchers.forEach((fn) => fn())
}

/** Whether a link the app was opened with is a widget's, which is done here rather than gone to (app/+native-intent.ts). */
export function takeLink(link: string): boolean {
  const tap = tapOf(link)
  if (!tap) return false
  // The phone keeps the last link for the app to start with, and it starts over by itself too (another
  // language, an update): what was tapped once would be done again, up to calling a bot.
  clearInitialURL()
  linkDone()
  setTapped({ tap, ours: false })
  return true
}

/** The call button in Control Center, or on the Lock Screen: the main assistant is called. */
function takeControl() {
  const at = widgets?.taken()
  // One from longer ago is not made up for: the app was opened for something else since.
  if (at && Date.now() / 1000 - at < 60) setTapped({ tap: { kind: 'call', id: '', pass: '' }, ours: true })
}

/** Does what was tapped, once the app knows its computer. Belongs in the app's outermost screen. */
export function useWidgetTaps() {
  const router = useRouter()
  // Where the app is by the time there is something to open, which can be seconds after the tap.
  const at = useRef({ pathname: '', segments: [] as string[] })
  at.current = { pathname: usePathname(), segments: useSegments() }
  const wanted = useSyncExternalStore(watch, () => tapped)

  useEffect(() => {
    if (!wanted) return
    const { tap } = wanted
    const go = (path: string, open: () => void) => {
      const { pathname, segments } = at.current
      if (decodeURIComponent(pathname) === path) return
      // A sheet over the screen goes first: what is opened over one opens inside it.
      if (isSheet(segments) && router.canDismiss()) router.dismiss()
      open()
    }
    const chat = (id: string) => go(`/chat/bot:${id}`, () => router.push({ pathname: '/chat/[id]', params: { id: `bot:${id}` } }))
    // Whether something else was tapped while this one waited: that counts, then, and this no more.
    const over = () => last.of !== wanted
    void (async () => {
      const paired = await known(() => true)
      if (over()) return
      setTapped(null)
      if (!paired || tap.kind === 'app') return
      if (tap.kind === 'library') return router.navigate('/library')
      // What was tapped, by the id it has now. The widget asks the computer itself, so it can show one
      // from after the phone last heard from it: that one is waited for. One that is gone opens nothing.
      const id = await known((state) => named(tap, state))
      if (!id || over()) return
      if (tap.kind === 'artifact') return go(`/artifacts/${id}`, () => router.push({ pathname: '/artifacts/[id]', params: { id } }))
      if (tap.kind === 'automation') return go(`/automations/${id}`, () => router.push({ pathname: '/automations/[id]', params: { id } }))
      // The pass is known once the computer was handed over, which waits its turn.
      if (tap.pass) await queue
      if (over()) return
      const kind = allowed(tap, wanted.ours || (!!pass && tap.pass === pass))
      if (kind !== 'call') {
        if (kind !== 'chat') setAsked({ bot: id, how: kind === 'speak' ? 'speak' : 'type' })
        return chat(id)
      }
      // Whether bots can be called is not in what the phone holds of its computer: the computer says so as it connects.
      await known((state) => (state.connected || state.refused || state.outdated || state.newer ? true : undefined))
      if (over()) return
      // Out of reach: the conversation says so.
      if (!stateNow().connected) return chat(id)
      await startCall(id, { calls: stateNow().calls, calling: callingNow(), show: () => go('/call', () => router.push('/call')) })
    })()
  }, [wanted])
}

/** The id of what a tap is about, if the phone knows it. A bot of no id is the main assistant. */
function named({ kind, id }: Tap, { bots, artifacts, automations }: State): string | undefined {
  if (kind === 'artifact') return artifacts?.find((page) => page.id === id)?.id
  if (kind === 'automation') return automations.find((one) => one.id === id)?.id
  return (id ? botById(bots, id) : bots[0])?.id
}

/** The screens that are up over the others (app/_layout.tsx). */
const isSheet = ([first, ...rest]: string[]) => ['call', 'scan', 'picture', 'file', 'bot', 'model', 'telemetry'].includes(first) || (first === 'superpowers' && ['sign-in', 'problem', 'reading'].includes(rest.at(-1) ?? ''))

// ---- writing or saying something to a bot, which its conversation does once it is in front

let asked: { bot: string; how: 'type' | 'speak' } | null = null
function setAsked(next: typeof asked) {
  asked = next
  watchers.forEach((fn) => fn())
}
/** How a widget asked for this bot to be written to, if one did, and it was not done yet. */
export const useAsked = (bot: string | undefined) => useSyncExternalStore(watch, () => (asked && asked.bot === bot ? asked : undefined))
export const doneAsking = (done: { bot: string }) => void (asked === done && setAsked(null))

// ---- from the app's start. Last here: the call button may have been what started it, and its tap is taken at once.

if (widgets) {
  onSession(handServer)
  onState(look)
  // Leaving the app is when the widgets come into sight.
  AppState.addEventListener('change', (now) => now === 'background' && waiting && reload())
  widgets.addListener('onTap', takeControl)
  takeControl()
}
