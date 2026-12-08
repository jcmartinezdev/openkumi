// Whether OpenKumi opens when someone logs in to the computer this server runs on: what keeps its
// bots working after a restart. Another computer paired with this one shows it in its Settings ›
// Environments and can change it (GET and POST /api/login-item).
//
// A server inside the desktop app starts with the app, which opens at login or not
// (apps/desktop/src/loginItem.ts): the app says how it stands over the channel between the two,
// and is asked to change it there. A server installed on its own as a service starts at login by
// itself; one started by hand, or from the repository, has nothing that could start it.
import type { ServerLoginItem } from '@openkumi/shared'
import type { LoginItem, ToServer } from '@openkumi/shared/desktop'
import { serviceStatus } from './service.ts'
import { APP, HOW } from './update.ts'

/** What the app said last, once it has. */
let item: LoginItem | undefined
/** The questions to the app that wait for its answer, by their number. */
const waiting = new Map<number, (answer: Extract<ToServer, { type: 'login-item' }>) => void>()
let asked = 0

APP?.on('message', ({ data }) => {
  if (data?.type !== 'login-item' || !data.item) return
  item = data.item
  if (data.id !== undefined) waiting.get(data.id)?.(data)
})

/** How it stands, as GET /api/login-item gives it. */
export function loginItemInfo(): ServerLoginItem {
  if (HOW === 'app') return item ? { how: 'app', item } : { how: 'app' }
  if (HOW === 'installed') return { how: serviceStatus().installed ? 'service' : 'installed' }
  return { how: 'source' }
}

/** Has the app this server runs in open at login, or not. Answers with how it stands then. */
export async function setLoginItem(on: boolean): Promise<ServerLoginItem> {
  if (HOW !== 'app') throw new Error(HOW === 'installed' ? 'This OpenKumi was installed on its own. Set it up as a service on that computer (“openkumi service install”) to start it at login.' : 'This OpenKumi runs from its source, and only the installed app can open at login.')
  if (!item) throw new Error('OpenKumi on that computer has only just started. Try again in a moment.')
  if (!item.can) throw new Error('The OpenKumi app on that computer runs from its code, and only the installed app can open at login.')
  const id = ++asked
  const answer = await new Promise<Extract<ToServer, { type: 'login-item' }> | null>((resolve) => {
    const late = setTimeout(() => (waiting.delete(id), resolve(null)), 20_000)
    waiting.set(id, (said) => (clearTimeout(late), waiting.delete(id), resolve(said)))
    APP!.postMessage({ type: 'login-item', id, on })
  })
  if (!answer) throw new Error('The OpenKumi app on that computer did not answer.')
  if (answer.error) throw new Error(answer.error)
  return loginItemInfo()
}
