// What the phone app shows in a car, through CarPlay: the bots as a list, to call one with a tap,
// and the call while it lasts. A car's screen is not drawn by the app: CarPlay has a few screens of
// its own for an app that is talked with (a list, the screen for a voice, an alert), and the app
// says what goes on them. This works that out from what the app knows, and nothing else, so it can
// be tried without a car; the phone app hands it on (apps/mobile/src/car.ts, modules/car).
import type { Look } from '@openkumi/shared'
import { t } from '@openkumi/shared/i18n'
import { sortBots } from './bots'
import type { Calling } from './calls'
import type { State } from './store'

/** A row of the list: a bot to call. */
export interface CarRow {
  id: string
  title: string
  detail: string
  /** The name of the bot's head as a picture (`pictureOf`), with `emoji` on its sign. Until the car has it, the emoji alone is drawn. */
  picture: string
  /** The same of the whole bot, which the call's screen shows from the tap on the row, before the app has said anything of the call. */
  whole: string
  emoji: string
}

/** The call, over the list. What is said is not shown, only heard: whose call it is and how it stands. */
export interface CarCall {
  /** The bot on the line. */
  id: string
  name: string
  state: 'calling' | 'listening' | 'working' | 'muted'
  /** The whole bot as a picture (`pictureOf`), with `emoji` on its sign. */
  picture: string
  emoji: string
}

/** Something to say that cannot wait, over everything, until its button is tapped. */
export interface CarAlert {
  id: string
  /** From the longest way of saying it to the shortest: the car shows the longest that fits. */
  titles: string[]
}

/** Everything the car shows. */
export interface CarScreen {
  rows: CarRow[]
  /** Said in the list's place while it has no rows. */
  note: string
  noteDetail: string
  /** A spinner with the note: something is on its way. */
  busy: boolean
  call: CarCall | null
  alert: CarAlert | null
  /**
   * Nothing is known yet (the saved computer is being read, or what it holds): a car that has
   * shown nothing else since the app started keeps the list it showed last time, which is very
   * likely still right, rather than say it is connecting.
   */
  wait: boolean
  /** There is no list to call from (no computer, or no bots on it): the one a car kept from last time goes. */
  forget: boolean
}

/** What the app knows, as far as a car shows any of it. */
export interface CarKnown {
  /** The computer the phone is paired with, or none. */
  server: { name: string } | null
  /** Whether the phone has read which computer that is. */
  ready: boolean
  /** It could not: the phone is locked, and has to be unlocked once. */
  locked: boolean
  state: Pick<State, 'bots' | 'threads' | 'settings' | 'calls' | 'call' | 'loaded' | 'connected' | 'refused' | 'outdated' | 'newer' | 'failures'>
  /** The call this phone is making, or is on. */
  calling: Calling
  /** Something to say that is not about a call under way, until it is dismissed. */
  said: CarAlert | null
}

/** The name of a bot's face as a picture: bots that look alike share one. */
export const faceOf = (look: Look | undefined) => (look ? [look.creature, look.color, look.hat, look.extra, look.clothes].join('.') : 'none')
/** The name of a picture of a bot: its head with its name plate for a row, the whole bot for a call (`mascotPicture`). */
export const pictureOf = (kind: 'head' | 'whole', look: Look | undefined) => `${kind}:${faceOf(look)}`

/**
 * What to say in the car when the app may not listen, given what the phone says about its
 * microphone ("granted", "denied", or "prompt" when it has not asked yet). The phone asks on its
 * own screen, which nobody looks at in a car, so a call from there is only made once it may.
 */
export function microphoneAlert(permission: string): CarAlert | null {
  if (permission === 'granted') return null
  if (permission === 'denied') return { id: 'microphone', titles: [t('OpenKumi may not use the microphone. Allow it in Settings on your iPhone.'), t('Allow the microphone on your iPhone')] }
  return { id: 'microphone', titles: [t('Call a bot from OpenKumi on your iPhone once, so it can ask to use the microphone.'), t('Call a bot on your iPhone once first')] }
}

export function carScreen({ server, ready, locked, state: s, calling, said }: CarKnown): CarScreen {
  // A call that ended by itself, or could not be made, says why until that is dismissed, here or on the phone.
  const alert: CarAlert | null = calling.error ? (calling.denied ? { ...microphoneAlert('denied')!, id: 'ended' } : { id: 'ended', titles: [t('The call ended. {why}', { why: calling.error }), t('The call ended')] }) : said
  // The call is the phone's own, and its sound goes its own way: it stays on the car's screen, with the
  // way to end it, when the computer cannot be reached for a moment (leaving the Wi-Fi at home, say).
  const mine = calling.phase !== 'off'
  const on = mine ? s.bots.find((bot) => bot.id === calling.botId) : undefined
  const call: CarCall | null = mine
    ? {
        id: calling.botId,
        name: on?.name ?? t('Your bot'),
        state: calling.phase !== 'live' ? 'calling' : calling.muted ? 'muted' : s.call?.id === calling.id && s.call.working > 0 ? 'working' : 'listening',
        picture: pictureOf('whole', on?.look),
        emoji: on?.emoji ?? '',
      }
    : null
  const note = (note: string, noteDetail = '', busy = false, more: Partial<CarScreen> = {}): CarScreen => ({ rows: [], note, noteDetail, busy, call, alert, wait: false, forget: false, ...more })
  // Nothing to show yet but a spinner. A call or something to say cannot wait, though.
  const wait = !call && !alert

  if (locked) return note(t('Unlock your iPhone'), t('Then open OpenKumi on it once.'))
  if (!ready) return note('', '', true, { wait })
  if (!server) return note(t('Pair your iPhone first'), t('Open OpenKumi on your iPhone and pair it with the computer that runs your bots.'), false, { forget: true })
  const computer = server.name
  if (s.refused) return note(t('{computer} no longer lets this iPhone in', { computer }), t('Pair it again in OpenKumi on your iPhone.'), false, { forget: true })
  if (s.outdated) return note(t('{computer} needs an update', { computer }), t('It runs an older OpenKumi than this app can work with.'))
  if (s.newer) return note(t('Update OpenKumi on your iPhone'), t('{computer} runs a newer OpenKumi than this app can work with.', { computer }))
  // The bots the phone holds from last time stay while the computer is being reached, which takes a
  // few seconds, so a call can be made at once: it goes through once the computer answers. They give
  // way when it does not answer.
  if (!s.connected && s.failures >= 2) return note(t('{computer} cannot be reached', { computer }), t('Still trying…'), true)
  if (!s.loaded) return note(t('Connecting…'), '', true, { wait })
  // Whether the computer can make calls is only known from it.
  if (s.connected && !s.calls?.available) return note(t('Calls are not set up'), s.calls?.reason || t('Update OpenKumi on {computer} first.', { computer }), false, { forget: !s.bots.length })
  const bots = sortBots(s.bots, s.threads, s.settings.botSort, s.settings.botOrder)
  if (!bots.length) return note(t('No bots yet'), t('Create one in OpenKumi on your computer.'), false, { forget: s.connected })

  return {
    rows: bots.map((bot) => ({
      id: bot.id,
      title: bot.name,
      // A call made from another device: one made here takes its place. Not the one just hung up here, which the server is still ending.
      detail: !mine && s.connected && s.call && s.call.id !== calling.last && s.call.botId === bot.id ? t('On a call on another device') : '',
      picture: pictureOf('head', bot.look),
      whole: pictureOf('whole', bot.look),
      emoji: bot.emoji,
    })),
    note: '',
    noteDetail: '',
    busy: false,
    call,
    alert,
    wait: false,
    forget: false,
  }
}
