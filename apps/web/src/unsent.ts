// Where the window keeps what was written in it and not sent (see packages/client/src/unsent.ts):
// localStorage, which answers at once, so a draft is there when a chat is first drawn and is written
// before the window goes. Only text: the files picked for a message last as long as the window.
import type { Shelf } from '@openkumi/client/unsent'

const KEYS = 'openkumi.unsent/'
const before = (environment: string) => `${KEYS}${encodeURIComponent(environment)}/`
/** The keys there that begin with this. None where the browser keeps nothing for the page. */
function keys(prefix: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(prefix))
  } catch {
    return []
  }
}

export const unsent: Shelf = {
  all: (environment) => keys(before(environment)).map((key) => [key.slice(before(environment).length), localStorage.getItem(key) ?? 'null']),
  set(environment, key, value) {
    if (value === null) localStorage.removeItem(before(environment) + key)
    else localStorage.setItem(before(environment) + key, value)
  },
  clear: (environment) => keys(before(environment)).forEach((key) => localStorage.removeItem(key)),
  environments: () => [...new Set(keys(KEYS).map((key) => decodeURIComponent(key.slice(KEYS.length).split('/')[0])))],
}
