// What another app shares with OpenKumi (modules/share), from the app's side. The share sheet sends it
// itself, with the app closed. The app tells it whom it can offer, and sends what the sheet could not:
// that goes the way of every message that waits on this phone (packages/client/src/outbox.ts). It runs
// from when the app starts (index.js).
import { AppState } from 'react-native'
import type { Bot } from '@openkumi/shared'
import { deviceTag } from '@openkumi/client/addresses'
import { botById, hiddenIds } from '@openkumi/client/bots'
import { handIn } from '@openkumi/client/outbox'
import { whomOf } from '@openkumi/client/share'
import { onState, stateNow } from '@openkumi/client/store'
import { share } from '../modules/share'
import { widgets } from '../modules/widgets'
import { known, onSession, sessionNow } from './session'

// ---- whom it can offer

/** What was handed over last, so that it is only handed over when it changed. */
let handed: string | undefined
/** One after the other: a list is not to land after the computer it is of was forgotten. */
let queue: Promise<unknown> = Promise.resolve()

function hand() {
  const { server, ready } = sessionNow()
  if (!share || !ready) return
  const { whom, forget } = share
  const state = stateNow()
  // Paired, and nothing is known of its bots yet: what the sheet has stands, if it is of this computer.
  if (server && !state.loaded) return
  const now = server ? JSON.stringify(whomOf(state, { tag: deviceTag(server.key), computer: server.name })) : ''
  if (now === handed) return
  handed = now
  queue = queue.then(() => (now ? whom(now) : forget())).catch(() => void (handed = undefined))
}

/** The bots its owner hid, which iOS was told not to offer. */
let quiet = new Set<string>()
let before: unknown[] = []
function look() {
  const { loaded, bots, settings, channels, people, about } = stateNow()
  // What the app holds changes many times a second while a bot writes. These rarely do. Whom was
  // talked with last is looked at as the app is left.
  const now = [loaded, bots, settings, channels, people, about]
  if (now.every((one, i) => one === before[i])) return
  before = now
  const hidden = hiddenIds(bots, settings.hiddenBots)
  for (const id of hidden) if (!quiet.has(id)) widgets?.untalked?.(id)
  quiet = hidden
  hand()
}

/** A message went to this bot: iOS may offer it at the top of its share sheet. Not one its owner hid. */
export function wroteTo(bot: Pick<Bot, 'id' | 'name'>) {
  const { bots, settings } = stateNow()
  if (!hiddenIds(bots, settings.hiddenBots).has(bot.id)) widgets?.talked?.(bot.id, bot.name)
}

// ---- what the sheet could not send

/** How long until iOS is asked again how far it is with what it is sending. */
const AGAIN = 5_000
let taking = false
let later: ReturnType<typeof setTimeout> | undefined

async function take() {
  if (!share || taking) return
  taking = true
  clearTimeout(later)
  later = undefined
  try {
    // Which computer it is, and what its bots are called.
    if (!(await known(() => true))) return
    const { server } = sessionNow()
    if (!server) return
    const { kept, busy } = await share.left(deviceTag(server.key))
    for (const { to, ...message } of kept) {
      // Paired with another computer since: it is not for that one.
      if (sessionNow().server?.key !== server.key) return
      const { bots, channels } = stateNow()
      const name = (to.kind === 'bot' ? botById(bots, to.id)?.name : channels.find((channel) => channel.id === to.id)?.name) ?? ''
      // What could not be taken in stays where it is, for the next time.
      if (handIn({ ...message, to: { ...to, name } })) await share.taken(message.id)
    }
    if (busy && AppState.currentState === 'active') later = setTimeout(take, AGAIN)
  } catch {
    // The folder cannot be read: what is in it stays, for the next time.
  } finally {
    taking = false
  }
}

if (share) {
  onSession(hand)
  onState(look)
  AppState.addEventListener('change', (now) => {
    if (now === 'background') hand()
    if (now === 'active') void take()
  })
  share.addListener('onLeft', take)
  void take()
}
