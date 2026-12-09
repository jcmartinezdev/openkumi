// The app in a car, through CarPlay: the bots as a list, and a tap on one calls it. The call is
// the same one the phone makes (src/calls.ts), with the car's microphone and loudspeakers, since
// the phone's sound is the car's while it is connected.
//
// A car's screen is not drawn by the app: CarPlay offers a few screens of its own to an app that
// is talked with, and modules/car puts on them what it is handed. So this is not a view. Each time
// what the app knows changes (the server, the bots, the call), what the car should show is worked
// out anew (@openkumi/client/car) and handed over whole. It runs from when the app starts
// (index.js), with or without the phone's own screens: in a car the phone is often locked, and the
// app not open on it. Until it has started, the car shows the list it showed last time.
//
// One thing the car does without being handed it: a bot tapped there is shown as being called, and
// rings, from the tap on. Making the call takes a moment (and a few seconds when the app has to
// start first), and a list that stays as it was looks as if the tap was missed. The app answers
// each tap once it has looked into it (`pick`); from then on the car shows what it is handed again.
//
// And another: a call ended on the car's screen is over there at once, ringing and all, before the
// app has hung up. The app is told, hangs up, and says with each screen how many such endings it has
// heard of (`heard`), so that the car can tell what it is handed from before one.
//
// Nothing here waits on a timer to tell the car something. With the phone locked, as it is in a
// car, timers were found to stand still while the app is on the car's screen
// (modules/car/apple/CarTimers.swift keeps them going now), and a car that is not told the call has
// ended goes on ringing.
import { AppRegistry } from 'react-native'
import { ImageFormat, Skia } from '@shopify/react-native-skia'
import { permissions } from 'react-native-webrtc'
import type { Bot } from '@openkumi/shared'
import { call, callingNow, dismissCallError, hangUp, mute, onCalling } from '@openkumi/client/calls'
import { type CarAlert, carScreen, microphoneAlert, pictureOf } from '@openkumi/client/car'
import { UNDECIDED, mascotPicture } from '@openkumi/client/mascot'
import { onState, recheck, stateNow } from '@openkumi/client/store'
import { car } from '../modules/car'
// Gives the app its way of making calls.
import './calls'
import { onSession, restore, sessionNow } from './session'

// What the app is started with when a car is its only screen (modules/car/apple/CarSceneDelegate.swift):
// it draws nothing. The phone's screens come when the phone is looked at.
AppRegistry.registerComponent('car', () => () => null)

/** A car's screen is there to show on. */
let connected = false
/** The call under way was made from the car: it ends when the car goes. */
let fromCar = false
/** Something the car has to say that is not about a call under way, until it is dismissed. */
let said: CarAlert | null = null

// ---- the bots' pictures

/** The pictures handed to the car so far, by name. */
const drawn = new Set<string>()
/** As many points as the largest place a picture goes (the call's screen), three times over for a sharp screen. */
const FACE = 450

/**
 * Draws a bot as the car shows it (its head for a row, the whole bot for a call) and hands it to the
 * car, unless it has it. Bots that look alike share a picture: the car puts each one's emoji on the
 * sign itself, since Skia's SVG draws none. Without a picture, the car draws the bot's emoji.
 */
function draw(kind: 'head' | 'whole', bot: Bot) {
  const name = pictureOf(kind, bot.look)
  if (drawn.has(name)) return
  drawn.add(name)
  try {
    const { svg: markup, emoji } = mascotPicture(bot.look ?? UNDECIDED, kind)
    const svg = Skia.SVG.MakeFromString(markup)
    const surface = Skia.Surface.Make(FACE, FACE)
    if (!svg || !surface) return
    surface.getCanvas().drawSvg(svg, FACE, FACE)
    surface.flush()
    void car?.keep(name, surface.makeImageSnapshot().encodeToBase64(ImageFormat.PNG, 100), emoji).catch(() => {})
  } catch {
    // The emoji it is, then.
  }
}

/** Draws the bots whole, one at a time with room in between for whatever else the app has to do: a tap on the car's screen, say. */
function drawWhole(bots: Bot[]) {
  const next = bots.find((bot) => !drawn.has(pictureOf('whole', bot.look)))
  if (!next) return
  draw('whole', next)
  setTimeout(() => drawWhole(bots), 0)
}

// ---- what the car shows

/** What the car was last handed, so that it is only handed what differs. */
let shown = ''
/**
 * Hands the car what it should show now. With `tap`, as the answer to that tap on a bot: the car has
 * shown the bot as being called since, and goes by what it is handed from here on, so it is handed
 * it even when nothing differs.
 */
function hand(tap = 0) {
  if (!connected) return
  const { server, ready, locked } = sessionNow()
  const state = stateNow()
  const next = carScreen({ server, ready, locked, state, calling: callingNow(), said })
  const text = JSON.stringify(next)
  if (!tap && text === shown) return
  shown = text
  if (next.rows.length) {
    state.bots.forEach((bot) => draw('head', bot))
    // Each bot whole as well, for the call's screen the car puts up at a tap. After the list, which is waited for.
    setTimeout(() => drawWhole(state.bots), 0)
  }
  const on = next.call && state.bots.find((bot) => bot.id === next.call!.id)
  if (on) draw('whole', on)
  void car?.show(next, tap, heard).catch(() => {})
}

let waiting = false
/**
 * Hands the car what it should show, once whatever is changing it now is done: several changes made
 * in one go are taken together. Not after a set time: see the top of this file. What the app knows
 * changes many times a second while a bot writes, but what the car shows of it rarely does, and only
 * that is handed over (`shown`).
 */
