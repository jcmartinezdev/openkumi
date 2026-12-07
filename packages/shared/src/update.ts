// What a server says when it is asked to update itself (POST /api/update), put in words for the
// person. The desktop app asks a server on another computer itself (apps/desktop/src/environments.ts);
// the one the window shows is asked over the window's own connection (apps/web/src/Updates.tsx).
// Both say it the same way.
import { t } from './i18n'
import type { ServerUpdate } from './types'

/**
 * What server `name`, which runs `version` when that is known, does now that it was asked to update
 * (and start the new version at once, `now`). Throws, saying why, when it has not taken the update in hand.
 */
export function toldOfUpdate(name: string, said: ServerUpdate, version: string | undefined, now: boolean): string {
  if (said.state === 'failed') throw new Error(said.error)
  if (said.state !== 'ready') {
    // It knows of a newer version than the one it runs and has not put it in place: that is not
    // "up to date", and not done either, so nothing that waits on it goes ahead (the Updates window restarts this app after).
    if (said.latest && version && said.latest !== version) throw new Error(t('{name} found OpenKumi {version} but has not put it in place yet. Try again in a moment.', { name, version: said.latest }))
    return t('{name} already runs the newest OpenKumi ({version}). This app may need the update: see Settings › About.', { name, version: said.latest ?? version })
  }
  const staged = said.staged ?? said.latest
  return said.working && !now
    ? t('{name} has OpenKumi {version} in place and starts it once its bots are done.', { name, version: staged })
    : t('{name} is starting OpenKumi {version}. It connects by itself in a moment.', { name, version: staged })
}
