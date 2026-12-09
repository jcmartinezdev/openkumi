// How a server stands with its updates, put in words for the person: the same in the desktop
// window (apps/web/src/Updates.tsx) and on the iPhone (its server page and About). The server
// updates itself (apps/server/src/update.ts); an app only asks it to, with POST /api/update, and
// hears how it gets on as `update` events.
import type { ServerUpdate } from '@openkumi/shared'
import { t } from './i18n'

/** Whether version `a` comes after `b` (plain x.y.z versions). */
export function newer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('-')[0].split('.').map(Number))
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

/** How long ago `at` was, in a few words. */
export function ago(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60_000)
  return minutes < 1
    ? t('just now')
    : minutes < 60
      ? t('{minutes} min ago', { minutes })
      : minutes < 48 * 60
        ? t('{hours} h ago', { hours: Math.round(minutes / 60) })
        : t('{days} days ago', { days: Math.round(minutes / 1440) })
}

/** Whether asking the server to update does anything. Older servers do not say; of those, only one installed alone could be asked. */
export const askable = (update: ServerUpdate) => update.updatable ?? update.how === 'installed'

/** A newer version is out, the server can be asked for it, and it has not been yet. `version` is the one it runs. */
export const offered = (update: ServerUpdate, version: string) =>
  askable(update) && !!update.latest && !!version && newer(update.latest, version) && (update.state === 'idle' || update.state === 'failed')

/** A server's new version is in place (`inApp`: downloaded, for the app it is part of), and starts once `working` bots are done, or now. */
export function readyNote(inApp: boolean, version: string | null | undefined, working: number | undefined): string {
  return inApp
    ? working
      ? t('OpenKumi {version} is downloaded there, and the app restarts into it once {count, plural, one {# bot is} other {# bots are}} done working.', { version: String(version), count: working })
      : t('OpenKumi {version} is downloaded there. The app is restarting into it.', { version: String(version) })
    : working
      ? t('OpenKumi {version} is in place, and starts once {count, plural, one {# bot is} other {# bots are}} done working.', { version: String(version), count: working })
      : t('OpenKumi {version} is in place and is starting.', { version: String(version) })
}

/**
 * How the server is updated: by asking it from here, or where it runs. With the `version` it runs,
 * one installed alone that has a newer version waiting says what asking it does: it was set not to
 * update by itself.
 */
export function howUpdated(update: ServerUpdate, version?: string): string {
  // Inside a desktop app that updates itself, asking it has that app restart into its new version.
  if (update.how === 'app' && askable(update)) return t('It is part of the desktop app on that computer. Updating it has that app restart into the new version once no bot there is working.')
  if (update.how === 'installed' && version && update.latest && newer(update.latest, version))
    return t('It was installed on its own. Updating fetches the new version and starts it once no bot there is working.')
  switch (update.how) {
    case 'app':
      return t('It is part of the desktop app on that computer, and is updated with the app.')
    case 'source':
      return t('It runs from its source, and is updated there with git.')
    case 'installed':
      return t('It was installed on its own, and keeps itself up to date.')
  }
}

/** How long after it was told to start its new version a server that does not answer is taken to be starting it. */
export const STARTING_FOR = 3 * 60_000

/** Server `name` is starting its new `version`, and cannot be reached for that moment. */
export const startingNote = (name: string, version: string | null | undefined) =>
  t('{name} is starting OpenKumi {version}. It connects by itself in a moment.', { name, version: String(version) })

/** What is going on with the server's update now, or how it stood when it last looked; nothing when there is nothing to say. `version` is the one it runs. */
export function updateStatus(update: ServerUpdate, version: string): string | undefined {
  switch (update.state) {
    case 'checking':
      return t('Looking for a newer version…')
    case 'downloading':
      return t('Downloading OpenKumi {version}…', { version: String(update.latest) })
    case 'ready':
      return readyNote(update.how === 'app', update.staged ?? update.latest, update.working)
    case 'failed':
      return update.error
  }
  if (update.latest && version && newer(update.latest, version)) return t('OpenKumi {version} is out.', { version: update.latest })
  return update.checkedAt ? t('This is the newest version. Looked {when}.', { when: ago(update.checkedAt) }) : undefined
}
