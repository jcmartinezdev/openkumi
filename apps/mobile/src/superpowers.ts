// Giving a bot a superpower from the phone and taking it away again. One that works in an app is
// active once the bot has signed in to it: on the phone itself, with the accounts Safari has, or
// inside the bot's own browser, which suits a different account. What is under way, and what went
// wrong, is kept here rather than in a screen, so the superpower's page shows it whichever screen
// started it (the sign-in sheet closes before the sign-in is done).
import { useSyncExternalStore } from 'react'
import { Alert } from 'react-native'
import type { useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import type { Bot, Superpower, SuperpowerStatus } from '@openkumi/shared'
import { signInThread } from '@openkumi/client/browser'
import { type Standing, shortStanding } from '@openkumi/client/superpowers'
import { api, useStore } from '@openkumi/client/store'
import { t } from '@openkumi/client/i18n'
import { comingBack } from '../modules/sign-in'

/** What is being done with one superpower for one bot, and what went wrong with the last try. */
export interface Attempt {
  busy?: 'activating' | 'deactivating' | 'signing-in'
  error?: string
}

const key = (botId: string, powerId: string) => `${botId}/${powerId}`
let attempts: Record<string, Attempt> = {}
const listeners = new Set<() => void>()
function setAttempt(botId: string, powerId: string, attempt: Attempt) {
  attempts = { ...attempts, [key(botId, powerId)]: attempt }
  for (const heard of listeners) heard()
}
const subscribe = (heard: () => void) => (listeners.add(heard), () => void listeners.delete(heard))

export function useAttempt(botId: string, powerId: string): Attempt {
  return useSyncExternalStore(subscribe, () => attempts[key(botId, powerId)] ?? NONE)
}
const NONE: Attempt = {}

/** Said so a person can act on it: a phone that cannot reach the computer says so, not "fetch failed". */
export function plainly(e: unknown): string {
  const message = (e as Error)?.message ?? String(e)
  return /fetch failed|network request failed|failed to fetch|load failed/i.test(message) ? t('can’t reach the computer running OpenKumi') : message
}

/** What failed, then why, as one or two sentences whether the reason is a phrase or a sentence of its own. */
export function failed(what: string, e: unknown): string {
  const why = plainly(e).trim()
  return /[.!?]$/.test(why) ? `${what}. ${why[0].toUpperCase()}${why.slice(1)}` : `${what}: ${why}.`
}

// ---- how one a bot has stands, in a list

/** The last settled word for each superpower of each bot, so a reconnect does not flash "Connecting…". */
const settled = new Map<string, Standing>()

/**
 * How one a bot has stands, for the catalog and the bot's settings alike. While it reconnects, the
 * last settled word stands (kept while the app runs); only one never settled says "Connecting…".
 */
export function standingOf(botId: string, power: Superpower, status: SuperpowerStatus | undefined): Standing {
  const now = shortStanding(power, status)
  if (now.settled) settled.set(key(botId, power.id), now)
  return now.settled ? now : (settled.get(key(botId, power.id)) ?? now)
}

/** How the bot's superpowers stand. Nothing connects until it is needed, so a screen that shows this asks for it as it opens. */
export function useStatuses(botId: string): Record<string, SuperpowerStatus> | undefined {
  return useStore((s) => s.superpowerStatus[botId])
}
export const check = (botId: string) => api('POST', `/api/bots/${botId}/superpowers/check`)

// ---- activating

/** Activating one there is nothing to sign in to: at once, from its page. */
export async function activate(bot: Bot, power: Superpower) {
  setAttempt(bot.id, power.id, { busy: 'activating' })
  try {
    await api('PUT', `/api/bots/${bot.id}/superpowers/${power.id}`, { on: true })
    setAttempt(bot.id, power.id, {})
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  } catch (e) {
    setAttempt(bot.id, power.id, { error: failed(t('Couldn’t activate'), e) })
  }
}

/**
 * Starts signing a bot in, from the sheet that asked where. What starts, or fails to, is the
 * sheet's to show; once it has started the sheet closes (`close`) and the rest happens over the
 * superpower's page: the phone's own sign-in sheet, or the bot's browser in control. A sign-in that
 * comes back failed says why on the page. `address` is where the service is, for one the owner
 * runs themselves.
 */
export async function signIn(bot: Bot, power: Superpower, via: 'app' | 'bot', router: ReturnType<typeof useRouter>, close: () => void, address?: string) {
  const path = `/api/bots/${bot.id}/superpowers/${power.id}/login`
  if (power.address && !address?.trim()) throw new Error(t('Enter the address first, like {example}.', { example: power.address.example }))
  const started = await api<{ url?: string; windowId?: string; done?: true }>('POST', path, { via, ...(power.address && { address }) })
  setAttempt(bot.id, power.id, {})
  close()
  if (started.windowId) return router.push({ pathname: '/browser/[botId]', params: { botId: bot.id, threadId: signInThread(power.id), take: '1' } })
  if (!started.url) return
  const url = started.url
  // The phone shows its sign-in sheet once the choice has gone, not over it.
  await new Promise((done) => setTimeout(done, 450))
  setAttempt(bot.id, power.id, { busy: 'signing-in' })
  try {
    const result = await WebBrowser.openAuthSessionAsync(url, 'openkumi://sign-in/callback')
    if (result.type !== 'success') {
      setAttempt(bot.id, power.id, {})
      return void api('DELETE', path).catch(() => {})
    }
    await api('POST', '/api/superpowers/return', { url: result.url })
    setAttempt(bot.id, power.id, {})
  } catch (e) {
    setAttempt(bot.id, power.id, { error: failed(t('Sign-in didn’t finish'), e) })
  }
}

// ---- signing in again with an account at the service's maker (Google)

/** Whether this build can sign a bot in with Google on the phone: one built before sends the owner to a computer. */
export const signsInWithAccountHere = !!comingBack

/** The value a sign-in is known by (its `state`), from the page it opens at. */
const stateOf = (url: string) => {
  const found = /[?&]state=([^&#]*)/.exec(url)?.[1]
  return found ? decodeURIComponent(found.replace(/\+/g, ' ')) : ''
}

/** Text as it reads in a page. */
const html = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** What the browser shows for the moment before the app closes it. */
const backPage = () =>
  `<!doctype html><meta charset="utf-8"><title>OpenKumi</title><meta name="viewport" content="width=device-width"><body style="font: 17px/1.5 -apple-system, system-ui, sans-serif; margin: 12vh auto; max-width: 26em; padding: 0 1.5em; color: #18181b"><h1 style="font-size: 22px">${html(t('Back to OpenKumi'))}</h1><p>${html(t('OpenKumi finishes signing in.'))}</p></body>`

/** Whether a sign-in with Google is under way on this phone. */
let signingInWithAccount = false

/**
 * Signs a bot in again with the owner's account at the service's maker (Google), on this phone.
 * Google sends the browser back only to the device it is on, at a port the app picks: so the app
 * waits there while Google's page is open over it (modules/sign-in), closes the page once it is
 * back, and hands where it came back to to the computer, which finishes the sign-in. Closed by
 * the owner before that, nothing changes: the bot keeps the sign-in it had.
 */
export async function signInWithAccount(bot: Bot, power: Superpower) {
  // One at a time: the phone waits at one port, shows one sheet, and a sign-in given up is told to the
  // computer before the next starts, so that telling it does not give up the next one too.
  if (signingInWithAccount) return
  signingInWithAccount = true
  const path = `/api/bots/${bot.id}/superpowers/${power.id}/login`
  const catcher = comingBack!
  setAttempt(bot.id, power.id, { busy: 'signing-in' })
  try {
    const redirect = await catcher.listen()
    const { url } = await api<{ url: string }>('POST', path, { via: 'app', redirect })
    let back = ''
    const caught = catcher.wait(stateOf(url), backPage()).then((address) => {
      if (!address) return
      back = address
      WebBrowser.dismissAuthSession()
    })
    await WebBrowser.openAuthSessionAsync(url, 'openkumi://sign-in/callback')
    // Closed by the app once the browser came back, or by the owner: one that came back just as they closed it still counts.
    await Promise.race([caught, new Promise((done) => setTimeout(done, 400))])
    catcher.stop()
    if (!back) {
      setAttempt(bot.id, power.id, {})
      await api('DELETE', path).catch(() => {})
      return
    }
    await api('POST', '/api/superpowers/return', { url: back })
    setAttempt(bot.id, power.id, {})
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  } catch (e) {
    catcher.stop()
    setAttempt(bot.id, power.id, { error: failed(t('Sign-in didn’t finish'), e) })
  } finally {
    signingInWithAccount = false
  }
}

// ---- deactivating

/**
 * Deactivating, always asked first, saying what is lost: a sign-in, and a webhook with the
 * automations it starts. Until the computer answers the page shows what it last said.
 */
export function deactivate(bot: Bot, power: Superpower, status: SuperpowerStatus | undefined, hooked: boolean) {
  const lost = [
    ...(status?.signedIn ? [t('{bot}’s sign-in to {power} is forgotten.', { bot: bot.name, power: power.name })] : []),
    ...(hooked ? [t('Its webhook is removed, and the automations it starts are paused.')] : []),
  ]
  Alert.alert(t('Deactivate {name}?', { name: power.name }), lost.length ? lost.join(' ') : t('{name} stops using it.', { name: bot.name }), [
    { text: t('Cancel'), style: 'cancel' },
    {
      text: t('Deactivate'),
      style: 'destructive',
      onPress: () => {
        setAttempt(bot.id, power.id, { busy: 'deactivating' })
        settled.delete(key(bot.id, power.id))
        api('PUT', `/api/bots/${bot.id}/superpowers/${power.id}`, { on: false }).then(
          () => setAttempt(bot.id, power.id, {}),
          (e) => setAttempt(bot.id, power.id, { error: t('{error} As far as this phone knows, {name} is still on.', { error: failed(t('Couldn’t deactivate'), e), name: power.name }) }),
        )
      },
    },
  ])
}
