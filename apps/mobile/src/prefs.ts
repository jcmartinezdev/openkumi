// What this phone prefers, kept on it (Settings › Appearance): light or dark, the colour theme, the
// font and size messages are written in, whether mascots move; and, on the first screen, whether
// the bots hidden from the list are showing. Everything else in Settings belongs to the bots and is
// kept by the server, the person's own colour themes too.
import { useSyncExternalStore } from 'react'
import { Appearance } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import type { CustomTheme } from '@openkumi/shared'
import { DEFAULT_THEME } from '@openkumi/client/themes'
import { t } from '@openkumi/client/i18n'
import { MONO } from './platform'

export interface Prefs {
  theme: 'system' | 'light' | 'dark'
  /** The colour theme this phone wears: a built-in one's id, or one of the person's own (packages/client/src/themes.ts). */
  palette: string
  /** A copy of the person's own theme when that is the one worn, so it is worn at once on starting, and with a server that does not keep it. */
  ownPalette: CustomTheme | null
  /** A bot's conversation takes its mascot's colour for buttons and the owner's messages. */
  botColors: boolean
  font: 'default' | 'serif' | 'mono'
  textSize: 'small' | 'default' | 'large'
  /** Mascots squish and blink. */
  motion: boolean
  /** The bots hidden from the list are showing under Hidden, at its foot, rather than folded away. */
  hiddenOpen: boolean
}

export const PREF_DEFAULTS: Prefs = { theme: 'system', palette: DEFAULT_THEME, ownPalette: null, botColors: false, font: 'default', textSize: 'default', motion: true, hiddenOpen: false }
export const THEME_LABEL: Record<Prefs['theme'], string> = { system: t('System'), light: t('Light'), dark: t('Dark') }
export const TEXT_SIZE_LABEL: Record<Prefs['textSize'], string> = { small: t('Small'), default: t('Default'), large: t('Large') }
export const FONT_LABEL: Record<Prefs['font'], string> = { default: t('Default'), serif: t('Serif'), mono: t('Mono') }
/** The font family for each, as iOS names it; the phone's own for Default. Rounded is the computer's alone: the text view messages are drawn in finds no rounded font by name. */
export const FONT_FAMILY: Record<Prefs['font'], string | undefined> = { default: undefined, serif: 'Georgia', mono: MONO }
/** How much bigger than usual messages are written at each size. */
const TEXT_SCALE: Record<Prefs['textSize'], number> = { small: 0.9, default: 1, large: 1.15 }

const SAVED = 'openkumi.prefs'
let prefs = PREF_DEFAULTS
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn))
const set = (next: Prefs) => {
  prefs = next
  // The whole app follows, its bars and menus included, as it does the phone's own setting.
  Appearance.setColorScheme(next.theme === 'system' ? 'auto' : next.theme)
  listeners.forEach((fn) => fn())
}

SecureStore.getItemAsync(SAVED)
  .then((saved) => {
    const stored: Partial<Prefs> = JSON.parse(saved ?? '{}')
    const own = stored.ownPalette
    set({
      theme: stored.theme && stored.theme in THEME_LABEL ? stored.theme : PREF_DEFAULTS.theme,
      palette: typeof stored.palette === 'string' ? stored.palette : PREF_DEFAULTS.palette,
      ownPalette: own && typeof own.id === 'string' && typeof own.name === 'string' && /^#[0-9a-f]{6}$/i.test(String(own.color)) ? own : null,
      botColors: typeof stored.botColors === 'boolean' ? stored.botColors : PREF_DEFAULTS.botColors,
      font: stored.font && stored.font in FONT_LABEL ? stored.font : PREF_DEFAULTS.font,
      textSize: stored.textSize && stored.textSize in TEXT_SIZE_LABEL ? stored.textSize : PREF_DEFAULTS.textSize,
      motion: typeof stored.motion === 'boolean' ? stored.motion : PREF_DEFAULTS.motion,
      hiddenOpen: typeof stored.hiddenOpen === 'boolean' ? stored.hiddenOpen : PREF_DEFAULTS.hiddenOpen,
    })
  })
  .catch(() => {
    // Nothing saved, or it cannot be read: the app looks as the phone does.
  })

export const usePrefs = () => useSyncExternalStore(subscribe, () => prefs)
export const useTextScale = () => TEXT_SCALE[usePrefs().textSize]
export const textScaleOf = (size: Prefs['textSize']) => TEXT_SCALE[size]
/** The font family messages are written in; undefined for the phone's own. */
export const useMessageFont = () => FONT_FAMILY[usePrefs().font]

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  setPrefs({ [key]: value })
}

/** Several preferences at once, such as a theme of the person's own and the copy of it kept here. */
export function setPrefs(patch: Partial<Prefs>) {
  set({ ...prefs, ...patch })
  void SecureStore.setItemAsync(SAVED, JSON.stringify(prefs)).catch(() => {})
}
