// Preferences that belong to one device rather than to an environment: how the app looks and
// behaves on this computer. They are kept by the app here; app-wide settings live in the environment.
import { useSyncExternalStore } from 'react'
import type { CustomTheme } from '@openkumi/shared'

/** The fonts messages can be written in. Menus and settings keep the app's own. */
export const FONTS = {
  default: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
  // Chromium knows no ui-rounded, and the system's own rounded font has no name it can find: Nunito comes with the app (main.tsx).
  rounded: "'Nunito Variable', ui-rounded, system-ui, sans-serif",
  serif: "ui-serif, 'New York', Charter, Georgia, serif",
  mono: "ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace",
} as const
export type Font = keyof typeof FONTS

export interface Prefs {
  /** Light or dark, or as the system is. */
  theme: 'system' | 'light' | 'dark'
  /** The colour theme this device wears: a built-in one's id, or one of the person's own (packages/client/src/themes.ts). */
  palette: string
  /**
   * A copy of the person's own theme when that is the one worn, so it is worn at once on starting,
   * and with an environment that does not keep it (another person's, or an older one).
   */
  ownPalette: CustomTheme | null
  /** A bot's conversation takes its mascot's colour for buttons and the owner's messages. */
  botColors: boolean
  /** The font messages are written in. */
  font: Font
  /** Mascots blink and squish, and bob while they work. */
  motion: boolean
  textSize: 'small' | 'default' | 'large'
  /** A wider column for the conversation. */
  wide: boolean
  /** On a keyboard, Enter sends the message (otherwise it starts a new line and Cmd/Ctrl+Enter sends). */
  enterSends: boolean
  /** Show tool calls and thoughts opened up instead of one line each. */
  expandSteps: boolean
  /** Offer example messages in an empty chat. */
  suggestions: boolean
  /** Bring up the browser panel when a bot starts browsing. */
  autoOpenBrowser: boolean
  confirmDelete: boolean
  /** A notification when a bot needs its owner, or has something for them to read now, while the app is not in front. */
  notifications: boolean
  /** Models kept at hand in the model picker, as "<provider>:<model>". */
  favoriteModels: string[]
  /** The bots whose automations are folded away on the Automations page. */
  foldedBots: string[]
  /** The bots hidden from the sidebar are showing under Hidden, at its foot, rather than folded away. */
  hiddenOpen: boolean
  /** Whether the archived channels are unfolded at the foot of the sidebar, on this device. */
  archivedOpen: boolean
  /** Today shows the day as a list of rows rather than as a line. */
  todayList: boolean
}

export const PREF_DEFAULTS: Prefs = {
  theme: 'system',
  palette: 'openkumi',
  ownPalette: null,
  botColors: false,
  font: 'default',
  motion: true,
  textSize: 'default',
  wide: false,
  enterSends: true,
  expandSteps: false,
  suggestions: true,
  autoOpenBrowser: true,
  confirmDelete: true,
  notifications: true,
  favoriteModels: [],
  foldedBots: [],
  hiddenOpen: false,
  archivedOpen: false,
  todayList: false,
}

const KEY = 'openkumi.prefs'

function load(): Prefs {
  try {
    // Kept under Open Bot's name before OpenKumi was renamed.
    const saved = JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem('openbot.prefs') ?? '{}')
    // Only known keys of the right type are taken, so an old or damaged entry cannot break the app.
    const known = Object.fromEntries(Object.entries(saved).filter(([k, v]) => k in PREF_DEFAULTS && typeof v === typeof PREF_DEFAULTS[k as keyof Prefs]))
    const prefs = { ...PREF_DEFAULTS, ...known }
    if (!(prefs.font in FONTS)) prefs.font = PREF_DEFAULTS.font
    const own = prefs.ownPalette as Partial<CustomTheme> | null
    if (own && (typeof own.id !== 'string' || typeof own.name !== 'string' || typeof own.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(own.color))) prefs.ownPalette = null
    return prefs
  } catch {
    return { ...PREF_DEFAULTS }
  }
}

let prefs = load()
const subscribers = new Set<() => void>()

/** Puts the preferences that are about looks onto the page, where the stylesheet reads them. */
function apply() {
  const root = document.documentElement
  if (prefs.theme === 'system') delete root.dataset.theme
  else root.dataset.theme = prefs.theme
  root.style.setProperty('--chat-text', { small: '13px', default: '14px', large: '16px' }[prefs.textSize])
  root.style.setProperty('--chat-width', prefs.wide ? '940px' : '740px')
  root.style.setProperty('--chat-font', FONTS[prefs.font])
  if (prefs.motion) delete root.dataset.motion
  else root.dataset.motion = 'off'
}
apply()

export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch }
  try {
    const changed = Object.fromEntries(Object.entries(prefs).filter(([k, v]) => v !== PREF_DEFAULTS[k as keyof Prefs]))
    localStorage.setItem(KEY, JSON.stringify(changed))
  } catch {
    // Private windows may refuse storage; the preference then lasts until the page is closed.
  }
  apply()
  subscribers.forEach((fn) => fn())
}

export const getPrefs = () => prefs

/** Calls `fn` whenever a preference changes, outside of any view. */
export function onPrefs(fn: () => void) {
  subscribers.add(fn)
}

const systemDark = matchMedia('(prefers-color-scheme: dark)')

/** Whether the app is drawn light or dark right now, for what cannot follow the stylesheet (pages, diagrams). */
export const appearance = (): 'light' | 'dark' => (prefs.theme === 'system' ? (systemDark.matches ? 'dark' : 'light') : prefs.theme)

export function useAppearance(): 'light' | 'dark' {
  return useSyncExternalStore((fn) => {
    subscribers.add(fn)
    systemDark.addEventListener('change', fn)
    return () => {
      subscribers.delete(fn)
      systemDark.removeEventListener('change', fn)
    }
  }, appearance)
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (fn) => {
      subscribers.add(fn)
      return () => subscribers.delete(fn)
    },
    () => prefs,
  )
}
