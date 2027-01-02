import { takeLink } from '../src/widgets'

/**
 * A link that opens the app. A tap on one of its widgets is a link too, but no address of a screen:
 * the app does what it asks for once it knows its computer (src/widgets.ts), over the first screen,
 * so that there is a way back.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  // Where a sign-in to OpenKumi Connect comes back to (src/connect.ts) is no screen either: what waits for it takes it.
  if (/(^|\/)connect\/callback([?#]|$)/.test(path)) return initial ? '/' : null
  if (!takeLink(path)) return path
  return initial ? '/' : null
}