function show() {
  if (!connected || waiting) return
  waiting = true
  void Promise.resolve().then(() => {
    waiting = false
    hand()
  })
}

// ---- what is tapped there

/** Counts the taps on a bot, and what calls one off (End on the car's screen, the car going): a tap still being looked into can tell it was overtaken. */
let picks = 0
/** How many calls ended on the car's screen the app has heard of: the car counts them, and is told this with each screen. */
let heard = 0

/**
 * Calls the bot whose row was tapped. The car shows it as being called from the tap on; when this
 * has made the call, or found that it cannot, the car is told so (`tap` is the car's number for the
 * tap) and shows what it is handed: the call, what there is to say, or the list again.
 */
async function pick(botId: string, tap: number) {
  const mine = ++picks
  try {
    if (callingNow().phase !== 'off') return
    // The phone asks whether the app may listen on its own screen, which nobody is looking at here:
    // a call is only made once it may.
    let microphone = 'granted'
    try {
      microphone = await permissions.query({ name: 'microphone' })
    } catch {
      // Not known: the call finds out.
    }
    // A bot tapped in the list from last time, while the app was starting, is called once the app
    // knows it, and not if it turns out to be gone.
    if (!(await known(botId))) return
    // Asking took a moment, in which the call may have been ended on the car's screen, the car gone, or another call begun.
    if (mine !== picks || !connected || callingNow().phase !== 'off') return
    said = microphoneAlert(microphone)
    if (said) return
    fromCar = true
    // The call is under way as soon as this returns, so the car is handed it below.
    void call(botId)
  } finally {
    hand(tap)
  }
}

/**
 * Whether the bot can be called: once the phone has read which computer it is paired with, and what
 * it holds of it (its copy, or the computer itself), the bot is among them. Waits ten seconds at most.
 */
function known(botId: string): Promise<boolean> {
  /** True or false once it is known; undefined while it is not yet. */
  const now = () => {
    const { server, ready, locked } = sessionNow()
    if (locked || (ready && !server)) return false
    const state = stateNow()
    return ready && state.loaded ? state.bots.some((bot) => bot.id === botId) : undefined
  }
  const first = now()
  if (first !== undefined) return Promise.resolve(first)
  return new Promise((resolve) => {
    const look = () => {
      const answer = now()
      if (answer === undefined) return
      clearTimeout(late)
      stops.forEach((stop) => stop())
      resolve(answer)
    }
    const stops = [onSession(look), onState(look)]
    const late = setTimeout(() => {
      stops.forEach((stop) => stop())
      resolve(false)
    }, 10_000)
  })
}

/** Whether what the app knows is being followed yet: it is from the first car on, and not at all in an app no car shows. */
let following = false
function follow() {
  if (following) return
  following = true
  onState(show)
  onSession(show)
  onCalling(() => {
    if (callingNow().phase === 'off') fromCar = false
    show()
  })
  // The phone's screens read the saved server when they open; for a car it is read whether they do or not.
  void restore()
}

function setConnected(now: boolean) {
  if (connected === now) return
  connected = now
  if (now) {
    follow()
    // A connection that has been quiet in a pocket may be gone without saying so: asked now, rather
    // than when it is next used for a call. The phone's screens do the same when they are looked at.
    recheck()
    // A car starts from nothing each time.
    shown = ''
    show()
    // With the phone locked the app's timers only run once their keeper has been seen making one
    // since the car came (modules/car/apple/CarTimers.swift): so one is made, for those waiting from before.
    setTimeout(() => {}, 0)
  } else {
    said = null
    picks++
    // The call was for the drive: it does not go on from the phone's loudspeaker, in a pocket.
    if (fromCar && callingNow().phase !== 'off') void hangUp()
  }
}

if (car) {
  car.addListener('onConnected', (event) => setConnected(event.connected))
  car.addListener('onPick', (event) => void pick(event.id, event.tap))
  car.addListener('onAction', (event) => {
    // Ended on the car's screen, which may be before the call was made: a tap still being looked into
    // makes none. The call is over on this side as soon as hanging up is begun, which the car is told at once.
    if (event.id === 'hangUp') {
      picks++
      heard = Math.max(heard, event.end)
      void hangUp()
      // Told even when nothing else differs, so that the car knows it was heard.
      shown = ''
      hand()
    }
    // The car would not show the call's screen: a call made from it cannot go on without one. One made on the phone can.
    else if (event.id === 'noScreen') {
      picks++
      if (fromCar) void hangUp()
    } else if (event.id === 'mute') mute(true)
    else if (event.id === 'unmute') mute(false)
    else {
      said = null
      dismissCallError()
      show()
    }
  })
  // The phone forgets its computer, or is paired with another: the car forgets that computer's bots,
  // the list it keeps for the next drive with them. Watched from the start, with or without a car.
  let pairedWith: string | null | undefined
  onSession(() => {
    const { server, ready } = sessionNow()
    if (!ready) return
    const before = pairedWith
    pairedWith = server?.key ?? null
    if (before === undefined || before === pairedWith) return
    void car?.forget().catch(() => {})
    // What the car shows was put back to waiting: it is handed what to show now.
    shown = ''
    show()
  })
  // A car that was there before the app was, and a bot tapped there meanwhile: the app is told of what comes after.
  car.start().then(({ connected, tapped, tap, ends }) => {
    // Endings from before the app could hear of them are behind it all the same.
    heard = Math.max(heard, ends)
    setConnected(connected)
    if (connected && tapped) void pick(tapped, tap)
  }, () => {})
}
