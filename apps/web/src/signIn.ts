// Sign-ins in this computer's own browser, which come back by way of the app: to its own address
// (openkumi://), or, from a service that sends a browser only to the computer it is on, to where
// the app waits for it there. Either way the app hands over where the browser ended up, and the
// environment finishes the sign-in.
import { t } from '@openkumi/client/i18n'
import { desktopState } from './desktop'
import { api } from './store'

/** What the views waiting for a sign-in hear when one came back: nothing, or what went wrong; and the way back itself, to tell whose it was. */
const returns = new Set<(error: string, url: string) => void>()

/** Hears how each sign-in that comes back ended, until the function it gives is called. */
export function onSignInReturned(heard: (error: string, url: string) => void): () => void {
  returns.add(heard)
  return () => void returns.delete(heard)
}

/** The value a sign-in was started with, as its page or its way back carries it. */
export const stateOf = (url: string): string => {
  try {
    return new URL(url).searchParams.get('state') ?? ''
  } catch {
    return ''
  }
}

/** The sign-ins this window started that come back to this computer itself, each with the server it was started with. */
const started = new Map<string, string>()

/**
 * Which server the window talks to now: whose bots it shows. Another person on this computer has a
 * server of their own, at an address of its own, as another computer has.
 */
export const serverNow = (): string => {
  const link = desktopState().connection
  // By the server's own id, which stays the same when an address is added to reach it by; by its addresses until that is known.
  return link ? `${link.id}\n${link.serverId ?? link.addresses.join(' ')}` : ''
}

/**
 * Notes a sign-in that will come back to this computer itself, by the page it opens. `server` is
 * the one it was started with (`serverNow`, taken before it was asked): only that one finishes it.
 */
export function startedHere(page: string, server: string) {
  if (stateOf(page)) started.set(stateOf(page), server)
}

/** The computer's own browser came back from a sign-in, and the app handed over where to: the environment finishes it. */
export function passSignIn(url: string) {
  // What comes back to this computer itself goes only to the server its sign-in was started with: shown someone else's
  // bots meanwhile, theirs is not handed it. One this window knows nothing of (it was closed and opened since) goes nowhere.
  if (/^http:\/\/127\.0\.0\.1:\d+\//.test(url)) {
    const state = stateOf(url)
    const server = started.get(state)
    started.delete(state)
    if (server === undefined) return
    if (server !== serverNow()) return returns.forEach((heard) => heard(t('You switched to other bots while signing in. Start the sign-in again.'), url))
  }
  api('POST', '/api/superpowers/return', { url }).then(
    () => returns.forEach((heard) => heard('', url)),
    (e) => returns.forEach((heard) => heard(e.message, url)),
  )
}
